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
let products = [], cats = [], cat = "Barchasi", cart = {}, deal = null, bot = "";
try { cart = JSON.parse(localStorage.getItem("cart")) || {}; } catch {}
let fav = [];
try { fav = JSON.parse(localStorage.getItem("fav")) || []; } catch {}
const toggleFav = id => { fav = fav.includes(id) ? fav.filter(x => x !== id) : [...fav, id]; try { localStorage.setItem("fav", JSON.stringify(fav)); } catch {} draw(); const p = products.find(x => x.id === id); if (p && $("prodD").open) openProduct(p); };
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
const ICONS = { "Elektronika": "📱", "Kiyim": "👕", "Uy-ro'zg'or": "🏠", "Oziq-ovqat": "🍎", "Go'zallik": "💄", "Salomatlik": "💊", "Bolalar uchun": "🧸", "Parranda va uy hayvonlari": "🐔", "Qurilish": "🧱", "Avto": "🚗", "Sport": "⚽", "Kitoblar": "📚", "Boshqa": "📦" };
const priceBox = p => {
  const box = el("div", "prices");
  if (off(p)) box.append(el("s", "old", som(p.oldprice)));
  box.append(el("div", "price", som(p.price)));
  return box;
};
const buyButton = p => p.soldout ? Object.assign(btn(t("Vaqtincha yo'q"), null, "main"), { disabled: true })
  : p.url ? btn(t("Buyurtma berish"), () => ask(p), "main")
  : btn(t("Savatga"), () => { change(p.id, 1); $("prodD").close(); }, "main");
