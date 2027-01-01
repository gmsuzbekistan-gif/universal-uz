// Do'st taklif qilish uchun mukofot va pul yechish arizalari.
// Bot pul o'tkazmaydi: egasi kartaga o'zi o'tkazadi va "To'landi" deb belgilaydi.
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const som = (n, l) => Number(n).toLocaleString("ru-RU") + (l === "ru" ? " сум" : " so'm");
const pick = l => (uz, ru) => l === "ru" ? ru : uz;
const mask = card => "**** " + String(card).slice(-4);
const home = l => [{ text: l === "ru" ? "🏠 Главное меню" : "🏠 Bosh menyu", callback_data: "menu" }];

export const PAY_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS payout(id INTEGER PRIMARY KEY, rate INTEGER, min INTEGER)",
  "CREATE TABLE IF NOT EXISTS rewards(friend INTEGER PRIMARY KEY, ref INTEGER, sum INTEGER, t INTEGER)",
  "CREATE TABLE IF NOT EXISTS withdraws(id INTEGER PRIMARY KEY AUTOINCREMENT, tg INTEGER, card TEXT, sum INTEGER, status INTEGER DEFAULT 0, t INTEGER)",
];
export const payInfo = async env => (await all(env, "SELECT rate,min FROM payout WHERE id=1"))[0] || { rate: 0, min: 0 };
// Har bir do'st uchun bir marta yoziladi; summa o'sha paytdagi narxda qoladi.
export async function reward(env, friend, ref) {
  const { rate } = await payInfo(env);
  if (rate > 0) await run(env, "INSERT OR IGNORE INTO rewards(friend,ref,sum,t) VALUES(?,?,?,?)", friend, ref, rate, Date.now());
  return rate;
}
// Balans: yozilgan mukofotlar minus kutilayotgan va to'langan arizalar.
const BALANCE = "(SELECT COALESCE(SUM(sum),0) FROM rewards WHERE ref=?) - (SELECT COALESCE(SUM(sum),0) FROM withdraws WHERE tg=? AND status IN (0,1)) - (SELECT COALESCE(SUM(price),0) FROM adorders WHERE tg=? AND paid='balance' AND status IN (0,1))";
export const balance = async (env, id) => (await all(env, "SELECT " + BALANCE + " AS n", id, id, id))[0].n;
export const hasWallet = async (env, id) => (await payInfo(env)).rate > 0 || (await all(env, "SELECT 1 FROM rewards WHERE ref=? LIMIT 1", id)).length > 0;

