# Tanklar Jangi — loyiha yo'riqnomasi

Brauzerda o'ynaladigan jamoaviy onlayn 3D tank o'yini (Node.js + `ws` serveri, Three.js klienti).

## Kelishuvlar
- Foydalanuvchi o'zbekcha yozadi: javoblar va o'yin interfeysi matni **o'zbek tilida**.
- Grafika va tovush **protsedurali** (kod bilan): tashqi model, rasm yoki audio fayl qo'shilmaydi.
- Professional yondashuv: ballistika, relyef va detallar real va aniq bo'lsin.
- Commit va push faqat foydalanuvchi so'raganda. Commit xabari oxiriga Co-Authored-By qatori qo'shiladi.

## Tuzilma
- `shared/` — server va klient uchun bir xil deterministik kod: `map.js` (ikki xarita: `valley`, `desert`; `useMap(id)` faol xaritani almashtiradi), `physics.js`, `constants.js`.
- `server/` — avtoritar simulyatsiya (30 Hz, snapshot 15 Hz). Har bir xarita uchun alohida `Game` xonasi. `bots.js` — botlar.
- `public/js/` — klient: `main.js` (tarmoq, bashorat, sikl, xarita yuklovchi), `menu.js`, `hud.js`, `props.js` / `desertProps.js`, `environment.js` / `desertEnv.js`, `textures.js`, `effects.js`, `touch.js` (telefon).
- `test/sim.js` — brauzersiz tekshiruv: ikkala xonada botlar jang qiladi (`npm test`).

## Ishga tushirish
`npm install`, `npm start` → http://localhost:3000. `.claude/launch.json` da `tanklar` preview konfiguratsiyasi bor.

## Joylashuv
- Jonli: https://tanks-war.onrender.com (`/healthz`), repo: https://github.com/otabeck-tursunov/claude-tanks-war, branch `main`.
- Render xizmati `tanks-war` (bepul reja, Frankfurt) repo URL orqali qo'lda ulangan. Push avtomatik deploy qiladimi — Render panelida tekshiring; bo'lmasa «Manual Deploy» kerak.
