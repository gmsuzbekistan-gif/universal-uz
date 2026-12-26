# UNIVERSAL.UZ

Kichik marketpleys: katalog, savat, buyurtma, sotuvchi so'rovlari, parolli boshqaruv paneli (`/admin`) va Telegram xabarnomasi.
Cloudflare Workers + D1 da, bepul tarif limitlari doirasida ishlaydi.

## Telegram bot

`TELEGRAM_BOT_TOKEN` va `TELEGRAM_CHAT_ID` qo'shing, so'ng `/admin` da **Botni ulash** tugmasini bosing.

## Joylash

1. dash.cloudflare.com → **Workers & Pages → Create → Import a repository** → `universal-uz`.
2. Loyiha nomi `universal-uz` bo'lsin. Build buyrug'i bo'sh, deploy buyrug'i `npx wrangler deploy`.
3. Loyiha **Settings → Variables and Secrets** bo'limida **Secret** qo'shing:
   - `ADMIN_PASSWORD` (kamida 10 belgi)
   - ixtiyoriy: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
   - ixtiyoriy: `TELEGRAM_CHANNEL` (masalan `@kanalim`; bot kanalda administrator bo'lsin)

Ma'lumotlar bazasi birinchi joylashda avtomatik yaratiladi (Cloudflare'ning beta imkoniyati).
`main` tarmog'iga har bir push saytni avtomatik yangilaydi.

Parol va tokenlarni hech qachon kodga yozmang.
