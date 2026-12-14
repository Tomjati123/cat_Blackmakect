export type Role = "user" | "seller" | "admin";
export type SellerRequestStatus = "none" | "pending" | "approved" | "rejected";

export interface User {
  id: string;
  username: string;
  role: Role;
  sellerRequest: SellerRequestStatus;
  sellerRequestNote: string;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface GameKey {
  id: string;
  game: string;
  platform: string;
  region: string;
  genre: string;
  price: number;
  discount: number;
  seller: string;
  sellerId: string | null;
  description: string;
  status: "available" | "sold";
  createdAt: string;
}
export type KeyInput = Omit<GameKey, "id" | "sellerId" | "status" | "createdAt"> & { code: string };
export interface GameSummary { game: string; genre: string; count: number; from: number }
export interface Order {
  id: string;
  buyer: string;
  buyerId: string | null;
  items: { keyId: string; game: string; platform: string; price: number; code: string }[];
  total: number;
  createdAt: string;
}

const TOKEN_KEY = "blackmak_token";
export const getToken = () => localStorage.getItem(TOKEN_KEY) ?? "";
export const setToken = (t: string) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string>) } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  // Auth
  login: (username: string, password: string) =>
    req<AuthResponse>("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  register: (username: string, password: string) =>
    req<AuthResponse>("/api/auth/register", { method: "POST", body: JSON.stringify({ username, password }) }),
  me: () => req<{ user: User }>("/api/auth/me"),
  requestSeller: (note: string) =>
    req<{ user: User }>("/api/role-request", { method: "POST", body: JSON.stringify({ note }) }),
  devLogin: (role: Role) =>
    req<AuthResponse>("/api/auth/dev-login", { method: "POST", body: JSON.stringify({ role }) }),

  // Store
  games: () => req<GameSummary[]>("/api/games"),
  keys: (q = "", game = "") =>
    req<GameKey[]>(`/api/keys?q=${encodeURIComponent(q)}&game=${encodeURIComponent(game)}`),
  myKeys: () => req<GameKey[]>("/api/my-keys"),
  createKey: (k: KeyInput) => req<GameKey>("/api/keys", { method: "POST", body: JSON.stringify(k) }),
  deleteKey: (id: string) => req<void>(`/api/keys/${id}`, { method: "DELETE" }),

  // Orders
  order: (keyIds: string[]) =>
    req<Order>("/api/orders", { method: "POST", body: JSON.stringify({ keyIds }) }),
  orders: () => req<Order[]>("/api/orders"),

  // Admin
  adminUsers: () => req<User[]>("/api/admin/users"),
  adminSetRole: (id: string, role: Role) =>
    req<User>(`/api/admin/users/${id}/role`, { method: "PATCH", body: JSON.stringify({ role }) }),
  adminReviewSeller: (id: string, approve: boolean) =>
    req<User>(`/api/admin/role-requests/${id}`, { method: "POST", body: JSON.stringify({ approve }) }),
  adminOrders: () => req<Order[]>("/api/admin/orders"),
};

export const ROLE_LABEL: Record<Role, string> = {
  user: "ผู้ใช้",
  seller: "คนขาย",
  admin: "แอดมิน",
};

export const finalPrice = (g: { price: number; discount: number }) =>
  Math.round(g.price * (1 - (g.discount || 0) / 100));
export const baht = (n: number) => (n === 0 ? "ฟรี" : `฿${n.toLocaleString("th-TH")}`);

/** สร้างภาพปกแบบไล่สีจากชื่อเกม (ยังไม่มีรูปจริง) */
export function coverStyle(title: string) {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) % 360;
  return { background: `linear-gradient(135deg, hsl(${h} 60% 35%), hsl(${(h + 60) % 360} 70% 18%))` };
}
