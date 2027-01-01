// Bot ichida reklama buyurtmasi: havola → izoh → paket → to'lov → yuborish.
// Obunachi soni sotilmaydi: reklama kanal va bot obunachilariga post bo'lib chiqadi.
import { balance } from "./pay.js";
import { savePost, stepPost } from "./posts.js";
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const som = (n, l) => Number(n).toLocaleString("ru-RU") + (l === "ru" ? " сум" : " so'm");
const pick = l => (uz, ru) => l === "ru" ? ru : uz;
const home = l => [{ text: l === "ru" ? "🏠 Главное меню" : "🏠 Bosh menyu", callback_data: "menu" }];
const cancel = l => [{ text: l === "ru" ? "❌ Отменить" : "❌ Bekor qilish", callback_data: "ad:no" }];
// Faqat shu uch tarmoqning havolasi qabul qilinadi.
const LINK = /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|instagram\.com|t\.me)\/[^\s]{1,250}$/i;

export const ADS_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS adprice(id INTEGER PRIMARY KEY, chan INTEGER, bot INTEGER)",
  "CREATE TABLE IF NOT EXISTS addrafts(tg INTEGER PRIMARY KEY, step TEXT, url TEXT, note TEXT, pkg TEXT, chek TEXT, t INTEGER)",
  "CREATE TABLE IF NOT EXISTS adorders(id INTEGER PRIMARY KEY AUTOINCREMENT, tg INTEGER, url TEXT, note TEXT, pkg TEXT, price INTEGER, paid TEXT, chek TEXT, status INTEGER DEFAULT 0, post INTEGER, t INTEGER)",
];
export const adPrices = async env => (await all(env, "SELECT chan,bot FROM adprice WHERE id=1"))[0] || { chan: 0, bot: 0 };
export const adsOn = async env => { const p = await adPrices(env); return p.chan > 0 || p.bot > 0; };
const NAMES = { chan: ["Telegram kanalda", "В Telegram-канале"], bot: ["Bot obunachilariga", "Подписчикам бота"], all: ["Kanal + bot", "Канал + бот"] };
const name = (k, l) => NAMES[k][l === "ru" ? 1 : 0];
async function packages(env, hasChannel) {
  const p = await adPrices(env), out = {};
  if (p.chan > 0 && hasChannel) out.chan = p.chan;
  if (p.bot > 0) out.bot = p.bot;
  if (out.chan && out.bot) out.all = out.chan + out.bot;
  return out;
}
const draft = async (env, tg) => (await all(env, "SELECT * FROM addrafts WHERE tg=? AND t>?", tg, Date.now() - 3600e3))[0];
export const dropDraft = (env, tg) => run(env, "DELETE FROM addrafts WHERE tg=?", tg);
const set = (env, tg, step, d) => run(env, "INSERT INTO addrafts(tg,step,url,note,pkg,chek,t) VALUES(?,?,?,?,?,?,?) ON CONFLICT(tg) DO UPDATE SET step=excluded.step, url=excluded.url, note=excluded.note, pkg=excluded.pkg, chek=excluded.chek, t=excluded.t", tg, step, d.url || "", d.note || "", d.pkg || "", d.chek || "", Date.now());

