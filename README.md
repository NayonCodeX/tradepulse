# 📈 TradePulse — Live Market Analyzer

> **অটো মার্কেট অ্যানালাইজার।** লাইভ চার্ট নিজে পড়ে, ইন্ডিকেটর হিসাব করে, নিজে নিজে **BUY / SELL সিগন্যাল** দেয় — সব সময় ঢাকা সময় (UTC+6) অনুযায়ী।

🌐 **Live site:** https://tradepulse-nayoncodex.vercel.app/

---

## ✨ কী আছে

- **লাইভ চার্ট (TradingView)** — সব পেয়ারের আসল লাইভ চার্ট, EMA 9/21 লাইনসহ
- **অটো সিগন্যাল ইঞ্জিন** — RSI(14), MACD, EMA 9/21, Bollinger, ATR থেকে নিজে নিজে BUY/SELL + কনফিডেন্স % বের করে
- **সব পেয়ার** — EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CAD, NZD/USD, সোনা (XAU/USD), BTC/USD, ETH/USD
- **Quotex OTC পেয়ার** — OTCharts key বসালে EURUSD_otc, GBPUSD_otc, USDJPY_otc, XAUUSD_otc-এর লাইভ প্রাইস + সিগন্যাল
- **ঢাকা সময়** — লাইভ ঘড়ি, সেশন (সিডনি/টোকিও/লন্ডন/নিউইয়র্ক) খোলা-বন্ধ, ফরেক্স বন্ধের দিন (শনি-রবি)
- **অটো রিফ্রেশ** — ক্রিপ্টো ৩০ সেকেন্ডে, ফরেক্স TradingView লাইভ

## 📥 Download

**Everyone can download it — completely free:**

- **ZIP:** [https://github.com/NayonCodeX/tradepulse/archive/refs/heads/main.zip](https://github.com/NayonCodeX/tradepulse/archive/refs/heads/main.zip)
- Just open `index.html` in a browser — no install, no server needed.

## 🔑 Quotex OTC ডেটা কীভাবে চালু করবে

1. **otcharts.com**-এ যাও, ফ্রি অ্যাকাউন্ট খোলো
2. অ্যাকাউন্ট পেজ থেকে API key বানাও
3. TradePulse সাইটে নিচের বক্সে key বসিয়ে **সেভ করো**

key শুধু তোমার নিজের ডিভাইসে থাকে (localStorage) — আর কোথাও পাঠানো হয় না, শুধু otcharts.com থেকে ডেটা আনতে ব্যবহার হয়। **Quotex লগইন কখনো চাওয়া হয় না** — এই টুল ট্রেড করে না, অর্ডার দেয় না।

## 📊 ডেটা কোথা থেকে আসে

| ডেটা | উৎস | key লাগে? |
|---|---|---|
| লাইভ চার্ট + অ্যানালাইসিস | TradingView (official widgets) | না |
| ক্রিপ্টো প্রাইস + ক্যান্ডেল | Binance পাবলিক API | না |
| ফরেক্স রেট | exchangerate-api (ফ্রি) | না |
| সোনার প্রাইস | gold-api (ফ্রি) | না |
| Quotex OTC ক্যান্ডেল | OTCharts | হ্যাঁ — তোমার ফ্রি key |

ফরেক্স পেয়ারের সিগন্যাল TradingView অ্যানালাইসিস থেকে আসে (ফ্রি key ছাড়া ফরেক্স ক্যান্ডেল পাওয়া যায় না বলে নিজের ইঞ্জিন সেখানে চলে না — পেজেই এটা লেখা থাকে)।

## ⚠️ সত্যি কথা (পড়ো)

- **কোনো ইন্ডিকেটর বা সিগন্যাল ১০০% নিশ্চয়তা দেয় না।** সিগন্যাল মানে সম্ভাবনা, গ্যারান্টি না।
- এই টুল শুধু অ্যানালাইসিস দেখায় — ট্রেড করে না, Quotex-এ অর্ডার দেয় না।
- ট্রেডের সিদ্ধান্ত তোমার নিজের। এটা financial advice না।

## 🙏 Credit

Made by **Nayon Ahamed · NayonCodeX**
- GitHub: https://github.com/NayonCodeX
- Facebook: https://facebook.com/NayonAhamedOfficial
