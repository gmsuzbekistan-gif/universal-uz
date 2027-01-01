// Ilovani o'rnatish: Chrome taklif bersa shu oynadan, bo'lmasa qo'lda o'rnatish yo'riqnomasi.
navigator.serviceWorker?.register("/sw.js").catch(() => {});
let prompt_;
const appBtn = document.getElementById("appBtn");
const installed = matchMedia("(display-mode: standalone)").matches || /tgWebApp/.test(location.hash) || !!window.TelegramWebviewProxy;
appBtn.hidden = installed;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt_ = e; });
addEventListener("appinstalled", () => { appBtn.hidden = true; });
appBtn.onclick = async () => {
  if (!prompt_) return document.getElementById("appD").showModal();
  prompt_.prompt();
  await prompt_.userChoice;
  prompt_ = null;
};
if (new URLSearchParams(location.search).has("install") && !installed) document.getElementById("appD").showModal();