export const CARD_ASK = { uz: "💳 Pul tushadigan karta raqamini (16 ta raqam) yozib yuboring. CVV va SMS kodni HECH QACHON yozmang.", ru: "💳 Отправьте номер карты (16 цифр) для получения денег. НИКОГДА не пишите CVV и SMS-код." };
export async function wallet(env, say, chat, l) {
  const t = pick(l), { rate, min } = await payInfo(env), sum = await balance(env, chat);
  const n = (await all(env, "SELECT COUNT(*) AS n FROM rewards WHERE ref=?", chat))[0].n;
  const last = await all(env, "SELECT sum,status,card FROM withdraws WHERE tg=? ORDER BY id DESC LIMIT 5", chat);
  const state = [t("⏳ kutilmoqda", "⏳ ожидает"), t("✅ to'landi", "✅ выплачено"), t("❌ rad etildi", "❌ отклонено")];
  await say(env, chat, [
    t("💰 Balansingiz: ", "💰 Ваш баланс: ") + som(sum, l),
    t("Hisoblangan do'stlar: ", "Засчитано друзей: ") + n,
    rate ? t("Har bir yangi do'st uchun: ", "За каждого нового друга: ") + som(rate, l) : t("Hozir yangi do'stlar uchun pul hisoblanmayapti.", "Сейчас за новых друзей деньги не начисляются."),
    t("Eng kam yechish: ", "Минимальный вывод: ") + som(min, l),
    ...(last.length ? ["", t("Arizalaringiz:", "Ваши заявки:"), ...last.map(w => som(w.sum, l) + " → " + mask(w.card) + " · " + state[w.status])] : []),
  ].join("\n"), [[{ text: t("💸 Pul yechish", "💸 Вывести деньги"), callback_data: "wd" }], [{ text: t("🎁 Do'st taklif qilish", "🎁 Пригласить друга"), callback_data: "invite" }], home(l)]);
}
// Ariza berish mumkin bo'lmasa, sababi qaytadi.
async function blocked(env, chat, l) {
  const t = pick(l), { min } = await payInfo(env), sum = await balance(env, chat);
  if ((await all(env, "SELECT 1 FROM withdraws WHERE tg=? AND status=0", chat)).length) return t("Arizangiz ko'rib chiqilmoqda. Javobini kuting.", "Ваша заявка уже на рассмотрении. Дождитесь ответа.");
  if (sum <= 0 || sum < min) return t("Balans yetarli emas. Sizda: " + som(sum) + ", eng kami: " + som(min) + ".", "Недостаточно средств. У вас: " + som(sum, l) + ", минимум: " + som(min, l) + ".");
  return "";
}
export async function askCard(env, say, tg, chat, l) {
  const why = await blocked(env, chat, l);
  if (why) return say(env, chat, why, [home(l)]);
  await tg(env, "sendMessage", { chat_id: chat, text: CARD_ASK[l], reply_markup: { force_reply: true, input_field_placeholder: "8600 0000 0000 0000" } });
}
export async function confirmCard(env, say, chat, card, l) {
  const t = pick(l), why = await blocked(env, chat, l);
  if (why) return say(env, chat, why, [home(l)]);
  await say(env, chat, t("Tekshiring:\nKarta: ", "Проверьте:\nКарта: ") + card.replace(/(\d{4})(?=\d)/g, "$1 ") + t("\nSumma: ", "\nСумма: ") + som(await balance(env, chat), l),
    [[{ text: t("✅ Tasdiqlash", "✅ Подтвердить"), callback_data: "wc:" + card }], [{ text: t("❌ Bekor qilish", "❌ Отменить"), callback_data: "menu" }]]);
}
export async function createRequest(env, say, chat, card, from, owner, l) {
  const t = pick(l), why = await blocked(env, chat, l);
  if (why || !/^\d{16}$/.test(card)) return say(env, chat, why || t("Karta raqami noto'g'ri.", "Неверный номер карты."), [home(l)]);
  // Bitta so'rovda tekshirib yoziladi: ikki marta bosilsa ham ariza bitta bo'ladi.
  const r = await run(env, "INSERT INTO withdraws(tg,card,sum,status,t) SELECT ?,?," + BALANCE + ",0,? WHERE NOT EXISTS(SELECT 1 FROM withdraws WHERE tg=? AND status=0)", chat, card, chat, chat, chat, Date.now(), chat);
  if (!r.meta.changes) return;
  const id = r.meta.last_row_id, sum = (await all(env, "SELECT sum FROM withdraws WHERE id=?", id))[0].sum;
  await say(env, chat, t("✅ Arizangiz qabul qilindi: " + som(sum) + ". Tekshirilgach kartangizga o'tkaziladi.", "✅ Заявка принята: " + som(sum, l) + ". После проверки деньги переведут на карту."), [home(l)]);
  if (!owner) return;
  const friends = await all(env, "SELECT u.name,u.username FROM rewards r LEFT JOIN users u ON u.id=r.friend WHERE r.ref=? ORDER BY r.t DESC LIMIT 15", chat);
  await say(env, owner, ["💸 Pul yechish arizasi №" + id, [from.first_name, from.last_name].filter(Boolean).join(" ") + (from.username ? " (@" + from.username + ")" : ""), "ID: " + chat, "Karta: " + card, "Summa: " + som(sum), "",
    "Oxirgi taklif qilganlari:", ...friends.map(f => "• " + (f.name || "Ismsiz") + (f.username ? " @" + f.username : "")), "",
    "To'lashdan oldin akkauntlar haqiqiyligini tekshiring. Pulni o'tkazgach \"To'landi\" ni bosing."].join("\n"), [[{ text: "✅ To'landi", callback_data: "wp:" + id }, { text: "❌ Rad etish", callback_data: "wx:" + id }]]);
}
// Egasining qarori: 1 to'landi, 2 rad etildi (summa balansga qaytadi).
export async function settle(env, say, id, status) {
  const w = (await all(env, "SELECT tg,card,sum FROM withdraws WHERE id=? AND status=0", id))[0];
  if (!w || !(await run(env, "UPDATE withdraws SET status=?, card=? WHERE id=? AND status=0", status, mask(w.card), id)).meta.changes) return false;
  const l = (await all(env, "SELECT lang FROM users WHERE id=?", w.tg))[0]?.lang === "ru" ? "ru" : "uz", t = pick(l);
  await say(env, w.tg, status === 1 ? t("✅ Pulingiz o'tkazildi: " + som(w.sum) + " → " + mask(w.card), "✅ Деньги переведены: " + som(w.sum, l) + " → " + mask(w.card))
    : t("❌ Pul yechish arizangiz rad etildi. " + som(w.sum) + " balansingizga qaytdi. Savol bo'lsa, Aloqa bo'limidan yozing.", "❌ Заявка на вывод отклонена. " + som(w.sum, l) + " возвращены на баланс. Вопросы — в разделе «Контакты»."), [home(l)]);
  return true;
}
