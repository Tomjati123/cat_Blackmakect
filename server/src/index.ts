import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { db, initDb, KeyInput, User } from "./db.js";
import { hashPassword, Role, signToken, verifyPassword, verifyToken } from "./auth.js";

const app = express();
app.use(cors());
app.use(express.json());

interface AuthRequest extends Request {
  user?: User;
}

const wrap = (fn: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  (req: AuthRequest, res: Response, next: NextFunction) => fn(req, res).catch(next);

// Middleware ตรวจสิทธิ์จาก Bearer Token
function auth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const uid = token ? verifyToken(token) : null;
  if (!uid) return res.status(401).json({ error: "กรุณาเข้าสู่ระบบก่อน" });
  db.findUserById(uid)
    .then((user) => {
      if (!user) return res.status(401).json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" });
      req.user = user;
      next();
    })
    .catch(next);
}

function requireRole(...roles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: "กรุณาเข้าสู่ระบบก่อน" });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: "คุณไม่มีสิทธิ์ใช้งานส่วนนี้" });
    next();
  };
}

function parseKey(b: any, user: User): KeyInput | string {
  if (!b || typeof b.game !== "string" || !b.game.trim()) return "ต้องระบุชื่อเกม (game)";
  if (typeof b.code !== "string" || !b.code.trim()) return "ต้องระบุรหัสเกม (code)";
  const price = Number(b.price);
  if (!Number.isFinite(price) || price < 0) return "ราคาไม่ถูกต้อง";
  const discount = Number(b.discount ?? 0);
  if (!Number.isInteger(discount) || discount < 0 || discount > 90) return "ส่วนลดต้องเป็นเลขจำนวนเต็ม 0-90%";
  return {
    game: b.game.trim(),
    platform: String(b.platform ?? "").trim() || "Steam",
    region: String(b.region ?? "").trim() || "Global",
    genre: String(b.genre ?? "").trim(),
    price,
    discount,
    seller: String(b.seller ?? "").trim() || user.username,
    sellerId: user.id,
    description: String(b.description ?? "").trim(),
    code: b.code.trim(),
  };
}

app.get("/api/health", wrap(async (_req, res) => { await db.listGames(); res.json({ ok: true, db: "postgres" }); }));

// --- Auth ---
app.post("/api/auth/register", wrap(async (req, res) => {
  const username = String(req.body?.username ?? "").trim();
  const password = String(req.body?.password ?? "");
  if (username.length < 3) return res.status(400).json({ error: "ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร" });
  if (password.length < 4) return res.status(400).json({ error: "รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร" });
  const existing = await db.findUserByUsername(username);
  if (existing) return res.status(409).json({ error: "ชื่อผู้ใช้นี้ถูกใช้แล้ว" });
  // สมัครใหม่เป็นผู้ใช้ (user) เสมอ สามารถขออัปเกรดเป็นคนขายได้หลังสมัคร
  const user = await db.createUser(username, hashPassword(password), "user");
  res.status(201).json({ token: signToken(user.id), user });
}));

