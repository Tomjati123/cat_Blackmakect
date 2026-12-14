// ชั้นฐานข้อมูล: PostgreSQL (จัดการผ่าน pgAdmin ได้)
// ตั้งค่าการเชื่อมต่อใน server/.env (ดู .env.example)
import "dotenv/config";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { hashPassword, Role } from "./auth.js";

export type SellerRequestStatus = "none" | "pending" | "approved" | "rejected";

export interface User {
  id: string;
  username: string;
  role: Role;
  sellerRequest: SellerRequestStatus;
  sellerRequestNote: string;
  createdAt: string;
}
export interface UserRecord extends User {
  passwordHash: string;
}

/** รหัสเกม 1 รหัส = 1 รายการขาย */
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
  code: string; // ความลับ: เปิดเผยให้ผู้ซื้อหลังชำระเงินเท่านั้น
  status: "available" | "sold";
  createdAt: string;
}
export type PublicKey = Omit<GameKey, "code">;
export type KeyInput = Omit<GameKey, "id" | "status" | "createdAt">;

export interface OrderItem { keyId: string; game: string; platform: string; price: number; code: string }
export interface Order {
  id: string;
  buyer: string;
  buyerId: string | null;
  items: OrderItem[];
  total: number;
  createdAt: string;
}

export const finalPrice = (k: { price: number; discount: number }) =>
  Math.round(k.price * (1 - (k.discount || 0) / 100));

const connectionString =
  process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/blackmakkeys";
const ssl = process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined;
const pool = new pg.Pool({ connectionString, ssl });

const PUBLIC_COLS = `id, game, platform, region, genre, price::int AS price, discount, seller, seller_id AS "sellerId", description, status, created_at AS "createdAt"`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id                  UUID PRIMARY KEY,
  username            TEXT NOT NULL UNIQUE,
  password_hash       TEXT NOT NULL,
  role                TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','seller','admin')),
  seller_request      TEXT NOT NULL DEFAULT 'none' CHECK (seller_request IN ('none','pending','approved','rejected')),
  seller_request_note TEXT NOT NULL DEFAULT '',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_request TEXT NOT NULL DEFAULT 'none';
ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_request_note TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_users_username ON users (lower(username));

CREATE TABLE IF NOT EXISTS game_keys (
  id          UUID PRIMARY KEY,
  game        TEXT NOT NULL,
  platform    TEXT NOT NULL DEFAULT 'Steam',
  region      TEXT NOT NULL DEFAULT 'Global',
  genre       TEXT NOT NULL DEFAULT '',
  price       NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  discount    INT NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND 90),
  seller      TEXT NOT NULL DEFAULT 'ไม่ระบุ',
  seller_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  code        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','sold')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE game_keys ADD COLUMN IF NOT EXISTS seller_id UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_game_keys_game ON game_keys (game);
CREATE INDEX IF NOT EXISTS idx_game_keys_status ON game_keys (status);

