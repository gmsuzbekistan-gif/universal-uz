const $ = id => document.getElementById(id);
translatePage();
$("langBtn").textContent = lang === "ru" ? "🌐 O'zbekcha" : "🌐 Русский";
$("langBtn").onclick = () => {
  const next = lang === "ru" ? "uz" : "ru", url = new URL(location.href);
  try { localStorage.setItem("lang", next); } catch {}
  url.searchParams.set("lang", next); location.replace(url);
};
// Do'kon Telegram ichida ochilsa, imzolangan ma'lumot manzilda keladi.
const tgData = new URLSearchParams(location.hash.slice(1)).get("tgWebAppData") || "";
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const btn = (x, f, c) => { const b = el("button", c, x); b.type = "button"; b.onclick = f; return b; };
const som = n => n.toLocaleString("ru-RU") + " " + t("so'm");
const off = p => p.oldprice > p.price ? Math.max(1, Math.round((1 - p.price / p.oldprice) * 100)) : 0;
const SORT = { cheap: (a, b) => a.price - b.price, dear: (a, b) => b.price - a.price, sale: (a, b) => off(b) - off(a) };
const SALE = "🔥 Chegirmalar";
let products = [], cats = [], cat = "Barchasi", cart = {};
try { cart = JSON.parse(localStorage.getItem("cart")) || {}; } catch {}
let fav = [];
try { fav = JSON.parse(localStorage.getItem("fav")) || []; } catch {}
const toggleFav = id => { fav = fav.includes(id) ? fav.filter(x => x !== id) : [...fav, id]; try { localStorage.setItem("fav", JSON.stringify(fav)); } catch {} draw(); };
const FAV = "❤️ Sevimlilar";
// Ulashilgan havola (?p=ID) ochilsa, o'sha mahsulot birinchi turadi.
const shared = Number(new URLSearchParams(location.search).get("p")) || 0;
// Bir nechta rasm barmoq bilan suriladi.
function gallery(p) {
  const first = el("img"); first.src = p.img || "/api/pic/" + p.pics[0]; first.alt = p.name;
  const rest = (p.img ? p.pics : p.pics.slice(1)).map(id => Object.assign(el("img"), { src: "/api/pic/" + id, alt: p.name, loading: "lazy" }));
  if (!rest.length) return first;
  const box = el("div", "gallery"), track = el("div", "track"), n = el("span", "count", "1/" + (rest.length + 1));
  track.append(first, ...rest);
  track.onscroll = () => { n.textContent = Math.round(track.scrollLeft / track.clientWidth) + 1 + "/" + (rest.length + 1); };
  // Kompyuterda bosilsa, keyingi rasmga o'tadi.
  track.onclick = () => { const end = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2; track.scrollTo({ left: end ? 0 : track.scrollLeft + track.clientWidth, behavior: "smooth" }); };
  box.append(track, n);
  return box;
}
// Sharhlar oynasi.
let reviewFor = 0;
async function reviews(p) {
  reviewFor = p.id; $("revTitle").textContent = p.name; $("rmsg").textContent = ""; $("revList").replaceChildren(el("p", "sm", t("Yuklanmoqda…"))); $("revD").showModal();
  try {
    const d = await send("/api/reviews?p=" + p.id);
    if (reviewFor !== p.id) return;
    $("revList").replaceChildren(...d.reviews.map(r => { const c = el("div", "review"); c.append(el("b", null, r.name), el("span", "stars", "★".repeat(r.stars) + "☆".repeat(5 - r.stars)), el("div", null, r.text)); return c; }));
    if (!d.reviews.length) $("revList").append(el("p", "sm", t("Hali sharh yo'q. Birinchi bo'lib yozing.")));
  } catch { $("revList").replaceChildren(el("p", "sm", t("Sharhlarni yuklab bo'lmadi."))); }
}
const rate = p => btn(p.reviews ? "⭐ " + p.rating + " (" + p.reviews + " " + t("sharh") + ")" : t("☆ Sharh qoldirish"), () => reviews(p), "more");
function tools(p) {
  const row = el("div", "tools"), on = fav.includes(p.id);
  const heart = btn(on ? "❤️" : "🤍", () => toggleFav(p.id));
  heart.setAttribute("aria-label", t("Sevimlilarga qo'shish")); heart.setAttribute("aria-pressed", on);
  const link = "https://t.me/share/url?url=" + encodeURIComponent(location.origin + "/p/" + p.id + (lang === "ru" ? "?lang=ru" : "")) + "&text=" + encodeURIComponent(p.name + " — " + som(p.price));
  row.append(heart, Object.assign(el("a", null, t("↗ Ulashish")), { href: link, target: "_blank", rel: "noopener" }));
  return row;
}
const saveCart = () => { try { localStorage.setItem("cart", JSON.stringify(cart)); } catch {} };

