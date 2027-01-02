// UNIVERSAL.UZ: Cloudflare Workers + D1. public/ papkasi avtomatik tarqatiladi.
import { tg, photo, setup, update, setStatus, orderText, orderButtons, telegramUser, webhookSecret, bump, stats, adOffer, channelName, postChannel, publishAd, sendOrders, askAI, toRussian, makeImage, dailyReport, contestInfo, leaders, botUsername, alertWatchers, sendAlerts, dealOfDay } from "./bot.js";
import { PAY_SCHEMA, payInfo, settle } from "./pay.js";
import { ADS_SCHEMA, adPrices, decideAd } from "./ads.js";
import { POSTS_SCHEMA, PostError, testPost, savePost, stepPost, duePosts, listPosts, getPost, deletePost } from "./posts.js";
import SEED, { BANNER } from "./seed.js";
const CATS = ["Elektronika","Kiyim","Uy-ro'zg'or","Oziq-ovqat","Go'zallik","Salomatlik","Bolalar uchun","Parranda va uy hayvonlari","Qurilish","Avto","Sport","Kitoblar","Boshqa"];
class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const text = (v, max) => { v = typeof v === "string" ? v.trim() : ""; if (!v || v.length > max) throw new Bad("Maydonlarni tekshiring."); return v; };
function product(b, withImage) {
  const price = Number(b.price);
  if (!Number.isSafeInteger(price) || price < 1 || price > 1e10) throw new Bad("Narx noto'g'ri.");
  if (!CATS.includes(b.cat)) throw new Bad("Turkum noto'g'ri.");
  const img = withImage && b.img ? String(b.img) : "";
  if (img && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/.test(img)) throw new Bad("Rasm juda katta yoki noto'g'ri.");
  return [text(b.name, 80), price, b.cat, text(b.seller || "UNIVERSAL.UZ", 80), img];
}
// Buyurtma havolasini faqat admin qo'ya oladi.
function link(v) {
  v = typeof v === "string" ? v.trim() : "";
  if (v && (v.length > 300 || !/^https:\/\/\S+$/.test(v))) throw new Bad("Havola https:// bilan boshlanishi kerak.");
  return v;
}

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT, price INTEGER, cat TEXT, seller TEXT, img TEXT, approved INTEGER, url TEXT DEFAULT '', descr TEXT DEFAULT '')",
  "CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, created INTEGER, name TEXT, phone TEXT, addr TEXT, items TEXT, total INTEGER, status INTEGER DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS seeds(k TEXT PRIMARY KEY)",
  "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, username TEXT, first INTEGER, seen INTEGER)",
  "CREATE TABLE IF NOT EXISTS stats(day TEXT, k TEXT, n INTEGER, PRIMARY KEY(day,k))",
  "CREATE TABLE IF NOT EXISTS banner(id INTEGER PRIMARY KEY, img TEXT, url TEXT)",
  "CREATE TABLE IF NOT EXISTS adpay(id INTEGER PRIMARY KEY, card TEXT, holder TEXT, price INTEGER)",
  "CREATE TABLE IF NOT EXISTS chan(id INTEGER PRIMARY KEY, name TEXT)",
  "CREATE TABLE IF NOT EXISTS pics(id INTEGER PRIMARY KEY AUTOINCREMENT, pid INTEGER, img TEXT)",
  "CREATE TABLE IF NOT EXISTS ai(id INTEGER PRIMARY KEY, off INTEGER, info TEXT)",
  "CREATE TABLE IF NOT EXISTS talk(id INTEGER PRIMARY KEY AUTOINCREMENT, chat INTEGER, role TEXT, text TEXT, t INTEGER)",
  "CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, pid INTEGER, name TEXT, stars INTEGER, text TEXT, ok INTEGER DEFAULT 0, t INTEGER)",
  "CREATE TABLE IF NOT EXISTS hits(k TEXT, t INTEGER)",
  "CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)",
  POSTS_SCHEMA,
  ...PAY_SCHEMA,
  ...ADS_SCHEMA,
  "CREATE TABLE IF NOT EXISTS watch(pid INTEGER, tg INTEGER, PRIMARY KEY(pid,tg))",
  "CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, tg INTEGER, pid INTEGER, kind TEXT)",
  "CREATE TABLE IF NOT EXISTS deal(id INTEGER PRIMARY KEY, pid INTEGER, day TEXT)",
  "CREATE TABLE IF NOT EXISTS contest(id INTEGER PRIMARY KEY, goal INTEGER, prize TEXT, since INTEGER)",
];
// Yangi mahsulot raqami: mavjud va avval o'chirilganlarning eng kattasidan keyingisi.
const NEXT_ID = "(SELECT MAX(COALESCE((SELECT MAX(id) FROM products),0), COALESCE((SELECT MAX(CAST(SUBSTR(k,5) AS INTEGER)) FROM seeds WHERE k LIKE 'del-%'),0))+1)";
let ready = false;
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const CSP = "default-src 'self'; img-src 'self' data:; frame-ancestors 'self' https://web.telegram.org";
const page = (status, type, body, cache = "public, max-age=300") => new Response(body, { status, headers: { "content-type": type + "; charset=utf-8", "cache-control": cache, "x-content-type-options": "nosniff", "content-security-policy": CSP } });
// Har bir mahsulotning alohida sahifasi: Telegram havolada rasm va narxni ko'rsatadi, Google esa topadi.
async function productPage(env, url, id) {
  const ru = url.searchParams.get("lang") === "ru";
  const p = (await all(env, "SELECT id,name,name_ru,price,oldprice,seller,descr,descr_ru,soldout,video,LENGTH(img) AS size FROM products WHERE id=? AND approved=1", id))[0];
  if (!p) return page(404, "text/html", '<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Topilmadi · UNIVERSAL.UZ</title><link rel="stylesheet" href="/style.css"><main class="wrap"><p>Bu mahsulot endi mavjud emas.</p><a class="buy" href="/">Do\'konga o\'tish</a></main></html>', "no-store");
  const name = ru ? p.name_ru || p.name : p.name, descr = ru ? p.descr_ru || p.descr : p.descr;
  const pic = p.size ? null : (await all(env, "SELECT id FROM pics WHERE pid=? ORDER BY id LIMIT 1", id))[0];
  const img = url.origin + (p.size ? "/api/img/" + p.id + "?v=" + p.size : pic ? "/api/pic/" + pic.id : "/icon-512.png");
  const money = n => Number(n).toLocaleString("ru-RU") + (ru ? " сум" : " so'm");
  const gone = p.soldout ? (ru ? "Временно нет в наличии" : "Vaqtincha yo'q") : "";
  const short = [money(p.price), gone, (descr || "").replace(/\s+/g, " ").slice(0, 160)].filter(Boolean).join(" · ");
  const link = url.origin + "/p/" + p.id + (ru ? "?lang=ru" : "");
  const data = JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name, image: img, ...(descr && { description: descr }), offers: { "@type": "Offer", price: p.price, priceCurrency: "UZS", availability: "https://schema.org/" + (p.soldout ? "OutOfStock" : "InStock"), url: link } }).replace(/</g, "\\u003c");
  const meta = (k, v, attr = "property") => "<meta " + attr + '="' + k + '" content="' + esc(v) + '">';
  return page(200, "text/html", '<!doctype html><html lang="' + (ru ? "ru" : "uz") + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(name) + " — " + esc(money(p.price)) + " · UNIVERSAL.UZ</title>" +
    meta("description", short, "name") + '<link rel="canonical" href="' + esc(link) + '">' + meta("og:type", "product") + meta("og:site_name", "UNIVERSAL.UZ") + meta("og:title", name + " — " + money(p.price)) + meta("og:description", short) + meta("og:image", img) + meta("og:url", link) + meta("twitter:card", "summary_large_image", "name") +
    '<link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="/style.css"><script type="application/ld+json">' + data + "</script></head><body>" +
    '<header><div class="wrap top"><h1><img class="brand" src="/logo.png" alt="">UNIVERSAL<b>.UZ</b></h1></div></header><main class="wrap"><article class="card one"><img src="' + esc(img) + '" alt="' + esc(name) + '">' +
    '<div class="price">' + esc(money(p.price)) + (p.oldprice > p.price ? ' <s class="old">' + esc(money(p.oldprice)) + "</s>" : "") + "</div><h2>" + esc(name) + "</h2>" + (gone ? '<b class="gone">' + esc(gone) + "</b>" : "") +
    (descr ? '<p class="full">' + esc(descr) + "</p>" : "") + (p.video ? '<a href="' + esc(p.video) + '" target="_blank" rel="noopener">' + (ru ? "🎬 Смотреть видео" : "🎬 Videoni ko'rish") + "</a>" : "") + '<div class="sm">' + esc(p.seller) + '</div><a class="buy" href="/?p=' + p.id + (ru ? "&amp;lang=ru" : "") + '">' + (ru ? "Открыть в магазине" : "Do'konda ochish") + "</a></article></main></body></html>");
}
async function sitemap(env, url) {
  const list = await all(env, "SELECT id FROM products WHERE approved=1 ORDER BY id DESC LIMIT 5000");
  return page(200, "application/xml", '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + [url.origin + "/", ...list.map(p => url.origin + "/p/" + p.id)].map(u => "<url><loc>" + esc(u) + "</loc></url>").join("") + "</urlset>");
}
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();

// Bitta IP manzildan so'rovlar soni cheklanadi.
async function count(env, key, ms) {
  return (await all(env, "SELECT COUNT(*) AS n FROM hits WHERE k=? AND t>?", key, Date.now() - ms))[0].n;
}
async function hit(env, key) {
  await run(env, "DELETE FROM hits WHERE t<?", Date.now() - 3600e3);
  await run(env, "INSERT INTO hits(k,t) VALUES(?,?)", key, Date.now());
}
async function limit(env, key, max, ms) {
  if (await count(env, key, ms) >= max) throw new Bad("Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.", 429);
  await hit(env, key);
}
async function requireAdmin(req, env, ip) {
  const password = env.ADMIN_PASSWORD || "";
  if (password.length < 10) throw new Bad("ADMIN_PASSWORD sozlanmagan (kamida 10 belgi).", 503);
  if (await count(env, "pw" + ip, 900e3) >= 10) throw new Bad("Juda ko'p noto'g'ri urinish. 15 daqiqa kuting.", 429);
  const enc = new TextEncoder();
  const given = Uint8Array.from(atob(req.headers.get("x-admin-password") || ""), c => c.charCodeAt(0));
  const [a, b] = (await Promise.all([given, enc.encode(password)].map(v => crypto.subtle.digest("SHA-256", v)))).map(x => new Uint8Array(x));
  if (a.reduce((diff, x, i) => diff | (x ^ b[i]), 0)) { await hit(env, "pw" + ip); throw new Bad("Parol noto'g'ri.", 401); }
}
async function body(req, max = 500e3) {
  const raw = await req.text();
  if (raw.length > max) throw new Bad("Ma'lumot juda katta.", 413);
  try { const v = JSON.parse(raw); if (v && typeof v === "object") return v; } catch {}
  throw new Bad("So'rov noto'g'ri.");
}
// Mahsulotlarga qo'shimcha rasmlar ID lari qo'shiladi; rasmning o'zi alohida yuklanadi.
async function withPics(env, list) {
  const pics = await all(env, "SELECT id,pid FROM pics ORDER BY id");
  const rate = await all(env, "SELECT pid, COUNT(*) AS n, AVG(stars) AS avg FROM reviews WHERE ok=1 GROUP BY pid");
  return list.map(p => { const r = rate.find(x => x.pid === p.id); return { ...p, pics: pics.filter(x => x.pid === p.id).map(x => x.id), reviews: r?.n || 0, rating: r ? Math.round(r.avg * 10) / 10 : 0 }; });
}
const adpay = async env => (await all(env, "SELECT card,holder,price,cprice,iprice,yprice FROM adpay WHERE id=1"))[0] || null;
const SOCIAL = ["instagram", "telegram", "youtube"];
const social = async env => Object.fromEntries((await all(env, "SELECT k,v FROM settings")).map(r => [r.k, r.v]));
// Egasiga shaxsiy xabar.
function notify(env, ctx, text, markup) {
  if (env.TELEGRAM_CHAT_ID) ctx.waitUntil(tg(env, "sendMessage", { chat_id: env.TELEGRAM_CHAT_ID, text, ...(markup && { reply_markup: markup }) }));
}
async function api(req, env, ctx, url, ip) {
  const route = req.method + " " + url.pathname;
  if (route === "POST /api/telegram") {
    if (!env.TELEGRAM_BOT_TOKEN || req.headers.get("x-telegram-bot-api-secret-token") !== await webhookSecret(env)) throw new Bad("Ruxsat yo'q.", 401);
    const u = await body(req);
    ctx.waitUntil(update(env, u, url.origin).catch(e => console.error(e)));
    return { ok: true };
  }
  const pic = req.method === "GET" && url.pathname.match(/^\/api\/pic\/(\d{1,12})$/);
  if (pic) {
    const img = (await all(env, "SELECT img FROM pics WHERE id=?", Number(pic[1])))[0]?.img;
    if (!img) throw new Bad("Topilmadi.", 404);
    return new Response(Uint8Array.from(atob(img.split(",")[1]), c => c.charCodeAt(0)), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
  }
  const main = req.method === "GET" && url.pathname.match(/^\/api\/img\/(\d{1,12})$/);
  if (main) {
    const img = (await all(env, "SELECT img FROM products WHERE id=? AND approved=1", Number(main[1])))[0]?.img;
    if (!img) throw new Bad("Topilmadi.", 404);
    return new Response(Uint8Array.from(atob(img.split(",")[1]), c => c.charCodeAt(0)), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
  }
  if (route === "GET /api/reviews") return { reviews: await all(env, "SELECT name,stars,text,t FROM reviews WHERE pid=? AND ok=1 ORDER BY id DESC LIMIT 30", Number(url.searchParams.get("p")) || 0) };
  if (route === "POST /api/reviews") {
    await limit(env, "v" + ip, 5, 3600e3);
    const b = await body(req), pid = Number(b.pid) || 0, stars = Number(b.stars);
    const p = (await all(env, "SELECT name FROM products WHERE id=? AND approved=1", pid))[0];
    if (!p) throw new Bad("Mahsulot topilmadi.");
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Bad("Bahoni tanlang.");
    const name = text(b.name, 40), note = text(b.text, 300);
    const id = (await run(env, "INSERT INTO reviews(pid,name,stars,text,t) VALUES(?,?,?,?,?)", pid, name, stars, note, Date.now())).meta.last_row_id;
    // Sharh egasi tasdiqlagandan keyingina saytda ko'rinadi.
    notify(env, ctx, "⭐ Yangi sharh: " + p.name + "\n" + "★".repeat(stars) + " " + name + "\n" + note, { inline_keyboard: [[{ text: "✅ Chiqarish", callback_data: "rv:" + id }, { text: "❌ O'chirish", callback_data: "rd:" + id }]] });
    return { ok: true };
  }
  if (route === "GET /api/banner") return (await all(env, "SELECT img,url FROM banner WHERE id=1"))[0] || {};
  if (route === "POST /api/click") {
    await limit(env, "c" + ip, 30, 3600e3);
    const b = await body(req, 200).catch(() => ({}));
    await bump(env, "confirm");
    const p = (await all(env, "SELECT id FROM products WHERE id=? AND approved=1", Number(b.id) || 0))[0];
    if (p) await bump(env, "p:" + p.id);
    return { ok: true };
  }
  // Bot va kanaldagi tugmalar shu yerdan o'tadi: bosish sanaladi, so'ng buyurtma havolasi ochiladi.
  const go = req.method === "GET" && url.pathname.match(/^\/api\/go\/(\d{1,12})$/);
  if (go) {
    const p = (await all(env, "SELECT id,url,soldout FROM products WHERE id=? AND approved IN (1,2)", Number(go[1])))[0];
    // Tugagan mahsulot uchun buyurtma havolasi ochilmaydi.
    if (p?.soldout) return new Response(null, { status: 302, headers: { location: url.origin + "/p/" + p.id, "cache-control": "no-store" } });
    // Bir manzildan takroriy bosishlar sanalmaydi, lekin havola baribir ochiladi.
    if (p?.url && await count(env, "c" + ip, 3600e3) < 30) {
      await hit(env, "c" + ip); await bump(env, "confirm"); await bump(env, "p:" + p.id);
    }
    return new Response(null, { status: 302, headers: { location: p?.url ? new URL(p.url).href : url.origin + "/", "cache-control": "no-store" } });
  }
  if (route === "GET /api/products") ctx.waitUntil(bump(env, "visit").catch(e => console.error(e)));
  if (route === "GET /api/products") return { cats: CATS, deal: await dealOfDay(env).then(d => d && { id: d.id, until: d.until }), bot: env.TELEGRAM_BOT_TOKEN ? await botUsername(env) : "", ad: await adpay(env), channel: !!await channelName(env), social: await social(env), products: await withPics(env, (await all(env, "SELECT id,name,price,oldprice,cat,seller,url,descr,name_ru,descr_ru,soldout,video,LENGTH(img) AS size,SUBSTR(img,LENGTH(img)/2,12) AS mark FROM products WHERE approved=1 ORDER BY id DESC")).map(({ size, mark, ...p }) => ({ ...p, img: size ? "/api/img/" + p.id + "?v=" + size + "-" + encodeURIComponent(mark) : "" }))) };
  if (route === "POST /api/orders") {
    await limit(env, "o" + ip, 10, 3600e3);
    const b = await body(req);
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) throw new Bad("Savat bo'sh.");
    // Narx mijozdan emas, bazadan olinadi.
    let total = 0;
    const items = [];
    for (const i of b.items) {
      const p = (await all(env, "SELECT name,price FROM products WHERE id=? AND approved=1 AND COALESCE(soldout,0)=0", Number(i?.id) || 0))[0], k = Number(i?.k);
      if (!p || !Number.isInteger(k) || k < 1 || k > 100) throw new Bad("Savatdagi mahsulot mavjud emas. Sahifani yangilang.");
      total += p.price * k; items.push({ name: p.name, price: p.price, k });
    }
    const name = text(b.name, 60), phone = text(b.phone, 30), addr = text(b.addr, 160);
    const user = await telegramUser(env, b.tg), list = JSON.stringify(items);
    const r = await run(env, "INSERT INTO orders(created,name,phone,addr,items,total,tg) VALUES(?,?,?,?,?,?,?)", Date.now(), name, phone, addr, list, total, user);
    const id = r.meta.last_row_id;
    notify(env, ctx, "🔔 " + orderText({ id, name, phone, addr, items: list, total }), { inline_keyboard: [orderButtons(id)] });
    if (user) ctx.waitUntil(all(env, "SELECT lang FROM users WHERE id=?", user).then(u => tg(env, "sendMessage", { chat_id: user, text: u[0]?.lang === "ru" ? "Ваш заказ №" + id + " принят. Итого: " + total + " сум" : "Buyurtmangiz №" + id + " qabul qilindi. Jami: " + total + " so'm" })));
    return { id, total };
  }
  if (route === "POST /api/requests") {
    await limit(env, "r" + ip, 5, 3600e3);
    const b = await body(req, 1e6);
    const f = product(b, true), ad = await adpay(env);
    // Narxi kiritilgan joylargina tanlanadi; to'lov summasi serverda hisoblanadi.
    const cost = { site: ad?.price, channel: ad?.cprice || ad?.price, instagram: ad?.iprice, youtube: ad?.yprice };
    const open = { site: true, channel: !!await channelName(env), instagram: !!ad?.iprice, youtube: !!ad?.yprice };
    const want = [...new Set(String(b.place || "site").split(","))].filter(k => open[k]);
    if (!want.length) throw new Bad("Reklama qayerga chiqishini belgilang.");
    const place = want.join(","), fee = ad && want.reduce((sum, k) => sum + cost[k], 0);
    const chek = typeof b.chek === "string" ? b.chek : "";
    if (chek && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/.test(chek)) throw new Bad("Chek rasmi juda katta yoki noto'g'ri.");
    if (ad && !chek) throw new Bad("To'lov chekining rasmini yuklang.");
    const r = await run(env, "INSERT INTO products(id,name,price,cat,seller,img,approved,chek,place) VALUES(" + NEXT_ID + ",?,?,?,?,?,0,?,?)", ...f, chek, place);
    ctx.waitUntil(adOffer(env, { id: r.meta.last_row_id, name: f[0], price: f[1], cat: f[2], seller: f[3], img: f[4], chek, fee, place }).catch(e => console.error(e)));
    return { ok: true };
  }
  if (!url.pathname.startsWith("/api/admin/")) throw new Bad("Topilmadi.", 404);
  await requireAdmin(req, env, ip);
  if (route === "GET /api/admin/data") return { ...await stats(env), payout: await payInfo(env), adprice: await adPrices(env), adorders: await all(env, "SELECT a.id,a.url,a.note,a.pkg,a.price,a.paid,a.status,a.t,u.name,u.username FROM adorders a LEFT JOIN users u ON u.id=a.tg ORDER BY a.status=0 DESC, a.id DESC LIMIT 60"), withdraws: await all(env, "SELECT w.id,w.tg,w.card,w.sum,w.status,w.t,u.name,u.username,(SELECT COUNT(*) FROM rewards r WHERE r.ref=w.tg) AS friends FROM withdraws w LEFT JOIN users u ON u.id=w.tg ORDER BY w.status=0 DESC, w.id DESC LIMIT 100"), deal: (await dealOfDay(env))?.id || 0, contest: await contestInfo(env), leaders: await leaders(env), autopost: (await all(env, "SELECT auto FROM chan WHERE id=1"))[0]?.auto !== 0, clicks: await all(env, "SELECT p.name AS name, SUM(s.n) AS total, SUM(CASE WHEN s.day>=? THEN s.n ELSE 0 END) AS week FROM stats s JOIN products p ON s.k='p:'||p.id GROUP BY p.id ORDER BY week DESC, total DESC LIMIT 20", new Date(Date.now() + 5 * 3600e3 - 6 * 86400e3).toISOString().slice(0, 10)), reviews: await all(env, "SELECT r.id,r.name,r.stars,r.text,r.ok,p.name AS product FROM reviews r JOIN products p ON p.id=r.pid ORDER BY r.ok, r.id DESC LIMIT 100"), ai: (await all(env, "SELECT off,info FROM ai WHERE id=1"))[0] || {}, cats: CATS, ad: await adpay(env), channel: await channelName(env), must: !!(await all(env, "SELECT must FROM chan WHERE id=1"))[0]?.must, social: await social(env), products: await withPics(env, await all(env, "SELECT * FROM products ORDER BY approved, id DESC")), orders: (await all(env, "SELECT * FROM orders ORDER BY id DESC LIMIT 500")).map(o => ({ ...o, items: JSON.parse(o.items) })) };
  if (route === "GET /api/admin/posts") return { posts: await listPosts(env) };
  if (route === "GET /api/admin/post") return { post: await getPost(env, Number(url.searchParams.get("id")) || 0) };
  const b = req.method === "POST" ? await body(req, route === "POST /api/admin/banner" ? 1.5e6 : url.pathname.startsWith("/api/admin/post") ? 1.5e6 : route === "POST /api/admin/product" ? 2.5e6 : undefined) : {};
  if (route === "POST /api/admin/bot") {
    if (!env.TELEGRAM_BOT_TOKEN) throw new Bad("Avval Cloudflare'da TELEGRAM_BOT_TOKEN qo'shing.");
    if (!await setup(env, url.origin)) throw new Bad("Telegram rad etdi. Tokenni tekshiring.");
  } else if (route === "POST /api/admin/post") {
    return { ok: true, id: await savePost(env, b, url.origin) };
  } else if (route === "POST /api/admin/post/test") {
    await testPost(env, b);
  } else if (route === "POST /api/admin/post/run") {
    return stepPost(env, Number(b.id) || 0);
  } else if (route === "POST /api/admin/post/delete") {
    await deletePost(env, Number(b.id) || 0, !!b.channel);
  } else if (route === "POST /api/admin/payout") {
    const rate = Number(b.rate || 0), min = Number(b.min || 0);
    if (!Number.isInteger(rate) || rate < 0 || rate > 1e6) throw new Bad("Bir do'st uchun summa 0 dan 1 000 000 so'mgacha bo'lsin.");
    if (!Number.isInteger(min) || min < (rate ? 1000 : 0) || min > 1e8) throw new Bad("Eng kam yechish summasi kamida 1 000 so'm bo'lsin.");
    await run(env, "INSERT INTO payout(id,rate,min) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET rate=excluded.rate, min=excluded.min", rate, min);
  } else if (route === "POST /api/admin/withdraw") {
    if (![1, 2].includes(b.status)) throw new Bad("Holat noto'g'ri.");
    await settle(env, (e, chat, text, rows) => tg(e, "sendMessage", { chat_id: chat, text, ...(rows && { reply_markup: { inline_keyboard: rows } }) }), Number(b.id) || 0, b.status);
  } else if (route === "POST /api/admin/adprice") {
    const chan = Number(b.chan || 0), bot = Number(b.bot || 0);
    if (![chan, bot].every(n => Number.isInteger(n) && n >= 0 && n <= 1e8)) throw new Bad("Narxni tekshiring.");
    await run(env, "INSERT INTO adprice(id,chan,bot) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET chan=excluded.chan, bot=excluded.bot", chan, bot);
  } else if (route === "POST /api/admin/adorder") {
    const say = (e, chat, text, rows) => tg(e, "sendMessage", { chat_id: chat, text, ...(rows && { reply_markup: { inline_keyboard: rows } }) });
    return { ok: true, message: await decideAd(env, say, Number(b.id) || 0, !!b.ok, url.origin) };
  } else if (route === "POST /api/admin/contest") {
    const prize = String(b.prize || "").trim(), goal = Number(b.goal);
    if (!prize && !b.goal) await run(env, "DELETE FROM contest");
    else {
      if (!prize || prize.length > 200) throw new Bad("Sovrinni yozing (200 belgigacha).");
      if (!Number.isInteger(goal) || goal < 1 || goal > 10000) throw new Bad("Do'stlar sonini 1 dan 10000 gacha yozing.");
      const old = await contestInfo(env);
      await run(env, "INSERT INTO contest(id,goal,prize,since) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET goal=excluded.goal, prize=excluded.prize, since=excluded.since", goal, prize, b.restart || !old.goal ? Date.now() : old.since);
    }
  } else if (route === "POST /api/admin/ai") {
    const info = String(b.info || "").trim();
    if (info.length > 1500) throw new Bad("Ma'lumot 1500 belgidan oshmasin.");
    await run(env, "INSERT INTO ai(id,off,info) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET off=excluded.off, info=excluded.info", b.on ? 0 : 1, info);
  } else if (route === "POST /api/admin/aitest") {
    if (!env.AI) throw new Bad("AI ulanmagan.");
    try { return { answer: (await askAI(env, text(b.q, 500), url.origin)).answer }; }
    catch (e) { if (e instanceof Bad) throw e; console.error(e); throw new Bad("AI javob bermadi: " + String(e.message).slice(0, 200)); }
  } else if (route === "POST /api/admin/translate") {
    if (!env.AI) throw new Bad("AI ulanmagan.");
    try { return await toRussian(env, text(b.name, 80), String(b.descr || "").trim().slice(0, 500)); }
    catch (e) { console.error(e); throw new Bad("Tarjima bo'lmadi: " + String(e.message).slice(0, 200)); }
  } else if (route === "POST /api/admin/image") {
    const r = await makeImage(env, text(b.prompt, 500));
    if (r.error) throw new Bad(r.error);
    return r;
  } else if (route === "POST /api/admin/fill") {
    // Faqat rasmi yo'q mahsulotga yoziladi: egasi qo'ygan rasm ustidan yozilmaydi.
    const img = String(b.img || "");
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/.test(img)) throw new Bad("Rasm juda katta yoki noto'g'ri.");
    await run(env, "UPDATE products SET img=? WHERE id=? AND COALESCE(img,'')=''", img, Number(b.id) || 0);
  } else if (route === "POST /api/admin/stock") {
    const back = (await all(env, "SELECT soldout FROM products WHERE id=?", Number(b.id) || 0))[0]?.soldout && !b.soldout;
    await run(env, "UPDATE products SET soldout=? WHERE id=?", b.soldout ? 1 : 0, Number(b.id) || 0);
    if (back) ctx.waitUntil(alertWatchers(env, Number(b.id), "stock").catch(e => console.error(e)));
  } else if (route === "POST /api/admin/deal") {
    if (b.id) await run(env, "INSERT INTO deal(id,pid,day) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET pid=excluded.pid, day=excluded.day", Number(b.id), today());
    else await run(env, "DELETE FROM deal");
  } else if (route === "POST /api/admin/review") {
    if (b.remove) await run(env, "DELETE FROM reviews WHERE id=?", Number(b.id) || 0);
    else await run(env, "UPDATE reviews SET ok=1 WHERE id=?", Number(b.id) || 0);
  } else if (route === "POST /api/admin/export") {
    const r = await sendOrders(env);
    if (r.error) throw new Bad(r.error);
  } else if (route === "POST /api/admin/banner") {
    // Rasm yuborilmasa, avvalgisi qoladi va faqat havola yangilanadi.
    const img = typeof b.img === "string" ? b.img : "", to = link(b.url);
    if (b.remove) await run(env, "DELETE FROM banner");
    else if (img) {
      if (img.length > 1.45e6 || !/^data:image\/(jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(img)) throw new Bad("Banner juda katta yoki noto'g'ri. GIF 1 MB dan oshmasin.");
      await run(env, "INSERT INTO banner(id,img,url) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET img=excluded.img, url=excluded.url", img, to);
    } else await run(env, "UPDATE banner SET url=? WHERE id=1", to);
  } else if (route === "POST /api/admin/channel") {
    const chan = String(b.channel || "").trim().replace(/^(https?:\/\/)?t\.me\//, "@"), must = b.must ? 1 : 0;
    if (must && !chan && !env.TELEGRAM_CHANNEL) throw new Bad("Majburiy obuna uchun kanal manzilini yozing.");
    if (chan) {
      if (!/^@[A-Za-z0-9_]{5,32}$/.test(chan)) throw new Bad("Kanal manzilini @kanal_nomi ko'rinishida yozing.");
      if (env.TELEGRAM_BOT_TOKEN && !await tg(env, "getChatAdministrators", { chat_id: chan })) throw new Bad("Kanal topilmadi yoki bot unda administrator emas. Avval botni kanalga admin qilib qo'shing.");
    }
    await run(env, "INSERT INTO chan(id,name,must) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, must=excluded.must", chan, must);
    await run(env, "UPDATE chan SET auto=? WHERE id=1", b.auto ? 1 : 0);
  } else if (route === "POST /api/admin/adpay") {
    const extra = ["cprice", "iprice", "yprice"].map(k => b[k] ? Number(b[k]) : null);
    if (extra.some(v => v !== null && (!Number.isSafeInteger(v) || v < 1 || v > 1e9))) throw new Bad("Reklama narxini tekshiring.");
    const card = String(b.card || "").replace(/\s/g, ""), holder = String(b.holder || "").trim(), price = Number(b.price);
    if (!card) await run(env, "DELETE FROM adpay");
    else {
      if (!/^\d{16}$/.test(card)) throw new Bad("Karta raqami 16 ta raqam bo'lishi kerak.");
      if (!holder || holder.length > 60) throw new Bad("Karta egasining ismini yozing.");
      if (!Number.isSafeInteger(price) || price < 1 || price > 1e9) throw new Bad("Reklama narxini yozing.");
      await run(env, "INSERT INTO adpay(id,card,holder,price,cprice,iprice,yprice) VALUES(1,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET card=excluded.card, holder=excluded.holder, price=excluded.price, cprice=excluded.cprice, iprice=excluded.iprice, yprice=excluded.yprice", card, holder, price, ...extra);
    }
  } else if (route === "POST /api/admin/social") {
    const phone = typeof b.phone === "string" ? b.phone.trim() : "";
    if (phone && !/^\+?[\d ()-]{7,25}(, ?\+?[\d ()-]{7,25})?$/.test(phone)) throw new Bad("Telefon raqamini tekshiring.");
    const values = [...SOCIAL.map(k => [k, link(b[k])]), ["phone", phone]];
    for (const [k, v] of values) await run(env, "INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, v);
  } else if (route === "POST /api/admin/product") {
    const descr = typeof b.descr === "string" ? b.descr.trim() : "";
    if (descr.length > 500) throw new Bad("Tavsif 500 belgidan oshmasin.");
    const f = [...product(b, true), link(b.url), descr], video = link(b.video);
    // Eski narx kiritilsa, chegirma ko'rsatiladi.
    const was = b.oldprice ? Number(b.oldprice) : null;
    if (was !== null && (!Number.isSafeInteger(was) || was <= f[1] || was > 1e10)) throw new Bad("Eski narx yangi narxdan katta bo'lishi kerak.");
    const more = Array.isArray(b.more) ? b.more : [];
    if (more.length > 4 || more.some(v => typeof v !== "string" || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/.test(v))) throw new Bad("Qo'shimcha rasm 4 tadan oshmasin.");
    const nameRu = String(b.name_ru || "").trim(), descrRu = String(b.descr_ru || "").trim();
    if (nameRu.length > 80 || descrRu.length > 500) throw new Bad("Ruscha nom 80, tavsif 500 belgidan oshmasin.");
    b.fresh = false;
    const prev = b.id ? (await all(env, "SELECT approved,price FROM products WHERE id=?", Number(b.id)))[0] : undefined, old = prev?.approved;
    if (b.id) {
      await run(env, "UPDATE products SET name=?,price=?,cat=?,seller=?,img=?,url=?,descr=?,oldprice=? WHERE id=?", ...f, was, Number(b.id));
      // Kutayotgan so'rov tanlangan joyga chiqariladi.
      if (old === 0 && (await publishAd(env, Number(b.id), url.origin))?.failed) throw new Bad("Kanalga chiqmadi. Bot kanalda admin ekanini tekshiring.");
    }
    else b.id = (await run(env, "INSERT INTO products(id,name,price,cat,seller,img,url,descr,oldprice,approved) VALUES(" + NEXT_ID + ",?,?,?,?,?,?,?,?,1)", ...f, was)).meta.last_row_id, b.fresh = true;
    await run(env, "UPDATE products SET name_ru=?, descr_ru=?, video=? WHERE id=?", nameRu, descrRu, video, Number(b.id));
    if (old === 1 && f[1] < prev.price) ctx.waitUntil(alertWatchers(env, Number(b.id), "price").catch(e => console.error(e)));
    // Yangi rasmlar tanlansa, eskilarining o'rniga yoziladi.
    if (more.length || b.clearPics) await run(env, "DELETE FROM pics WHERE pid=?", Number(b.id));
    for (const img of more) await run(env, "INSERT INTO pics(pid,img) VALUES(?,?)", Number(b.id), img);
    if (b.fresh && (await all(env, "SELECT auto FROM chan WHERE id=1"))[0]?.auto !== 0) ctx.waitUntil(postChannel(env, { name: f[0], price: f[1], img: f[4], descr: f[6], oldprice: was }, url.origin + (f[5] ? "/api/go/" + b.id : "/?p=" + b.id)));
    return { ok: true, id: Number(b.id) };
  } else if (route === "POST /api/admin/delete") {
    await run(env, "DELETE FROM pics WHERE pid=?", Number(b.id) || 0);
    for (const table of ["watch", "alerts", "deal"]) await run(env, "DELETE FROM " + table + " WHERE pid=?", Number(b.id) || 0);
    await run(env, "DELETE FROM reviews WHERE pid=?", Number(b.id) || 0);
    await run(env, "INSERT OR IGNORE INTO seeds(k) VALUES(?)", "del-" + (Number(b.id) || 0));
    await run(env, "DELETE FROM stats WHERE k=?", "p:" + (Number(b.id) || 0));
    await run(env, "DELETE FROM products WHERE id=?", Number(b.id) || 0);
  } else if (route === "POST /api/admin/status") {
    if (![0, 1, 2, 3].includes(b.status)) throw new Bad("Holat noto'g'ri.");
    await setStatus(env, Number(b.id) || 0, b.status);
  } else throw new Bad("Topilmadi.", 404);
  return { ok: true };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(duePosts(env).catch(e => console.error(e)));
    ctx.waitUntil(dailyReport(env).catch(e => console.error(e)));
    ctx.waitUntil(sendAlerts(env).catch(e => console.error(e)));
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const item = url.pathname.match(/^\/p\/(\d{1,12})\/?$/), map = url.pathname === "/sitemap.xml";
    if (!url.pathname.startsWith("/api/") && !item && !map) return env.ASSETS.fetch(req);
    const reply = (status, data) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
    try {
      if (!ready) {
        await env.DB.batch(SCHEMA.map(sql => env.DB.prepare(sql)));
        // Eski bazaga yangi ustun qo'shiladi; bor bo'lsa xato e'tiborsiz qoldiriladi.
        await env.DB.prepare("ALTER TABLE orders ADD COLUMN tg INTEGER").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN descr TEXT DEFAULT ''").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN chek TEXT DEFAULT ''").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN place TEXT DEFAULT 'site'").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE adpay ADD COLUMN cprice INTEGER").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE adpay ADD COLUMN iprice INTEGER").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE adpay ADD COLUMN yprice INTEGER").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE chan ADD COLUMN must INTEGER DEFAULT 0").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE users ADD COLUMN ok INTEGER").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE chan ADD COLUMN auto INTEGER DEFAULT 1").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN oldprice INTEGER").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN soldout INTEGER DEFAULT 0").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN video TEXT DEFAULT ''").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE users ADD COLUMN ref INTEGER").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE users ADD COLUMN lang TEXT").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN name_ru TEXT DEFAULT ''").run().catch(() => {});
        await env.DB.prepare("ALTER TABLE products ADD COLUMN descr_ru TEXT DEFAULT ''").run().catch(() => {});
        // Har biri faqat bir marta qo'shiladi: admin o'chirsa, qaytib chiqmaydi.
        for (const [k, p] of Object.entries(SEED)) await env.DB.batch([
          env.DB.prepare("INSERT INTO products(name,price,cat,seller,img,url,descr,approved) SELECT ?,?,?,?,?,?,?,1 WHERE NOT EXISTS(SELECT 1 FROM seeds WHERE k=?) AND NOT EXISTS(SELECT 1 FROM products WHERE url=?)").bind(...p, k, p[5]),
          env.DB.prepare("INSERT OR IGNORE INTO seeds(k) VALUES(?)").bind(k),
        ]);
        await env.DB.batch([
          env.DB.prepare("INSERT INTO banner(id,img,url) SELECT 1,?,'' WHERE NOT EXISTS(SELECT 1 FROM seeds WHERE k='banner-2') ON CONFLICT(id) DO UPDATE SET img=excluded.img").bind(BANNER),
          env.DB.prepare("INSERT OR IGNORE INTO seeds(k) VALUES('banner-2')"),
          // Telefon raqamlari "Aloqa" bo'limiga ham qo'yiladi (kiritilmagan bo'lsa).
          env.DB.prepare("INSERT INTO settings(k,v) SELECT 'phone',? WHERE NOT EXISTS(SELECT 1 FROM seeds WHERE k='phone-1') ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE settings.v=''").bind("+998 33 570 06 96, +998 94 444 06 96"),
          env.DB.prepare("INSERT OR IGNORE INTO seeds(k) VALUES('phone-1')"),
          // AI yordamchi uchun boshlang'ich ma'lumot (egasi yozmagan bo'lsa).
          env.DB.prepare("INSERT INTO ai(id,off,info) SELECT 1,0,? WHERE NOT EXISTS(SELECT 1 FROM seeds WHERE k='ai-1') ON CONFLICT(id) DO UPDATE SET info=excluded.info WHERE COALESCE(ai.info,'')=''").bind("UNIVERSAL.UZ har xil turdagi mahsulotlar marketpleysi. Yetkazib berish mavjud; narxi va muddati mahsulot tavsifida ko'rsatilgan bo'lsa shuni ayt, bo'lmasa operatordan aniqlashni maslahat ber. To'lov tartibi va kafolat bo'yicha ham operatorga yo'naltir. Buyurtma berish uchun mijoz mahsulot tugmasini bosadi yoki do'konni ochadi."),
          env.DB.prepare("INSERT OR IGNORE INTO seeds(k) VALUES('ai-1')"),
        ]);
        // Boshlang'ich mahsulotning ruscha matni (bir marta; egasi yozgan bo'lsa tegilmaydi).
        await env.DB.batch([
          env.DB.prepare("UPDATE products SET name_ru=?, descr_ru=? WHERE url=? AND COALESCE(name_ru,'')='' AND NOT EXISTS(SELECT 1 FROM seeds WHERE k='ru-1')").bind("Вафельница", "Вкусные вафли теперь у вас дома! 🧇\n✅ Легко чистится\n✅ Антипригарное покрытие\n✅ Быстро нагревается\nДиаметр 10 см, компактная. Доставка: 30 000 сум.", "https://100k.uz/oqim/810320"),
          env.DB.prepare("INSERT OR IGNORE INTO seeds(k) VALUES('ru-1')"),
        ]);
        await env.DB.prepare("UPDATE products SET name_ru=?, descr_ru=? WHERE url=? AND COALESCE(name_ru,'')=''").bind("Корректор осанки", "Корректор из ABS-пластика и текстиля для поддержки шеи, плеч и осанки.\nДоставка: 30 000 сум (1–3 дня).", "https://100k.uz/oqim/795771").run();
        ready = true;
      }
      const out = item ? await productPage(env, url, Number(item[1])) : map ? await sitemap(env, url) : await api(req, env, ctx, url, req.headers.get("cf-connecting-ip") || "local");
      return out instanceof Response ? out : reply(200, out);
    } catch (e) {
      const known = e instanceof Bad || e instanceof PostError;
      if (!known) console.error(e);
      return reply(e instanceof Bad ? e.code : known ? 400 : 500, { error: known ? e.message : "Serverda xatolik." });
    }
  },
};