async function start(x) {
  const { env, say, chat, l } = x, t = pick(l);
  if (!await adsOn(env)) return say(env, chat, t("Reklama qabul qilish hozircha yopiq.", "Приём рекламы пока закрыт."), [home(l)]);
  await set(env, chat, "url", {});
  await say(env, chat, t("📣 Reklama berish\n\n1-qadam. YouTube, Instagram yoki Telegram havolangizni yuboring (https:// bilan).\n\nReklamangiz post bo'lib tarqatiladi. Obunachi soni va'da qilinmaydi.", "📣 Реклама\n\nШаг 1. Отправьте ссылку на YouTube, Instagram или Telegram (с https://).\n\nРеклама выходит постом. Количество подписчиков не гарантируется."), [cancel(l)]);
}
// Matn yoki rasm qoralamaning navbatdagi qadamiga tushsa, true qaytadi.
export async function adMessage(x, msg) {
  const { env, say, chat, l } = x, t = pick(l), d = await draft(env, chat);
  if (!d) return false;
  const text = (msg.text || "").trim();
  if (d.step === "url" && text) {
    const url = /^(t\.me|youtu\.be|youtube\.com|instagram\.com|www\.)/i.test(text) ? "https://" + text : text;
    if (!LINK.test(url)) return say(env, chat, t("Havola YouTube, Instagram yoki Telegram'niki bo'lsin. Masalan: https://t.me/kanal_nomi", "Нужна ссылка YouTube, Instagram или Telegram. Например: https://t.me/имя_канала"), [cancel(l)]), true;
    await set(env, chat, "note", { url });
    await say(env, chat, t("2-qadam. Reklamaga izoh yozing: nima taklif qilyapsiz? (500 belgigacha)", "Шаг 2. Напишите текст рекламы: что вы предлагаете? (до 500 символов)"), [cancel(l)]);
    return true;
  }
  if (d.step === "note" && text) {
    if (text.length > 500) return say(env, chat, t("Izoh 500 belgidan oshmasin.", "Текст не длиннее 500 символов."), [cancel(l)]), true;
    const list = await packages(env, x.channel), users = (await all(env, "SELECT COUNT(*) AS n FROM users"))[0].n;
    if (!Object.keys(list).length) return await dropDraft(env, chat), say(env, chat, t("Reklama qabul qilish hozircha yopiq.", "Приём рекламы пока закрыт."), [home(l)]), true;
    await set(env, chat, "pkg", { url: d.url, note: text });
    await say(env, chat, t("3-qadam. Qayerga chiqsin? Hozir botda " + users + " ta foydalanuvchi bor.", "Шаг 3. Где разместить? Сейчас пользователей бота: " + users + "."), [...Object.entries(list).map(([k, price]) => [{ text: name(k, l) + " · " + som(price, l), callback_data: "ad:pkg:" + k }]), cancel(l)]);
    return true;
  }
  if (d.step === "chek") {
    const file = msg.photo?.at(-1)?.file_id;
    if (!file) return say(env, chat, t("To'lov chekining rasmini (skrinshot) yuboring.", "Отправьте скриншот чека."), [cancel(l)]), true;
    await set(env, chat, "send", { ...d, chek: file });
    await say(env, chat, await preview(env, d, l) + t("\n\nChek qabul qilindi. Yuborilsinmi?", "\n\nЧек получен. Отправить?"), [[{ text: t("✅ Yuborish", "✅ Отправить"), callback_data: "ad:send:card" }], cancel(l)]);
    return true;
  }
  return false;
}
async function preview(env, d, l) {
  const t = pick(l), price = (await packages(env, true))[d.pkg] || 0;
  return [t("Tekshiring:", "Проверьте:"), d.note, d.url, "", t("Joy: ", "Где: ") + name(d.pkg, l), t("Narxi: ", "Цена: ") + som(price, l)].join("\n");
}
async function choose(x, pkg) {
  const { env, say, chat, l } = x, t = pick(l), d = await draft(env, chat), price = (await packages(env, x.channel))[pkg];
  if (!d || !["pkg", "pay"].includes(d.step) || !price) return start(x);
  await set(env, chat, "pay", { ...d, pkg });
  const have = await balance(env, chat), card = (await all(env, "SELECT card FROM adpay WHERE id=1"))[0]?.card;
  const rows = [];
  if (have >= price) rows.push([{ text: t("✅ Yuborish (balansdan)", "✅ Отправить (с баланса)"), callback_data: "ad:send:bal" }]);
  if (card) rows.push([{ text: t("💳 Kartaga o'tkazib to'lash", "💳 Оплатить на карту"), callback_data: "ad:card" }]);
  await say(env, chat, await preview(env, { ...d, pkg }, l) + t("\nBalansingiz: ", "\nВаш баланс: ") + som(have, l) + (rows.length ? "" : t("\n\nBalans yetarli emas.", "\n\nНедостаточно средств.")), [...rows, cancel(l)]);
}
async function payCard(x) {
  const { env, say, chat, l } = x, t = pick(l), d = await draft(env, chat);
  const pay = (await all(env, "SELECT card,holder FROM adpay WHERE id=1"))[0], price = d && (await packages(env, x.channel))[d.pkg];
  if (!d || !price || !pay?.card) return start(x);
  await set(env, chat, "chek", d);
  await say(env, chat, t("Shu kartaga " + som(price) + " o'tkazing:\n" + pay.card.replace(/(\d{4})(?=\d)/g, "$1 ") + "\n" + pay.holder + "\n\nSo'ng chek skrinshotini shu yerga yuboring. CVV va SMS kodni hech kimga bermang.", "Переведите " + som(price, l) + " на карту:\n" + pay.card.replace(/(\d{4})(?=\d)/g, "$1 ") + "\n" + pay.holder + "\n\nЗатем отправьте сюда скриншот чека. Никому не сообщайте CVV и SMS-код."), [cancel(l)]);
}
async function submit(x, how) {
  const { env, say, chat, l, from, owner, tg } = x, t = pick(l), d = await draft(env, chat);
  const price = d && (await packages(env, x.channel))[d.pkg], paid = how === "bal" ? "balance" : "card";
  if (!d || !price || (paid === "card" ? d.step !== "send" || !d.chek : d.step !== "pay")) return say(env, chat, t("Bu ariza eskirgan. Qaytadan boshlang.", "Заявка устарела. Начните заново."), [[{ text: t("📣 Reklama berish", "📣 Реклама"), callback_data: "ad:new" }], home(l)]);
  if (paid === "balance" && await balance(env, chat) < price) return say(env, chat, t("Balans yetarli emas.", "Недостаточно средств."), [home(l)]);
  // Qoralama bir marta o'chiriladi: ikki marta bosilsa ham ariza bitta bo'ladi.
  if (!(await run(env, "DELETE FROM addrafts WHERE tg=?", chat)).meta.changes) return;
  const id = (await run(env, "INSERT INTO adorders(tg,url,note,pkg,price,paid,chek,status,t) VALUES(?,?,?,?,?,?,?,0,?)", chat, d.url, d.note, d.pkg, price, paid, d.chek || "", Date.now())).meta.last_row_id;
  await say(env, chat, t("✅ Arizangiz №" + id + " yuborildi. Tekshirilgach javob keladi.", "✅ Заявка №" + id + " отправлена. Ответим после проверки."), [home(l)]);
  if (!owner) return;
  await say(env, owner, ["📣 Reklama arizasi №" + id, [from.first_name, from.last_name].filter(Boolean).join(" ") + (from.username ? " (@" + from.username + ")" : ""), "", d.note, d.url, "", "Joy: " + name(d.pkg), "Narx: " + som(price), "To'lov: " + (paid === "card" ? "kartaga, cheki quyida. Pul tushganini bankda tekshiring." : "balansdan"), "", "Havolani ochib ko'ring. Tasdiqlasangiz, post o'zi joylanadi."].join("\n"),
    [[{ text: "✅ Tasdiqlash", callback_data: "ad:ok:" + id }, { text: "❌ Rad etish", callback_data: "ad:rj:" + id }]]);
  if (d.chek) await tg(env, "sendPhoto", { chat_id: owner, photo: d.chek, caption: "Chek: reklama arizasi №" + id });
}
// Egasining qarori. Natija matni qaytadi.
export async function decideAd(env, say, id, ok, site) {
  const a = (await all(env, "SELECT * FROM adorders WHERE id=? AND status=0", id))[0];
  if (!a || !(await run(env, "UPDATE adorders SET status=? WHERE id=? AND status=0", ok ? 1 : 2, id)).meta.changes) return "Bu ariza allaqachon ko'rib chiqilgan.";
  const l = (await all(env, "SELECT lang FROM users WHERE id=?", a.tg))[0]?.lang === "ru" ? "ru" : "uz", t = pick(l);
  if (!ok) {
    await say(env, a.tg, t("❌ Reklama arizangiz №" + id + " rad etildi. " + (a.paid === "balance" ? "Pul balansingizga qaytdi." : "To'lovni qaytarish uchun Aloqa bo'limidan yozing."), "❌ Заявка №" + id + " отклонена. " + (a.paid === "balance" ? "Деньги вернулись на баланс." : "Для возврата оплаты напишите в «Контакты».")), [home(l)]);
    return "❌ Rad etildi." + (a.paid === "card" ? " Kartaga pul tushgan bo'lsa, qaytarishni unutmang." : " Pul balansiga qaytdi.");
  }
  let post;
  try {
    post = await savePost(env, { mode: "now", text: "📣 Reklama\n\n" + a.note, btn: "Ochish", url: a.url, toch: a.pkg !== "bot", tobot: a.pkg !== "chan" }, site);
  } catch (e) {
    await run(env, "UPDATE adorders SET status=0 WHERE id=?", id);
    return "⚠️ Joylab bo'lmadi: " + e.message;
  }
  await run(env, "UPDATE adorders SET post=? WHERE id=?", post, id);
  // Birinchi qismi darrov ketadi, qolganini har daqiqalik jadval yuboradi.
  await stepPost(env, post).catch(e => console.error(e));
  await say(env, a.tg, t("✅ Reklama arizangiz №" + id + " tasdiqlandi va tarqatilmoqda.", "✅ Заявка №" + id + " одобрена и рассылается."), [home(l)]);
  return "✅ Tasdiqlandi. Post №" + post + " joylanmoqda.";
}
// "ad:..." tugmalari. Egasining tugmalari alohida tekshiriladi.
export async function adButton(x, action, arg) {
  const { env, say, chat, l } = x, t = pick(l);
  if (action === "new") return start(x);
  if (action === "no") { await dropDraft(env, chat); return say(env, chat, t("❌ Reklama arizasi bekor qilindi.", "❌ Заявка отменена."), [home(l)]); }
  if (action === "pkg") return choose(x, arg);
  if (action === "card") return payCard(x);
  if (action === "send") return submit(x, arg);
  if ((action === "ok" || action === "rj") && x.isOwner) return say(env, chat, await decideAd(env, say, Number(arg) || 0, action === "ok", x.site));
}