async function send(url, data) {
  const r = await fetch(url, data && { method: "POST", body: JSON.stringify(data) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
function draw() {
  if (cat === FAV && !products.some(p => fav.includes(p.id))) cat = "Barchasi";
  $("chips").replaceChildren(...["Barchasi", ...(products.some(off) ? [SALE] : []), ...(products.some(p => fav.includes(p.id)) ? [FAV] : []), ...cats].map(c => { const b = btn(t(c), () => { cat = c; draw(); }); b.setAttribute("aria-pressed", c === cat); return b; }));
  const s = $("q").value.trim().toLowerCase();
  const list = products.filter(p => (cat === "Barchasi" || (cat === SALE ? off(p) : cat === FAV ? fav.includes(p.id) : p.cat === cat)) && (p.name + " " + (p.uz || p.name_ru || "")).toLowerCase().includes(s));
  if (SORT[$("sort").value]) list.sort(SORT[$("sort").value]);
  // Tugagan mahsulotlar oxirida turadi.
  list.sort((a, b) => (a.soldout || 0) - (b.soldout || 0));
  list.sort((a, b) => (b.id === shared) - (a.id === shared));
  $("grid").replaceChildren(...list.map(p => {
    const card = el("article", "card");
    const pic = p.img || p.pics.length ? gallery(p) : el("div", "pic", p.name[0]);
    if (p.id === shared) card.classList.add("shared");
    const price = el("div", "price", som(p.price));
    if (off(p)) price.append(" ", el("s", "old", som(p.oldprice)), el("span", "off", "-" + off(p) + "%"));
    card.append(pic, tools(p), price, el("div", null, p.name), rate(p), ...(p.descr ? more(p.descr) : []), el("div", "sm", p.seller), p.soldout ? Object.assign(btn(t("Vaqtincha yo'q"), null, "main"), { disabled: true }) : p.url ? btn(t("Buyurtma berish"), () => ask(p), "main") : btn(t("Savatga"), () => change(p.id, 1), "main"));
    return card;
  }));
  $("msg").textContent = list.length ? "" : t(products.length ? "Hech narsa topilmadi." : "Hozircha mahsulot yo'q.");
  drawCart();
}
function ask(p) { $("okLink").dataset.id = p.id; $("okText").textContent = p.name + " — " + som(p.price); $("okLink").href = p.url; $("okD").showModal(); }
// Tavsif kartada 2 qator turadi, "Batafsil" bosilganda ochiladi.
function more(text) {
  const d = el("div", "sm desc", text), b = btn(t("Batafsil"), () => { b.textContent = t(d.classList.toggle("open") ? "Yopish" : "Batafsil"); }, "more");
  return [d, b];
}
function change(id, d) { cart[id] = Math.min(100, (cart[id] || 0) + d); if (cart[id] < 1) delete cart[id]; saveCart(); drawCart(); }
function drawCart() {
  let total = 0, count = 0; const rows = [];
  for (const p of products) {
    const k = cart[p.id]; if (!k || p.soldout) continue;
    total += k * p.price; count += k;
    const r = el("div", "row"); r.append(el("span", null, p.name + " × " + k), btn("−", () => change(p.id, -1)), btn("+", () => change(p.id, 1))); rows.push(r);
  }
  rows.push(el("div", "price", count ? t("Jami: ") + som(total) : t("Savat bo'sh")));
  $("items").replaceChildren(...rows); $("order").hidden = !count; $("cartBtn").textContent = t("Savat (") + count + ")";
}
const shrink = async file => {
  if (!file) return "";
  const img = await createImageBitmap(file), s = Math.min(1, 600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = img.width * s; c.height = img.height * s;
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
};
const picked = () => [...$("places").querySelectorAll("input:checked")].map(i => i.value);
// Faqat egasi yoqqan joylar ko'rsatiladi.
function showPlaces(d) {
  const open = { site: true, channel: d.channel, instagram: !!d.ad?.iprice, youtube: !!d.ad?.yprice };
  for (const l of $("places").querySelectorAll("label")) l.hidden = !open[l.dataset.p];
  $("places").hidden = Object.values(open).filter(Boolean).length < 2;
}
function showPay(ad) {
  if (!ad) return;
  const cost = { site: ad.price, channel: ad.cprice || ad.price, instagram: ad.iprice, youtube: ad.yprice };
  for (const l of $("places").querySelectorAll("label")) if (cost[l.dataset.p]) l.querySelector("em").textContent = som(cost[l.dataset.p]);
  const fee = () => { $("payPrice").textContent = som(picked().reduce((sum, k) => sum + cost[k], 0)); };
  $("places").onchange = fee; $("sell").addEventListener("reset", () => setTimeout(fee)); fee();
  $("payCard").textContent = ad.card.replace(/(\d{4})(?=\d)/g, "$1 ");
  $("payHolder").textContent = ad.holder;
  $("payCopy").onclick = () => navigator.clipboard.writeText(ad.card).then(() => $("payCopy").textContent = t("✅ Nusxalandi")).catch(() => {});
  $("pay").hidden = false; $("total").hidden = false; $("chekBox").hidden = false; $("chek").required = true;
}
function submit(form, out, fn) {
  form.onsubmit = async e => {
    e.preventDefault();
    const b = form.querySelector(".main"); b.disabled = true; $(out).textContent = t("Yuborilmoqda...");
    try { $(out).textContent = await fn(Object.fromEntries(new FormData(form))); form.reset(); }
    catch (err) { $(out).textContent = t(err.message || "Yuborilmadi. Qayta urinib ko'ring."); }
    b.disabled = false;
  };
}
submit($("order"), "omsg", async d => {
  const items = products.filter(p => cart[p.id] && !p.soldout).map(p => ({ id: p.id, k: cart[p.id] }));
  const r = await send("/api/orders", { ...d, items, tg: tgData });
  cart = {}; saveCart(); drawCart();
  return t("Buyurtma №") + r.id + t(" qabul qilindi. Jami: ") + som(r.total);
});
submit($("sell"), "smsg", async d => {
  d.place = picked().join(",");
  d.img = await shrink($("sellImg").files[0]); d.chek = await shrink($("chek").files[0]);
  await send("/api/requests", d); return t("So'rov yuborildi. To'lov tekshirilgach saytda chiqadi.");
});
// Tanlangan rasm darrov ko'rinadi.
for (const id of ["sellImg", "chek"]) {
  const input = $(id), box = input.parentElement, img = box.querySelector("img");
  const show = () => { const f = input.files[0]; URL.revokeObjectURL(img.src); if (f) img.src = URL.createObjectURL(f); img.hidden = !f; box.classList.toggle("has", !!f); };
  input.onchange = show;
  $("sell").addEventListener("reset", () => setTimeout(show));
}
submit($("revForm"), "rmsg", async d => { await send("/api/reviews", { ...d, pid: reviewFor }); return t("Rahmat! Sharhingiz tekshirilgach chiqadi."); });
$("q").oninput = draw;
$("sort").onchange = draw;
$("cartBtn").onclick = () => { $("omsg").textContent = ""; $("cartD").showModal(); };
$("helpBtn").onclick = () => $("helpD").showModal();
$("helpD").addEventListener("close", () => $("helpVideo").pause());
$("sellBtn").onclick = () => { $("smsg").textContent = ""; $("sellD").showModal(); };
$("okLink").onclick = () => fetch("/api/click", { method: "POST", keepalive: true, body: JSON.stringify({ id: Number($("okLink").dataset.id) }) }).catch(() => {}) && setTimeout(() => $("okD").close(), 0);
document.querySelectorAll("[data-x]").forEach(b => b.onclick = () => b.closest("dialog").close());
send("/api/banner").then(d => {
  if (!d.img) return;
  $("banner").querySelector("img").src = d.img;
  if (d.url) $("banner").href = d.url;
  $("banner").hidden = false;
  document.querySelector(".hero").hidden = true; // banner bor bo'lsa, sarlavha takrorlanmaydi
}).catch(() => {});
send("/api/products").then(d => { products = lang === "ru" ? d.products.map(p => ({ ...p, name: p.name_ru || p.name, descr: p.descr_ru || p.descr, uz: p.name })) : d.products; cats = d.cats; showPlaces(d); showPay(d.ad);
  for (const [k, name] of [["telegram", "Telegram"], ["instagram", "Instagram"], ["youtube", "YouTube"]])
    if (d.social[k]) $("social").append(Object.assign(el("a", null, name), { href: d.social[k], target: "_blank", rel: "noopener" }));
  if (d.social.phone) for (const n of d.social.phone.split(",")) $("social").append(Object.assign(el("a", null, "☎️ " + n.trim()), { href: "tel:" + n.replace(/[^+\d]/g, "") }));
  $("cat").append(...cats.map(c => Object.assign(el("option", null, t(c)), { value: c }))); draw(); })
  .catch(() => $("msg").textContent = t("Yuklab bo'lmadi. Sahifani yangilang."));
