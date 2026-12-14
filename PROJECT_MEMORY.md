# cat_Blackmakect (`blackmak.keys`) — Project Memory

## ภาพรวมโครงงาน
- **ชื่อโปรเจกต์**: `cat_Blackmakect` (แบรนด์หน้าเว็บ: `◆ blackmak.keys`)
- **ประเภทเว็บ**: ตลาดซื้อ-ขายรหัสเกม (Game Key Marketplace)
- **ดีไซน์**: ธีมมืด (ดำ + เหลืองนีออน `#ffd60a` + ส้มสำหรับป้ายส่วนลด) การ์ดกริดมุมโค้ง ช่องค้นหาทรงแคปซูล และชิปกรองตามชื่อเกม

## เทคโนโลยีที่ใช้
- **Frontend (`client/`)**: React 18 + TypeScript + Vite (รันที่ `http://localhost:5173`, proxy `/api` ไปที่ `http://localhost:4000`)
- **Backend (`server/`)**: Node.js + Express + TypeScript (`tsx watch`, รันที่ `http://localhost:4000`)
- **Database**: PostgreSQL (เชื่อมต่อผ่าน `pg`, จัดการผ่าน pgAdmin ได้) — ตั้งค่าใน `server/.env` (อ้างอิง `server/.env.example`)

## ระบบ Role และสิทธิ์การใช้งาน (3 สิทธิ์)
| Role | สิทธิ์ / สิ่งที่มองเห็น |
| --- | --- |
| **ผู้ใช้ (`user`)** | ซื้อรหัสเกม, ดูรหัสของฉัน, กดปุ่ม **ขอเป็นคนขาย** หลังสมัคร (ไม่เห็นเมนูขายรหัสเกม, ไม่เห็นปุ่มลบ, ไม่เห็นหน้าแอดมิน) |
| **คนขาย (`seller`)** | ซื้อรหัสเกม, ดูรหัสของฉัน, **ขายรหัสเกม** + ดู/ถอนรหัสที่ตัวเองลงขาย (ไม่เห็นหน้าแอดมิน) |
| **แอดมิน (`admin`)** | ทุกสิทธิ์ + หน้า **แอดมิน** (อนุมัติ/ปฏิเสธคำขอเป็นคนขาย, เปลี่ยน Role ผู้ใช้, ดูคำสั่งซื้อทั้งหมด, ลบรหัสเกมของใครก็ได้) |

## ฟีเจอร์หลักที่ทำเสร็จแล้ว
- **หน้าล็อกอิน / สมัครสมาชิก**:
  - ไม่มีกล่องบัญชีทดสอบหน้าล็อกอิน
  - สมัครสมาชิกไม่ต้องเลือก Role (ทุกคนเริ่มเป็น `user` แล้วกดขอเป็นคนขายทีหลัง)
  - เข้ารหัสรหัสผ่านด้วย `scrypt` + HMAC-SHA256 Bearer Token (`server/src/auth.ts`)
- **โหมดผู้ทดสอบ (Dev Bypass)**:
  - เข้าผ่าน `http://localhost:5173/dev?=1` (หรือ `?dev=1`) เฉพาะโหมดพัฒนา (`import.meta.env.DEV` / `NODE_ENV !== "production"`)
  - มีแถบสลับ Role (`ผู้ใช้` / `คนขาย` / `แอดมิน`) และมีข้อมูลจำลองทำงานได้แม้ยังไม่ได้ต่อ PostgreSQL
- **ซื้อ-ขายรหัสเกม**:
  - ค้นหาตามชื่อเกม/หมวดหมู่/แพลตฟอร์ม, กรองตามเกม
  - ตะกร้าสินค้า + สั่งซื้อด้วย PostgreSQL Transaction (`FOR UPDATE` กันซื้อซ้ำ)
  - ตัวรหัสเกม (`code`) ซ่อนจาก API สาธารณะ จะเปิดเผยให้ผู้ซื้อหลังชำระเงินเท่านั้น (พร้อมปุ่มคัดลอกในใบเสร็จและหน้า "รหัสของฉัน")

## โครงสร้างไฟล์สำคัญ
- `server/src/db.ts` — การเชื่อมต่อ PostgreSQL, สร้างตาราง (`users`, `game_keys`, `orders`, `order_items`) และ seed ข้อมูลตัวอย่าง
- `server/src/auth.ts` — `scrypt` password hashing และ token signing/verification
- `server/src/index.ts` — REST API (`/api/auth/*`, `/api/games`, `/api/keys`, `/api/my-keys`, `/api/orders`, `/api/role-request`, `/api/admin/*`)
- `server/.env.example` — ตัวอย่างค่าเชื่อมต่อ `DATABASE_URL`
- `client/src/api.ts` — API client + types + helper ราคา/ปกเกม
- `client/src/App.tsx` — UI ทั้งหมด (AuthPage, Store, Game Detail, Cart, Library, Sell, Admin, Dev Bar)
- `client/src/styles.css` — สไตล์ธีมดำ-เหลืองนีออน

## สถานะปัจจุบัน & สิ่งที่ต้องทำต่อ
- โค้ด TypeScript ทั้ง `client` และ `server` ผ่านการตรวจ `tsc --noEmit` แล้ว
- **ยังต้องตั้งค่า `server/.env`**: คัดลอก `server/.env.example` เป็น `server/.env` แล้วใส่รหัสผ่าน `postgres` ของเครื่องเพื่อให้ Backend เชื่อมต่อ PostgreSQL (`localhost:5432`) ได้จริง
- **คำสั่งรัน**: `npm run dev` ที่โฟลเดอร์หลัก (`c:\Users\thapreecha\cat_Blackmakect`)
