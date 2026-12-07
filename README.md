# Tanklar Jangi

Brauzerda o'ynaladigan jamoaviy onlayn 3D tank o'yini. Barcha modellar, teksturalar va tovushlar kod bilan yaratilgan: tashqi model, rasm yoki audio fayl yo'q.

## Ishga tushirish

```powershell
npm install
```

```powershell
npm start
```

So'ng brauzerda `http://localhost:3000` manzilini oching.

- **Bir tarmoqdagi do'stlar:** server ishga tushganda chiqadigan `Mahalliy tarmoqda: http://...` manzilini bering (Windows brandmaueri ruxsat so'rashi mumkin).
- **Internet orqali:** [JOYLASHTIRISH.md](JOYLASHTIRISH.md) qo'llanmasiga qarang.
- **Botlarsiz:** `BOTS=0` muhit o'zgaruvchisi. Odatda har jamoa botlar bilan 4 tankgacha to'ldiriladi.

## Boshqa kompyuterda davom ettirish

1. [Node.js](https://nodejs.org) 20 yoki yangisini o'rnating, `git` bo'lishi kerak.
2. Loyihani oling va ishga tushiring:

```powershell
git clone https://github.com/otabeck-tursunov/claude-tanks-war.git
```

```powershell
cd claude-tanks-war
```

```powershell
npm install
```

```powershell
npm test
```

3. Claude Code bilan davom ettirsangiz, loyiha papkasini oching: `CLAUDE.md` avtomatik o'qiladi (kelishuvlar va tuzilma shu yerda).
4. Render'dagi jonli xizmat repoga bog'langan; yangi kompyuterda alohida sozlash shart emas. GitHub'ga push qilish uchun `git`/`gh` da hisobingizga kiring.

## O'yin qoidalari

Ikki jamoa (Qizil va Ko'k), jang 10 daqiqa yoki 1000 ochkogacha.

| Harakat | Ochko |
|---|---|
| Dushman tankini yo'q qilish | +25 |
| Markaziy minorani ushlab turish | +2.5 / soniya |

### Xaritalar

Menyuda xarita tanlanadi; har bir xaritaning o'z jangi (xonasi) va hisobi bor.

- **Eski Vodiy** — yashil vodiy, ikki daryo, tog' qishloqlari: o'rta masofa va to'siqlar.
- **Qizilqum** — cho'l: qum barxanlari, quruq o'zan, ikkita voha, karvonsaroy va markazdagi ziggurat; ochiq maydon va uzoq masofa. Palma, kaktus, chodir va sinch uylar yo'q qilinadi yoki bosib o'tiladi.

### Tanklar

| Tank | Turi | Kuchli tomoni |
|---|---|---|
| Lochin | yengil | tezlik, tez o'qlash |
| Yo'lbars | o'rta | muvozanat |
| Alpomish | og'ir | zirh va zarba |

### Mexanikalar

- **Yo'nalishli zirh:** old tomon kam, orqa tomon ko'p zarar oladi.
- **Rikoshet:** zirhteshar snaryad qiya tekkanda sakrab ketadi.
- **Ballistika:** snaryad tez uchadi (zirhteshar 330 m/s, fugas 230 m/s) va yoy bo'ylab tushadi; sariq doira stvol hozir qayerga tegishini ko'rsatadi.
- **Aniqlik:** o'qlar normal taqsimot bilan sochiladi. Harakat, burilish va minora aylanishi sochilishni oshiradi, to'xtab turganda stvol tinchlanadi. Nishon markazidagi doira sochilish kattaligini ko'rsatadi (yashil: aniq).
- **Buziladigan muhit:** uylar, devorlar, daraxtlar, yashiklar buziladi; bochkalar portlaydi.
- **Qobiliyatlar:** nitro, tutun pardasi, ta'mirlash, zarar yetkazib to'ldiriladigan aviazarba.
- **Bonuslar:** ta'mir, tez o'qlash, qalqon, aviazarba quvvati.
- **Daryolar:** kechib o'tsa bo'ladi, lekin tank sekinlashadi.

## Boshqaruv

| Tugma | Vazifa |
|---|---|
| W A S D | harakat |
| Sichqoncha (yoki strelkalar) | nishon |
| Chap tugma (yoki Ctrl / J) | o't ochish |
| O'ng tugma | mo'ljal (zoom) |
| G'ildirakcha | kamera masofasi |
| Shift / Space | nitro / tormoz |
| 1 / 2 | zirhteshar / fugas |
| E / R / F | tutun / ta'mir / aviazarba |
| Tab / Enter / M | jadval / chat / tovush |

## Tuzilishi

```
server/    HTTP + WebSocket, o'yin simulyatsiyasi (30 Hz), botlar
shared/    xarita, fizika, sozlamalar (server va klient uchun bir xil)
public/    klient: render, protsedurali modellar, effektlar, HUD, tovush
test/      brauzersiz bot janglari tekshiruvi (npm test)
```

Server avtoritar: zarar, to'qnashuv va hisob faqat serverda hal qilinadi. Klient o'z tankini oldindan bashorat qiladi, boshqa tanklarni interpolatsiya qiladi.
