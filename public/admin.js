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
  $("panel").hidden = false; $("login").hidden = true;
  const s = d.stats, when = t => new Date(t).toLocaleDateString("ru-RU");
  $("stats").replaceChildren(...[["Bugungi tashriflar", s.today], ["7 kunlik tashriflar", s.week], ["Bot foydalanuvchilari", s.users], ["Buyurtmalar", s.orders], ["Havolaga o'tish: bugun", s.confirmToday], ["Havolaga o'tish: jami", s.confirmAll], ["Yakunlangan savdo", som(s.sales)]].map(([name, v]) => {
    const c = el("div", "card"); c.append(el("div", "sm", name), el("div", "price", String(v))); return c;
  }));
  $("users").replaceChildren(...d.users.map(u => {
    const c = el("div", "card");
    c.append(el("b", null, u.name || "Ismsiz"), u.username ? Object.assign(el("a", null, "@" + u.username), { href: "https://t.me/" + encodeURIComponent(u.username), target: "_blank", rel: "noopener" }) : el("div", "sm", "ID: " + u.id), el("div", "sm", "Buyurtmalar: " + u.orders), el("div", "sm", "Qo'shilgan: " + when(u.first)), el("div", "sm", "Oxirgi faollik: " + when(u.seen)));
    return c;
  }));
  if (!d.users.length) $("users").append(el("p", "sm", "Hozircha foydalanuvchi yo'q. Botga /start yozilganda shu yerda ko'rinadi."));
  $("orders").replaceChildren(...d.orders.map(o => {
    const c = el("div", "card"), sel = el("select");
    sel.setAttribute("aria-label", "Holati");
    STAT.forEach((s, i) => { const op = el("option", null, s); op.value = i; sel.append(op); });
    sel.value = o.status;
    sel.onchange = () => act(() => send("/api/admin/status", { id: o.id, status: Number(sel.value) }));
    c.append(el("b", null, "№" + o.id + " · " + o.name), el("div", null, o.phone), el("div", null, o.addr), el("div", null, o.items.map(i => i.name + " × " + i.k).join(", ")), el("div", "price", som(o.total)), el("div", "sm", new Date(o.created).toLocaleString("ru-RU")), sel);
    return c;
  }));
  if (!d.orders.length) $("orders").append(el("p", "sm", "Hozircha buyurtma yo'q."));
  $("products").replaceChildren(...d.products.map(p => {
    const c = el("div", "card");
    const del = btn("O'chirish", () => confirm(p.name + " o'chirilsinmi?") && act(async () => { await send("/api/admin/delete", { id: p.id }); await load(); }));
    c.append(el("b", null, p.name), el("div", null, som(p.price) + " · " + p.cat), el("div", "sm", p.seller), el("div", "sm", p.approved === 2 ? "Tasdiqlangan (saytda emas): " + p.place : p.approved ? "Saytda" : "Tasdiq kutmoqda: " + (p.place || "site")), ...(p.chek ? [el("div", "sm", "To'lov cheki:"), Object.assign(el("img"), { src: p.chek, alt: "To'lov cheki", className: "preview" })] : []), btn(p.approved ? "Tahrirlash" : "Ko'rib tasdiqlash", () => open(p), p.approved ? "" : "main"), del);
    return c;
  }));
  if (!d.products.length) $("products").append(el("p", "sm", "Hozircha mahsulot yo'q."));
}
function open(p) {
  editing = p; $("form").reset(); $("fmsg").textContent = "";
  if (p) for (const k of ["name", "price", "cat", "seller", "url", "descr"]) $("form").elements[k].value = p[k] || "";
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
let castState = null;
const castData = async () => {
  const f = $("castFile").files[0];
  return { text: $("castForm").elements.text.value.trim(), img: f ? await shrink(f, 1000) : "" };
};
const castBusy = on => { $("castTest").disabled = $("castAll").disabled = on; };
$("castTest").onclick = async () => {
  if (!$("castForm").reportValidity()) return;
  castBusy(true);
  if (await act(async () => send("/api/admin/broadcast", { ...await castData(), test: true }), "castmsg")) $("castmsg").textContent = "Sinov xabari Telegram'ingizga yuborildi.";
  castBusy(false);
};
$("castForm").onsubmit = async e => {
  e.preventDefault();
  if (!confirm("Xabar BARCHA bot foydalanuvchilariga yuborilsinmi?")) return;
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
    castState = null; $("castForm").reset();
  } else $("castmsg").textContent += " \"Hammaga yuborish\"ni qayta bossangiz, davom etadi.";
  castBusy(false);
};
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
  const ok = await act(async () => {
    const d = Object.fromEntries(new FormData($("form"))), f = $("file").files[0];
    d.img = f ? await shrink(f) : editing?.img || "";
    if (editing) d.id = editing.id;
    await send("/api/admin/product", d);
  }, "fmsg");
  if (ok) { $("formD").close(); act(load); }
};
