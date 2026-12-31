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
  if (!$("chanForm").contains(document.activeElement)) { $("chanForm").elements.channel.value = d.channel; $("chanForm").elements.must.checked = d.must; }
  if (!$("aiForm").contains(document.activeElement)) { $("aiForm").elements.on.checked = !d.ai.off; $("aiForm").elements.info.value = d.ai.info || ""; }
  $("panel").hidden = false; $("login").hidden = true; $("refresh").hidden = false;
  const s = d.stats, when = t => new Date(t).toLocaleDateString("ru-RU");
  $("stats").replaceChildren(...[["Yangi buyurtmalar", d.orders.filter(o => !o.status).length, "hot"], ["Jami buyurtmalar", s.orders], ["Yakunlangan savdo", som(s.sales), "wide"], ["Bugungi tashriflar", s.today], ["7 kunlik tashriflar", s.week], ["Bot foydalanuvchilari", s.users], ["Havolaga o'tish: bugun", s.confirmToday], ["Havolaga o'tish: jami", s.confirmAll]].map(([name, v, kind]) => {
    const c = el("div", "stat " + (kind || "")); c.append(el("small", null, name), el("b", null, String(v))); return c;
  }));
  data = d;
  badge("orders", d.orders.filter(o => !o.status).length);
  badge("goods", d.products.filter(p => !p.approved).length);
  drawOrders(); drawProducts();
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
function drawProducts() {
  const q = $("q").value.trim().toLowerCase();
  // Tasdiq kutayotganlar tepada turadi.
  const list = data.products.filter(p => p.name.toLowerCase().includes(q)).sort((a, b) => (a.approved === 0 ? 0 : 1) - (b.approved === 0 ? 0 : 1));
  $("products").replaceChildren(...list.map(p => {
    const c = el("article", "item"), top = el("div", "goods"), info = el("div", "info"), foot = el("div", "actions");
    const pic = p.img ? Object.assign(el("img", "thumb"), { src: p.img, alt: "" }) : el("span", "thumb", p.name.slice(0, 1).toUpperCase());
    const state = p.approved === 2 ? "Tasdiqlangan (saytda emas)" : p.approved ? "Saytda" : "Tasdiq kutmoqda";
    info.append(el("b", null, p.name), el("div", "price", som(p.price)), ...(p.oldprice > p.price ? [el("div", "sm", "Chegirma, eski narx: " + som(p.oldprice))] : []), el("div", "sm", p.cat + " · " + p.seller + (p.pics?.length ? " · " + (p.pics.length + 1) + " ta rasm" : "")), el("span", "tag " + (p.approved ? "t2" : "t0"), state));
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
function open(p) {
  editing = p; $("form").reset(); $("fmsg").textContent = "";
  if (p) for (const k of ["name", "price", "oldprice", "cat", "seller", "url", "descr"]) $("form").elements[k].value = p[k] || "";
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
// Xabar 20 tadan yuboriladi. Internet uzilsa, qayta bosilganda to'xtagan joyidan davom etadi.
let castState = null, castImg = "";
const castData = async () => {
  const f = $("castFile").files[0];
  return { text: $("castForm").elements.text.value.trim(), img: f ? await shrink(f, 1000) : castImg };
};
$("castFile").onchange = () => { castImg = ""; };
const castBusy = on => { $("castTest").disabled = $("castAll").disabled = on; };
$("castTest").onclick = async () => {
  if (!$("castForm").reportValidity()) return;
  castBusy(true);
  if (await act(async () => send("/api/admin/broadcast", { ...await castData(), test: true }), "castmsg")) $("castmsg").textContent = "Sinov xabari Telegram'ingizga yuborildi.";
  castBusy(false);
};
async function castRun() {
  castBusy(true);
  const ok = await act(async () => {
    const d = await castData(), key = d.text + d.img;
    if (castState?.key !== key) castState = { key, after: 0, fileId: "", sent: 0, failed: 0 };
    for (;;) {
      $("castmsg").textContent = "Yuborilmoqda… " + castState.sent + " ta. Sahifani yopmang.";
      const r = await send("/api/admin/broadcast", { ...d, after: castState.after, fileId: castState.fileId });
      Object.assign(castState, { after: r.after, fileId: r.fileId, sent: castState.sent + r.sent, failed: castState.failed + r.failed });
      if (r.done) break;
      if (r.wait) await new Promise(done => setTimeout(done, r.wait * 1000));
    }
  }, "castmsg");
  if (ok) {
    $("castmsg").textContent = "Tayyor. Yuborildi: " + castState.sent + (castState.failed ? ", yetib bormadi: " + castState.failed + " (botni bloklaganlar bo'lishi mumkin)" : "") + ".";
    castState = null; castImg = ""; $("castForm").reset();
  } else $("castmsg").textContent += " \"Hammaga yuborish\"ni qayta bossangiz, davom etadi.";
  castBusy(false);
}
$("castForm").onsubmit = e => { e.preventDefault(); if (confirm("Xabar BARCHA bot foydalanuvchilariga yuborilsinmi?")) castRun(); };
const saveBanner = async data => {
  if (await act(async () => { await send("/api/admin/banner", await data()); $("bannerFile").value = ""; await load(); }, "banmsg")) $("banmsg").textContent = "Saqlandi.";
};
$("bannerForm").onsubmit = e => { e.preventDefault(); saveBanner(async () => { const f = $("bannerFile").files[0]; return { img: f ? await bannerData(f) : "", url: $("bannerForm").elements.url.value }; }); };
$("bannerDel").onclick = () => confirm("Banner o'chirilsinmi?") && saveBanner(async () => ({ remove: true }));
$("login").onsubmit = e => { e.preventDefault(); password = $("pw").value; act(load); };
$("social").onsubmit = async e => { e.preventDefault(); if (await act(() => send("/api/admin/social", Object.fromEntries(new FormData($("social")))), "socmsg")) $("socmsg").textContent = "Saqlandi."; };
$("adpay").onsubmit = async e => { e.preventDefault(); if (await act(() => send("/api/admin/adpay", Object.fromEntries(new FormData($("adpay")))), "admsg")) $("admsg").textContent = "Saqlandi."; };
$("chanForm").onsubmit = async e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData($("chanForm")));
  if (await act(() => send("/api/admin/channel", d), "chmsg")) $("chmsg").textContent = d.must ? "Saqlandi. Majburiy obuna YOQILDI (bot egasiga qo'llanmaydi, boshqa akkauntdan sinang)." : "Saqlandi. Majburiy obuna o'chirilgan.";
};
$("bot").onclick = async () => { if (await act(() => send("/api/admin/bot", {}), "botmsg")) $("botmsg").textContent = "Bot ulandi. Telegram'da botingizga /start yozing."; };
$("refresh").onclick = () => act(load);
$("add").onclick = () => open(null);
$("close").onclick = () => $("formD").close();
$("form").onsubmit = async e => {
  e.preventDefault();
  let saved, d;
  const tell = $("tell").checked;
  const ok = await act(async () => {
    d = Object.fromEntries(new FormData($("form"))), f = $("file").files[0];
    d.img = f ? await shrink(f) : editing?.img || "";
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
  // Yangi mahsulot haqida xabar "Xabar" bo'limi orqali yuboriladi.
  castImg = d.img; $("castFile").value = "";
  $("castForm").elements.text.value = ["🆕 " + (d.name || "").trim(), som(Number(d.price)), d.descr ? d.descr.slice(0, 300) : "", location.origin + "/?p=" + saved.id].filter(Boolean).join("\n");
  show("cast");
  if (confirm("Mahsulot haqida BARCHA obunachilarga xabar yuborilsinmi?")) castRun();
};