CREATE TABLE IF NOT EXISTS orders (
  id         UUID PRIMARY KEY,
  buyer      TEXT NOT NULL,
  buyer_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  total      INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_id UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders (lower(buyer));

CREATE TABLE IF NOT EXISTS order_items (
  id        SERIAL PRIMARY KEY,
  order_id  UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  key_id    UUID NOT NULL REFERENCES game_keys(id),
  game      TEXT NOT NULL,
  platform  TEXT NOT NULL,
  price     INT NOT NULL,
  code      TEXT NOT NULL
);
`;

const rnd = () => Array.from({ length: 3 }, () => randomUUID().slice(0, 5).toUpperCase()).join("-");

async function seedUsers() {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM users");
  if (rows[0].n > 0) return;
  const defaults: [string, string, Role][] = [
    ["admin", "1234", "admin"],
    ["seller", "1234", "seller"],
    ["user", "1234", "user"],
  ];
  for (const [username, pass, role] of defaults) {
    await pool.query(
      "INSERT INTO users (id, username, password_hash, role) VALUES ($1,$2,$3,$4) ON CONFLICT (username) DO NOTHING",
      [randomUUID(), username, hashPassword(pass), role]
    );
  }
}

async function seedKeys() {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM game_keys");
  if (rows[0].n > 0) return;
  const sellerRow = await pool.query("SELECT id FROM users WHERE username = 'seller' LIMIT 1");
  const sellerId: string | null = sellerRow.rows[0]?.id ?? null;

  const base = [
    { game: "Elden Ring", genre: "แอคชั่น RPG", description: "โลกเปิดกว้างจากฝีมือ FromSoftware" },
    { game: "Cyberpunk 2077", genre: "แอคชั่น RPG", description: "เมืองไนท์ซิตี้อนาคตสุดล้ำ" },
    { game: "Hollow Knight", genre: "เมโทรเวเนีย", description: "ผจญภัยในอาณาจักรใต้ดินสุดงดงาม" },
    { game: "EA Sports FC 25", genre: "กีฬา", description: "ฟุตบอลเวอร์ชันล่าสุด" },
    { game: "Minecraft", genre: "แซนด์บ็อกซ์", description: "สร้างได้ไม่จำกัด Java + Bedrock" },
  ];
  const offers: [number, string, string, number, number, string][] = [
    [0, "Steam", "Global", 1290, 50, "seller"], [0, "Steam", "Asia", 1290, 45, "PixelShop"],
    [0, "Epic", "Global", 1290, 30, "Blackmak"], [1, "Steam", "Global", 1299, 65, "seller"],
    [1, "GOG", "Global", 1299, 60, "KeyMaster"], [2, "Steam", "Global", 295, 30, "Blackmak"],
    [2, "Steam", "Asia", 295, 20, "GameHub"], [3, "PSN", "Asia", 1490, 10, "GameHub"],
    [3, "Xbox", "Global", 1490, 0, "KeyMaster"], [4, "Microsoft", "Global", 890, 0, "seller"],
  ];
  for (const [i, platform, region, price, discount, seller] of offers) {
    await insertKey({
      ...base[i],
      platform,
      region,
      price,
      discount,
      seller,
      sellerId: seller === "seller" ? sellerId : null,
      code: rnd(),
    });
  }
}

/** สร้างฐานข้อมูล (ถ้ายังไม่มี) + ตาราง + ข้อมูลตัวอย่าง */
export async function initDb() {
  try {
    await pool.query("SELECT 1");
  } catch (e: any) {
    if (e.code !== "3D000") throw e; // 3D000 = database does not exist
    const url = new URL(connectionString);
    const name = url.pathname.slice(1);
    url.pathname = "/postgres";
    const admin = new pg.Client({ connectionString: url.toString(), ssl });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name.replace(/"/g, "")}"`);
    await admin.end();
    console.log(`สร้างฐานข้อมูล "${name}" แล้ว`);
  }
  await pool.query(SCHEMA);
  if (process.env.SEED !== "false") {
    await seedUsers();
    await seedKeys();
  }
}

async function insertKey(k: KeyInput): Promise<PublicKey> {
  const { rows } = await pool.query(
    `INSERT INTO game_keys (id, game, platform, region, genre, price, discount, seller, seller_id, description, code)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${PUBLIC_COLS}`,
    [randomUUID(), k.game, k.platform, k.region, k.genre, k.price, k.discount, k.seller, k.sellerId, k.description, k.code]
  );
  return rows[0];
}

