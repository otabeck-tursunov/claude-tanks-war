# Internetga joylashtirish

## A. Tez yo'l: o'z kompyuteringizdan (Cloudflare Quick Tunnel)

Hisob ochish shart emas. Kompyuteringiz yoniq turishi kerak.

1. `cloudflared` dasturini bir marta o'rnating, so'ng terminalni qayta oching:

```powershell
winget install --id Cloudflare.cloudflared
```

2. Birinchi terminalda o'yin serverini ishga tushiring:

```powershell
npm start
```

3. Ikkinchi terminalda tunnel oching:

```powershell
cloudflared tunnel --url http://localhost:3000
```

4. Chiqqan `https://....trycloudflare.com` manzilini do'stlaringizga yuboring.

Cheklovlar: manzil har safar o'zgaradi, `cloudflared` yopilsa ishlamay qoladi, ishlash kafolati yo'q (sinov uchun mo'ljallangan). Manzilni bilgan har kim kira oladi.

## B. Doimiy manzil: Render.com

Loyihada tayyor `render.yaml` bor (Frankfurt mintaqasi, bepul tarif).

1. [github.com](https://github.com/new) da bo'sh repozitoriya oching (yopiq bo'lsa ham bo'ladi).
2. Loyiha papkasida quyidagilarni bajaring. `FOYDALANUVCHI` o'rniga GitHub nomingizni yozing:

```powershell
git init -b main
```

```powershell
git add .
```

```powershell
git commit -m "Tanklar Jangi"
```

```powershell
git remote add origin https://github.com/FOYDALANUVCHI/tanklar-jangi.git
```

```powershell
git push -u origin main
```

3. [dashboard.render.com](https://dashboard.render.com) ga kiring, **New → Blueprint** ni tanlang va repozitoriyani ulang.
4. Yig'ilish tugagach `https://...onrender.com` manzili beriladi.

Keyingi yangilanishlar: o'zgarishlarni commit qilib `git push` qilasiz.

Bepul tarif cheklovlari ([Render hujjati](https://render.com/docs/free)):

- 15 daqiqa hech kim bo'lmasa server uxlaydi; uyg'onishi taxminan 1 daqiqa.
- Oyiga 750 soat.
- Server istalgan payt qayta ishga tushishi mumkin (joriy jang yo'qoladi).
- Protsessor quvvati kichik. Ko'p o'yinchida sekinlashsa, pullik tarifga o'ting.

## C. O'z serveringiz (VPS, Docker)

```powershell
docker build -t tanklar-jangi .
```

```powershell
docker run -d --restart unless-stopped -p 3000:3000 --name tanklar tanklar-jangi
```

HTTPS uchun oldiga Caddy yoki Nginx qo'ying; `/ws` yo'lida WebSocket o'tishiga ruxsat bo'lishi kerak.

## Bilib qo'ying

- **Bitta jang xonasi:** bir serverda bitta jang, ko'pi bilan 16 o'yinchi. Serverning bir nechta nusxasini yoqmang: o'yinchilar turli janglarga bo'linib ketadi.
- **Trafik:** sinovda bir o'yinchiga taxminan 13 KB/s (soatiga ~45 MB).
- **Ping:** server o'yinchilarga qanchalik yaqin bo'lsa, shuncha yaxshi.
- **Holat tekshiruvi:** `/healthz` manzili serverdagi o'yinchilar sonini ko'rsatadi.

## Sozlamalar (muhit o'zgaruvchilari)

| O'zgaruvchi | Ma'nosi | Standart |
|---|---|---|
| `PORT` | server porti | 3000 |
| `BOTS` | `0` bo'lsa botlarsiz | yoqilgan |