function card(p) {
  const box = el("article", "card"), photo = el("div", "photo"), open = btn("", () => openProduct(p), "open");
  const src = p.img || (p.pics.length ? "/api/pic/" + p.pics[0] : "");
  open.append(src ? Object.assign(el("img"), { src, alt: "", loading: "lazy" }) : el("div", "pic", p.name[0]), el("span", "name", p.name));
  const on = fav.includes(p.id), heart = btn(on ? "❤️" : "🤍", () => toggleFav(p.id), "heart");
  heart.setAttribute("aria-label", t("Sevimlilarga qo'shish")); heart.setAttribute("aria-pressed", on);
  photo.append(open, heart);
  if (off(p)) photo.append(el("span", "off", "-" + off(p) + "%"));
  box.append(photo, el("div", "sm", p.reviews ? "⭐ " + p.rating + " (" + p.reviews + ")" : p.cat ? t(p.cat) : ""), priceBox(p), buyButton(p));
  return box;
}
const outside = (href, text) => Object.assign(el("a", "link", text), { href, target: "_blank", rel: "noopener" });
const left = () => { const s = Math.max(0, Math.floor((deal.until - Date.now()) / 1000)); return [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, "0")).join(":"); };
setInterval(() => {
  if (!deal) return;
  if (Date.now() >= deal.until) { deal = null; return drawDeal(); }
  const clock = document.querySelector("#deal time"); if (clock) clock.textContent = left();
}, 1000);
function drawDeal() {
  const p = deal && products.find(x => x.id === deal.id);
  $("deal").hidden = !p || cat !== "Barchasi" || !!$("q").value.trim();
  if (!p) return;
  const head = el("div", "row"), open = btn("", () => openProduct(p), "dealbox"), info = el("span", "info");
  head.append(el("h2", "title", t("🔥 Kun mahsuloti")), el("time", null, left()));
  const src = p.img || (p.pics.length ? "/api/pic/" + p.pics[0] : "");
  info.append(el("b", null, p.name), priceBox(p), ...(off(p) ? [el("span", "off", "-" + off(p) + "%")] : []));
  open.append(src ? Object.assign(el("img"), { src, alt: "" }) : el("span", "pic", p.name[0]), info);
  $("deal").replaceChildren(head, open);
}
function openProduct(p) {
  const pic = p.img || p.pics.length ? gallery(p) : el("div", "pic", p.name[0]);
  $("prodBody").replaceChildren(pic, priceBox(p), el("b", "big", p.name), tools(p), ...(p.descr ? [el("div", "full", p.descr)] : []), ...(p.video ? [outside(p.video, t("🎬 Videoni ko'rish"))] : []), ...(bot ? [outside("https://t.me/" + bot + "?start=w_" + p.id, t("🔔 Narx tushsa xabar ber"))] : []), el("div", "sm", p.seller), rate(p), buyButton(p));
  if (!$("prodD").open) $("prodD").showModal();
}
// Turkum, chegirma yoki sevimlilar tanlanadi va ro'yxat boshiga o'tiladi.
function pick(c) {
  cat = c; draw();
  if (c === "Barchasi") scrollTo({ top: 0, behavior: "smooth" });
  else $("listTitle").scrollIntoView({ behavior: "smooth" });
}
function rail(title, list) {
  const box = el("section", "rail"), row = el("div", "track-row");
  row.append(...list.slice(0, 10).map(card));
  box.append(el("h2", "title", title), row);
  return box;
}
function draw() {
  const s = $("q").value.trim().toLowerCase();
  const count = c => products.filter(p => p.cat === c).length;
  $("cats").replaceChildren(...[...cats].sort((a, b) => count(b) - count(a)).map(c => {
    const b = btn("", () => pick(cat === c ? "Barchasi" : c));
    b.append(el("i", null, ICONS[c] || "📦"), el("span", null, t(c))); b.setAttribute("aria-pressed", c === cat);
    return b;
  }));
  // Mahsulot ko'payganda bosh sahifada alohida qatorlar chiqadi.
  const front = cat === "Barchasi" && !s && products.length >= 8;
  $("rails").replaceChildren(...(front && products.some(off) ? [rail(t("🔥 Chegirmalar"), products.filter(off).sort(SORT.sale))] : []), ...(front ? [rail(t("🆕 Yangi mahsulotlar"), products)] : []));
  drawDeal();
  $("listTitle").textContent = cat === "Barchasi" ? t("Barcha mahsulotlar") : t(cat);
  $("chips").replaceChildren(...["Barchasi", ...(products.some(off) ? [SALE] : []), ...(fav.length || cat === FAV ? [FAV] : [])].map(c => { const b = btn(t(c), () => { cat = c; draw(); }); b.setAttribute("aria-pressed", c === cat); return b; }));
  const list = products.filter(p => (cat === "Barchasi" || (cat === SALE ? off(p) : cat === FAV ? fav.includes(p.id) : p.cat === cat)) && (p.name + " " + (p.uz || p.name_ru || "")).toLowerCase().includes(s));
  if (SORT[$("sort").value]) list.sort(SORT[$("sort").value]);
  // Tugagan mahsulotlar oxirida turadi.
  list.sort((a, b) => (a.soldout || 0) - (b.soldout || 0));
  $("grid").replaceChildren(...list.map(card));
  $("msg").textContent = list.length ? "" : t(!products.length ? "Hozircha mahsulot yo'q." : cat === FAV ? "Sevimlilar bo'sh. Mahsulotdagi 🤍 belgisini bosing." : "Hech narsa topilmadi.");
  drawCart();
}
function ask(p) { $("prodD").close(); $("okLink").dataset.id = p.id; $("okText").textContent = p.name + " — " + som(p.price); $("okLink").href = p.url; $("okD").showModal(); }
function change(id, d) { cart[id] = Math.min(100, (cart[id] || 0) + d); if (cart[id] < 1) delete cart[id]; saveCart(); drawCart(); }
function drawCart() {
  let total = 0, count = 0; const rows = [];
  for (const p of products) {
    const k = cart[p.id]; if (!k || p.soldout) continue;
    total += k * p.price; count += k;
    const r = el("div", "row"); r.append(el("span", null, p.name + " × " + k), btn("−", () => change(p.id, -1)), btn("+", () => change(p.id, 1))); rows.push(r);
  }
  rows.push(el("div", "price", count ? t("Jami: ") + som(total) : t("Savat bo'sh")));
  $("items").replaceChildren(...rows); $("order").hidden = !count; $("cartBtn").textContent = t("Savat (") + count + ")"; $("navCount").textContent = count; $("navCount").hidden = !count;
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
const localize = list => lang === "ru" ? list.map(p => ({ ...p, name: p.name_ru || p.name, descr: p.descr_ru || p.descr, uz: p.name })) : list;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") send("/api/products").then(d => { products = localize(d.products); deal = d.deal; draw(); }).catch(() => {});
});
$("navHome").onclick = () => { $("q").value = ""; pick("Barchasi"); };
$("navFav").onclick = () => pick(FAV);
$("navCart").onclick = () => $("cartBtn").click();
$("navCat").onclick = () => {
  $("catList").replaceChildren(...["Barchasi", ...cats].map(c => {
    const b = btn("", () => { $("catD").close(); pick(c); }, "line"), n = products.filter(p => c === "Barchasi" || p.cat === c).length;
    b.append(el("span", null, (ICONS[c] || "🛍") + "  " + t(c)), el("span", "sm", n));
    return b;
  }));
  $("catD").showModal();
};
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
send("/api/products").then(d => { products = lang === "ru" ? d.products.map(p => ({ ...p, name: p.name_ru || p.name, descr: p.descr_ru || p.descr, uz: p.name })) : d.products; cats = d.cats; deal = d.deal; bot = d.bot; showPlaces(d); showPay(d.ad);
  for (const [k, name] of [["telegram", "Telegram"], ["instagram", "Instagram"], ["youtube", "YouTube"]])
    if (d.social[k]) $("social").append(Object.assign(el("a", null, name), { href: d.social[k], target: "_blank", rel: "noopener" }));
  if (d.social.phone) for (const n of d.social.phone.split(",")) $("social").append(Object.assign(el("a", null, "☎️ " + n.trim()), { href: "tel:" + n.replace(/[^+\d]/g, "") }));
  $("cat").append(...cats.map(c => Object.assign(el("option", null, t(c)), { value: c }))); draw();
  const found = products.find(p => p.id === shared); if (found) openProduct(found); })
  .catch(() => $("msg").textContent = t("Yuklab bo'lmadi. Sahifani yangilang."));
