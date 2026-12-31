// Post joylash: Telegram kanal va bot obunachilariga, hozir yoki belgilangan vaqtda.
import { tg, broadcast, channelName } from "./bot.js";

export const POSTS_SCHEMA = "CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, img TEXT, btn TEXT, url TEXT, toch INTEGER, tobot INTEGER, at INTEGER, status TEXT, cursor INTEGER DEFAULT 0, sent INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, msg INTEGER, chan TEXT, fileid TEXT DEFAULT '', err TEXT DEFAULT '', lock INTEGER DEFAULT 0, site TEXT, created INTEGER)";
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,900000}$/;
export class PostError extends Error {}

function clean(b) {
  const text = String(b.text || "").trim(), img = typeof b.img === "string" ? b.img : "";
  if (!text) throw new PostError("Post matnini yozing.");
  if (img && !JPEG.test(img)) throw new PostError("Rasm juda katta yoki noto'g'ri.");
  if (text.length > (img ? 1000 : 3500)) throw new PostError(img ? "Rasmli post matni 1000 belgidan oshmasin." : "Matn 3500 belgidan oshmasin.");
  const btn = String(b.btn || "").trim(), url = String(b.url || "").trim();
  if (btn.length > 40) throw new PostError("Tugma nomi 40 belgidan oshmasin.");
  if (url && (url.length > 300 || !/^https:\/\/\S+$/.test(url))) throw new PostError("Havola https:// bilan boshlanishi kerak.");
  if (!btn !== !url) throw new PostError("Tugma uchun nomi ham, havolasi ham kerak.");
  return { text, img, btn, url, toch: b.toch ? 1 : 0, tobot: b.tobot ? 1 : 0 };
}
const button = p => p.btn && p.url ? { text: p.btn, url: p.url } : null;

