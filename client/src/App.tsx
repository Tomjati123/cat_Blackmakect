import { useEffect, useRef, useState, FormEvent } from "react";
import {
  api, baht, coverStyle, finalPrice, GameKey, GameSummary,
  getToken, KeyInput, Order, Role, ROLE_LABEL, setToken, User,
} from "./api";

const PLATFORMS = ["Steam", "Epic", "GOG", "PSN", "Xbox", "Nintendo", "Microsoft", "EA App"];
const REGIONS = ["Global", "Asia", "Europe", "US"];
const emptyForm: KeyInput = {
  game: "", platform: "Steam", region: "Global", genre: "", price: 0, discount: 0,
  seller: "", description: "", code: "",
};
type View = "store" | "library" | "sell" | "admin";

function isDevBypassUrl(): boolean {
  if (!import.meta.env.DEV) return false;
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);
  return (
    (pathname === "/dev" && (search === "?=1" || search === "" || params.get("") === "1" || params.get("dev") === "1")) ||
    params.get("dev") === "1"
  );
}

const DEV_MOCK_KEYS: GameKey[] = [
  { id: "dev-1", game: "Elden Ring", platform: "Steam", region: "Global", genre: "แอคชั่น RPG", price: 1290, discount: 50, seller: "seller", sellerId: "dev-tester", description: "โลกเปิดกว้างจากฝีมือ FromSoftware", status: "available", createdAt: new Date().toISOString() },
  { id: "dev-2", game: "Cyberpunk 2077", platform: "Steam", region: "Global", genre: "แอคชั่น RPG", price: 1299, discount: 65, seller: "PixelShop", sellerId: null, description: "เมืองไนท์ซิตี้อนาคตสุดล้ำ", status: "available", createdAt: new Date().toISOString() },
  { id: "dev-3", game: "Hollow Knight", platform: "Steam", region: "Asia", genre: "เมโทรเวเนีย", price: 295, discount: 30, seller: "Blackmak", sellerId: null, description: "ผจญภัยในอาณาจักรใต้ดินสุดงดงาม", status: "available", createdAt: new Date().toISOString() },
  { id: "dev-4", game: "Minecraft", platform: "Microsoft", region: "Global", genre: "แซนด์บ็อกซ์", price: 890, discount: 0, seller: "seller", sellerId: "dev-tester", description: "สร้างได้ไม่จำกัด Java + Bedrock", status: "available", createdAt: new Date().toISOString() },
];

function summarizeMockGames(list: GameKey[]): GameSummary[] {
  const m = new Map<string, GameSummary>();
  for (const k of list.filter((x) => x.status === "available")) {
    const p = finalPrice(k);
    const e = m.get(k.game);
    if (e) { e.count++; e.from = Math.min(e.from, p); }
    else m.set(k.game, { game: k.game, genre: k.genre, count: 1, from: p });
  }
  return [...m.values()].sort((a, b) => a.game.localeCompare(b.game));
}

function Price({ k }: { k: GameKey }) {
  return (
    <span className="pricebox">
      {k.discount > 0 && <span className="badge">-{k.discount}%</span>}
      <span className="pp">
        {k.discount > 0 && <s>{baht(k.price)}</s>}
        <b>{baht(finalPrice(k))}</b>
      </span>
    </span>
  );
}

