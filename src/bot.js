// Telegram bot: katalog, do'kon oynasi, mijoz buyurtmalari va egasi uchun boshqaruv.
export const STAT = ["Yangi", "Yuborildi", "Yakunlandi", "Bekor qilindi"];
import { reward, payInfo, hasWallet, wallet, askCard, confirmCard, createRequest, settle } from "./pay.js";
import { adsOn, adMessage, adButton, dropDraft } from "./ads.js";
const som = (n, l) => Number(n).toLocaleString("ru-RU") + (l === "ru" ? " сум" : " so'm");
// Chegirma bo'lsa, narx yoniga eski narx va foiz qo'shiladi.
const off = p => p.oldprice > p.price ? Math.max(1, Math.round((1 - p.price / p.oldprice) * 100)) : 0;
const cost = (p, l) => som(p.price, l) + (off(p) ? (l === "ru" ? " (старая цена: " : " (eski narx: ") + som(p.oldprice, l) + ", -" + off(p) + "%)" : "");
// Ikki til: o'zbek va rus. Egasiga keladigan xabarlar o'zbekcha qoladi.
const pick = l => (uz, ru) => l === "ru" ? ru : uz;
const STAT_RU = ["Новый", "Отправлен", "Завершён", "Отменён"];
const CAT_RU = { "Elektronika": "Электроника", "Kiyim": "Одежда", "Uy-ro'zg'or": "Дом и быт", "Oziq-ovqat": "Продукты", "Go'zallik": "Красота", "Salomatlik": "Здоровье", "Bolalar uchun": "Для детей", "Parranda va uy hayvonlari": "Птицы и домашние животные", "Qurilish": "Стройка", "Avto": "Авто", "Sport": "Спорт", "Kitoblar": "Книги", "Boshqa": "Другое" };
const catName = (c, l) => l === "ru" ? CAT_RU[c] || c : c;
// Ruscha matn kiritilgan bo'lsa, rus tilida o'sha ko'rsatiladi.
const local = (p, l) => l === "ru" ? { ...p, name: p.name_ru || p.name, descr: p.descr_ru || p.descr } : p;
// Tanlanmagan bo'lsa, Telegram tilidan aniqlanadi.
async function langOf(env, id, from) {
  const saved = (await all(env, "SELECT lang FROM users WHERE id=?", id))[0]?.lang;
  return saved || (from?.language_code === "ru" ? "ru" : "uz");
}
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const enc = new TextEncoder();
export const webhookSecret = async env => hex(await crypto.subtle.digest("SHA-256", enc.encode("webhook:" + env.TELEGRAM_BOT_TOKEN)));
const isOwner = (env, id) => !!env.TELEGRAM_CHAT_ID && String(id) === String(env.TELEGRAM_CHAT_ID).trim();

export async function tg(env, method, data) {
  if (!env.TELEGRAM_BOT_TOKEN) return false;
  const form = data instanceof FormData;
  try {
    const r = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/" + method, {
      method: "POST", headers: form ? undefined : { "content-type": "application/json" }, body: form ? data : JSON.stringify(data),
    });
    if (!r.ok) console.error("Telegram", method, r.status);
    return r.ok;
  } catch { console.error("Telegram ulanmadi"); return false; }
}
export function photo(env, chat, img, caption, markup) {
  const form = new FormData();
  form.set("chat_id", chat); form.set("caption", caption);
  if (markup) form.set("reply_markup", JSON.stringify(markup));
  form.set("photo", new Blob([Uint8Array.from(atob(img.split(",")[1]), c => c.charCodeAt(0))], { type: "image/jpeg" }), "p.jpg");
  return tg(env, "sendPhoto", form);
}
const say = (env, chat, text, rows) => tg(env, "sendMessage", { chat_id: chat, text, ...(rows && { reply_markup: { inline_keyboard: rows } }) });

export const orderText = (o, l) => [(l === "ru" ? "Заказ №" : "Buyurtma №") + o.id + " · " + (l === "ru" ? STAT_RU : STAT)[o.status || 0], o.name + ", " + o.phone, o.addr,
  ...JSON.parse(o.items).map(i => i.name + " × " + i.k), (l === "ru" ? "Итого: " : "Jami: ") + som(o.total, l)].join("\n").slice(0, 4000);
export const orderButtons = id => [[1, "🚚 Yuborildi"], [2, "✅ Yakunlandi"], [3, "❌ Bekor"]].map(([s, t]) => ({ text: t, callback_data: "s:" + id + ":" + s }));