async function toChat(env, chat, p) {
  const markup = button(p) && { inline_keyboard: [[button(p)]] };
  let method = "sendMessage", headers = { "content-type": "application/json" }, body;
  if (p.img) {
    method = "sendPhoto"; headers = undefined; body = new FormData();
    body.set("chat_id", chat); body.set("caption", p.text);
    if (markup) body.set("reply_markup", JSON.stringify(markup));
    body.set("photo", new Blob([Uint8Array.from(atob(p.img.split(",")[1]), c => c.charCodeAt(0))], { type: "image/jpeg" }), "p.jpg");
  } else body = JSON.stringify({ chat_id: chat, text: p.text, ...(markup && { reply_markup: markup }) });
  try { return await (await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/" + method, { method: "POST", headers, body })).json(); }
  catch { return { ok: false, description: "Telegram'ga ulanmadi" }; }
}
export async function testPost(env, b) {
  const owner = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (!env.TELEGRAM_BOT_TOKEN || !owner) throw new PostError("TELEGRAM_BOT_TOKEN yoki TELEGRAM_CHAT_ID sozlanmagan.");
  const r = await toChat(env, owner, clean(b));
  if (!r.ok) throw new PostError("Telegram yubormadi: " + (r.description || "noma'lum xato"));
}
export async function savePost(env, b, site) {
  const p = clean(b), mode = ["now", "later"].includes(b.mode) ? b.mode : "draft";
  if (mode !== "draft") {
    if (!env.TELEGRAM_BOT_TOKEN) throw new PostError("TELEGRAM_BOT_TOKEN sozlanmagan.");
    if (!p.toch && !p.tobot) throw new PostError("Qayerga joylashni belgilang.");
    if (p.toch && !await channelName(env)) throw new PostError("Telegram kanal kiritilmagan: Sozlama → Telegram kanal.");
  }
  let at = Date.now();
  if (mode === "later") {
    at = Number(b.at);
    if (!Number.isSafeInteger(at) || at < Date.now() || at > Date.now() + 366 * 864e5) throw new PostError("Kelajakdagi vaqtni tanlang.");
  }
  const values = [p.text, p.img, p.btn, p.url, p.toch, p.tobot, at, mode === "draft" ? "draft" : "wait", site];
  const id = Number(b.id) || 0;
  if (id) {
    // Yuborila boshlagan post o'zgartirilmaydi.
    const r = await run(env, "UPDATE posts SET text=?,img=?,btn=?,url=?,toch=?,tobot=?,at=?,status=?,site=?,err='' WHERE id=? AND status IN ('draft','wait') AND lock<?", ...values, id, Date.now());
    if (!r.meta.changes) throw new PostError("Bu post yuborilmoqda yoki joylangan. Nusxa olib, yangisini yarating.");
    return id;
  }
  return (await run(env, "INSERT INTO posts(text,img,btn,url,toch,tobot,at,status,site,created) VALUES(?,?,?,?,?,?,?,?,?,?)", ...values, Date.now())).meta.last_row_id;
}
// Postning bitta bo'lagi: kanal, so'ng 20 tagacha obunachi. Qulf ikki marta yuborilishidan saqlaydi.
export async function stepPost(env, id) {
  const now = Date.now();
  const got = await run(env, "UPDATE posts SET lock=? WHERE id=? AND status IN ('wait','send') AND at<=? AND lock<?", now + 120e3, id, now, now);
  const p = (await all(env, "SELECT * FROM posts WHERE id=?", id))[0];
  if (!p) throw new PostError("Post topilmadi.");
  if (!got.meta.changes) return { done: p.status === "done" || p.status === "draft", busy: p.status === "wait" || p.status === "send", sent: p.sent, failed: p.failed, err: p.err, wait: 5 };
  let { cursor, sent, failed, msg, chan, fileid, err } = p, status = "send", wait = 0, lock = 0;
  if (p.toch && !msg && !cursor && !err) {
    chan = await channelName(env);
    const r = chan ? await toChat(env, chan, p) : { ok: false, description: "kanal kiritilmagan" };
    if (r.ok) { msg = r.result?.message_id || -1; fileid = r.result?.photo?.at(-1)?.file_id || ""; }
    else err = "Kanalga chiqmadi: " + (r.description || "noma'lum xato");
    // Faqat kanalga mo'ljallangan post chiqmasa, qoralamaga qaytadi.
    if (!r.ok && !p.tobot) status = "draft";
    if (r.ok) await run(env, "UPDATE posts SET msg=?, chan=?, fileid=? WHERE id=?", msg, chan, fileid, id);
  }
  if (status !== "draft") {
    if (!p.tobot) status = "done";
    else {
      const r = await broadcast(env, p.site, { text: p.text, img: p.img, fileId: fileid, after: cursor, button: button(p) });
      if (r.error) { err = r.error; status = "draft"; }
      else {
        cursor = r.after; fileid = r.fileId; sent += r.sent; failed += r.failed; wait = r.wait;
        if (r.done) status = "done";
        if (wait) lock = Date.now() + wait * 1000;
      }
    }
  }
  await run(env, "UPDATE posts SET status=?, cursor=?, sent=?, failed=?, msg=?, chan=?, fileid=?, err=?, lock=? WHERE id=?", status, cursor, sent, failed, msg, chan, fileid, err, lock, id);
  return { done: status === "done" || status === "draft", sent, failed, err, wait, status, toch: p.toch, tobot: p.tobot, msg };
}
// Cloudflare har daqiqada chaqiradi: vaqti kelgan postning navbatdagi bo'lagi yuboriladi.
export async function duePosts(env) {
  await run(env, POSTS_SCHEMA);
  const now = Date.now();
  const p = (await all(env, "SELECT id FROM posts WHERE status IN ('wait','send') AND at<=? AND lock<? ORDER BY at LIMIT 1", now, now))[0];
  if (!p) return;
  const r = await stepPost(env, p.id);
  if (r.status && r.done && env.TELEGRAM_CHAT_ID) await tg(env, "sendMessage", { chat_id: env.TELEGRAM_CHAT_ID, text: r.status === "done"
    ? ["✅ Post №" + p.id + " joylandi.", r.toch && r.msg ? "Kanalga chiqdi." : null, r.tobot ? "Botda " + r.sent + " kishiga yuborildi." : null, r.err || null].filter(Boolean).join("\n")
    : "⚠️ Post №" + p.id + " joylanmadi. " + r.err });
}
export const listPosts = env => all(env, "SELECT id,text,toch,tobot,at,status,sent,failed,msg,err,img<>'' AS hasimg FROM posts ORDER BY (status='done'), CASE WHEN status='done' THEN -at ELSE at END LIMIT 60");
export const getPost = async (env, id) => (await all(env, "SELECT id,text,img,btn,url,toch,tobot,at,status FROM posts WHERE id=?", id))[0] || null;
export async function deletePost(env, id, fromChannel) {
  const p = (await all(env, "SELECT msg,chan FROM posts WHERE id=?", id))[0];
  if (fromChannel && p?.msg > 0 && !await tg(env, "deleteMessage", { chat_id: p.chan, message_id: p.msg })) throw new PostError("Kanaldan o'chmadi. Botda \"xabarlarni o'chirish\" huquqi borligini tekshiring yoki kanalda qo'lda o'chiring.");
  await run(env, "DELETE FROM posts WHERE id=?", id);
}
