const $ = id => document.getElementById(id);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const btn = (x, f, c) => { const b = el("button", c, x); b.type = "button"; b.onclick = f; return b; };
const som = n => n.toLocaleString("ru-RU") + " so'm";
const STAT = ["Yangi", "Yuborildi", "Yakunlandi", "Bekor qilindi"];
let password = "", editing = null;

async function send(url, data) {
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(password)));
  const r = await fetch(url, { method: data ? "POST" : "GET", headers: { "x-admin-password": b64 }, body: data && JSON.stringify(data) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
const act = async (fn, out = "msg") => { try { await fn(); $(out).textContent = ""; return true; } catch (e) { $(out).textContent = e.message || "Xatolik."; return false; } };
async function load() {
  const d = await send("/api/admin/data");
  if (!$("cat").options.length) $("cat").append(...d.cats.map(c => el("option", null, c)));
  for (const i of $("social").querySelectorAll("input")) if (document.activeElement !== i) i.value = d.social[i.name] || "";
  const ban = await send("/api/banner");
  $("bannerNow").hidden = !ban.img; $("bannerDel").hidden = !ban.img;
  if (ban.img) $("bannerNow").src = ban.img;
  if (document.activeElement !== $("bannerForm").elements.url) $("bannerForm").elements.url.value = ban.url || "";
  for (const i of $("adpay").querySelectorAll("input")) if (document.activeElement !== i) i.value = d.ad?.[i.name] || "";
  if (!$("chanForm").contains(document.activeElement)) { $("chanForm").elements.channel.value = d.channel; $("chanForm").elements.must.checked = d.must; $("chanForm").elements.auto.checked = d.autopost; }
  if (!$("aiForm").contains(document.activeElement)) { $("aiForm").elements.on.checked = !d.ai.off; $("aiForm").elements.info.value = d.ai.info || ""; }
  $("panel").hidden = false; $("login").hidden = true; $("refresh").hidden = false;
  const s = d.stats, when = t => new Date(t).toLocaleDateString("ru-RU");
  $("stats").replaceChildren(...[["Yangi buyurtmalar", d.orders.filter(o => !o.status).length, "hot"], ["Jami buyurtmalar", s.orders], ["Yakunlangan savdo", som(s.sales), "wide"], ["Bugungi tashriflar", s.today], ["7 kunlik tashriflar", s.week], ["Bot foydalanuvchilari", s.users], ["Havolaga o'tish: bugun", s.confirmToday], ["Havolaga o'tish: jami", s.confirmAll]].map(([name, v, kind]) => {
    const c = el("div", "stat " + (kind || "")); c.append(el("small", null, name), el("b", null, String(v))); return c;
  }));
  $("clicks").replaceChildren(...d.clicks.map((p, i) => { const c = el("div", "item"); c.append(el("b", null, (i + 1) + ". " + p.name), el("div", "sm", "7 kunda: " + p.week + " · jami: " + p.total)); return c; }));
  if (!d.clicks.length) $("clicks").append(empty("Hali bosish yo'q. Sanash bugundan boshlandi."));
  if (!$("contest").contains(document.activeElement)) { $("contest").elements.prize.value = d.contest.prize || ""; $("contest").elements.goal.value = d.contest.goal || ""; }
  $("leaders").replaceChildren(...d.leaders.map((u, i) => { const c = el("div", "item"); c.append(el("b", null, (i + 1) + ". " + u.name), el("div", "sm", (u.username ? "@" + u.username + " · " : "") + u.n + " ta do'st")); return c; }));
  data = d;
  if (!$("payout").contains(document.activeElement)) { $("payout").elements.rate.value = d.payout.rate || ""; $("payout").elements.min.value = d.payout.min || ""; }
  if (!$("adprice").contains(document.activeElement)) { $("adprice").elements.chan.value = d.adprice.chan || ""; $("adprice").elements.bot.value = d.adprice.bot || ""; }
  const ads_ = d.adorders.filter(a => !a.status).length;
  $("adSum").textContent = ads_ ? ads_ + " ta ariza tasdiq kutmoqda" : "Narxlar va reklama arizalari";
  const judge = (a, ok) => confirm(ok ? "Reklama joylansinmi?" : "Ariza rad etilsinmi?") && act(async () => { const r = await send("/api/admin/adorder", { id: a.id, ok }); await load(); alert(r.message); }, "apmsg");
  $("adorders").replaceChildren(...d.adorders.map(a => {
    const c = el("div", "item");
    c.append(el("b", null, "№" + a.id + " · " + som(a.price) + " · " + (a.name || "Ismsiz")), el("div", null, a.note), Object.assign(el("a", null, a.url), { href: a.url, target: "_blank", rel: "noopener" }), el("div", "sm", ({ chan: "Kanal", bot: "Bot", all: "Kanal + bot" })[a.pkg] + " · " + (a.paid === "card" ? "karta (cheki Telegramda)" : "balansdan") + " · " + ["Kutmoqda", "Tasdiqlandi", "Rad etildi"][a.status]));
    if (!a.status) { const foot = el("div", "actions"); foot.append(btn("✅ Tasdiqlash", () => judge(a, true), "main"), btn("Rad etish", () => judge(a, false), "danger")); c.append(foot); }
    return c;
  }));
  const open_ = d.withdraws.filter(w => !w.status).length;
  $("paySum").textContent = open_ ? open_ + " ta ariza to'lov kutmoqda" : d.payout.rate ? "Bir do'st uchun " + som(d.payout.rate) : "O'chirilgan";
  const decide = (w, status) => confirm(status === 1 ? som(w.sum) + " kartaga o'tkazildimi?" : "Ariza rad etilsinmi?") && act(async () => { await send("/api/admin/withdraw", { id: w.id, status }); await load(); }, "paymsg");
  $("withdraws").replaceChildren(...d.withdraws.map(w => {
    const c = el("div", "item");
    c.append(el("b", null, som(w.sum) + " · " + (w.name || "ID " + w.tg) + (w.username ? " @" + w.username : "")), el("div", null, w.card), el("div", "sm", w.friends + " ta do'st · " + when(w.t) + " · " + ["Kutmoqda", "To'landi", "Rad etildi"][w.status]));
    if (!w.status) { const foot = el("div", "actions"); foot.append(btn("✅ To'landi", () => decide(w, 1), "main"), btn("Rad etish", () => decide(w, 2), "danger")); c.append(foot); }
    return c;
  }));
  badge("orders", d.orders.filter(o => !o.status).length);
  badge("goods", d.products.filter(p => !p.approved).length);
  drawOrders(); drawProducts();
  $("postFrom").replaceChildren(...[{ id: 0, name: "Tanlanmagan" }, ...d.products.filter(p => p.approved)].map(p => { const o = el("option", null, p.name); o.value = p.id; return o; }));
  await loadPosts();
  const wait = d.reviews.filter(r => !r.ok).length;
  badge("goods", d.products.filter(p => !p.approved).length + wait);
  $("revSum").textContent = d.reviews.length ? d.reviews.length + " ta sharh, " + wait + " tasi tasdiq kutmoqda" : "Hozircha sharh yo'q";
  const review = data => act(async () => { await send("/api/admin/review", data); await load(); });
  $("reviews").replaceChildren(...d.reviews.map(r => {
    const c = el("div", "item"), foot = el("div", "actions");
    if (!r.ok) foot.append(btn("Saytga chiqarish", () => review({ id: r.id }), "main"));
    else foot.append(el("span", "tag t2", "Saytda"));
    foot.append(btn("O'chirish", () => confirm("Sharh o'chirilsinmi?") && review({ id: r.id, remove: true }), "danger"));
    c.append(el("b", null, "★".repeat(r.stars) + " " + r.name), el("div", "sm", r.product), el("div", null, r.text), foot);
    return c;
  }));
  $("users").replaceChildren(...d.users.map(u => {
    const c = el("div", "item user"), info = el("div", "info");
    info.append(el("b", null, u.name || "Ismsiz"), u.username ? Object.assign(el("a", null, "@" + u.username), { href: "https://t.me/" + encodeURIComponent(u.username), target: "_blank", rel: "noopener" }) : el("div", "sm", "ID " + u.id), el("div", "sm", "Qo'shilgan: " + when(u.first) + " · Oxirgi: " + when(u.seen) + " · Buyurtma: " + u.orders + " · Taklif qilgan: " + u.invited));
    c.append(el("span", "ava", (u.name || "?").slice(0, 1).toUpperCase()), info);
    return c;
  }));
  if (!d.users.length) $("users").append(empty("Hozircha foydalanuvchi yo'q. Botga /start yozilganda shu yerda ko'rinadi."));
}
let data = { orders: [], products: [] }, filter = -1;
const empty = x => el("p", "empty", x);
const badge = (tab, n) => { $("n-" + tab).textContent = n; $("n-" + tab).hidden = !n; };
function drawOrders() {
  $("ofilter").replaceChildren(...["Hammasi", ...STAT].map((name, i) => {
    const b = btn(name, () => { filter = i - 1; drawOrders(); });
    b.setAttribute("aria-pressed", filter === i - 1);
    return b;
  }));
  const list = data.orders.filter(o => filter < 0 || o.status === filter);
  $("orders").replaceChildren(...list.map(o => {
    const c = el("article", "item order s" + o.status), head = el("div", "row"), foot = el("div", "row"), sel = el("select");
    sel.setAttribute("aria-label", "Holati");
    STAT.forEach((s, i) => { const op = el("option", null, s); op.value = i; sel.append(op); });
    sel.value = o.status;
    sel.onchange = async () => { if (await act(() => send("/api/admin/status", { id: o.id, status: Number(sel.value) }))) act(load); };
    head.append(el("b", null, "№" + o.id + " · " + o.name), el("span", "tag t" + o.status, STAT[o.status]));
    foot.append(el("div", "price", som(o.total)), sel);
    c.append(head, Object.assign(el("a", null, o.phone), { href: "tel:" + o.phone.replace(/[^+\d]/g, "") }), el("div", null, o.addr), el("div", "sm", o.items.map(i => i.name + " × " + i.k).join(", ")), el("div", "sm", new Date(o.created).toLocaleString("ru-RU")), foot);
    return c;
  }));
  if (!list.length) $("orders").append(empty("Bu yerda buyurtma yo'q."));
}
// Rasmi yo'q mahsulotlarga AI rasm chizadi; rasmga "namuna" deb yozib qo'yiladi.
const noImage = () => data.products.filter(p => p.approved === 1 && !p.img);
async function sample(src) {
  const bytes = Uint8Array.from(atob(src.split(",")[1]), c => c.charCodeAt(0));
  const img = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" })), c = document.createElement("canvas");
  c.width = c.height = 600;
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0, 600, 600);
  x.fillStyle = "rgba(0,0,0,.65)"; x.fillRect(0, 558, 600, 42);
  x.fillStyle = "#fff"; x.font = "600 22px sans-serif"; x.textAlign = "center"; x.fillText("Namuna rasm (AI) · haqiqiy ko'rinishi farq qilishi mumkin", 300, 586, 580);
  return c.toDataURL("image/jpeg", 0.8);
}
$("fill").onclick = async () => {
  const list = noImage();
  if (!confirm(list.length + " ta mahsulotga AI rasm qo'yilsinmi? Rasmda \"namuna\" yozuvi bo'ladi.")) return;
  $("fill").disabled = true;
  let n = 0;
  const ok = await act(async () => {
    for (const p of list) {
      $("fillmsg").textContent = "Rasm chizilmoqda: " + (n + 1) + " / " + list.length + " — " + p.name;
      const { img } = await send("/api/admin/image", { prompt: ("Internet do'kon uchun mahsulot surati, oq fonda, matnsiz: " + p.name + ". " + (p.descr || "")).slice(0, 500) });
      await send("/api/admin/fill", { id: p.id, img: await sample(img) });
      n++;
    }
  }, "fillmsg");
  const error = $("fillmsg").textContent;
  await act(load);
  $("fillmsg").textContent = n + " ta mahsulotga rasm qo'yildi." + (ok ? "" : " " + error);
  $("fill").disabled = false;
};
function drawProducts() {
  $("fill").hidden = !noImage().length; $("fill").textContent = "🎨 Rasmsiz " + noImage().length + " ta mahsulotga AI rasm qo'yish";
  const q = $("q").value.trim().toLowerCase();
  // Tasdiq kutayotganlar tepada turadi.
  const list = data.products.filter(p => p.name.toLowerCase().includes(q)).sort((a, b) => (a.approved === 0 ? 0 : 1) - (b.approved === 0 ? 0 : 1));
  $("products").replaceChildren(...list.map(p => {
    const c = el("article", "item"), top = el("div", "goods"), info = el("div", "info"), foot = el("div", "actions");
    const pic = p.img ? Object.assign(el("img", "thumb"), { src: p.img, alt: "" }) : el("span", "thumb", p.name.slice(0, 1).toUpperCase());
    const state = p.approved === 1 && p.soldout ? "Vaqtincha yo'q" : p.approved === 2 ? "Tasdiqlangan (saytda emas)" : p.approved ? "Saytda" : "Tasdiq kutmoqda";
    info.append(el("b", null, p.name), el("div", "price", som(p.price)), ...(p.oldprice > p.price ? [el("div", "sm", "Chegirma, eski narx: " + som(p.oldprice))] : []), el("div", "sm", p.cat + " · " + p.seller + (p.pics?.length ? " · " + (p.pics.length + 1) + " ta rasm" : "")), el("span", "tag " + (p.approved && !p.soldout ? "t2" : "t0"), state));
    top.append(pic, info);
    c.append(top);
    if (!p.approved && p.place) c.append(el("div", "sm", "Qayerga: " + p.place.split(",").map(k => ({ site: "Sayt", channel: "Telegram kanal", instagram: "Instagram", youtube: "YouTube", both: "Sayt, Telegram kanal" })[k] || k).join(", ")));
    if (p.chek) {
      const proof = el("details");
      proof.append(el("summary", null, "To'lov chekini ko'rish"), Object.assign(el("img", "preview"), { src: p.chek, alt: "To'lov cheki" }));
      c.append(proof);
    }
    foot.append(btn(p.approved ? "Tahrirlash" : "Ko'rib tasdiqlash", () => open(p), p.approved ? "" : "main"),
      btn("O'chirish", () => confirm(p.name + " o'chirilsinmi?") && act(async () => { await send("/api/admin/delete", { id: p.id }); await load(); }), "danger"));
    c.append(foot);
    if (p.approved === 1) c.append(btn(p.soldout ? "✅ Sotuvga qaytarish" : "⛔ Tugadi (vaqtincha yo'q)", () => act(async () => { await send("/api/admin/stock", { id: p.id, soldout: !p.soldout }); await load(); }), "wide"));
    if (p.approved === 1 && !p.soldout) c.append(btn(data.deal === p.id ? "🔥 Kun mahsuloti: olib tashlash" : "🔥 Kun mahsuloti qilish", () => act(async () => { const on = data.deal !== p.id; await send("/api/admin/deal", { id: on ? p.id : 0 }); await load(); alert(on ? "🔥 " + p.name + " — kun mahsuloti qilindi. Saytning eng tepasida va bot menyusida chiqadi." : "Kun mahsuloti olib tashlandi."); }), "wide"));
    return c;
  }));
  if (!list.length) $("products").append(empty(q ? "Bunday mahsulot topilmadi." : "Hozircha mahsulot yo'q."));
}
$("q").oninput = drawProducts;
$("aiForm").onsubmit = async e => { e.preventDefault(); if (await act(() => send("/api/admin/ai", Object.fromEntries(new FormData($("aiForm")))), "aimsg")) $("aimsg").textContent = "Saqlandi."; };
$("aiTest").onclick = async () => {
  let answer;
  $("aiTest").disabled = true; $("aimsg").textContent = "O'ylayapti…";
  if (await act(async () => { answer = (await send("/api/admin/aitest", { q: $("aiq").value })).answer; }, "aimsg")) $("aimsg").textContent = answer;
  $("aiTest").disabled = false;
};
$("aiq").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("aiTest").click(); } };
$("export").onclick = async () => {
  $("export").disabled = true;
  if (await act(() => send("/api/admin/export", {}), "exmsg")) $("exmsg").textContent = "Fayl Telegram'ingizga yuborildi.";
  $("export").disabled = false;
};
function show(tab) {
  for (const s of document.querySelectorAll("[data-page]")) s.hidden = s.dataset.page !== tab;
  for (const b of $("tabs").children) b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
  scrollTo(0, 0);
}
for (const b of $("tabs").children) b.onclick = () => show(b.dataset.tab);
for (const b of document.querySelectorAll("[data-go]")) b.onclick = () => show(b.dataset.go);
for (const b of document.querySelectorAll("[data-add]")) b.onclick = () => open(null);
show("home");
// Oynada chizilgan, hali saqlanmagan AI rasm.
let drawn = "";
const showPic = src => { $("pic").hidden = !src; if (src) $("pic").src = src; else $("pic").removeAttribute("src"); };
$("file").onchange = async () => { drawn = ""; const f = $("file").files[0]; showPic(f ? await shrink(f) : editing?.img); };
$("draw").onclick = async () => {
  const el = $("form").elements, name = el.name.value.trim(), target = editing;
  if (!name) { $("fmsg").textContent = "Avval mahsulot nomini yozing."; return; }
  $("draw").disabled = true; $("fmsg").textContent = "Rasm chizilmoqda…";
  const ok = await act(async () => {
    const { img } = await send("/api/admin/image", { prompt: ("Internet do'kon uchun mahsulot surati, oq fonda, matnsiz: " + name + ". " + el.descr.value).slice(0, 500) });
    const done = await sample(img);
    if (editing !== target) return;
    drawn = done; $("file").value = ""; showPic(done);
  }, "fmsg");
  if (ok && drawn) $("fmsg").textContent = "Rasm tayyor. Qo'yish uchun \"Saqlash\"ni bosing.";
  $("draw").disabled = false;
};
function open(p) {
  editing = p; drawn = ""; $("form").reset(); $("fmsg").textContent = ""; showPic(p?.img);
  if (p) for (const k of ["name", "price", "oldprice", "cat", "seller", "url", "video", "descr", "name_ru", "descr_ru"]) $("form").elements[k].value = p[k] || "";
  $("clearBox").hidden = !p?.pics?.length;
  $("picCount").textContent = p?.pics?.length || 0;
  $("formD").showModal();
}
const shrink = async (file, max = 600) => {
  const img = await createImageBitmap(file), s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = img.width * s; c.height = img.height * s;
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
};
// GIF harakati saqlanishi uchun kichraytirilmaydi.
const bannerData = file => {
  if (file.type !== "image/gif") return shrink(file, 1200);
  if (file.size > 1048576) throw new Error("GIF 1 MB dan oshmasin.");
  return new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(file); });
};
// Post bo'limi. Obunachilarga 20 tadan yuboriladi; sahifa yopilsa, server davom ettiradi.
let postId = 0, postImg = "", posts = [], pfilter = 0;
const PSTAT = { draft: ["Qoralama", "t0"], wait: ["Rejalashtirilgan", "t1"], send: ["Yuborilmoqda", "t1"], done: ["Joylangan", "t2"] };
const pf = () => $("postForm").elements;
function preview() {
  const f = pf(), text = f.text.value, max = postImg ? 1000 : 3500;
  $("postCount").textContent = text.length + " / " + max;
  $("prevText").textContent = text || "Post matni shu yerda ko'rinadi.";
  $("prevImg").hidden = !postImg; $("postNoImg").hidden = !postImg;
  if (postImg) $("prevImg").src = postImg;
  $("prevBtn").hidden = !(f.btn.value && f.url.value); $("prevBtn").textContent = f.btn.value;
}
function fillPost(p, id) {
  $("postForm").reset();
  postId = id; postImg = p?.img || "";
  if (p) {
    for (const k of ["text", "btn", "url"]) pf()[k].value = p[k] || "";
    pf().toch.checked = !!p.toch; pf().tobot.checked = !!p.tobot;
    if (p.status === "wait") $("postAt").value = new Date(p.at - new Date(p.at).getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
  }
  $("postHead").textContent = id ? "Post №" + id + " ni tahrirlash" : "Yangi post";
  $("postmsg").textContent = "";
  preview();
}
const formData = () => ({ ...Object.fromEntries(new FormData($("postForm"))), img: postImg, id: postId });
const postBusy = on => { for (const b of $("postForm").querySelectorAll("button")) b.disabled = on; };
async function loadPosts() {
  posts = (await send("/api/admin/posts")).posts;
  drawPosts();
}
async function postRun(id) {
  for (;;) {
    const r = await send("/api/admin/post/run", { id });
    if (r.done) return r;
    $("postmsg").textContent = "Yuborilmoqda… " + r.sent + " ta.";
    if (r.wait) await new Promise(done => setTimeout(done, r.wait * 1000));
  }
}
const report = r => r.status === "draft" ? r.err : ["Joylandi.", r.tobot ? "Botda yuborildi: " + r.sent + (r.failed ? ", yetib bormadi: " + r.failed : "") + "." : "", r.err || ""].filter(Boolean).join(" ");
async function submitPost(mode, ask) {
  if (!$("postForm").reportValidity()) return;
  const d = { ...formData(), mode };
  if (mode === "later") {
    if (!$("postAt").value) { $("postmsg").textContent = "Avval vaqtni tanlang."; return; }
    d.at = new Date($("postAt").value).getTime();
  }
  if (ask && !confirm(ask)) return;
  postBusy(true);
  let note = "";
  const ok = await act(async () => {
    const { id } = await send("/api/admin/post", d);
    postId = id;
    if (mode === "now") note = report(await postRun(id));
    else note = mode === "later" ? "Rejalashtirildi. Vaqti kelganda o'zi joylanadi." : "Qoralama saqlandi.";
  }, "postmsg");
  const error = $("postmsg").textContent;
  if (ok) fillPost(null, 0);
  await act(loadPosts);
  $("postmsg").textContent = ok ? note : error;
  postBusy(false);
}
function drawPosts() {
  const tabs = [["Hammasi"], ["Rejalashtirilgan", "wait", "send"], ["Qoralama", "draft"], ["Joylangan", "done"]];
  $("pfilter").replaceChildren(...tabs.map(([name], i) => {
    const b = btn(name, () => { pfilter = i; drawPosts(); });
    b.setAttribute("aria-pressed", pfilter === i);
    return b;
  }));
  const list = posts.filter(p => !pfilter || tabs[pfilter].slice(1).includes(p.status));
  const edit = (p, copy) => act(async () => {
    const full = (await send("/api/admin/post?id=" + p.id)).post;
    fillPost(copy ? { ...full, status: "draft" } : full, copy ? 0 : p.id);
    scrollTo(0, 0);
  }, "postmsg");
  const remove = (p, channel) => confirm(channel ? "Post kanaldan ham o'chirilsinmi?" : "Post ro'yxatdan o'chirilsinmi?") && act(async () => { await send("/api/admin/post/delete", { id: p.id, channel }); await loadPosts(); }, "postmsg");
  $("posts").replaceChildren(...list.map(p => {
    const c = el("article", "item"), head = el("div", "row"), foot = el("div", "actions many"), [name, tone] = PSTAT[p.status];
    head.append(el("b", null, "№" + p.id + (p.hasimg ? " · 🖼" : "")), el("span", "tag " + tone, name));
    const where = [p.toch ? "Kanal" : "", p.tobot ? "Bot" : ""].filter(Boolean).join(" + ") || "Joy tanlanmagan";
    c.append(head, el("div", "clip", p.text), el("div", "sm", where + " · " + new Date(p.at).toLocaleString("ru-RU") + (p.tobot && p.sent ? " · " + p.sent + " kishiga yetdi" : "")));
    if (p.err) c.append(el("div", "sm", "⚠️ " + p.err));
    if (p.status === "draft" || p.status === "wait") foot.append(btn("Tahrirlash", () => edit(p), "main"));
    if (p.status === "send") foot.append(btn("Davom ettirish", () => act(async () => { const note = report(await postRun(p.id)); await loadPosts(); $("msg").textContent = note; }, "postmsg"), "main"));
    foot.append(btn("Nusxa olish", () => edit(p, true)), btn("O'chirish", () => remove(p, false), "danger"));
    if (p.msg > 0) foot.append(btn("Kanaldan o'chirish", () => remove(p, true), "danger"));
    c.append(foot);
    return c;
  }));
  if (!list.length) $("posts").append(empty("Bu yerda post yo'q."));
  badge("post", posts.filter(p => p.status === "wait" || p.status === "send").length);
}
$("postForm").oninput = e => { if (!["postFile", "postFrom", "postPrompt"].includes(e.target.id)) preview(); };
$("postFile").onchange = () => act(async () => { const f = $("postFile").files[0]; if (f) { postImg = await shrink(f, 1000); preview(); } }, "postmsg");
$("postDraw").onclick = async () => {
  const prompt = $("postPrompt").value.trim();
  if (!prompt) { $("postmsg").textContent = "Rasmda nima bo'lishini yozing."; return; }
  postBusy(true); $("postmsg").textContent = "Rasm yaratilmoqda…";
  if (await act(async () => {
    const { img } = await send("/api/admin/image", { prompt });
    const bytes = Uint8Array.from(atob(img.split(",")[1]), c => c.charCodeAt(0));
    postImg = await shrink(new Blob([bytes], { type: "image/jpeg" }), 1000);
    $("postFile").value = ""; preview();
  }, "postmsg")) $("postmsg").textContent = "Tayyor. Yoqmasa, qayta bosing.";
  postBusy(false);
};
$("postPrompt").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("postDraw").click(); } };
$("postNoImg").onclick = () => { postImg = ""; $("postFile").value = ""; preview(); };
$("postFrom").onchange = () => {
  const p = data.products.find(x => x.id === Number($("postFrom").value));
  if (!p) return;
  pf().text.value = [p.name, som(p.price) + (p.oldprice > p.price ? " (eski narx: " + som(p.oldprice) + ")" : ""), p.descr || ""].filter(Boolean).join("\n\n");
  pf().btn.value = "🛒 Buyurtma berish"; pf().url.value = p.url || location.origin + "/?p=" + p.id;
  postImg = p.img || ""; $("postFile").value = ""; preview();
};
$("postForm").onsubmit = e => { e.preventDefault(); submitPost("now", "Post hozir joylansinmi?"); };
$("postLater").onclick = () => submitPost("later");
$("postDraft").onclick = () => submitPost("draft");
$("postTest").onclick = async () => {
  if (!$("postForm").reportValidity()) return;
  postBusy(true);
  if (await act(() => send("/api/admin/post/test", formData()), "postmsg")) $("postmsg").textContent = "Sinov posti Telegram'ingizga yuborildi.";
  postBusy(false);
};
$("postCopy").onclick = async () => {
  const text = [pf().text.value, pf().url.value].filter(Boolean).join("\n\n");
  try { await navigator.clipboard.writeText(text); $("postmsg").textContent = "Nusxalandi. Instagram yoki YouTube'ga qo'ying."; }
  catch { pf().text.select(); $("postmsg").textContent = "Matn belgilandi, qo'lda nusxalang."; }
};
$("postNew").onclick = () => fillPost(null, 0);
preview();
const saveBanner = async data => {
  if (await act(async () => { await send("/api/admin/banner", await data()); $("bannerFile").value = ""; await load(); }, "banmsg")) $("banmsg").textContent = "Saqlandi.";
};
$("bannerForm").onsubmit = e => { e.preventDefault(); saveBanner(async () => { const f = $("bannerFile").files[0]; return { img: f ? await bannerData(f) : "", url: $("bannerForm").elements.url.value }; }); };
$("bannerDel").onclick = () => confirm("Banner o'chirilsinmi?") && saveBanner(async () => ({ remove: true }));
$("login").onsubmit = e => { e.preventDefault(); password = $("pw").value; act(load); };
$("social").onsubmit = async e => { e.preventDefault(); if (await act(() => send("/api/admin/social", Object.fromEntries(new FormData($("social")))), "socmsg")) $("socmsg").textContent = "Saqlandi."; };
$("adpay").onsubmit = async e => { e.preventDefault(); if (await act(() => send("/api/admin/adpay", Object.fromEntries(new FormData($("adpay")))), "admsg")) $("admsg").textContent = "Saqlandi."; };
$("adprice").onsubmit = async e => {
  e.preventDefault();
  if (await act(async () => { await send("/api/admin/adprice", Object.fromEntries(new FormData($("adprice")))); document.activeElement.blur(); await load(); }, "apmsg")) $("apmsg").textContent = "Saqlandi.";
};
$("payout").onsubmit = async e => {
  e.preventDefault();
  if (await act(async () => { await send("/api/admin/payout", Object.fromEntries(new FormData($("payout")))); document.activeElement.blur(); await load(); }, "paymsg")) $("paymsg").textContent = "Saqlandi.";
};
$("contest").onsubmit = async e => {
  e.preventDefault();
  if (await act(async () => { await send("/api/admin/contest", Object.fromEntries(new FormData($("contest")))); await load(); }, "comsg")) { $("comsg").textContent = "Saqlandi."; $("contest").elements.restart.checked = false; }
};
$("chanForm").onsubmit = async e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData($("chanForm")));
  if (await act(() => send("/api/admin/channel", d), "chmsg")) $("chmsg").textContent = d.must ? "Saqlandi. Majburiy obuna YOQILDI (bot egasiga qo'llanmaydi, boshqa akkauntdan sinang)." : "Saqlandi. Majburiy obuna o'chirilgan.";
};
$("bot").onclick = async () => { if (await act(() => send("/api/admin/bot", {}), "botmsg")) $("botmsg").textContent = "Bot ulandi. Telegram'da botingizga /start yozing."; };
$("refresh").onclick = () => act(load);
$("add").onclick = () => open(null);
$("close").onclick = () => $("formD").close();
$("translate").onclick = async () => {
  const f = $("form").elements;
  if (!f.name.value.trim()) { $("fmsg").textContent = "Avval mahsulot nomini yozing."; return; }
  $("translate").disabled = true; $("fmsg").textContent = "Tarjima qilinmoqda…";
  let r;
  if (await act(async () => { r = await send("/api/admin/translate", { name: f.name.value, descr: f.descr.value }); }, "fmsg")) {
    f.name_ru.value = r.name_ru; f.descr_ru.value = r.descr_ru;
    $("fmsg").textContent = "Tarjimani tekshirib, Saqlash tugmasini bosing.";
  }
  $("translate").disabled = false;
};
$("form").onsubmit = async e => {
  e.preventDefault();
  let saved, d;
  const f = () => $("file").files[0];
  const tell = $("tell").checked;
  const ok = await act(async () => {
    d = Object.fromEntries(new FormData($("form")));
    d.img = f() ? await shrink(f()) : drawn || editing?.img || "";
    if (editing) d.id = editing.id;
    const files = [...$("more").files];
    if (files.length > 4) throw new Error("Qo'shimcha rasm 4 tadan oshmasin.");
    d.more = await Promise.all(files.map(x => shrink(x)));
    d.clearPics = $("clearPics").checked;
    saved = await send("/api/admin/product", d);
  }, "fmsg");
  if (!ok) return;
  $("formD").close(); act(load);
  if (!tell) return;
  // Yangi mahsulot haqida post "Post" bo'limida tayyorlanadi.
  fillPost({ img: d.img, text: ["🆕 " + (d.name || "").trim(), som(Number(d.price)), d.descr ? d.descr.slice(0, 300) : ""].filter(Boolean).join("\n"), btn: "Ko'rish", url: location.origin + "/p/" + saved.id, tobot: 1 }, 0);
  show("post");
  submitPost("now", "Mahsulot haqida BARCHA obunachilarga xabar yuborilsinmi?");
};