export const db = {
  // --- Users ---
  async findUserByUsername(username: string): Promise<UserRecord | undefined> {
    const { rows } = await pool.query(
      `SELECT id, username, password_hash AS "passwordHash", role,
              seller_request AS "sellerRequest", seller_request_note AS "sellerRequestNote",
              created_at AS "createdAt"
       FROM users WHERE lower(username) = lower($1) LIMIT 1`,
      [username]
    );
    return rows[0] ? { ...rows[0], createdAt: rows[0].createdAt.toISOString() } : undefined;
  },
  async findUserById(id: string): Promise<User | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const { rows } = await pool.query(
      `SELECT id, username, role, seller_request AS "sellerRequest",
              seller_request_note AS "sellerRequestNote", created_at AS "createdAt"
       FROM users WHERE id = $1 LIMIT 1`,
      [id]
    );
    return rows[0] ? { ...rows[0], createdAt: rows[0].createdAt.toISOString() } : undefined;
  },
  async createUser(username: string, passwordHash: string, role: Role): Promise<User> {
    const { rows } = await pool.query(
      `INSERT INTO users (id, username, password_hash, role) VALUES ($1,$2,$3,$4)
       RETURNING id, username, role, seller_request AS "sellerRequest",
                 seller_request_note AS "sellerRequestNote", created_at AS "createdAt"`,
      [randomUUID(), username, passwordHash, role]
    );
    return { ...rows[0], createdAt: rows[0].createdAt.toISOString() };
  },
  async listUsers(): Promise<User[]> {
    const { rows } = await pool.query(
      `SELECT id, username, role, seller_request AS "sellerRequest",
              seller_request_note AS "sellerRequestNote", created_at AS "createdAt"
       FROM users ORDER BY created_at ASC`
    );
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },
  async updateUserRole(id: string, role: Role): Promise<User | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const { rows } = await pool.query(
      `UPDATE users SET role = $2,
              seller_request = CASE WHEN $2 IN ('seller','admin') THEN 'approved' ELSE seller_request END
       WHERE id = $1
       RETURNING id, username, role, seller_request AS "sellerRequest",
                 seller_request_note AS "sellerRequestNote", created_at AS "createdAt"`,
      [id, role]
    );
    return rows[0] ? { ...rows[0], createdAt: rows[0].createdAt.toISOString() } : undefined;
  },
  async requestSeller(id: string, note: string): Promise<User | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const { rows } = await pool.query(
      `UPDATE users SET seller_request = 'pending', seller_request_note = $2
       WHERE id = $1 AND role = 'user'
       RETURNING id, username, role, seller_request AS "sellerRequest",
                 seller_request_note AS "sellerRequestNote", created_at AS "createdAt"`,
      [id, note]
    );
    return rows[0] ? { ...rows[0], createdAt: rows[0].createdAt.toISOString() } : undefined;
  },
  async reviewSellerRequest(id: string, approve: boolean): Promise<User | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const { rows } = await pool.query(
      approve
        ? `UPDATE users SET role = 'seller', seller_request = 'approved' WHERE id = $1
           RETURNING id, username, role, seller_request AS "sellerRequest",
                     seller_request_note AS "sellerRequestNote", created_at AS "createdAt"`
        : `UPDATE users SET seller_request = 'rejected' WHERE id = $1
           RETURNING id, username, role, seller_request AS "sellerRequest",
                     seller_request_note AS "sellerRequestNote", created_at AS "createdAt"`,
      [id]
    );
    return rows[0] ? { ...rows[0], createdAt: rows[0].createdAt.toISOString() } : undefined;
  },

  // --- Keys ---
  async listKeys(q = "", game = ""): Promise<PublicKey[]> {
    const { rows } = await pool.query(
      `SELECT ${PUBLIC_COLS} FROM game_keys
       WHERE status = 'available'
         AND ($1 = '' OR game = $1)
         AND ($2 = '' OR game ILIKE '%'||$2||'%' OR genre ILIKE '%'||$2||'%' OR platform ILIKE '%'||$2||'%')
       ORDER BY price * (100 - discount) / 100 ASC, created_at ASC`,
      [game, q]
    );
    return rows;
  },
  async listMyKeys(sellerId: string): Promise<PublicKey[]> {
    const { rows } = await pool.query(
      `SELECT ${PUBLIC_COLS} FROM game_keys WHERE seller_id = $1 ORDER BY created_at DESC`,
      [sellerId]
    );
    return rows;
  },
  async getKey(id: string): Promise<PublicKey | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const { rows } = await pool.query(`SELECT ${PUBLIC_COLS} FROM game_keys WHERE id = $1 LIMIT 1`, [id]);
    return rows[0];
  },
  async listGames() {
    const { rows } = await pool.query(
      `SELECT game, min(genre) AS genre, count(*)::int AS count,
              round(min(price * (100 - discount) / 100))::int AS "from"
       FROM game_keys WHERE status = 'available' GROUP BY game ORDER BY game`
    );
    return rows;
  },
  createKey: (input: KeyInput) => insertKey(input),
  async removeKey(id: string): Promise<boolean> {
    const { rowCount } = await pool.query(
      "DELETE FROM game_keys WHERE id = $1 AND status = 'available'", [id]
    );
    return (rowCount ?? 0) > 0;
  },

  // --- Orders ---
  async createOrder(buyer: string, buyerId: string, keyIds: string[]): Promise<Order | string> {
    const ids = [...new Set(keyIds)];
    if (ids.length === 0) return "ตะกร้าว่าง";
    if (!ids.every((i) => /^[0-9a-f-]{36}$/i.test(i))) return "รหัสสินค้าไม่ถูกต้อง";
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        "SELECT * FROM game_keys WHERE id = ANY($1::uuid[]) FOR UPDATE", [ids]
      );
      if (rows.length !== ids.length) { await client.query("ROLLBACK"); return "ไม่พบรหัสบางรายการ"; }
      const sold = rows.find((r) => r.status !== "available");
      if (sold) { await client.query("ROLLBACK"); return `รหัส "${sold.game}" ถูกขายไปแล้ว`; }

      const items: OrderItem[] = rows.map((r) => ({
        keyId: r.id, game: r.game, platform: r.platform,
        price: finalPrice({ price: Number(r.price), discount: r.discount }), code: r.code,
      }));
      const total = items.reduce((s, i) => s + i.price, 0);
      const orderId = randomUUID();
      const o = await client.query(
        "INSERT INTO orders (id, buyer, buyer_id, total) VALUES ($1,$2,$3,$4) RETURNING created_at",
        [orderId, buyer, buyerId, total]
      );
      for (const it of items) {
        await client.query(
          "INSERT INTO order_items (order_id, key_id, game, platform, price, code) VALUES ($1,$2,$3,$4,$5,$6)",
          [orderId, it.keyId, it.game, it.platform, it.price, it.code]
        );
      }
      await client.query("UPDATE game_keys SET status = 'sold' WHERE id = ANY($1::uuid[])", [ids]);
      await client.query("COMMIT");
      return { id: orderId, buyer, buyerId, items, total, createdAt: o.rows[0].created_at.toISOString() };
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  },
  async listOrdersByBuyer(buyerId: string, username: string): Promise<Order[]> {
    const { rows } = await pool.query(
      `SELECT o.id, o.buyer, o.buyer_id AS "buyerId", o.total, o.created_at AS "createdAt",
              coalesce(json_agg(json_build_object('keyId', i.key_id, 'game', i.game, 'platform', i.platform,
                'price', i.price, 'code', i.code) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
       FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
       WHERE o.buyer_id = $1 OR (o.buyer_id IS NULL AND lower(o.buyer) = lower($2))
       GROUP BY o.id ORDER BY o.created_at DESC`,
      [buyerId, username]
    );
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },
  async listAllOrders(): Promise<Order[]> {
    const { rows } = await pool.query(
      `SELECT o.id, o.buyer, o.buyer_id AS "buyerId", o.total, o.created_at AS "createdAt",
              coalesce(json_agg(json_build_object('keyId', i.key_id, 'game', i.game, 'platform', i.platform,
                'price', i.price, 'code', i.code) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
       FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
       GROUP BY o.id ORDER BY o.created_at DESC`
    );
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },
};