function AuthPage({ onAuth }: { onAuth: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = mode === "login"
        ? await api.login(username.trim(), password)
        : await api.register(username.trim(), password);
      setToken(res.token);
      onAuth(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="authwrap">
      <div className="authcard panel">
        <div className="logo center"><i>◆</i> blackmak<span>.keys</span></div>
        <p className="muted center">ตลาดซื้อขายรหัสเกม</p>

        <div className="authtabs">
          <button type="button" className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setError(""); }}>
            เข้าสู่ระบบ
          </button>
          <button type="button" className={mode === "register" ? "on" : ""} onClick={() => { setMode("register"); setError(""); }}>
            สมัครสมาชิก
          </button>
        </div>

        {error && <div className="error" onClick={() => setError("")}>{error} ✕</div>}

        <form onSubmit={submit} className="authform">
          <label>ชื่อผู้ใช้
            <input placeholder="กรอกชื่อผู้ใช้" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
          </label>
          <label>รหัสผ่าน
            <input type="password" placeholder="กรอกรหัสผ่าน" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <button className="btn green full" type="submit" disabled={busy}>
            {busy ? "กำลังดำเนินการ..." : mode === "login" ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const [devMode, setDevMode] = useState(() => isDevBypassUrl());
  const [devOffline, setDevOffline] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(() => isDevBypassUrl() || Boolean(getToken()));
  const [view, setView] = useState<View>("store");
  const [keys, setKeys] = useState<GameKey[]>([]);
  const [myKeys, setMyKeys] = useState<GameKey[]>([]);
  const [games, setGames] = useState<GameSummary[]>([]);
  const [q, setQ] = useState("");
  const [gameFilter, setGameFilter] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [cart, setCart] = useState<GameKey[]>([]);
  const [showCart, setShowCart] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showRoleReq, setShowRoleReq] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [reqNote, setReqNote] = useState("");
  const [form, setForm] = useState<KeyInput>(emptyForm);
  const [library, setLibrary] = useState<Order[]>([]);
  const [adminUsers, setAdminUsers] = useState<User[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [receipt, setReceipt] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [hero, setHero] = useState(0);
  const [copied, setCopied] = useState("");

  const enterDevRole = async (role: Role) => {
    setError("");
    try {
      const res = await api.devLogin(role);
      setToken(res.token);
      setDevOffline(false);
      setUser(res.user);
    } catch {
      // ถ้า Backend/PostgreSQL ยังไม่พร้อม ให้ใช้โหมดผู้ทดสอบแบบจำลองหน้าเว็บได้ทันที
      setToken("");
      setDevOffline(true);
      setUser({ id: "dev-tester", username: `tester (${ROLE_LABEL[role]})`, role, sellerRequest: "none", sellerRequestNote: "", createdAt: new Date().toISOString() });
      setKeys(DEV_MOCK_KEYS);
      setGames(summarizeMockGames(DEV_MOCK_KEYS));
      setMyKeys(DEV_MOCK_KEYS.filter((k) => k.sellerId === "dev-tester"));
      setAdminUsers([
        { id: "dev-u1", username: "admin", role: "admin", sellerRequest: "none", sellerRequestNote: "", createdAt: new Date().toISOString() },
        { id: "dev-u2", username: "seller", role: "seller", sellerRequest: "approved", sellerRequestNote: "", createdAt: new Date().toISOString() },
        { id: "dev-u3", username: "user", role: "user", sellerRequest: "pending", sellerRequestNote: "อยากเปิดร้านขายคีย์เกม Steam", createdAt: new Date().toISOString() },
      ]);
    }
    if (role === "user" && (view === "sell" || view === "admin")) setView("store");
    if (role === "seller" && view === "admin") setView("store");
  };

  useEffect(() => {
    if (devMode) {
      enterDevRole("user").finally(() => setChecking(false));
      return;
    }
    if (!getToken()) { setChecking(false); return; }
    api.me()
      .then((r) => setUser(r.user))
      .catch(() => setToken(""))
      .finally(() => setChecking(false));
  }, []);

  const canSell = user?.role === "seller" || user?.role === "admin";
  const isAdmin = user?.role === "admin";

  const load = () => {
    if (devOffline) {
      const s = q.toLowerCase();
      const filtered = DEV_MOCK_KEYS.filter((k) =>
        (!gameFilter || k.game === gameFilter) &&
        (!s || k.game.toLowerCase().includes(s) || k.genre.toLowerCase().includes(s) || k.platform.toLowerCase().includes(s))
      );
      setKeys(filtered);
      setGames(summarizeMockGames(DEV_MOCK_KEYS));
      return;
    }
    api.keys(q, gameFilter).then(setKeys).catch((e) => setError(e.message));
    api.games().then(setGames).catch(() => {});
  };
  useEffect(() => { if (user) load(); }, [user, q, gameFilter, devOffline]);

  useEffect(() => {
    if (!user || devOffline) return;
    if (view === "library") api.orders().then(setLibrary).catch((e) => setError(e.message));
    if (view === "sell" && canSell) api.myKeys().then(setMyKeys).catch((e) => setError(e.message));
    if (view === "admin" && isAdmin) {
      api.adminUsers().then(setAdminUsers).catch((e) => setError(e.message));
      api.adminOrders().then(setAdminOrders).catch((e) => setError(e.message));
    }
  }, [view, user, devOffline]);

  // เกมเด่น = รหัสที่ลดมากสุดของแต่ละเกม
  const featured = Object.values(
    keys.reduce<Record<string, GameKey>>((m, k) => {
      if (!m[k.game] || k.discount > m[k.game].discount) m[k.game] = k;
      return m;
    }, {})
  ).sort((a, b) => b.discount - a.discount).slice(0, 4);
  useEffect(() => {
    const t = setInterval(() => setHero((h) => h + 1), 5000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!showMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowMenu(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [showMenu]);
  const heroKey = featured.length ? featured[hero % featured.length] : null;

  const logout = () => {
    setToken("");
    setDevMode(false);
    setDevOffline(false);
    if (window.location.pathname === "/dev" || window.location.search.includes("dev=1") || window.location.search === "?=1") {
      window.history.replaceState({}, "", "/");
    }
    setUser(null);
    setCart([]);
    setShowCart(false);
    setShowMenu(false);
    setReceipt(null);
    setView("store");
    setSelected(null);
    setError("");
  };

  if (checking) return <div className="authwrap"><p className="muted">กำลังตรวจสอบเซสชัน...</p></div>;
  if (!user) return <AuthPage onAuth={(u) => { setUser(u); setView("store"); }} />;

  const total = cart.reduce((s, k) => s + finalPrice(k), 0);
  const inCart = (id: string) => cart.some((k) => k.id === id);

  const add = (k: GameKey) => {
    if (inCart(k.id)) return setShowCart(true);
    setError("");
    setCart([...cart, k]);
    setShowCart(true);
  };

  const checkout = async () => {
    setError("");
    try {
      const o = await api.order(cart.map((k) => k.id));
      setReceipt(o);
      setCart([]);
      setShowCart(false);
      load();
    } catch (e) {
      setError((e as Error).message);
      load();
    }
  };

  const sell = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.createKey({ ...form, seller: form.seller || user.username });
      setForm(emptyForm);
      load();
      api.myKeys().then(setMyKeys).catch(() => {});
    } catch (err) { setError((err as Error).message); }
  };

  const canDelete = (k: GameKey) => isAdmin || (user.role === "seller" && k.sellerId === user.id);

  const remove = async (k: GameKey) => {
    if (!confirm(`ถอนรหัส "${k.game}" (${k.platform}) ออกจากการขาย?`)) return;
    await api.deleteKey(k.id).catch((e) => setError(e.message));
    setCart(cart.filter((c) => c.id !== k.id));
    load();
    if (canSell) api.myKeys().then(setMyKeys).catch(() => {});
  };

  const changeRole = async (id: string, role: Role) => {
    setError("");
    if (devOffline) {
      setAdminUsers((prev) => prev.map((u) => (u.id === id ? { ...u, role } : u)));
      return;
    }
    try {
      const updated = await api.adminSetRole(id, role);
      setAdminUsers((prev) => prev.map((u) => (u.id === id ? updated : u)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const submitRoleRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (devOffline) {
      setUser({ ...user, sellerRequest: "pending", sellerRequestNote: reqNote.trim() });
      setShowRoleReq(false);
      setReqNote("");
      return;
    }
    try {
      const res = await api.requestSeller(reqNote.trim());
      setUser(res.user);
      setShowRoleReq(false);
      setReqNote("");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const reviewRequest = async (id: string, approve: boolean) => {
    setError("");
    if (devOffline) {
      setAdminUsers((prev) =>
        prev.map((u) => (u.id === id ? { ...u, role: approve ? "seller" : u.role, sellerRequest: approve ? "approved" : "rejected" } : u))
      );
      return;
    }
    try {
      const updated = await api.adminReviewSeller(id, approve);
      setAdminUsers((prev) => prev.map((u) => (u.id === id ? updated : u)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const copy = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopied(code);
    setTimeout(() => setCopied(""), 1500);
  };

  const f = (key: keyof KeyInput) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: ["price", "discount"].includes(key) ? Number(e.target.value) : e.target.value });

  const go = (v: View) => { setView(v); setSelected(null); setShowMenu(false); setError(""); };
  const pickGame = (g: string) => { setSelected(g); setGameFilter(""); };

  const purchased = library.flatMap((o) => o.items.map((i) => ({ ...i, at: o.createdAt })));
  const offers = selected ? keys.filter((k) => k.game === selected) : [];
  const selInfo = offers[0];

  return (
    <>
      {devMode && (
        <div className="devbar">
          <span>🧪 โหมดผู้ทดสอบ (DEV){devOffline ? " · ข้อมูลจำลอง (ยังไม่ได้ต่อ DB)" : ""}</span>
          <div className="devroles">
            {(["user", "seller", "admin"] as Role[]).map((r) => (
              <button key={r} className={user.role === r ? "on" : ""} onClick={() => enterDevRole(r)}>
                {ROLE_LABEL[r]}
              </button>
            ))}
          </div>
          <button className="devexit" onClick={logout}>ออกจากโหมดผู้ทดสอบ</button>
        </div>
      )}
      <nav className="nav">
        <div className="navin">
          <div className="logo" onClick={() => go("store")}><i>◆</i> blackmak<span>.keys</span></div>
          <div className="right">
            <span className="userchip">
              <b>{user.username}</b>
              <em className={`role ${user.role}`}>{ROLE_LABEL[user.role]}</em>
            </span>
            <button
              className="cartbtn"
              onClick={() => { setShowCart(!showCart); setShowMenu(false); }}
            >
              🛒 {cart.length}
            </button>
            <div className="menuwrap" ref={menuRef}>
              <button
                type="button"
                className={`menubtn ${showMenu ? "on" : ""}`}
                aria-expanded={showMenu}
                aria-haspopup="menu"
                onClick={() => { setShowMenu(!showMenu); setShowCart(false); }}
              >
                ⚙ ตั้งค่า
              </button>
              {showMenu && (
                <div className="menudrop panel" role="menu">
                  <button type="button" role="menuitem" className={view === "store" ? "on" : ""} onClick={() => go("store")}>
                    ซื้อรหัสเกม
                  </button>
                  <button type="button" role="menuitem" className={view === "library" ? "on" : ""} onClick={() => go("library")}>
                    รหัสของฉัน
                  </button>
                  {canSell && (
                    <button type="button" role="menuitem" className={view === "sell" ? "on" : ""} onClick={() => go("sell")}>
                      ขายรหัสเกม
                    </button>
                  )}
                  {isAdmin && (
                    <button type="button" role="menuitem" className={view === "admin" ? "on" : ""} onClick={() => go("admin")}>
                      แอดมิน
                    </button>
                  )}
                  <div className="menudivider" />
                  {user.role === "user" && (
                    user.sellerRequest === "pending"
                      ? <div className="menustatus">⏳ รออนุมัติคนขาย</div>
                      : (
                        <button
                          type="button"
                          role="menuitem"
                          className="accent"
                          onClick={() => { setShowRoleReq(true); setShowMenu(false); }}
                        >
                          ขอเป็นคนขาย
                        </button>
                      )
                  )}
                  <button type="button" role="menuitem" className="danger" onClick={logout}>
                    ออก
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main className="wrap">
        {error && <div className="error" onClick={() => setError("")}>{error} ✕</div>}

        {showRoleReq && user.role === "user" && (
          <form onSubmit={submitRoleRequest} className="panel reqpanel">
            <h3>ขอสิทธิ์เป็นคนขาย</h3>
            <p className="muted" style={{ margin: 0 }}>
              {user.sellerRequest === "rejected"
                ? "คำขอก่อนหน้าถูกปฏิเสธ สามารถส่งคำขอใหม่ได้"
                : "ส่งคำขอให้แอดมินพิจารณาอนุมัติสิทธิ์การลงขายรหัสเกม"}
            </p>
            <textarea
              placeholder="เหตุผลหรือชื่อร้านที่ต้องการเปิดขาย (ไม่บังคับ)"
              value={reqNote}
              onChange={(e) => setReqNote(e.target.value)}
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn green" type="submit">ส่งคำขอ</button>
              <button className="btn gray" type="button" onClick={() => setShowRoleReq(false)}>ยกเลิก</button>
            </div>
          </form>
        )}

        {receipt && (
          <div className="panel receipt">
            <h2>✅ ชำระเงินสำเร็จ — นี่คือรหัสเกมของคุณ</h2>
            <p className="muted">คุณ {receipt.buyer} · เลขที่ {receipt.id.slice(0, 8)}</p>
            {receipt.items.map((i) => (
              <div className="codebox" key={i.keyId}>
                <span>{i.game} <small>({i.platform})</small></span>
                <code>{i.code}</code>
                <button className="mini wide" onClick={() => copy(i.code)}>{copied === i.code ? "คัดลอกแล้ว" : "คัดลอก"}</button>
              </div>
            ))}
            <b>รวม {baht(receipt.total)}</b>
            <button className="btn gray" onClick={() => setReceipt(null)}>ปิด</button>
          </div>
        )}

        {showCart && (
          <div className="cartpanel panel">
            <h3>ตะกร้าสินค้า</h3>
            {cart.length === 0 && <p className="muted">ตะกร้าว่าง</p>}
            {cart.map((k) => (
              <div className="crow" key={k.id}>
                <div className="thumb sm" style={coverStyle(k.game)} />
                <span className="grow">{k.game}<br /><small className="muted">{k.platform} · {k.region}</small></span>
                <b>{baht(finalPrice(k))}</b>
                <button className="mini" onClick={() => setCart(cart.filter((c) => c.id !== k.id))}>✕</button>
              </div>
            ))}
            {cart.length > 0 && (
              <button className="btn green full" onClick={checkout}>
                ชำระเงิน · {baht(total)}
              </button>
            )}
          </div>
        )}

        {view === "store" && !selected && (
          <>
            {!q && !gameFilter && heroKey && (
              <div className="hero" onClick={() => pickGame(heroKey.game)}>
                <div className="herocover" style={coverStyle(heroKey.game)}><span>{heroKey.game[0]}</span></div>
                <div className="herotext">
                  <small>ดีลแรง</small>
                  <h2>{heroKey.game}</h2>
                  <p>{heroKey.description}</p>
                  <div className="tags"><span>{heroKey.platform}</span><span>{heroKey.region}</span><span>{heroKey.genre}</span></div>
                  <Price k={heroKey} />
                </div>
                <div className="dots">{featured.map((_, i) => <i key={i} className={i === hero % featured.length ? "on" : ""} />)}</div>
              </div>
            )}

            <div className="searchbar">
              <input placeholder="ค้นหารหัสเกม ชื่อเกม หมวดหมู่ หรือแพลตฟอร์ม..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="chips">
              <a className={gameFilter === "" ? "on" : ""} onClick={() => setGameFilter("")}>ทั้งหมด</a>
              {games.map((g) => (
                <a key={g.game} className={gameFilter === g.game ? "on" : ""} onClick={() => setGameFilter(g.game)}>
                  {g.game} <small>{g.count}</small>
                </a>
              ))}
            </div>
            <h3 className="sec">{q || gameFilter ? "ผลการค้นหารหัสเกม" : "รหัสเกมทั้งหมด"} <small>{keys.length} รายการ</small></h3>
            <section className="cards">
              {keys.map((k) => (
                <div className="gcard" key={k.id} onClick={() => pickGame(k.game)}>
                  <div className="gcover" style={coverStyle(k.game)}>
                    <span>{k.game[0]}</span>
                    {k.discount > 0 && <em className="off">-{k.discount}%</em>}
                    <em className="plt">{k.platform}</em>
                  </div>
                  <div className="gbody">
                    <b>{k.game}</b>
                    <small>{k.region} · โดย {k.seller}</small>
                    <div className="gprice">
                      <strong>{baht(finalPrice(k))}</strong>
                      {k.discount > 0 && <s>{baht(k.price)}</s>}
                    </div>
                    <button className="btn green full" onClick={(e) => { e.stopPropagation(); add(k); }}>
                      {inCart(k.id) ? "อยู่ในตะกร้า" : "+ ใส่ตะกร้า"}
                    </button>
                  </div>
                </div>
              ))}
              {keys.length === 0 && <p className="muted">ไม่พบรหัสเกม</p>}
            </section>
          </>
        )}

        {view === "store" && selected && (
          <div className="detail">
            <a className="back" onClick={() => setSelected(null)}>← กลับ</a>
            <h1>{selected}</h1>
            <div className="dgrid">
              <div className="dcover" style={coverStyle(selected)}><span>{selected[0]}</span></div>
              <div className="panel">
                <p>{selInfo?.description || "—"}</p>
                <p className="muted">หมวดหมู่: {selInfo?.genre || "-"}<br />มี {offers.length} รหัสให้เลือก</p>
              </div>
            </div>
            <h3 className="sec" style={{ marginTop: 24 }}>ข้อเสนอรหัสเกม (เรียงจากถูกสุด)</h3>
            <div className="list">
              {offers.map((k) => (
                <div className="item static" key={k.id}>
                  <div className="info">
                    <b>🔑 {k.game}</b>
                    <div className="tags"><span className="plat">{k.platform}</span><span>{k.region}</span><span>ผู้ขาย {k.seller}</span></div>
                  </div>
                  <Price k={k} />
                  <button className="btn green" onClick={() => add(k)}>{inCart(k.id) ? "อยู่ในตะกร้า" : "ซื้อ"}</button>
                  {canDelete(k) && <button className="mini" title="ถอนรหัส" onClick={() => remove(k)}>🗑</button>}
                </div>
              ))}
              {offers.length === 0 && <p className="muted">ไม่มีรหัสเกมนี้ขายแล้ว</p>}
            </div>
          </div>
        )}

        {view === "library" && (
          <div>
            <h2>รหัสเกมของ {user.username}</h2>
            {purchased.length === 0 && <p className="muted">ยังไม่เคยซื้อรหัสเกม</p>}
            <div className="list">
              {purchased.map((i) => (
                <div className="codebox panel" key={i.keyId}>
                  <div className="thumb sm" style={coverStyle(i.game)} />
                  <span className="grow">{i.game} <small className="muted">({i.platform})</small></span>
                  <code>{i.code}</code>
                  <button className="mini wide" onClick={() => copy(i.code)}>{copied === i.code ? "คัดลอกแล้ว" : "คัดลอก"}</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === "sell" && canSell && (
          <div className="sellgrid">
            <form onSubmit={sell} className="panel sellform">
              <h2>ลงขายรหัสเกม</h2>
              <input placeholder="ชื่อเกม *" list="gamenames" value={form.game} onChange={f("game")} required />
              <datalist id="gamenames">{games.map((g) => <option key={g.game} value={g.game} />)}</datalist>
              <div className="two">
                <label>แพลตฟอร์มที่ใช้แลกรหัส
                  <select value={form.platform} onChange={f("platform")}>{PLATFORMS.map((p) => <option key={p}>{p}</option>)}</select>
                </label>
                <label>โซนของรหัส
                  <select value={form.region} onChange={f("region")}>{REGIONS.map((p) => <option key={p}>{p}</option>)}</select>
                </label>
              </div>
              <input placeholder="หมวดหมู่ (เช่น แอคชั่น)" value={form.genre} onChange={f("genre")} />
              <div className="two">
                <label>ราคา (บาท)<input type="number" min={0} value={form.price} onChange={f("price")} /></label>
                <label>ส่วนลด (%)<input type="number" min={0} max={90} value={form.discount} onChange={f("discount")} /></label>
              </div>
              <label>รหัสเกม (ผู้ซื้อจะเห็นหลังชำระเงินเท่านั้น) *
                <input placeholder="XXXXX-XXXXX-XXXXX" value={form.code} onChange={f("code")} required />
              </label>
              <input placeholder={`ชื่อร้าน/ผู้ขาย (ค่าเริ่มต้น: ${user.username})`} value={form.seller} onChange={f("seller")} />
              <textarea placeholder="รายละเอียดเกม" value={form.description} onChange={f("description")} />
              <button className="btn green" type="submit">ลงขายรหัส</button>
            </form>

            <div className="panel">
              <h3 style={{ marginTop: 0 }}>รายการที่ฉันลงขาย ({myKeys.length})</h3>
              {myKeys.length === 0 && <p className="muted">ยังไม่ได้ลงขายรหัสเกม</p>}
              <div className="list">
                {myKeys.map((k) => (
                  <div className="item" key={k.id}>
                    <div className="info">
                      <b>{k.game}</b>
                      <div className="tags">
                        <span className="plat">{k.platform}</span>
                        <span>{k.region}</span>
                        <span className={k.status === "sold" ? "soldtag" : ""}>
                          {k.status === "sold" ? "ขายแล้ว" : "กำลังขาย"}
                        </span>
                      </div>
                    </div>
                    <Price k={k} />
                    {k.status === "available" && (
                      <button className="mini" title="ถอนรหัส" onClick={() => remove(k)}>🗑</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {view === "admin" && isAdmin && (
          <div className="adminstack">
            <div className="panel">
              <h2 style={{ marginTop: 0 }}>
                คำขอเป็นคนขาย ({adminUsers.filter((u) => u.sellerRequest === "pending").length})
              </h2>
              {adminUsers.filter((u) => u.sellerRequest === "pending").length === 0 && (
                <p className="muted">ยังไม่มีคำขอที่รอพิจารณา</p>
              )}
              <div className="list">
                {adminUsers.filter((u) => u.sellerRequest === "pending").map((u) => (
                  <div className="item" key={u.id}>
                    <div className="info">
                      <b>{u.username}</b>
                      <small>{u.sellerRequestNote || "ไม่ได้ระบุรายละเอียด"}</small>
                    </div>
                    <button className="btn green" onClick={() => reviewRequest(u.id, true)}>อนุมัติ</button>
                    <button className="btn gray" onClick={() => reviewRequest(u.id, false)}>ปฏิเสธ</button>
                  </div>
                ))}
              </div>
            </div>

            <div className="admingrid">
              <div className="panel">
                <h2 style={{ marginTop: 0 }}>จัดการผู้ใช้และสิทธิ์ ({adminUsers.length})</h2>
                <div className="list">
                  {adminUsers.map((u) => (
                    <div className="item" key={u.id}>
                      <div className="info">
                        <b>{u.username} {u.id === user.id && <small>(คุณ)</small>}</b>
                        <small>สมัครเมื่อ {new Date(u.createdAt).toLocaleDateString("th-TH")}</small>
                      </div>
                      <select
                        className="roleselect"
                        value={u.role}
                        disabled={u.id === user.id}
                        onChange={(e) => changeRole(u.id, e.target.value as Role)}
                      >
                        <option value="user">ผู้ใช้</option>
                        <option value="seller">คนขาย</option>
                        <option value="admin">แอดมิน</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel">
                <h2 style={{ marginTop: 0 }}>คำสั่งซื้อทั้งหมด ({adminOrders.length})</h2>
                {adminOrders.length === 0 && <p className="muted">ยังไม่มีคำสั่งซื้อ</p>}
                <div className="list">
                  {adminOrders.map((o) => (
                    <div className="item" key={o.id}>
                      <div className="info">
                        <b>ผู้ซื้อ: {o.buyer}</b>
                        <small>{o.items.map((i) => `${i.game} (${i.platform})`).join(", ")}</small>
                      </div>
                      <strong style={{ color: "var(--accent)" }}>{baht(o.total)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