app.post("/api/auth/login", wrap(async (req, res) => {
  const username = String(req.body?.username ?? "").trim();
  const password = String(req.body?.password ?? "");
  if (!username || !password) return res.status(400).json({ error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่าน" });
  const rec = await db.findUserByUsername(username);
  if (!rec || !verifyPassword(password, rec.passwordHash)) {
    return res.status(401).json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" });
  }
  const { passwordHash: _p, ...user } = rec;
  res.json({ token: signToken(user.id), user });
}));

app.get("/api/auth/me", auth, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

app.post("/api/role-request", auth, wrap(async (req, res) => {
  if (req.user!.role !== "user") return res.status(400).json({ error: "บัญชีของคุณมีสิทธิ์ขายอยู่แล้ว" });
  if (req.user!.sellerRequest === "pending") return res.status(400).json({ error: "คุณส่งคำขอไปแล้ว กรุณารอแอดมินอนุมัติ" });
  const note = String(req.body?.note ?? "").trim();
  const updated = await db.requestSeller(req.user!.id, note);
  updated ? res.json({ user: updated }) : res.status(400).json({ error: "ไม่สามารถส่งคำขอได้" });
}));

if (process.env.NODE_ENV !== "production") {
  app.post("/api/auth/dev-login", wrap(async (req, res) => {
    const role = (["user", "seller", "admin"].includes(req.body?.role) ? req.body.role : "user") as Role;
    const rec = await db.findUserByUsername(role);
    if (!rec) return res.status(404).json({ error: "ไม่พบบัญชีทดสอบ" });
    const { passwordHash: _p, ...user } = rec;
    res.json({ token: signToken(user.id), user });
  }));
}

// --- Store ---
app.get("/api/games", wrap(async (_req, res) => res.json(await db.listGames())));

app.get("/api/keys", wrap(async (req, res) =>
  res.json(await db.listKeys(String(req.query.q ?? ""), String(req.query.game ?? "")))));

app.get("/api/my-keys", auth, requireRole("seller", "admin"), wrap(async (req, res) =>
  res.json(await db.listMyKeys(req.user!.id))));

app.post("/api/keys", auth, requireRole("seller", "admin"), wrap(async (req, res) => {
  const i = parseKey(req.body, req.user!);
  if (typeof i === "string") return res.status(400).json({ error: i });
  res.status(201).json(await db.createKey(i));
}));

app.delete("/api/keys/:id", auth, requireRole("seller", "admin"), wrap(async (req, res) => {
  const id = req.params.id;
  const key = await db.getKey(id);
  if (!key || key.status !== "available") return res.status(404).json({ error: "ไม่พบรหัส หรือถูกขายไปแล้ว" });
  if (req.user!.role !== "admin" && key.sellerId !== req.user!.id) {
    return res.status(403).json({ error: "คุณลบได้เฉพาะรหัสที่ตัวเองลงขายเท่านั้น" });
  }
  const ok = await db.removeKey(id);
  ok ? res.status(204).end() : res.status(404).json({ error: "ไม่พบรหัส หรือถูกขายไปแล้ว" });
}));

// --- Orders ---
app.get("/api/orders", auth, wrap(async (req, res) => {
  res.json(await db.listOrdersByBuyer(req.user!.id, req.user!.username));
}));

app.post("/api/orders", auth, wrap(async (req, res) => {
  const keyIds = req.body?.keyIds;
  if (!Array.isArray(keyIds) || keyIds.length === 0) return res.status(400).json({ error: "ตะกร้าว่าง" });
  const r = await db.createOrder(req.user!.username, req.user!.id, keyIds.map(String));
  typeof r === "string" ? res.status(400).json({ error: r }) : res.status(201).json(r);
}));

// --- Admin ---
app.get("/api/admin/users", auth, requireRole("admin"), wrap(async (_req, res) => {
  res.json(await db.listUsers());
}));

app.patch("/api/admin/users/:id/role", auth, requireRole("admin"), wrap(async (req, res) => {
  const role = String(req.body?.role ?? "") as Role;
  if (!["user", "seller", "admin"].includes(role)) return res.status(400).json({ error: "Role ไม่ถูกต้อง" });
  if (req.params.id === req.user!.id && role !== "admin") {
    return res.status(400).json({ error: "ไม่สามารถลดสิทธิ์แอดมินของตัวเองได้" });
  }
  const updated = await db.updateUserRole(req.params.id, role);
  updated ? res.json(updated) : res.status(404).json({ error: "ไม่พบผู้ใช้" });
}));

app.post("/api/admin/role-requests/:id", auth, requireRole("admin"), wrap(async (req, res) => {
  const approve = Boolean(req.body?.approve);
  const updated = await db.reviewSellerRequest(req.params.id, approve);
  updated ? res.json(updated) : res.status(404).json({ error: "ไม่พบผู้ใช้" });
}));

app.get("/api/admin/orders", auth, requireRole("admin"), wrap(async (_req, res) => {
  res.json(await db.listAllOrders());
}));

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "เซิร์ฟเวอร์หรือฐานข้อมูลขัดข้อง" });
});

const port = Number(process.env.PORT ?? 4000);
initDb()
  .then(() => app.listen(port, () => console.log(`API running at http://localhost:${port} (PostgreSQL)`)))
  .catch((e) => {
    console.error("\n❌ เชื่อมต่อ PostgreSQL ไม่ได้:", e.message);
    console.error("ตรวจสอบ DATABASE_URL ใน server/.env และว่า PostgreSQL กำลังรันอยู่\n");
    process.exit(1);
  });