// Yangi reklama taklifi egasiga chek va "Tasdiqlash / Rad etish" tugmalari bilan boradi.
export async function adOffer(env, p) {
  const chat = env.TELEGRAM_CHAT_ID;
  if (!chat) return;
  const info = ["📢 Yangi reklama taklifi №" + p.id, "", "Mahsulot: " + p.name, "Narxi: " + som(p.price), "Turkum: " + p.cat, "Sotuvchi: " + p.seller, "Qayerga: " + names(places(p.place)),
    p.fee ? "Reklama to'lovi: " + som(p.fee) : null, p.chek ? "\n⚠️ Tasdiqlashdan oldin kartangizga pul tushganini tekshiring." : null].filter(x => x !== null).join("\n");
  const markup = { inline_keyboard: [[{ text: "✅ Tasdiqlash", callback_data: "ap:" + p.id }, { text: "❌ Rad etish", callback_data: "rj:" + p.id }]] };
  if (p.img) await photo(env, chat, p.img, "Taklif №" + p.id + ": mahsulot rasmi");
  if (p.chek) await photo(env, chat, p.chek, info, markup);
  else await tg(env, "sendMessage", { chat_id: chat, text: info, reply_markup: markup });
}
// Obunachilarga xabar. Bepul tarifda bitta so'rovda tashqi chaqiruvlar soni cheklangan,
// shuning uchun panel 20 tadan bo'lib yuboradi: after = oxirgi ishlangan foydalanuvchi ID si.
export async function broadcast(env, site, { text, img, fileId, after, test, button }) {
  if (!env.TELEGRAM_BOT_TOKEN) return { error: "TELEGRAM_BOT_TOKEN sozlanmagan." };
  const owner = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (test && !owner) return { error: "TELEGRAM_CHAT_ID sozlanmagan." };
  const list = test ? [{ id: owner }] : await all(env, "SELECT id,lang FROM users WHERE id>? ORDER BY id LIMIT 20", after);
  const out = { sent: 0, failed: 0, after, fileId, wait: 0, done: test || list.length < 20 };
  for (const u of list) {
    const markup = { inline_keyboard: [...(button ? [[button]] : []), [shopButton(site, u.lang)]] };
    let method = "sendMessage", payload = { chat_id: u.id, text, reply_markup: markup }, headers = { "content-type": "application/json" };
    if (out.fileId) { method = "sendPhoto"; payload = { chat_id: u.id, photo: out.fileId, caption: text, reply_markup: markup }; }
    let request = JSON.stringify(payload);
    if (img && !out.fileId) {
      method = "sendPhoto"; headers = undefined; request = new FormData();
      request.set("chat_id", u.id); request.set("caption", text); request.set("reply_markup", JSON.stringify(markup));
      request.set("photo", new Blob([Uint8Array.from(atob(img.split(",")[1]), c => c.charCodeAt(0))], { type: "image/jpeg" }), "p.jpg");
    }
    let r;
    try { r = await (await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/" + method, { method: "POST", headers, body: request })).json(); }
    catch { r = { ok: false }; }
    // Telegram "sekinroq" desa, shu foydalanuvchidan keyinroq davom etiladi.
    if (r.error_code === 429) { out.wait = r.parameters?.retry_after || 5; out.done = false; break; }
    if (r.ok) { out.sent++; if (img) out.fileId ||= r.result?.photo?.at(-1)?.file_id || ""; }
    else { out.failed++; if (test) return { error: "Telegram yubormadi: " + (r.description || "ulanmadi") }; }
    if (!test) out.after = u.id;
  }
  return out;
}
// Buyurtmalar Excel ochadigan CSV fayl bo'lib egasining Telegram'iga boradi.
export async function sendOrders(env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return { error: "TELEGRAM_BOT_TOKEN yoki TELEGRAM_CHAT_ID sozlanmagan." };
  const list = await all(env, "SELECT * FROM orders ORDER BY id DESC LIMIT 5000");
  if (!list.length) return { error: "Hozircha buyurtma yo'q." };
  // =, +, -, @ bilan boshlangan matnni Excel formula deb o'qimasligi uchun oldiga tab qo'yiladi.
  const cell = v => '"' + String(v ?? "").replace(/^(?=[=+\-@\t\r])/, "\t").replace(/"/g, '""') + '"';
  const rows = [["№", "Sana", "Ism", "Telefon", "Manzil", "Mahsulotlar", "Jami (so'm)", "Holati"], ...list.map(o => [o.id,
    new Date(o.created + 5 * 3600e3).toISOString().slice(0, 16).replace("T", " "), o.name, o.phone, o.addr,
    JSON.parse(o.items).map(i => i.name + " x " + i.k).join(", "), o.total, STAT[o.status || 0]])];
  const form = new FormData();
  form.set("chat_id", String(env.TELEGRAM_CHAT_ID).trim()); form.set("caption", "📊 Buyurtmalar: " + list.length + " ta");
  form.set("document", new Blob(["\ufeff" + rows.map(r => r.map(cell).join(";")).join("\r\n")], { type: "text/csv" }), "buyurtmalar-" + day() + ".csv");
  return await tg(env, "sendDocument", form) ? { ok: true } : { error: "Telegram yubormadi. TELEGRAM_CHAT_ID to'g'riligini tekshiring." };
}
// Kanal manzili: Cloudflare sozlamasi yoki boshqaruv panelidan.
export async function channelName(env) {
  return env.TELEGRAM_CHANNEL || (await all(env, "SELECT name FROM chan WHERE id=1"))[0]?.name || "";
}
export async function postChannel(env, p, link) {
  const chat = await channelName(env);
  if (!chat) return false;
  const text = [p.name, cost(p), p.descr || null, p.seller ? "👤 " + p.seller : null].filter(Boolean).join("\n");
  const markup = { inline_keyboard: [[{ text: "🛒 Buyurtma berish", url: link }]] };
  return p.img ? photo(env, chat, p.img, text, markup) : tg(env, "sendMessage", { chat_id: chat, text, reply_markup: markup });
}
export const PLACES = { site: "Sayt", channel: "Telegram kanal", instagram: "Instagram", youtube: "YouTube" };
export const places = v => (v === "both" ? "site,channel" : v || "site").split(",").filter(k => PLACES[k]);
const names = list => list.map(k => PLACES[k]).join(", ");
// Reklama so'rovini tasdiqlaydi. Sayt va kanalga o'zi chiqadi; Instagram/YouTube uchun egasiga tayyor matn yuboriladi.
// approved=2: saytda ko'rinmaydigan (faqat boshqa joylarga buyurtma qilingan) reklama.
export async function publishAd(env, id, site) {
  const p = (await all(env, "SELECT * FROM products WHERE id=? AND approved=0", id))[0];
  if (!p) return null;
  const want = places(p.place), link = p.url || site;
  const sent = want.includes("channel") && !!await postChannel(env, p, p.url ? site + "/api/go/" + id : site);
  if (want.includes("channel") && !sent && want.length === 1) return { p, failed: true };
  await run(env, "UPDATE products SET approved=? WHERE id=? AND approved=0", want.includes("site") ? 1 : 2, id);
  const manual = want.filter(k => k === "instagram" || k === "youtube");
  if (manual.length && env.TELEGRAM_CHAT_ID) {
    const text = ["📌 Qo'lda joylang: " + names(manual), "", p.name, som(p.price), p.descr || null, p.seller ? "👤 " + p.seller : null, "🛒 " + link].filter(x => x !== null).join("\n");
    await (p.img ? photo(env, env.TELEGRAM_CHAT_ID, p.img, text) : tg(env, "sendMessage", { chat_id: env.TELEGRAM_CHAT_ID, text }));
  }
  return { p, done: names(want.filter(k => k === "site" || (k === "channel" && sent))), missed: want.includes("channel") && !sent, manual: names(manual) };
}
async function decide(env, chat, id, ok, site) {
  const done = "Bu taklif allaqachon ko'rib chiqilgan.";
  if (!ok) {
    const p = (await all(env, "SELECT name FROM products WHERE id=? AND approved=0", id))[0];
    if (!p) return say(env, chat, done);
    await run(env, "DELETE FROM products WHERE id=? AND approved=0", id);
    return say(env, chat, "❌ Rad etildi: " + p.name + "\nPul olgan bo'lsangiz, sotuvchiga qaytarishni unutmang.");
  }
  const r = await publishAd(env, id, site);
  if (!r) return say(env, chat, done);
  if (r.failed) return say(env, chat, "Kanalga chiqmadi. Bot kanalda admin ekanini tekshirib, qayta bosing.");
  await say(env, chat, ["✅ Tasdiqlandi: " + r.p.name, r.done ? "Chiqdi: " + r.done : null, r.missed ? "⚠️ Kanalga chiqmadi." : null, r.manual ? "Qo'lda joylashingiz kerak: " + r.manual : null].filter(Boolean).join("\n"));
}

// Do'kon oynasidan kelgan foydalanuvchini Telegram imzosi bo'yicha tekshiradi.
export async function telegramUser(env, initData) {
  if (!env.TELEGRAM_BOT_TOKEN || typeof initData !== "string" || initData.length > 4000) return null;
  const p = new URLSearchParams(initData), hash = p.get("hash");
  p.delete("hash");
  const sign = async (key, msg) => crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(msg));
  const key = await sign(enc.encode("WebAppData"), env.TELEGRAM_BOT_TOKEN);
  const check = [...p].map(([k, v]) => k + "=" + v).sort().join("\n");
  if (hex(await sign(key, check)) !== hash || Date.now() / 1000 - Number(p.get("auth_date")) > 86400) return null;
  try { return JSON.parse(p.get("user")).id; } catch { return null; }
}

export async function setup(env, site) {
  const ok = await tg(env, "setWebhook", { url: site + "/api/telegram", secret_token: await webhookSecret(env), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
  if (!ok) return false;
  await tg(env, "setMyCommands", { commands: [{ command: "start", description: "Bosh menyu" }, { command: "katalog", description: "Katalog" }, { command: "buyurtmalar", description: "Buyurtmalarim" }, { command: "profil", description: "Profilim" }, { command: "qollanma", description: "Qo'llanma" }, { command: "til", description: "Til / Язык" }] });
  await tg(env, "setMyCommands", { language_code: "ru", commands: [{ command: "start", description: "Главное меню" }, { command: "katalog", description: "Каталог" }, { command: "buyurtmalar", description: "Мои заказы" }, { command: "profil", description: "Мой профиль" }, { command: "qollanma", description: "Инструкция" }, { command: "til", description: "Язык / Til" }] });
  const owner = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (owner) await tg(env, "setMyCommands", { scope: { type: "chat", chat_id: owner }, commands: [{ command: "start", description: "Bosh menyu" }, { command: "rasm", description: "AI bilan rasm yaratish" }, { command: "katalog", description: "Katalog" }, { command: "buyurtmalar", description: "Buyurtmalarim" }, { command: "profil", description: "Profilim" }, { command: "qollanma", description: "Qo'llanma" }, { command: "til", description: "Til / Язык" }] });
  await tg(env, "setChatMenuButton", { menu_button: { type: "web_app", text: "Do'kon", web_app: { url: site + "/" } } });
  return true;
}

// Qo'llanma: video va qisqa qadamlar. Video yuborilmasa, havolasi bilan matn boradi.
const GUIDE = "https://assets.vidiq.com/compositions/ff5839db-109c-457f-b711-34f79ec9c8c6/m2skzirplfzkcez6dq0xjbag.mp4";
async function guide(env, chat, site, l) {
  const text = (l === "ru"
    ? ["❓ Как сделать заказ?", "", "1. Выберите товар или найдите его по названию.", "2. Нажмите «Заказать» и подтвердите.", "3. Если у товара есть кнопка «В корзину»: откройте корзину, напишите имя, телефон и адрес.", "4. Хотите продать товар? Нажмите «Продать».", "", "Видео на узбекском языке."]
    : ["❓ Qanday buyurtma beriladi?", "", "1. Mahsulotni tanlang yoki qidiruvga nomini yozing.", "2. \"Buyurtma berish\" tugmasini bosib, tasdiqlang.", "3. \"Savatga\" tugmasi bor mahsulotlarda: Savatni oching, ism, telefon va manzilni yozib yuboring.", "4. Mahsulot sotmoqchi bo'lsangiz, \"E'lon berish\" tugmasini bosing."]).join("\n");
  const markup = { inline_keyboard: [[shopButton(site, l)], home(l)] };
  if (await tg(env, "sendVideo", { chat_id: chat, video: GUIDE, caption: text, reply_markup: markup })) return;
  await say(env, chat, text + "\n\n🎬 Video: " + GUIDE, markup.inline_keyboard);
}
const home = l => [{ text: l === "ru" ? "🏠 Главное меню" : "🏠 Bosh menyu", callback_data: "menu" }];
const back = (l, data) => [{ text: l === "ru" ? "⬅️ Назад" : "⬅️ Orqaga", callback_data: data }, ...home(l)];
const shareButton = (site, p, l) => ({ text: l === "ru" ? "↗️ Поделиться" : "↗️ Ulashish", url: "https://t.me/share/url?url=" + encodeURIComponent(site + "/p/" + p.id + (l === "ru" ? "?lang=ru" : "")) + "&text=" + encodeURIComponent(p.name + " — " + som(p.price, l)) });
const shopButton = (site, l) => ({ text: l === "ru" ? "🛍 Открыть магазин" : "🛍 Do'konni ochish", web_app: { url: site + "/" + (l === "ru" ? "?lang=ru" : "?lang=uz") } });
// Kun mahsuloti Toshkent vaqti bilan yarim tungacha turadi.
export async function dealOfDay(env) {
  const d = (await all(env, "SELECT d.pid AS id, p.name, p.name_ru, p.price FROM deal d JOIN products p ON p.id=d.pid WHERE d.day=? AND p.approved=1 AND COALESCE(p.soldout,0)=0", day()))[0];
  return d ? { ...d, until: Date.parse(day() + "T23:59:59+05:00") } : null;
}
async function menu(env, chat, site, l) {
  const t = pick(l), hot = await dealOfDay(env);
  const rows = [[shopButton(site, l)], ...(hot ? [[{ text: "🔥 " + t("Kun mahsuloti: ", "Товар дня: ") + local(hot, l).name + " · " + som(hot.price, l), callback_data: "p:" + hot.id }]] : []), [{ text: t("🗂 Katalog", "🗂 Каталог"), callback_data: "cats" }, { text: t("📦 Buyurtmalarim", "📦 Мои заказы"), callback_data: "my" }], [{ text: t("👤 Profil", "👤 Профиль"), callback_data: "me" }, { text: t("☎️ Aloqa", "☎️ Контакты"), callback_data: "contact" }]];
  rows.push([{ text: t("🎁 Do'stni taklif qilish", "🎁 Пригласить друга"), callback_data: "invite" }, ...(await hasWallet(env, chat) ? [{ text: t("💰 Balansim", "💰 Мой баланс"), callback_data: "wallet" }] : [])], [{ text: t("📲 Ilova", "📲 Приложение"), url: site + "/?install=1&lang=" + l }], [{ text: t("❓ Qo'llanma", "❓ Инструкция"), callback_data: "help" }, { text: t("🌐 Русский", "🌐 O'zbekcha"), callback_data: t("lang:ru", "lang:uz") }]);
  if (await adsOn(env)) rows.push([{ text: t("📣 Reklama berish (YouTube, Instagram, Telegram)", "📣 Заказать рекламу"), callback_data: "ad:new" }]);
  if (isOwner(env, chat)) rows.push([{ text: "🎨 Rasm yaratish", callback_data: "draw" }, { text: "⚙️ Boshqaruv", callback_data: "admin" }]);
  await say(env, chat, t("UNIVERSAL.UZ ga xush kelibsiz!\nKerakli bo'limni tanlang.", "Добро пожаловать в UNIVERSAL.UZ!\nВыберите нужный раздел.") + (await aiOn(env) ? t("\n\n🤖 Men bilan bemalol gaplashishingiz mumkin: shunchaki yozing yoki ovozli xabar yuboring.", "\n\n🤖 Со мной можно свободно общаться: просто напишите или отправьте голосовое сообщение.") : ""), rows);
}
async function categories(env, chat, l) {
  const t = pick(l);
  const list = await all(env, "SELECT cat, COUNT(*) AS n FROM products WHERE approved=1 GROUP BY cat ORDER BY cat");
  if (!list.length) return say(env, chat, t("Hozircha mahsulot yo'q.", "Пока товаров нет."), [home(l)]);
  await say(env, chat, t("Turkumni tanlang:", "Выберите категорию:"), list.map(c => [{ text: catName(c.cat, l) + " (" + c.n + ")", callback_data: "c:" + c.cat + ":0" }]).concat([home(l)]));
}
async function category(env, chat, cat, page, l) {
  const t = pick(l);
  const list = (await all(env, "SELECT id,name,name_ru,price,oldprice,soldout FROM products WHERE approved=1 AND cat=? ORDER BY COALESCE(soldout,0), id DESC LIMIT 9 OFFSET ?", cat, page * 8)).map(p => local(p, l));
  const rows = list.slice(0, 8).map(p => [{ text: (p.soldout ? "⛔ " : off(p) ? "🔥 -" + off(p) + "% " : "") + p.name + " · " + som(p.price, l), callback_data: "p:" + p.id }]);
  const nav = [];
  if (page) nav.push({ text: t("← Oldingi", "← Назад"), callback_data: "c:" + cat + ":" + (page - 1) });
  if (list.length > 8) nav.push({ text: t("Keyingi →", "Дальше →"), callback_data: "c:" + cat + ":" + (page + 1) });
  if (nav.length) rows.push(nav);
  rows.push([{ text: t("⬅️ Turkumlar", "⬅️ Категории"), callback_data: "cats" }, ...home(l)]);
  await say(env, chat, catName(cat, l), rows);
}
async function product(env, chat, id, site, l) {
  const t = pick(l);
  const row = (await all(env, "SELECT * FROM products WHERE id=? AND approved=1", id))[0], p = row && local(row, l);
  if (!p) return say(env, chat, t("Bu mahsulot endi mavjud emas.", "Этого товара больше нет."), [back(l, "cats")]);
  const text = ((await dealOfDay(env))?.id === p.id ? t("🔥 Kun mahsuloti", "🔥 Товар дня") + "\n\n" : "") + (p.soldout ? t("⛔ Vaqtincha yo'q", "⛔ Временно нет в наличии") + "\n\n" : "") + p.name + "\n" + cost(p, l) + (p.descr ? "\n\n" + p.descr + "\n" : "") + "\n" + p.seller;
  const markup = { inline_keyboard: [[p.url && !p.soldout ? { text: t("🛒 Buyurtma berish", "🛒 Заказать"), callback_data: "o:" + p.id } : shopButton(site, l)], ...(p.video ? [[{ text: t("🎬 Videoni ko'rish", "🎬 Смотреть видео"), url: p.video }]] : []), [await watchButton(env, chat, p.id, l)], [shareButton(site, p, l)], back(l, "c:" + p.cat + ":0")] };
  if (p.img) return photo(env, chat, p.img, text, markup);
  await say(env, chat, text, markup.inline_keyboard);
}
// Narx tushsa yoki tugagan mahsulot qaytsa, kuzatuvchiga xabar boradi.
const watching = async (env, chat, pid) => (await all(env, "SELECT 1 FROM watch WHERE pid=? AND tg=?", pid, chat)).length > 0;
async function watchButton(env, chat, pid, l) {
  const on = await watching(env, chat, pid), t = pick(l);
  return { text: on ? t("🔕 Kuzatishni bekor qilish", "🔕 Не следить") : t("🔔 Narx tushsa xabar ber", "🔔 Сообщить о снижении цены"), callback_data: (on ? "uw:" : "w:") + pid };
}
async function watch(env, chat, pid, on, l) {
  const t = pick(l);
  if (!(await all(env, "SELECT 1 FROM products WHERE id=? AND approved=1", pid)).length) return say(env, chat, t("Bu mahsulot endi mavjud emas.", "Этого товара больше нет."), [home(l)]);
  if (!on) await run(env, "DELETE FROM watch WHERE pid=? AND tg=?", pid, chat);
  else if (!await watching(env, chat, pid)) await run(env, "INSERT INTO watch(pid,tg) VALUES(?,?)", pid, chat);
  await say(env, chat, on ? t("🔔 Kelishdik! Narxi tushsa yoki tugab, qayta kelsa, xabar beraman.", "🔔 Договорились! Напишу, если цена снизится или товар снова появится.") : t("🔕 Kuzatish bekor qilindi.", "🔕 Больше не слежу."), [back(l, "p:" + pid)]);
}
// Navbatdagi xabarlar oz-ozdan yuboriladi (bir so'rovdagi chaqiruvlar cheklangan).
export async function sendAlerts(env, site) {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  for (const a of await all(env, "SELECT a.id,a.tg,a.pid,a.kind,p.name,p.name_ru,p.price,p.oldprice FROM alerts a LEFT JOIN products p ON p.id=a.pid AND p.approved=1 AND COALESCE(p.soldout,0)=0 ORDER BY a.id LIMIT 12")) {
    if (!(await run(env, "DELETE FROM alerts WHERE id=?", a.id)).meta.changes || !a.name) continue;
    const l = await langOf(env, a.tg), t = pick(l), p = local(a, l);
    await say(env, a.tg, (a.kind === "price" ? t("📉 Narx tushdi!", "📉 Цена снизилась!") : t("✅ Mahsulot yana sotuvda!", "✅ Товар снова в наличии!")) + "\n\n" + p.name + "\n" + cost(p, l), [[{ text: t("👀 Ko'rish", "👀 Открыть"), callback_data: "p:" + a.pid }], home(l)]);
  }
}
export async function alertWatchers(env, pid, kind) {
  await run(env, "DELETE FROM alerts WHERE pid=?", pid);
  await run(env, "INSERT INTO alerts(tg,pid,kind) SELECT tg,pid,? FROM watch WHERE pid=?", kind, pid);
  await sendAlerts(env);
}
// Havolaga o'tishdan oldin xaridor tasdiqlaydi yoki bekor qiladi.
async function confirmOrder(env, chat, id, site, l) {
  const t = pick(l);
  const row = (await all(env, "SELECT name,name_ru,price,url,soldout FROM products WHERE id=? AND approved=1", id))[0], p = row && local(row, l);
  if (!p?.url || p.soldout) return say(env, chat, t("Bu mahsulot hozir mavjud emas.", "Этого товара сейчас нет."), [back(l, "cats")]);
  await say(env, chat, t("Buyurtmani tasdiqlaysizmi?", "Подтверждаете заказ?") + "\n\n" + p.name + "\n" + som(p.price, l), [[{ text: t("✅ Tasdiqlash", "✅ Подтвердить"), url: site + "/api/go/" + id }], [{ text: t("❌ Bekor qilish", "❌ Отменить"), callback_data: "x" }], back(l, "p:" + id)]);
}
async function myOrders(env, chat, l) {
  const list = await all(env, "SELECT * FROM orders WHERE tg=? ORDER BY id DESC LIMIT 5", chat);
  await say(env, chat, list.length ? list.map(o => orderText(o, l)).join("\n\n") : pick(l)("Sizda hali buyurtma yo'q. Do'konni bot ichidan ochib buyurtma bering.", "У вас пока нет заказов. Откройте магазин из бота и сделайте заказ."), [home(l)]);
}
async function contact(env, chat, l) {
  const t = pick(l);
  const s = await all(env, "SELECT k,v FROM settings WHERE v<>''");
  const phone = s.find(x => x.k === "phone")?.v;
  await say(env, chat, s.length ? (phone ? "☎️ " + t("Telefon", "Телефон") + ": " + phone + "\n\n" : "") + t("Biz bilan aloqa:", "Свяжитесь с нами:") : t("Aloqa ma'lumotlari hali kiritilmagan.", "Контакты пока не указаны."), s.filter(x => x.k !== "phone").map(x => [{ text: x.k[0].toUpperCase() + x.k.slice(1), url: x.v }]).concat([home(l)]));
}
async function admin(env, chat, site) {
  const { stats: s } = await stats(env);
  const o = (await all(env, "SELECT SUM(status=0) AS new, COUNT(*) AS n, SUM(CASE WHEN status=2 THEN total ELSE 0 END) AS sum FROM orders"))[0];
  const p = (await all(env, "SELECT SUM(approved=1) AS n, SUM(approved=0) AS wait FROM products"))[0];
  await say(env, chat, ["⚙️ Boshqaruv", "Yangi buyurtmalar: " + (o.new || 0), "Jami buyurtmalar: " + o.n, "Yakunlangan savdo: " + som(o.sum || 0), "Mahsulotlar: " + (p.n || 0), "Majburiy obuna: " + ((await all(env, "SELECT must FROM chan WHERE id=1"))[0]?.must ? "yoqilgan (sizga qo'llanmaydi)" : "o'chirilgan"), "Bot foydalanuvchilari: " + s.users, "Saytga bugungi tashriflar: " + s.today, "7 kunlik tashriflar: " + s.week, "Tasdiq kutayotgan so'rovlar: " + (p.wait || 0)].join("\n"),
    [[{ text: "📋 Yangi buyurtmalar", callback_data: "new" }], [{ text: "📊 Bugungi hisobot", callback_data: "report" }], [{ text: "👥 Obunachilar", callback_data: "users" }], [{ text: "🧰 To'liq panel (mahsulot qo'shish)", web_app: { url: site + "/admin" } }], home("uz")]);
}

// Kun Toshkent vaqti (UTC+5) bo'yicha hisoblanadi.
const day = (ago = 0) => new Date(Date.now() + 5 * 3600e3 - ago * 86400e3).toISOString().slice(0, 10);
export async function bump(env, k) {
  await run(env, "INSERT INTO stats(day,k,n) VALUES(?,?,1) ON CONFLICT(day,k) DO UPDATE SET n=n+1", day(), k);
}
export async function stats(env) {
  const sum = async (k, from) => (await all(env, "SELECT COALESCE(SUM(n),0) AS n FROM stats WHERE k=? AND day>=?", k, from))[0].n;
  const o = (await all(env, "SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN status=2 THEN total ELSE 0 END),0) AS sum FROM orders"))[0];
  return {
    stats: {
      today: await sum("visit", day()), week: await sum("visit", day(6)), confirmToday: await sum("confirm", day()), confirmAll: await sum("confirm", ""),
      users: (await all(env, "SELECT COUNT(*) AS n FROM users"))[0].n, orders: o.n, sales: o.sum,
    },
    users: await all(env, "SELECT u.id,u.name,u.username,u.first,u.seen,(SELECT COUNT(*) FROM users f WHERE f.ref=u.id AND COALESCE(f.ok,1)=1) AS invited,(SELECT COUNT(*) FROM orders o WHERE o.tg=u.id) AS orders FROM users u ORDER BY u.seen DESC LIMIT 200"),
  };
}
// Bugungi natijalar (Toshkent vaqti) egasiga yuboriladi.
export async function report(env) {
  const owner = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (!owner) return false;
  const today = day(), from = Date.parse(today + "T00:00:00+05:00");
  const one = async (sql, ...a) => (await all(env, sql, ...a))[0];
  const count = async k => (await one("SELECT COALESCE(SUM(n),0) AS n FROM stats WHERE k=? AND day=?", k, today)).n;
  const users = (await one("SELECT COUNT(*) AS n FROM users")).n, fresh = (await one("SELECT COUNT(*) AS n FROM users WHERE first>=?", from)).n;
  const o = await one("SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS sum FROM orders WHERE created>=?", from);
  const top = await all(env, "SELECT p.name AS name, s.n AS n FROM stats s JOIN products p ON s.k='p:'||p.id WHERE s.day=? ORDER BY s.n DESC LIMIT 5", today);
  return say(env, owner, ["🌅 Kunlik hisobot · " + today.split("-").reverse().join("."), "",
    "👥 Yangi obunachilar: " + fresh + " (jami " + users + ")", "👀 Saytga tashriflar: " + await count("visit"),
    "🛒 Buyurtma havolasiga o'tishlar: " + await count("confirm"), "📦 Saytdagi buyurtmalar: " + o.n + (o.n ? " (" + som(o.sum) + ")" : ""),
    ...(top.length ? ["", "🔥 Eng ko'p bosilganlar:", ...top.map((p, i) => (i + 1) + ". " + p.name + " — " + p.n)] : [])].join("\n"), [back("uz", "admin")]);
}
// Cron har daqiqada chaqiradi; hisobot soat 21:00 dan keyin kuniga bir marta ketadi.
export async function dailyReport(env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID || new Date(Date.now() + 5 * 3600e3).getUTCHours() < 21) return;
  const k = "report-" + day();
  if (!(await run(env, "INSERT OR IGNORE INTO seeds(k) VALUES(?)", k)).meta.changes) return;
  if (!await report(env)) await run(env, "DELETE FROM seeds WHERE k=?", k);
}
// Taklif tanlovi: sovrin, maqsad va boshlanish vaqti.
export const contestInfo = async env => (await all(env, "SELECT goal,prize,since FROM contest WHERE id=1"))[0] || {};
const invited = async (env, id, since) => (await all(env, "SELECT COUNT(*) AS n FROM users WHERE ref=? AND COALESCE(ok,1)=1 AND first>=?", id, since || 0))[0].n;
export async function leaders(env, max = 10) {
  const c = await contestInfo(env);
  return all(env, "SELECT u.name AS name, u.username AS username, COUNT(*) AS n FROM users f JOIN users u ON u.id=f.ref WHERE COALESCE(f.ok,1)=1 AND f.first>=? GROUP BY u.id ORDER BY n DESC LIMIT ?", c.since || 0, max);
}
// Taklif qilingan do'st botga kirib, majburiy obunadan o'tgach bir marta hisoblanadi.
async function credit(env, from) {
  if (!(await run(env, "UPDATE users SET ok=1 WHERE id=? AND ok=0", from.id)).meta.changes) return;
  const ref = (await all(env, "SELECT ref FROM users WHERE id=?", from.id))[0]?.ref;
  if (!ref) return;
  const c = await contestInfo(env), n = await invited(env, ref, c.since), l = await langOf(env, ref), t = pick(l);
  const paid = await reward(env, from.id, ref);
  await say(env, ref, t("🎉 Havolangiz orqali yangi do'st qo'shildi! Jami: " + n + (c.goal ? " / " + c.goal : ""), "🎉 По вашей ссылке пришёл новый друг! Всего: " + n + (c.goal ? " / " + c.goal : "")) + (paid ? t("\n💰 Balansga +" + som(paid), "\n💰 На баланс +" + som(paid, l)) : ""), paid ? [[{ text: t("💰 Balansim", "💰 Мой баланс"), callback_data: "wallet" }]] : undefined);
  if (!c.goal || n < c.goal || !(await run(env, "INSERT OR IGNORE INTO seeds(k) VALUES(?)", "win-" + c.since + "-" + ref)).meta.changes) return;
  await say(env, ref, t("🏆 Tabriklaymiz! Siz " + c.goal + " ta do'st taklif qildingiz. Sovrin: " + c.prize + "\nTez orada siz bilan bog'lanamiz.", "🏆 Поздравляем! Вы пригласили " + c.goal + " друзей. Приз: " + c.prize + "\nМы скоро свяжемся с вами."));
  const w = (await all(env, "SELECT name,username FROM users WHERE id=?", ref))[0];
  const owner = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (owner) await say(env, owner, "🏆 G'olib: " + w?.name + (w?.username ? " (@" + w.username + ")" : "") + "\nID: " + ref + "\nTaklif qilgani: " + n + " ta\nSovrin: " + c.prize + "\n\nSovrin berishdan oldin akkauntlar haqiqiyligini tekshiring.");
}
// Har bir foydalanuvchining shaxsiy taklif havolasi.
async function invite(env, chat, site, l) {
  const t = pick(l);
  let bot = "";
  try { bot = (await (await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/getMe", { method: "POST" })).json()).result?.username || ""; } catch {}
  if (!bot) return say(env, chat, t("Havolani hozir olib bo'lmadi. Birozdan keyin urinib ko'ring.", "Не удалось получить ссылку. Попробуйте чуть позже."), [home(l)]);
  const link = "https://t.me/" + bot + "?start=ref_" + chat;
  const c = await contestInfo(env), n = await invited(env, chat, c.since);
  let extra = "";
  if (c.goal) {
    const top = await leaders(env, 5);
    extra = t("\n\n🏆 Tanlov: " + c.prize + "\nMaqsad: " + c.goal + " ta do'st. " + (n >= c.goal ? "Siz maqsadga yetdingiz! 🎉" : "Yana " + (c.goal - n) + " ta qoldi."), "\n\n🏆 Конкурс: " + c.prize + "\nЦель: " + c.goal + " друзей. " + (n >= c.goal ? "Вы достигли цели! 🎉" : "Осталось: " + (c.goal - n)))
      + (top.length ? t("\n\nEng faollar:\n", "\n\nЛидеры:\n") + top.map((u, i) => (i + 1) + ". " + u.name.split(" ")[0] + " — " + u.n).join("\n") : "");
  }
  const { rate, min } = await payInfo(env);
  if (rate) extra = t("\n\n💰 Har bir yangi do'st uchun " + som(rate) + ". " + som(min) + " dan boshlab kartaga yechib olasiz.", "\n\n💰 За каждого нового друга " + som(rate, l) + ". Вывод на карту от " + som(min, l) + ".") + extra;
  await say(env, chat, t("🎁 Do'stlaringizni taklif qiling!\n\nSizning havolangiz:\n", "🎁 Приглашайте друзей!\n\nВаша ссылка:\n") + link + t("\n\nSiz orqali qo'shilganlar: " + n + " ta", "\n\nПрисоединились по вашей ссылке: " + n) + extra,
    [[{ text: t("↗️ Do'stlarga yuborish", "↗️ Отправить друзьям"), url: "https://t.me/share/url?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(t("UNIVERSAL.UZ do'koniga taklif qilaman!", "Приглашаю в магазин UNIVERSAL.UZ!")) }], ...(await hasWallet(env, chat) ? [[{ text: t("💰 Balansim", "💰 Мой баланс"), callback_data: "wallet" }]] : []), home(l)]);
}
async function profile(env, chat, from, l) {
  const t = pick(l);
  const o = (await all(env, "SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN status=2 THEN total ELSE 0 END),0) AS sum FROM orders WHERE tg=?", chat))[0];
  await say(env, chat, [t("👤 Profilingiz", "👤 Ваш профиль"), t("Ism: ", "Имя: ") + fullName(from), from.username ? "Username: @" + from.username : null, "ID: " + from.id, t("Buyurtmalar: ", "Заказы: ") + o.n, t("Yakunlangan xaridlar: ", "Завершённые покупки: ") + som(o.sum, l)].filter(Boolean).join("\n"), [[{ text: t("📦 Buyurtmalarim", "📦 Мои заказы"), callback_data: "my" }], home(l)]);
}
const fullName = f => [f.first_name, f.last_name].filter(Boolean).join(" ").slice(0, 100);

// Obunachilar ro'yxati faqat egasiga ko'rsatiladi.
async function subscribers(env, chat) {
  const n = (await all(env, "SELECT COUNT(*) AS n FROM users"))[0].n;
  const list = await all(env, "SELECT id,name,username FROM users ORDER BY seen DESC LIMIT 30");
  const rows = list.map((u, i) => (i + 1) + ". " + (u.name || "Ismsiz") + (u.username ? " @" + u.username : " (ID " + u.id + ")"));
  await say(env, chat, ["👥 Bot obunachilari: " + n, ...rows, n > rows.length ? "… to'liq ro'yxat boshqaruv panelida" : null].filter(Boolean).join("\n"), [back("uz", "admin")]);
}

// Majburiy obuna. Telegram javob bermasa yoki bot kanalda admin bo'lmasa, foydalanuvchi to'silmaydi.
async function needsSub(env, user) {
  if (!(await all(env, "SELECT must FROM chan WHERE id=1"))[0]?.must) return "";
  const chat = await channelName(env);
  if (!chat) return "";
  try {
    const r = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/getChatMember", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, user_id: user }) });
    const m = (await r.json()).result;
    return m && (m.status === "left" || m.status === "kicked" || (m.status === "restricted" && !m.is_member)) ? chat : "";
  } catch { return ""; }
}

// AI yordamchi (Cloudflare Workers AI). Faqat javob beradi: buyurtmani mijoz tugma orqali o'zi beradi.
const AI_MODEL = "@cf/google/gemma-4-26b-a4b-it";
// Mahsulot nomi va tavsifini rus tiliga o'giradi (egasi saqlashdan oldin tekshiradi).
export async function toRussian(env, name, descr) {
  const out = await env.AI.run(AI_MODEL, { messages: [
    { role: "system", content: "Переведи название и описание товара с узбекского на русский для интернет-магазина. Ничего не добавляй от себя, цифры и эмодзи сохрани. Ответь строго так: первая строка — название, вторая строка — ---, дальше описание (если его нет, оставь пустым). Без Markdown." },
    { role: "user", content: name + "\n---\n" + descr }], max_completion_tokens: 800, chat_template_kwargs: { enable_thinking: false } });
  const answer = String(out?.choices?.[0]?.message?.content || out?.response || "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\*\*/g, "").trim();
  const [first, ...rest] = answer.split(/\n\s*---\s*(?:\n|$)/);
  if (!first?.trim()) throw new Error("AI bo'sh javob qaytardi");
  return { name_ru: first.trim().slice(0, 80), descr_ru: descr ? rest.join("\n").trim().slice(0, 500) : "" };
}
// Matndan rasm yaratadi (Workers AI, FLUX). Bepul limit uchun kuniga 20 ta.
export async function makeImage(env, prompt) {
  if (!env.AI) return { error: "AI ulanmagan." };
  if (((await all(env, "SELECT n FROM stats WHERE day=? AND k='image'", day()))[0]?.n || 0) >= 20) return { error: "Bugungi rasm limiti (20 ta) tugadi, ertaga urinib ko'ring." };
  await bump(env, "image");
  try {
    // Model inglizcha tavsifni yaxshi tushunadi, shuning uchun avval tarjima qilinadi.
    const out = await env.AI.run(AI_MODEL, { messages: [
      { role: "system", content: "Turn the user's picture request (Uzbek or Russian) into one short English prompt for an image generator. Add no text or lettering to the picture. Reply with the prompt only." },
      { role: "user", content: prompt }], max_completion_tokens: 200, chat_template_kwargs: { enable_thinking: false } });
    const english = String(out?.choices?.[0]?.message?.content || out?.response || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim() || prompt;
    const r = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: english.slice(0, 2000), steps: 4 });
    if (!r?.image) throw new Error("bo'sh javob");
    return { img: "data:image/jpeg;base64," + r.image };
  } catch (e) { console.error("Rasm", e.message); return { error: "Rasm yaratilmadi. Boshqacha so'z bilan urinib ko'ring." }; }
}
// Egasi tugmani bosgach, shu savolga javob yozsa rasm chiziladi.
const DRAW_ASK = "🎨 Rasmda nima bo'lsin? Tavsifni yozib yuboring.";
const askDraw = env => tg(env, "sendMessage", { chat_id: String(env.TELEGRAM_CHAT_ID || "").trim(), text: DRAW_ASK, reply_markup: { force_reply: true, input_field_placeholder: "Masalan: yangi yil sovg'alari" } });
async function drawForOwner(env, chat, prompt) {
  if (!prompt) return askDraw(env);
  await tg(env, "sendChatAction", { chat_id: chat, action: "upload_photo" });
  const r = await makeImage(env, prompt.slice(0, 500));
  if (r.error) return say(env, chat, r.error, [home("uz")]);
  return photo(env, chat, r.img, "🎨 " + prompt.slice(0, 500) + "\n\nAI yaratgan rasm.", { inline_keyboard: [home("uz")] });
}
export async function askAI(env, question, site, history = []) {
  const list = await all(env, "SELECT id,name,name_ru,price,oldprice,cat,descr,soldout FROM products WHERE approved=1 ORDER BY id DESC LIMIT 40");
  const phone = (await all(env, "SELECT v FROM settings WHERE k='phone'"))[0]?.v;
  const info = (await all(env, "SELECT info FROM ai WHERE id=1"))[0]?.info;
  const system = ["Sen UNIVERSAL.UZ internet do'konining do'stona yordamchisisan. Jonli odamdek erkin, samimiy va tabiiy suhbatlash.",
    "Mijoz qaysi tilda yozsa, o'sha tilda javob ber; asosan sodda o'zbek tilida (lotin yozuvi). Odatda qisqa yoz, so'ralsa batafsil tushuntir. Salomga salom ber, o'rinli bo'lsa savol bilan suhbatni davom ettir, 1-2 ta emoji mumkin. Markdown ishlatma.",
    "Do'kon haqida gapirganda faqat quyidagi ma'lumotga tayan. Mahsulot, narx, chegirma, yetkazib berish muddati yoki kafolatni o'ylab topma. Bilmasang, operator bilan bog'lanishni ayt.",
    "Buyurtmani o'zing qabul qilma: mijozga javob ostidagi mahsulot tugmasini yoki do'kon tugmasini bosishni ayt. Parol, karta raqami yoki SMS kod so'rama.",
    "Boshqa mavzularda (maslahat, tabrik matni, retsept, tarjima, umumiy savol) ham bemalol yordam ber. Aniq bilmaganingni bilmayman deb ayt, yangiliklar va bugungi narx-kurslarni bilmaysan. Tibbiy, huquqiy, moliyaviy masalada umumiy ma'lumot berib, mutaxassisga yo'naltir. Xavfli yoki nomaqbul so'rovlarni muloyim rad et. Har javobda reklama qilma.",
    phone ? "Operator telefoni: " + phone : "", info ? "Do'kon haqida: " + info : "", "Do'kon manzili: " + site,
    "Mahsulotlar:", ...list.map(p => "- " + p.name + (p.name_ru ? " (" + p.name_ru + ")" : "") + " | " + cost(p) + (p.soldout ? " | VAQTINCHA YO'Q" : "") + " | " + p.cat + (p.descr ? " | " + p.descr.slice(0, 160).replace(/\s+/g, " ") : "")),
    list.length ? "" : "Hozircha mahsulot yo'q."].filter(Boolean).join("\n");
  const out = await env.AI.run(AI_MODEL, { messages: [{ role: "system", content: system }, ...history, { role: "user", content: question.slice(0, 1000) }],
    max_completion_tokens: 800, chat_template_kwargs: { enable_thinking: false } });
  const answer = String(out?.choices?.[0]?.message?.content || out?.response || "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\*\*/g, "").trim();
  if (!answer) throw new Error("AI bo'sh javob qaytardi");
  // Javobda yoki savolda tilga olingan mahsulotlar tugma bo'lib chiqadi.
  const low = answer.toLowerCase(), words = question.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(w => w.length > 3);
  const titles = p => [p.name, p.name_ru].filter(Boolean).map(n => n.toLowerCase());
  let found = list.filter(p => titles(p).some(n => low.includes(n)));
  if (!found.length) found = list.filter(p => words.some(w => titles(p).some(n => n.includes(w))));
  return { answer: answer.slice(0, 3000), found: found.slice(0, 3) };
}
const aiOn = async env => !!env.AI && !(await all(env, "SELECT off FROM ai WHERE id=1"))[0]?.off;
// Bepul limit tugab qolmasligi uchun: bir kishiga kuniga 50 ta, hammaga 400 ta savol.
async function aiChat(env, chat, question, site, l) {
  const t = pick(l);
  const used = async k => (await all(env, "SELECT n FROM stats WHERE day=? AND k=?", day(), k))[0]?.n || 0;
  if (!await aiOn(env)) return menu(env, chat, site, l);
  if (await used("ai:" + chat) >= 50 || await used("ai") >= 400) return say(env, chat, t("Bugungi suhbat limiti tugadi, ertaga davom etamiz 🙂 Do'kon esa doim ochiq.", "Лимит общения на сегодня исчерпан, продолжим завтра 🙂 А магазин всегда открыт."), [[shopButton(site, l)], [{ text: t("☎️ Operator", "☎️ Оператор"), callback_data: "contact" }], home(l)]);
  await bump(env, "ai:" + chat); await bump(env, "ai");
  await tg(env, "sendChatAction", { chat_id: chat, action: "typing" });
  try {
    // Suhbat davomi tushunarli bo'lishi uchun oxirgi 8 ta xabar eslab qolinadi (1 sutkagacha).
    const history = (await all(env, "SELECT role,text AS content FROM talk WHERE chat=? AND t>? ORDER BY id DESC LIMIT 8", chat, Date.now() - 86400e3)).reverse();
    const { answer, found } = await askAI(env, question, site, history);
    const rows = found.map(p => [{ text: "🛒 " + local(p, l).name + " · " + som(p.price, l), callback_data: "p:" + p.id }]);
    if (rows.length || /do'kon|buyurtma|katalog|operator|магазин|заказ|каталог|оператор/i.test(answer)) rows.push([shopButton(site, l), { text: t("☎️ Operator", "☎️ Оператор"), callback_data: "contact" }]);
    await say(env, chat, answer, rows.concat([home(l)]));
    await run(env, "DELETE FROM talk WHERE t<? OR (chat=? AND id NOT IN (SELECT id FROM talk WHERE chat=? ORDER BY id DESC LIMIT 8))", Date.now() - 86400e3, chat, chat);
    for (const [role, text] of [["user", question.slice(0, 1000)], ["assistant", answer.slice(0, 1000)]]) await run(env, "INSERT INTO talk(chat,role,text,t) VALUES(?,?,?,?)", chat, role, text, Date.now());
  } catch (e) {
    console.error("AI", e.message);
    await menu(env, chat, site, l);
  }
}

// Ovozli xabar matnga aylantiriladi (Workers AI Whisper). Bo'sh matn: eshitib bo'lmadi,
// null: xabar juda uzun yoki bugungi limit tugagan.
async function hear(env, voice, l, key, seconds, perDay) {
  if (voice.duration > seconds || voice.file_size > 2e6) return null;
  const used = async k => (await all(env, "SELECT n FROM stats WHERE day=? AND k=?", day(), k))[0]?.n || 0;
  if (await used("voice:" + key) >= perDay || await used("voice") >= 150) return null;
  await bump(env, "voice:" + key); await bump(env, "voice");
  try {
    const api = "https://api.telegram.org/", token = env.TELEGRAM_BOT_TOKEN;
    const file = (await (await fetch(api + "bot" + token + "/getFile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file_id: voice.file_id }) })).json()).result;
    const bytes = new Uint8Array(await (await fetch(api + "file/bot" + token + "/" + file.file_path)).arrayBuffer());
    let raw = "";
    for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
    const out = await env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio: btoa(raw), language: l });
    return String(out?.text || "").trim();
  } catch (e) { console.error("Ovoz", e.message); return ""; }
}
// Guruhda bot hamma gapga aralashmaydi: faqat chaqirilganda, o'ziga javob yozilganda
// yoki do'konga oid savol berilganda javob beradi. Ro'yxatga olish va shaxsiy bo'limlar yo'q.
const SHOP_WORDS = /narx|qancha|necha pul|bormi|sotib ol|buyurtma|yetkaz|chegirma|mahsulot|do[ʻʼ'‘’`]?kon|katalog|цена|цену|сколько стоит|заказ|доставк|скидк|купить|товар|магазин/i;
let botName = "";
export async function botUsername(env) {
  if (!botName) try { botName = (await (await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/getMe", { method: "POST" })).json()).result?.username || ""; } catch {}
  return botName;
}
async function group(env, msg, site) {
  const chat = msg.chat.id;
  let text = (msg.text || msg.caption || "").trim();
  // Kanaldan o'zi tushgan post va boshqa botlar e'tiborsiz; anonim admin esa oddiy odam hisoblanadi.
  if (msg.is_automatic_forward || (msg.from?.is_bot && msg.sender_chat?.id !== chat) || (!text && !msg.voice)) return;
  const me = (await botUsername(env)).toLowerCase();
  if (!me) return;
  let l = msg.from?.language_code === "ru" ? "ru" : "uz";
  if (msg.voice) {
    const to = msg.reply_to_message;
    if (to && !to.is_automatic_forward && !to.from?.is_bot) return;
    if (await aiOn(env)) text = await hear(env, msg.voice, l, chat, 30, 30);
    if (!text) return;
  }
  const command = /^\/(\w+)(?:@(\w+))?/.exec(text);
  if (command && (command[2] ? command[2].toLowerCase() !== me : !["katalog", "qollanma"].includes(command[1]))) return;
  const to = msg.reply_to_message, mentioned = text.toLowerCase().includes("@" + me), replied = to?.from?.username?.toLowerCase() === me;
  // Odamlar bir-biriga javob yozayotgan bo'lsa, chaqirilmaguncha aralashmaydi.
  const chatting = to && !to.is_automatic_forward && !to.from?.is_bot;
  let called = !!command || mentioned || replied;
  if (!called && (chatting || text.length > 300)) return;
  const question = text.replace(new RegExp("@" + me, "ig"), "").replace(/^\/\w+/, "").trim();
  if (!called) {
    const words = question.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(w => w.length > 3);
    const names = await all(env, "SELECT name,name_ru FROM products WHERE approved=1 ORDER BY id DESC LIMIT 40");
    if (!SHOP_WORDS.test(question) && !names.some(p => words.some(w => (p.name + " " + (p.name_ru || "")).toLowerCase().split(/\s+/).includes(w)))) return;
  }
  if (question) l = /[а-яё]/i.test(question) && !/[ўқғҳ]/i.test(question) ? "ru" : "uz";
  const t = pick(l);
  const send = (answer, rows) => tg(env, "sendMessage", { chat_id: chat, text: answer, reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true }, reply_markup: { inline_keyboard: rows } });
  // Guruhda web_app tugmasi ishlamaydi, shuning uchun oddiy havola ishlatiladi.
  const rows = [[{ text: t("🛍 Do'kon", "🛍 Магазин"), url: site + "/?lang=" + l }, { text: t("💬 Botga yozish", "💬 Написать боту"), url: "https://t.me/" + me + "?start=guruh" }]];
  const used = async k => (await all(env, "SELECT n FROM stats WHERE day=? AND k=?", day(), k))[0]?.n || 0;
  if (question && !command && await aiOn(env) && await used("ai:" + chat) < 100 && await used("ai") < 400) {
    await bump(env, "ai:" + chat); await bump(env, "ai");
    await tg(env, "sendChatAction", { chat_id: chat, action: "typing" });
    try {
      const history = replied && to.text ? [{ role: "assistant", content: to.text.slice(0, 1000) }] : [];
      const { answer, found } = await askAI(env, question, site, history);
      return send(answer, [...found.map(p => [{ text: "🛒 " + local(p, l).name + " · " + som(p.price, l), url: site + "/?p=" + p.id }]), ...rows]);
    } catch (e) { console.error("AI", e.message); }
  }
  if (called) await send(t("Assalomu alaykum! Mahsulotlar va narxlar do'konimizda. Savolingiz bo'lsa, botga yozing.", "Здравствуйте! Товары и цены — в нашем магазине. Если есть вопросы, напишите боту."), rows);
}
async function voiceChat(env, chat, voice, site, l) {
  const t = pick(l);
  if (!await aiOn(env)) return menu(env, chat, site, l);
  await tg(env, "sendChatAction", { chat_id: chat, action: "typing" });
  const text = await hear(env, voice, l, chat, 60, 20);
  if (text === null) return say(env, chat, t("Ovozli xabar 1 daqiqadan qisqa bo'lsin (kuniga 20 tagacha). Yoki savolingizni yozib yuboring 🙂", "Голосовое сообщение должно быть короче 1 минуты (до 20 в день). Или напишите вопрос 🙂"));
  if (!text) return say(env, chat, t("Ovozingizni tushunolmadim. Qayta ayting yoki yozib yuboring 🙂", "Не удалось разобрать голос. Повторите или напишите 🙂"));
  await say(env, chat, t("🎤 Eshitganim: ", "🎤 Я услышал: ") + text.slice(0, 500));
  return aiChat(env, chat, text, site, l);
}
export async function update(env, u, site) {
  const cb = u.callback_query, msg = cb ? cb.message : u.message, from = cb ? cb.from : msg?.from;
  if (!msg || !from) return;
  if (msg.chat.type === "group" || msg.chat.type === "supergroup") return cb ? undefined : group(env, msg, site);
  if (msg.chat.type !== "private") return;
  const chat = msg.chat.id, data = cb?.data || "", cmd = (msg.text || "").split(/[ @]/)[0];
  if (cb) await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });
  const [kind, a, b] = data.split(":");
  const now = Date.now();
  // Taklif havolasi faqat yangi foydalanuvchi uchun hisobga olinadi.
  const by = !cb && /^\/start ref_(\d{1,15})$/.exec(msg.text || "")?.[1];
  const known = by ? (await all(env, "SELECT 1 FROM users WHERE id=?", from.id)).length : 1;
  await run(env, "INSERT INTO users(id,name,username,first,seen) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, username=excluded.username, seen=excluded.seen", from.id, fullName(from), from.username || "", now, now);
  if (!known && Number(by) !== from.id) await run(env, "UPDATE users SET ref=?, ok=0 WHERE id=? AND EXISTS(SELECT 1 FROM users WHERE id=?)", Number(by), from.id, Number(by));
  if (kind === "lang") await run(env, "UPDATE users SET lang=? WHERE id=?", a === "ru" ? "ru" : "uz", from.id);
  const l = await langOf(env, from.id, from), t = pick(l);
  if (kind === "w" || kind === "uw") return watch(env, chat, Number(a) || 0, kind === "w", l);
  const wanted = !cb && /^\/start w_(\d{1,12})$/.exec(msg.text || "")?.[1];
  if (wanted) return watch(env, chat, Number(wanted), true, l);
  const channel = isOwner(env, chat) ? "" : await needsSub(env, from.id);
  // Instagram va YouTube obunasini tekshirib bo'lmaydi, shuning uchun faqat tugma ko'rsatiladi.
  const extra = channel ? (await all(env, "SELECT k,v FROM settings WHERE k IN ('instagram','youtube') AND v<>'' ORDER BY k")).map(s => [{ text: s.k === "instagram" ? t("📸 Instagramga obuna bo'lish", "📸 Подписаться на Instagram") : t("▶️ YouTubega obuna bo'lish", "▶️ Подписаться на YouTube"), url: s.v }]) : [];
  if (channel) return say(env, chat, (kind === "check" ? t("❌ Hali obuna bo'lmagansiz.\n\n", "❌ Вы ещё не подписались.\n\n") : "") + t("Botdan foydalanish uchun kanalimizga obuna bo'ling, so'ng \"Tekshirish\" ni bosing.", "Чтобы пользоваться ботом, подпишитесь на наш канал и нажмите «Проверить»."), [[{ text: t("📢 Kanalga obuna bo'lish", "📢 Подписаться на канал"), url: "https://t.me/" + channel.replace(/^@/, "") }], ...extra, [{ text: t("✅ Tekshirish", "✅ Проверить"), callback_data: "check" }], [{ text: t("🌐 Русский", "🌐 O'zbekcha"), callback_data: t("lang:ru", "lang:uz") }]]);
  await credit(env, from);
  if (kind === "til" || (!cb && cmd === "/til")) return say(env, chat, "Tilni tanlang / Выберите язык:", [[{ text: "🇺🇿 O'zbekcha", callback_data: "lang:uz" }, { text: "🇷🇺 Русский", callback_data: "lang:ru" }], home(l)]);
  if (kind === "me" || (!cb && cmd === "/profil")) return profile(env, chat, from, l);
  if (kind === "cats" || (!cb && cmd === "/katalog")) return categories(env, chat, l);
  if (kind === "c") return category(env, chat, a, Math.max(0, Number(b) || 0), l);
  if (kind === "p") return product(env, chat, Number(a) || 0, site, l);
  if (kind === "o") return confirmOrder(env, chat, Number(a) || 0, site, l);
  if (kind === "x") return tg(env, "editMessageText", { chat_id: chat, message_id: msg.message_id, text: t("❌ Buyurtma bekor qilindi.", "❌ Заказ отменён."), reply_markup: { inline_keyboard: [home(l)] } });
  if (kind === "my" || (!cb && cmd === "/buyurtmalar")) return myOrders(env, chat, l);
  if (kind === "contact") return contact(env, chat, l);
  if (kind === "rv" || kind === "rd") {
    if (!isOwner(env, from.id)) return;
    if (kind === "rv") await run(env, "UPDATE reviews SET ok=1 WHERE id=?", Number(a) || 0);
    else await run(env, "DELETE FROM reviews WHERE id=?", Number(a) || 0);
    return say(env, chat, kind === "rv" ? "✅ Sharh saytga chiqdi." : "❌ Sharh o'chirildi.");
  }
  if (!cb && cmd === "/rasm") {
    if (isOwner(env, from.id)) return drawForOwner(env, chat, msg.text.replace(/^\/rasm(@\w+)?/, "").trim());
    return menu(env, chat, site, l);
  }
  if (isOwner(env, from.id)) {
    if (kind === "draw") return askDraw(env);
    if (!cb && msg.reply_to_message?.text === DRAW_ASK && msg.text && !msg.text.startsWith("/")) return drawForOwner(env, chat, msg.text.trim());
  }
  const ad = async () => ({ env, say, tg, chat, l, from, site, channel: !!await channelName(env), owner: String(env.TELEGRAM_CHAT_ID || "").trim(), isOwner: isOwner(env, from.id) });
  if (kind === "ad") return adButton(await ad(), a, b);
  if (!cb && cmd === "/reklama") return adButton(await ad(), "new");
  // Boshqa bo'limga o'tilsa, tugallanmagan reklama arizasi bekor bo'ladi.
  if (kind === "menu" || (!cb && msg.text?.startsWith("/"))) await dropDraft(env, chat);
  else if (!cb && (msg.text || msg.photo) && await adMessage(await ad(), msg)) return;
  if (kind === "wallet" || (!cb && cmd === "/balans")) return wallet(env, say, chat, l);
  if (kind === "wd") return askCard(env, say, tg, chat, l);
  if (kind === "wc") return createRequest(env, say, chat, a || "", from, String(env.TELEGRAM_CHAT_ID || "").trim(), l);
  // 16 ta raqam yuborilsa, karta deb olinadi (AI suhbatiga tushmaydi).
  const card = !cb && /^[\d ]{16,23}$/.test(msg.text || "") ? msg.text.replace(/ /g, "") : "";
  if (card.length === 16) return confirmCard(env, say, chat, card, l);
  if (kind === "wp" || kind === "wx") {
    if (!isOwner(env, from.id)) return;
    const done = await settle(env, say, Number(a) || 0, kind === "wp" ? 1 : 2);
    return say(env, chat, !done ? "Bu ariza allaqachon ko'rib chiqilgan." : kind === "wp" ? "✅ To'landi deb belgilandi." : "❌ Rad etildi, summa balansga qaytdi.");
  }
  if (kind === "help" || (!cb && cmd === "/qollanma")) return guide(env, chat, site, l);
  if (kind === "invite" || (!cb && cmd === "/taklif")) return invite(env, chat, site, l);
  if (kind === "admin" || kind === "report" || kind === "new" || kind === "s" || kind === "users" || kind === "ap" || kind === "rj") {
    if (!isOwner(env, from.id)) return;
    if (kind === "admin") return admin(env, chat, site);
    if (kind === "report") return report(env);
    if (kind === "users") return subscribers(env, chat);
    if (kind === "ap" || kind === "rj") return decide(env, chat, Number(a) || 0, kind === "ap", site);
    if (kind === "new") {
      const list = await all(env, "SELECT * FROM orders WHERE status=0 ORDER BY id LIMIT 10");
      if (!list.length) return say(env, chat, "Yangi buyurtma yo'q.", [back("uz", "admin")]);
      for (const o of list) await say(env, chat, orderText(o), [orderButtons(o.id)]);
      return say(env, chat, "Yangi buyurtmalar: " + list.length + " ta.", [back("uz", "admin")]);
    }
    const status = Number(b);
    if (![1, 2, 3].includes(status)) return;
    await setStatus(env, Number(a) || 0, status);
    const o = (await all(env, "SELECT * FROM orders WHERE id=?", Number(a) || 0))[0];
    if (o) await tg(env, "editMessageText", { chat_id: chat, message_id: msg.message_id, text: orderText(o), reply_markup: { inline_keyboard: [orderButtons(o.id)] } });
    return;
  }
  if (!cb && msg.voice) return voiceChat(env, chat, msg.voice, site, l);
  if (!cb && msg.text && !msg.text.startsWith("/")) return aiChat(env, chat, msg.text, site, l);
  return menu(env, chat, site, l);
}
// Holat o'zgarsa, mijozga (bot orqali buyurtma bergan bo'lsa) xabar boradi.
export async function setStatus(env, id, status) {
  const o = (await all(env, "SELECT tg,status FROM orders WHERE id=?", id))[0];
  if (!o || o.status === status) return;
  await run(env, "UPDATE orders SET status=? WHERE id=?", status, id);
  if (!o.tg) return;
  const l = await langOf(env, o.tg);
  await say(env, o.tg, l === "ru" ? "Статус вашего заказа №" + id + ": " + STAT_RU[status] : "Buyurtmangiz №" + id + " holati: " + STAT[status]);
}
