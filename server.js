const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const PASSWORD = process.env.ADMIN_PASSWORD || "";
if (PASSWORD.length < 10) { console.error("ADMIN_PASSWORD kamida 10 ta belgidan iborat bo'lishi kerak."); process.exit(1); }
const dir = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(path.join(dir, "shop.db"));
db.exec(`CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT, price INTEGER, cat TEXT, seller TEXT, img TEXT, approved INTEGER, url TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, created INTEGER, name TEXT, phone TEXT, addr TEXT, items TEXT, total INTEGER, status INTEGER DEFAULT 0);`);

const CATS = ["Elektronika","Kiyim","Uy-ro'zg'or","Oziq-ovqat","Go'zallik","Bolalar uchun","Qurilish","Avto","Sport","Kitoblar","Boshqa"];
const q = (sql, ...a) => db.prepare(sql).all(...a), run = (sql, ...a) => db.prepare(sql).run(...a);
class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code; } }

const text = (v, max) => { v = typeof v === "string" ? v.trim() : ""; if (!v || v.length > max) throw new Bad("Maydonlarni tekshiring."); return v; };
function product(b, withImage) {
  const price = Number(b.price);
  if (!Number.isSafeInteger(price) || price < 1 || price > 1e10) throw new Bad("Narx noto'g'ri.");
  if (!CATS.includes(b.cat)) throw new Bad("Turkum noto'g'ri.");
  const img = withImage && b.img ? String(b.img) : "";
  if (img && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/.test(img)) throw new Bad("Rasm juda katta yoki noto'g'ri.");
  return [text(b.name, 80), price, b.cat, text(b.seller, 80), img];
}
// Buyurtma havolasini faqat admin qo'ya oladi.
function link(v) {
  v = typeof v === "string" ? v.trim() : "";
  if (v && (v.length > 300 || !/^https:\/\/\S+$/.test(v))) throw new Bad("Havola https:// bilan boshlanishi kerak.");
  return v;
}

// Bitta IP manzildan so'rovlar soni cheklanadi.
const hits = new Map();
function limit(key, max, ms) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < ms);
  if (list.length >= max) throw new Bad("Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.", 429);
  list.push(now); hits.set(key, list);
}
setInterval(() => hits.clear(), 3600e3).unref();

const digest = v => crypto.createHash("sha256").update(v).digest();
function requireAdmin(req, ip) {
  const given = Buffer.from(req.headers["x-admin-password"] || "", "base64").toString();
  if (!crypto.timingSafeEqual(digest(given), digest(PASSWORD))) { limit("pw" + ip, 10, 900e3); throw new Bad("Parol noto'g'ri.", 401); }
}

async function body(req) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > 500e3) throw new Bad("Ma'lumot juda katta.", 413); parts.push(c); }
  try { const v = JSON.parse(Buffer.concat(parts)); if (v && typeof v === "object") return v; } catch {}
  throw new Bad("So'rov noto'g'ri.");
}

async function api(req, url, ip) {
  const route = req.method + " " + url.pathname;
  if (route === "GET /api/products") return { cats: CATS, products: q("SELECT id,name,price,cat,seller,img,url FROM products WHERE approved=1 ORDER BY id DESC") };
  if (route === "POST /api/orders") {
    limit("o" + ip, 10, 3600e3);
    const b = await body(req);
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) throw new Bad("Savat bo'sh.");
    // Narx mijozdan emas, bazadan olinadi.
    let total = 0;
    const items = b.items.map(i => {
      const p = q("SELECT name,price FROM products WHERE id=? AND approved=1", Number(i?.id) || 0)[0], k = Number(i?.k);
      if (!p || !Number.isInteger(k) || k < 1 || k > 100) throw new Bad("Savatdagi mahsulot mavjud emas. Sahifani yangilang.");
      total += p.price * k; return { name: p.name, price: p.price, k };
    });
    const r = run("INSERT INTO orders(created,name,phone,addr,items,total) VALUES(?,?,?,?,?,?)", Date.now(), text(b.name, 60), text(b.phone, 30), text(b.addr, 160), JSON.stringify(items), total);
    return { id: Number(r.lastInsertRowid), total };
  }
  if (route === "POST /api/requests") {
    limit("r" + ip, 5, 3600e3);
    run("INSERT INTO products(name,price,cat,seller,img,approved) VALUES(?,?,?,?,?,0)", ...product(await body(req), false));
    return { ok: true };
  }
  if (!url.pathname.startsWith("/api/admin/")) throw new Bad("Topilmadi.", 404);
  requireAdmin(req, ip);
  if (route === "GET /api/admin/data") return { cats: CATS, products: q("SELECT * FROM products ORDER BY approved, id DESC"), orders: q("SELECT * FROM orders ORDER BY id DESC LIMIT 500").map(o => ({ ...o, items: JSON.parse(o.items) })) };
  const b = req.method === "POST" ? await body(req) : {};
  if (route === "POST /api/admin/product") {
    const f = [...product(b, true), link(b.url)];
    if (b.id) run("UPDATE products SET name=?,price=?,cat=?,seller=?,img=?,url=?,approved=1 WHERE id=?", ...f, Number(b.id));
    else run("INSERT INTO products(name,price,cat,seller,img,url,approved) VALUES(?,?,?,?,?,?,1)", ...f);
  } else if (route === "POST /api/admin/delete") run("DELETE FROM products WHERE id=?", Number(b.id) || 0);
  else if (route === "POST /api/admin/status") {
    if (![0, 1, 2, 3].includes(b.status)) throw new Bad("Holat noto'g'ri.");
    run("UPDATE orders SET status=? WHERE id=?", b.status, Number(b.id) || 0);
  } else throw new Bad("Topilmadi.", 404);
  return { ok: true };
}

const FILES = { "/": ["index.html", "text/html"], "/admin": ["admin.html", "text/html"], "/style.css": ["style.css", "text/css"], "/shop.js": ["shop.js", "text/javascript"], "/admin.js": ["admin.js", "text/javascript"] };
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:");
  const send = (code, type, data) => { res.writeHead(code, { "Content-Type": type + "; charset=utf-8" }); res.end(data); };
  try {
    const url = new URL(req.url, "http://x");
    // Render proksisi haqiqiy manzilni ro'yxat oxiriga qo'shadi.
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",").pop().trim();
    if (url.pathname.startsWith("/api/")) return send(200, "application/json", JSON.stringify(await api(req, url, ip)));
    const f = FILES[url.pathname];
    if (!f) return send(404, "text/plain", "Topilmadi");
    send(200, f[1], fs.readFileSync(path.join(__dirname, "public", f[0])));
  } catch (e) {
    if (!(e instanceof Bad)) console.error(e);
    send(e instanceof Bad ? e.code : 500, "application/json", JSON.stringify({ error: e instanceof Bad ? e.message : "Serverda xatolik." }));
  }
});
server.listen(process.env.PORT || 3000, () => console.log("UNIVERSAL.UZ ishga tushdi"));
