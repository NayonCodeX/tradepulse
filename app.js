
"use strict";
/* ================= Data model =================
   engine: 'binance' = own engine from live candles
           'tv'      = TradingView TA widget signal (no keyless candle source)
           'otc'     = own engine from OTCharts OTC candles */
const PAIRS = [
  { sym: 'EUR/USD', tv: 'FX:EURUSD', dec: 4, engine: 'tv', fx: 'EUR', inv: true, ccy: 'EUR' },
  { sym: 'GBP/USD', tv: 'FX:GBPUSD', dec: 4, engine: 'tv', fx: 'GBP', inv: true, ccy: 'GBP' },
  { sym: 'USD/JPY', tv: 'FX:USDJPY', dec: 2, engine: 'tv', fx: 'JPY', inv: false, ccy: 'JPY' },
  { sym: 'AUD/USD', tv: 'FX:AUDUSD', dec: 4, engine: 'tv', fx: 'AUD', inv: true, ccy: 'AUD' },
  { sym: 'USD/CAD', tv: 'FX:USDCAD', dec: 4, engine: 'tv', fx: 'CAD', inv: false, ccy: 'CAD' },
  { sym: 'NZD/USD', tv: 'FX:NZDUSD', dec: 4, engine: 'tv', fx: 'NZD', inv: true, ccy: 'NZD' },
  { sym: 'XAU/USD', tv: 'OANDA:XAUUSD', dec: 1, engine: 'tv', gold: true, ccy: 'XAU' },
  { sym: 'BTC/USD', tv: 'BINANCE:BTCUSDT', dec: 0, engine: 'binance', bin: 'BTCUSDT', ccy: 'BTC' },
  { sym: 'ETH/USD', tv: 'BINANCE:ETHUSDT', dec: 0, engine: 'binance', bin: 'ETHUSDT', ccy: 'ETH' },
];
const OTC_PAIRS = [
  { sym: 'EURUSD_otc', label: 'EUR/USD (OTC)', otc: 'EURUSD_otc', dec: 4 },
  { sym: 'GBPUSD_otc', label: 'GBP/USD (OTC)', otc: 'GBPUSD_otc', dec: 4 },
  { sym: 'USDJPY_otc', label: 'USD/JPY (OTC)', otc: 'USDJPY_otc', dec: 2 },
  { sym: 'XAUUSD_otc', label: 'Gold (OTC)', otc: 'XAUUSD_otc', dec: 1 },
];
const TF_MAP = { '1': '1', '5': '5', '15': '15', '60': '60' };
const BIN_TF = { '1': '1m', '5': '5m', '15': '15m', '60': '1h' };
const OTC_TF = { '1': 60, '5': 300, '15': 900, '60': 3600 };
const CONF_W = { '1': 3, '5': 3, '15': 2, '60': 1 }; // confluence weights (short TFs first)
let active = 0, activeOtc = -1, tf = '1', candles = [], otcCandles = {}, otcPrices = {};
let fxRates = null, fxBase = null, fxOpen = {}, otcKey = '';
let soundOn = true, lastStrongAlert = null, lastLogAt = {}, confCache = {}, audioCtx = null;
/* Advanced features state */
let qualityThreshold = 65, earlyAlertOn = true, newsEvents = [], earlyFiredFor = '';
try { qualityThreshold = +(localStorage.getItem('tradepulse_min_score') || 65) || 65; } catch (e) {}
try { earlyAlertOn = localStorage.getItem('tradepulse_early_alert') !== 'off'; } catch (e) {}
try { otcKey = localStorage.getItem('tradepulse_otc_key') || ''; } catch (e) {}
try { soundOn = localStorage.getItem('tradepulse_sound') !== 'off'; } catch (e) {}

const $ = id => document.getElementById(id);
function lsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function fmt(dec, v) { return v == null || isNaN(v) ? '—' : v.toFixed(dec); }
function dhakaParts() {
  const now = new Date();
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(now);
  return { wd: p.find(x => x.type === 'weekday').value, hr: +p.find(x => x.type === 'hour').value };
}
function dhakaTime() {
  return new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
}
function dhakaDateTime(ts) {
  return new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
}

/* ================= Clock / sessions ================= */
function tickClock() {
  const now = new Date();
  $('clock').textContent = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now) + ' (ঢাকা)';
  $('dateline').textContent = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  const { wd, hr } = dhakaParts();
  const st = $('mktStatus');
  st.textContent = '● Quotex OTC ২৪/৭ খোলা';
  st.className = 'market-status open';
  const S = [
    { n: 'সিডনি', open: hr >= 3 && hr < 12, h: 'ভোর ৩টা – দুপুর ১২টা' },
    { n: 'টোকিও', open: hr >= 6 && hr < 15, h: 'সকাল ৬টা – বিকাল ৩টা' },
    { n: 'লন্ডন', open: hr >= 14 && hr < 23, h: 'দুপুর ২টা – রাত ১১টা' },
    { n: 'নিউইয়র্ক', open: hr >= 19 || hr < 4, h: 'সন্ধ্যা ৭টা – ভোর ৪টা' },
  ];
  $('sessions').innerHTML = S.map(s =>
    `<div class="sess"><span class="dot ${s.open ? 'on' : 'off'}"></span><b>${s.n}</b> — ${s.open ? 'খোলা' : 'বন্ধ'}<small>ঢাকা সময়: ${s.h}</small></div>`).join('');
}

/* ================= TradingView widgets ================= */
function tvScript(src, config, container, fallbackText) {
  if (!container) return;
  container.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'tradingview-widget-container';
  const w = document.createElement('div');
  w.className = 'tradingview-widget-container__widget';
  wrap.appendChild(w);
  const s = document.createElement('script');
  s.type = 'text/javascript';
  s.src = src;
  s.async = true;
  s.textContent = JSON.stringify(config);
  s.onerror = () => { container.innerHTML = `<div class="tv-fallback">${fallbackText}</div>`; };
  wrap.appendChild(s);
  container.appendChild(wrap);
}
function loadTV() {
  const p = PAIRS[active];
  if (activeOtc >= 0) return;
  tvScript('https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js', {
    autosize: true, symbol: p.tv, interval: TF_MAP[tf], timezone: 'Asia/Dhaka',
    theme: 'dark', style: '1', locale: 'en', backgroundColor: 'rgba(7, 13, 10, 1)',
    gridColor: 'rgba(46, 46, 46, 0.3)', hide_top_toolbar: false, allow_symbol_change: true,
    studies: ['EMA9@tv-basicstudies', 'EMA21@tv-basicstudies'], support_host: 'https://www.tradingview.com'
  }, $('tvChart'), '📉 লাইভ চার্ট লোড হয়নি — ইন্টারনেট কানেকশন চেক করো, তারপর পেজ রিফ্রেশ করো।');
  tvScript('https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js', {
    interval: TF_MAP[tf] + 'm', width: '100%', isTransparent: true, height: 380,
    symbol: p.tv, showIntervalTabs: true, displayMode: 'multiple', locale: 'en', colorTheme: 'dark'
  }, $('tvTA'), '📊 TradingView অ্যানালাইসিস লোড হয়নি — ইন্টারনেট কানেকশন চেক করো।');
}
function loadCalendar() {
  tvScript('https://s3.tradingview.com/external-embedding/embed-widget-events.js', {
    width: '100%', height: 450, colorTheme: 'dark', isTransparent: true, locale: 'en',
    importanceFilter: '-1,0,1', countryFilter: 'us,eu,gb,jp,au,ca,nz,ch'
  }, $('tvCal'), '📰 নিউজ ক্যালেন্ডার লোড হয়নি — ইন্টারনেট কানেকশন চেক করো, তারপর পেজ রিফ্রেশ করো।');
}

/* ================= Pairs + favorites ================= */
function favs() { return lsGet('tradepulse_favs', []); }
function toggleFav(key, ev) {
  if (ev) ev.stopPropagation();
  let f = favs();
  f = f.includes(key) ? f.filter(x => x !== key) : [...f, key];
  lsSet('tradepulse_favs', f);
  renderPairs();
}
function pairKey(p) { return p.sym; }
function renderPairs() {
  const f = favs();
  const rowHtml = (p, i, isOtc) => {
    const key = isOtc ? p.otc : p.sym;
    const star = f.includes(key) ? '★' : '☆';
    const price = isOtc ? otcPrices[p.otc] : p.price;
    const chg = isOtc ? null : p.chg;
    const src = isOtc ? 'OTCharts লাইভ' : (p.engine === 'binance' ? 'Binance লাইভ' : 'TradingView');
    const act = isOtc ? (i === activeOtc) : (i === active && activeOtc < 0);
    const fn = isOtc ? `selectOtc(${i})` : `selectPair(${i})`;
    return `<div class="pair ${act ? 'active' : ''}" onclick="${fn}">
      <span><span style="color:#ffbf00;cursor:pointer;margin-right:4px" onclick="toggleFav('${key}',event)" title="ওয়াচলিস্টে রাখো">${star}</span><span class="sym">${isOtc ? p.label : p.sym}</span><span class="src">${src}</span></span>
      <span class="prc">${fmt(p.dec, price)}</span>
      <span class="chg ${chg == null ? '' : (chg >= 0 ? 'up' : 'down')}">${chg == null ? '' : (chg >= 0 ? '▲ ' : '▼ ') + Math.abs(chg).toFixed(2) + '%'}</span>
    </div>`;
  };
  const sortFav = arr => {
    const fav = arr.filter((_, i) => f.includes(arr[i].otc || arr[i].sym));
    const rest = arr.filter((_, i) => !f.includes(arr[i].otc || arr[i].sym));
    return { fav, rest };
  };
  if (otcKey) {
    const s = sortFav(OTC_PAIRS);
    $('otcList').innerHTML =
      s.fav.map(p => rowHtml(p, OTC_PAIRS.indexOf(p), true)).join('') +
      s.rest.map(p => rowHtml(p, OTC_PAIRS.indexOf(p), true)).join('');
  } else {
    $('otcList').innerHTML = '<div class="note">OTC ডেটার জন্য নিচের সেটিংসে otcharts.com থেকে ফ্রি key বসাও।</div>';
  }
  const s2 = sortFav(PAIRS);
  $('pairList').innerHTML =
    s2.fav.map(p => rowHtml(p, PAIRS.indexOf(p), false)).join('') +
    s2.rest.map(p => rowHtml(p, PAIRS.indexOf(p), false)).join('');
  renderKeyCta();
}
function renderKeyCta() {
  const cta = $('otcKeyCta'), est = $('otcEstNote');
  if (!cta) return;
  if (otcKey) { cta.style.display = 'none'; if (est) est.style.display = 'none'; return; }
  cta.style.display = '';
  cta.innerHTML = `🔑 <b>OTC key বসাও — এটাই সবচেয়ে বড় জিনিস।</b><br>key ছাড়া OTC পেয়ারের আসল প্রাইস আসে না — সিগন্যাল আসল মার্কেটের অনুমান হয়।<br><button class="btn" style="margin-top:8px;padding:8px 14px;font-size:13px" onclick="openOtcSettings()">key বসাতে যাও →</button>`;
  if (est) {
    est.style.display = '';
    est.innerHTML = '⚠️ <b>key নেই:</b> OTC সিগন্যাল এখন আসল মার্কেটের রেফারেন্স ডেটা থেকে অনুমান করা হয় — Quotex OTC প্রাইসের সঙ্গে হুবহু মিলবে না।';
  }
}
function openOtcSettings() {
  const s = $('secOtc');
  if (s) { s.open = true; s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  const k = $('otcKey'); if (k) k.focus();
}
function selectPair(i) {
  active = i; activeOtc = -1; candles = []; confCache = {};
  $('customChartWrap').style.display = 'none';
  $('tvChart').style.display = '';
  $('tvTA').style.display = '';
  renderPairs(); updateHeader(); loadTV(); refreshEngine(); computeConfluence(); renderPattern();
}
function selectOtc(i) {
  activeOtc = i; active = -1; confCache = {};
  $('tvChart').style.display = 'none';
  $('tvTA').style.display = 'none';
  $('customChartWrap').style.display = '';
  renderPairs(); updateHeader();
  const o = OTC_PAIRS[i];
  candles = otcCandles[o.otc] || [];
  if (candles.length) { drawChart(); updateSignal(candles, 'otc'); renderPattern(); }
  else { setWaiting('OTC ক্যান্ডেল আসছে…'); fetchOtc(); }
  computeConfluence();
}
function updateHeader() {
  const p = activeOtc >= 0 ? OTC_PAIRS[activeOtc] : PAIRS[active];
  const label = activeOtc >= 0 ? p.label : p.sym;
  $('chartSym').textContent = label;
  $('sigSym').textContent = label;
  const hp = $('heroPair'); if (hp) hp.textContent = label;
  const price = activeOtc >= 0 ? otcPrices[p.otc] : p.price;
  $('chartPrc').textContent = fmt(p.dec, price);
  $('chartPrc').className = 'prc';
}

/* ================= Live price polling (keyless) ================= */
async function fetchFx() {
  try {
    const r = await fetch('https://api.exchangerate-api.com/v4/latest/USD');
    const d = await r.json();
    if (!d.rates) return;
    if (!fxBase) fxBase = d.rates;
    fxRates = d.rates;
    PAIRS.forEach(p => {
      if (!p.fx) return;
      const rate = d.rates[p.fx];
      if (!rate) return;
      const v = p.inv ? 1 / rate : rate;
      if (fxOpen[p.sym] == null) fxOpen[p.sym] = v;
      p.price = v;
      p.chg = ((v - fxOpen[p.sym]) / fxOpen[p.sym]) * 100;
    });
    renderPairs(); updateHeader(); renderStrength(); renderHeatmap();
  } catch (e) { /* offline — prices stay "—" */ }
}
async function fetchGold() {
  try {
    const r = await fetch('https://api.gold-api.com/price/XAU');
    const d = await r.json();
    if (d.price) {
      const p = PAIRS.find(x => x.gold);
      if (fxOpen[p.sym] == null) fxOpen[p.sym] = d.price;
      p.price = d.price;
      p.chg = ((d.price - fxOpen[p.sym]) / fxOpen[p.sym]) * 100;
      renderPairs(); updateHeader();
    }
  } catch (e) { /* offline */ }
}
const BIN_HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
async function binGet(path) {
  for (const h of BIN_HOSTS) {
    try {
      const r = await fetch(h + path);
      if (r.ok) return await r.json();
    } catch (e) { /* try next host */ }
  }
  return null;
}
async function fetchCryptoPrices() {
  const d = await binGet('/api/v3/ticker/price?symbols=["BTCUSDT","ETHUSDT"]');
  if (!d || !Array.isArray(d)) return;
  d.forEach(t => {
    const p = PAIRS.find(x => x.bin === t.symbol);
    if (!p) return;
    const v = parseFloat(t.price);
    if (fxOpen[p.sym] == null) fxOpen[p.sym] = v;
    p.price = v;
    p.chg = ((v - fxOpen[p.sym]) / fxOpen[p.sym]) * 100;
  });
  renderPairs(); updateHeader(); renderHeatmap();
}

/* ================= Indicator engine ================= */
function emaArr(data, n) {
  const k = 2 / (n + 1);
  let e = data[0]; const out = [];
  data.forEach(v => { e = v * k + e * (1 - k); out.push(e); });
  return out;
}
function rsi(closes, n = 14) {
  let g = 0, l = 0;
  for (let i = closes.length - n; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) g += d; else l -= d;
  }
  const rs = l === 0 ? 100 : g / l;
  return 100 - 100 / (1 + rs);
}
function rsiSeries(closes, n = 14) {
  const out = [];
  for (let i = n; i < closes.length; i++) out.push(rsi(closes.slice(0, i + 1), n));
  return out;
}
function sma(data, n) {
  const s = data.slice(-n);
  return s.reduce((a, b) => a + b, 0) / s.length;
}
function stddev(data, n) {
  const m = sma(data, n);
  const s = data.slice(-n);
  return Math.sqrt(s.reduce((a, b) => a + (b - m) * (b - m), 0) / n);
}
function macd(closes) {
  const e12 = emaArr(closes, 12), e26 = emaArr(closes, 26);
  const line = closes.map((_, i) => e12[i] - e26[i]);
  const sig = emaArr(line.slice(26), 9);
  const last = line[line.length - 1], lastSig = sig[sig.length - 1];
  return { hist: last - lastSig, bull: last > lastSig };
}
function stochastic(cs, n = 14) {
  const closes = cs.map(c => c.c), highs = cs.map(c => c.h), lows = cs.map(c => c.l);
  const kArr = [];
  for (let i = n - 1; i < cs.length; i++) {
    const hh = Math.max(...highs.slice(i - n + 1, i + 1));
    const ll = Math.min(...lows.slice(i - n + 1, i + 1));
    kArr.push(hh === ll ? 50 : ((closes[i] - ll) / (hh - ll)) * 100);
  }
  const k = kArr[kArr.length - 1];
  const d = sma(kArr, 3);
  return { k, d };
}
function adx(cs, n = 14) {
  if (cs.length < n + 2) return { adx: null, plus: null, minus: null };
  let tr = [], pdm = [], mdm = [];
  for (let i = 1; i < cs.length; i++) {
    const h = cs[i].h, l = cs[i].l, pc = cs[i - 1].c;
    tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    const up = h - cs[i - 1].h, dn = cs[i - 1].l - l;
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
  }
  const wilder = (arr) => {
    let s = arr.slice(0, n).reduce((a, b) => a + b, 0);
    const out = [s];
    for (let i = n; i < arr.length; i++) { s = s - s / n + arr[i]; out.push(s); }
    return out;
  };
  const trS = wilder(tr), pS = wilder(pdm), mS = wilder(mdm);
  const dx = [];
  for (let i = 0; i < trS.length; i++) {
    const pdi = trS[i] === 0 ? 0 : (pS[i] / trS[i]) * 100;
    const mdi = trS[i] === 0 ? 0 : (mS[i] / trS[i]) * 100;
    dx.push(pdi + mdi === 0 ? 0 : (Math.abs(pdi - mdi) / (pdi + mdi)) * 100);
  }
  let a = dx.slice(0, n).reduce((x, y) => x + y, 0) / n;
  for (let i = n; i < dx.length; i++) a = ((a * (n - 1)) + dx[i]) / n;
  const last = trS.length - 1;
  return {
    adx: a,
    plus: trS[last] === 0 ? 0 : (pS[last] / trS[last]) * 100,
    minus: trS[last] === 0 ? 0 : (mS[last] / trS[last]) * 100
  };
}
function supportResistance(cs) {
  if (cs.length < 10) return { sup: null, res: null };
  const lows = cs.map(c => c.l), highs = cs.map(c => c.h);
  const recent = cs.slice(-40);
  let res = Math.max(...recent.map(c => c.h));
  let sup = Math.min(...recent.map(c => c.l));
  // nearest swing high below last close, nearest swing low above last close
  const last = cs[cs.length - 1].c;
  const swingHighs = [], swingLows = [];
  for (let i = 2; i < cs.length - 2; i++) {
    if (cs[i].h >= cs[i - 1].h && cs[i].h >= cs[i - 2].h && cs[i].h >= cs[i + 1].h && cs[i].h >= cs[i + 2].h) swingHighs.push(cs[i].h);
    if (cs[i].l <= cs[i - 1].l && cs[i].l <= cs[i - 2].l && cs[i].l <= cs[i + 1].l && cs[i].l <= cs[i + 2].l) swingLows.push(cs[i].l);
  }
  const above = swingHighs.filter(v => v > last);
  const below = swingLows.filter(v => v < last);
  if (above.length) res = Math.min(...above);
  if (below.length) sup = Math.max(...below);
  return { sup, res };
}
/* ---------- Advanced proxy filters (forex/OTC: no true footprint data) ---------- */
// PROXY_FILTERS_PURE_START
function proxySwingLevels(cs) {
  const rows = Array.isArray(cs) ? cs.slice(-60) : [];
  const highs = [], lows = [];
  for (let i = 2; i < rows.length - 2; i++) {
    if (rows[i].h >= rows[i - 1].h && rows[i].h >= rows[i - 2].h &&
        rows[i].h >= rows[i + 1].h && rows[i].h >= rows[i + 2].h) highs.push(rows[i].h);
    if (rows[i].l <= rows[i - 1].l && rows[i].l <= rows[i - 2].l &&
        rows[i].l <= rows[i + 1].l && rows[i].l <= rows[i + 2].l) lows.push(rows[i].l);
  }
  return { highs, lows };
}
function proxyNearestLevel(cs, reference, side) {
  const levels = proxySwingLevels(cs);
  if (side === 'resistance') {
    const above = levels.highs.filter(v => v > reference);
    if (above.length) return Math.min.apply(null, above);
    const recentHigh = Math.max.apply(null, cs.slice(-40).map(c => c.h));
    return recentHigh > reference ? recentHigh : null;
  }
  const below = levels.lows.filter(v => v < reference);
  if (below.length) return Math.max.apply(null, below);
  const recentLow = Math.min.apply(null, cs.slice(-40).map(c => c.l));
  return recentLow < reference ? recentLow : null;
}
function proxyTolerance(cs) {
  const rows = cs.slice(-20);
  if (!rows.length) return 0;
  const avgRange = rows.reduce((sum, c) => sum + Math.max(0, c.h - c.l), 0) / rows.length;
  return avgRange * 0.05;
}
function detectBreakoutState(cs) {
  if (!Array.isArray(cs) || cs.length < 12) return { state: 'none', dir: null, level: null };
  const latest = cs[cs.length - 1], prev = cs[cs.length - 2];
  const tol = proxyTolerance(cs);

  // Latest candle itself just closed beyond the prior auto S/R level:
  // never signal on this candle; the next candle must confirm/hold it.
  const beforeLatest = cs.slice(0, -1);
  const resNow = proxyNearestLevel(beforeLatest, prev.c, 'resistance');
  const supNow = proxyNearestLevel(beforeLatest, prev.c, 'support');
  if (resNow != null && prev.c <= resNow + tol && latest.c > resNow + tol) {
    return { state: 'unconfirmed', dir: 'CALL', level: resNow, age: 0 };
  }
  if (supNow != null && prev.c >= supNow - tol && latest.c < supNow - tol) {
    return { state: 'unconfirmed', dir: 'PUT', level: supNow, age: 0 };
  }

  // Previous candle broke the level; latest candle confirms or fails it.
  const beforePrev = cs.slice(0, -2);
  const ref = cs[cs.length - 3].c;
  const resPrev = proxyNearestLevel(beforePrev, ref, 'resistance');
  const supPrev = proxyNearestLevel(beforePrev, ref, 'support');
  if (resPrev != null && ref <= resPrev + tol && prev.c > resPrev + tol) {
    return latest.c > resPrev
      ? { state: 'confirmed', dir: 'CALL', level: resPrev, age: 1 }
      : { state: 'failed', dir: 'CALL', level: resPrev, age: 1 };
  }
  if (supPrev != null && ref >= supPrev - tol && prev.c < supPrev - tol) {
    return latest.c < supPrev
      ? { state: 'confirmed', dir: 'PUT', level: supPrev, age: 1 }
      : { state: 'failed', dir: 'PUT', level: supPrev, age: 1 };
  }
  return { state: 'none', dir: null, level: null };
}
function detectLiquiditySweep(cs) {
  if (!Array.isArray(cs) || cs.length < 12) return null;
  const tol = proxyTolerance(cs);
  // Check the forming/latest candle first, then the just-closed one.
  for (const age of [0, 1]) {
    const idx = cs.length - 1 - age;
    const c = cs[idx];
    const prior = cs.slice(0, idx);
    const range = Math.max(c.h - c.l, 1e-12);
    const upperWick = c.h - Math.max(c.o, c.c);
    const lowerWick = Math.min(c.o, c.c) - c.l;

    const resistance = proxyNearestLevel(prior, c.o, 'resistance');
    if (resistance != null && c.h > resistance + tol && c.c < resistance &&
        upperWick / range >= 0.35) {
      return { type: 'high', dir: 'PUT', level: resistance, age };
    }
    const support = proxyNearestLevel(prior, c.o, 'support');
    if (support != null && c.l < support - tol && c.c > support &&
        lowerWick / range >= 0.35) {
      return { type: 'low', dir: 'CALL', level: support, age };
    }
  }
  return null;
}
function wickBodyRejection(cs, dir) {
  const rows = Array.isArray(cs) ? cs.slice(-5) : [];
  if (!rows.length) return { upperRatio: 0, lowerRatio: 0, supportRatio: 0, againstRatio: 0, adjustment: 0 };
  let upper = 0, lower = 0, weight = 0;
  rows.forEach((c, i) => {
    const range = Math.max(c.h - c.l, 1e-12);
    const body = Math.max(Math.abs(c.c - c.o), range * 0.05);
    const w = i + 1; // recent candles count more
    upper += ((c.h - Math.max(c.o, c.c)) / body) * w;
    lower += ((Math.min(c.o, c.c) - c.l) / body) * w;
    weight += w;
  });
  const upperRatio = upper / weight;
  const lowerRatio = lower / weight;
  const supportRatio = dir === 'CALL' ? lowerRatio : upperRatio;
  const againstRatio = dir === 'CALL' ? upperRatio : lowerRatio;
  let adjustment = 0;
  if (supportRatio >= 1.5 && supportRatio > againstRatio * 1.25) adjustment += 6;
  else if (supportRatio >= 1 && supportRatio > againstRatio) adjustment += 3;
  if (againstRatio >= 1.5 && againstRatio > supportRatio * 1.25) adjustment -= 8;
  else if (againstRatio >= 1 && againstRatio > supportRatio) adjustment -= 4;
  return { upperRatio, lowerRatio, supportRatio, againstRatio, adjustment };
}
function analyzeProxyFilters(cs, dir) {
  const breakout = detectBreakoutState(cs);
  const sweep = detectLiquiditySweep(cs);
  const wick = wickBodyRejection(cs, dir);
  const breakoutBlock = breakout.state === 'unconfirmed' ||
    (breakout.state === 'failed' && breakout.dir === dir);
  return { breakout, sweep, wick, breakoutBlock };
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Object.assign(module.exports || {}, {
    detectBreakoutState, detectLiquiditySweep, wickBodyRejection, analyzeProxyFilters
  });
}
// PROXY_FILTERS_PURE_END

function analyze(closes) {
  if (closes.length < 30) return null;
  const r = rsi(closes);
  const e9 = emaArr(closes, 9), e21 = emaArr(closes, 21);
  const e9l = e9[e9.length - 1], e21l = e21[e21.length - 1];
  const m = macd(closes);
  const bbMid = sma(closes, 20), bbSd = stddev(closes, 20);
  const last = closes[closes.length - 1];
  const atr = closes.slice(-14).reduce((a, _, i, arr) => i === 0 ? a : a + Math.abs(arr[i] - arr[i - 1]), 0) / 13;
  const votes = [];
  const v = (name, dir, note) => votes.push({ name, dir, note });
  if (e9l > e21l) { v('EMA 9/21', 'CALL', 'গোল্ডেন ক্রস'); } else { v('EMA 9/21', 'PUT', 'ডেথ ক্রস'); }
  if (m.bull) { v('MACD', 'CALL', 'MACD লাইন সিগন্যালের উপরে'); } else { v('MACD', 'PUT', 'MACD লাইন সিগন্যালের নিচে'); }
  if (r > 70) { v('RSI', 'PUT', 'ওভারবট (' + r.toFixed(0) + ')'); }
  else if (r < 30) { v('RSI', 'CALL', 'ওভারসোল্ড (' + r.toFixed(0) + ')'); }
  else if (r > 55) { v('RSI', 'CALL', 'মোমেন্টাম উপরে (' + r.toFixed(0) + ')'); }
  else if (r < 45) { v('RSI', 'PUT', 'মোমেন্টাম নিচে (' + r.toFixed(0) + ')'); }
  else { v('RSI', 'NEUTRAL', 'নিরপেক্ষ (' + r.toFixed(0) + ')'); }
  if (last > bbMid + bbSd) { v('Bollinger', 'PUT', 'আপার ব্যান্ডের উপরে'); }
  else if (last > bbMid) { v('Bollinger', 'CALL', 'মিডল ব্যান্ডের উপরে'); }
  else { v('Bollinger', 'PUT', 'মিডল ব্যান্ডের নিচে'); }
  let score = 0;
  if (e9l > e21l) score += 2; else score -= 2;
  if (last > e9l) score += 1; else score -= 1;
  if (m.bull) score += 2; else score -= 2;
  if (r > 55) score += 1; else if (r < 45) score -= 1;
  if (last > bbMid) score += 1; else score -= 1;
  const up = score > 0;
  const conf = Math.round(Math.min(92, Math.max(54, 62 + Math.abs(score) * 5 + Math.abs(r - 50) * 0.35)));
  return { r, up, conf, score, macdBull: m.bull, e9l, e21l, bbMid, bbSd, last, atr, votes };
}
/* ---------- Candlestick patterns ---------- */
function detectPattern(cs) {
  if (cs.length < 3) return null;
  const c = cs[cs.length - 1], p = cs[cs.length - 2], q = cs[cs.length - 3];
  const body = x => Math.abs(x.c - x.o);
  const range = x => x.h - x.l || 1e-9;
  const bull = x => x.c > x.o, bear = x => x.c < x.o;
  const doji = body(c) / range(c) < 0.1;
  if (doji) return { name: 'Doji', bn: 'দোজি', dir: 'NEUTRAL', hint: 'অনিশ্চয়তা — পরের ক্যান্ডেল দেখো' };
  if (bull(c) && bear(p) && c.o <= p.c && c.c >= p.o && body(c) > body(p)) return { name: 'Bullish Engulfing', bn: 'বুলিশ এনগালফিং', dir: 'CALL', hint: 'উপরের দিকে যাওয়ার আভাস' };
  if (bear(c) && bull(p) && c.o >= p.c && c.c <= p.o && body(c) > body(p)) return { name: 'Bearish Engulfing', bn: 'বিয়ারিশ এনগালফিং', dir: 'PUT', hint: 'নিচের দিকে যাওয়ার আভাস' };
  if (body(c) / range(c) < 0.35 && (c.l < Math.min(c.o, c.c) - body(c) * 1.5) && c.h - Math.max(c.o, c.c) < body(c)) return { name: 'Hammer', bn: 'হ্যামার', dir: 'CALL', hint: 'নিচ থেকে ঘুরে উপরে যাওয়ার আভাস' };
  if (body(c) / range(c) < 0.35 && (c.h > Math.max(c.o, c.c) + body(c) * 1.5) && Math.min(c.o, c.c) - c.l < body(c)) return { name: 'Shooting Star', bn: 'শুটিং স্টার', dir: 'PUT', hint: 'উপর থেকে ঘুরে নিচে যাওয়ার আভাস' };
  if (bear(q) && body(p) / range(p) < 0.3 && bull(c) && c.c > (q.o + q.c) / 2) return { name: 'Morning Star', bn: 'মর্নিং স্টার', dir: 'CALL', hint: 'ডাউনট্রেন্ড শেষের আভাস' };
  if (bull(q) && body(p) / range(p) < 0.3 && bear(c) && c.c < (q.o + q.c) / 2) return { name: 'Evening Star', bn: 'ইভনিং স্টার', dir: 'PUT', hint: 'আপট্রেন্ড শেষের আভাস' };
  if (bull(c) && bull(p) && bull(q) && c.c > p.c && p.c > q.c) return { name: 'Three White Soldiers', bn: 'থ্রি হোয়াইট সোলজার্স', dir: 'CALL', hint: 'শক্তিশালী আপট্রেন্ড' };
  if (bear(c) && bear(p) && bear(q) && c.c < p.c && p.c < q.c) return { name: 'Three Black Crows', bn: 'থ্রি ব্ল্যাক ক্রোজ', dir: 'PUT', hint: 'শক্তিশালী ডাউনট্রেন্ড' };
  if (bull(c) && bear(p) && c.o >= p.c && c.c <= p.o && body(c) < body(p)) return { name: 'Bearish Harami', bn: 'বিয়ারিশ হারামি', dir: 'PUT', hint: 'আপট্রেন্ড দুর্বল হচ্ছে' };
  if (bear(c) && bull(p) && c.o <= p.c && c.c >= p.o && body(c) < body(p)) return { name: 'Bullish Harami', bn: 'বুলিশ হারামি', dir: 'CALL', hint: 'ডাউনট্রেন্ড দুর্বল হচ্ছে' };
  return null;
}
function renderPattern() {
  const el = $('patternChip');
  if (!candles.length) { el.innerHTML = '🕯️ প্যাটার্ন: ক্যান্ডেল ডেটা আসছে…'; return; }
  const pat = detectPattern(candles);
  if (!pat) { el.innerHTML = '🕯️ প্যাটার্ন: কোনো স্পষ্ট প্যাটার্ন নেই — ট্রেন্ড দেখো'; return; }
  const col = pat.dir === 'CALL' ? 'up' : pat.dir === 'PUT' ? 'down' : '';
  el.innerHTML = `🕯️ প্যাটার্ন: <b>${pat.name}</b> (${pat.bn}) — <span class="${col}">${pat.hint}</span>`;
}
/* ---------- Divergence (price vs RSI) ---------- */
function detectDivergence(cs) {
  if (cs.length < 30) return null;
  const closes = cs.map(c => c.c);
  const rs = rsiSeries(closes);
  if (rs.length < 10) return null;
  const swingLows = [], swingHighs = [];
  for (let i = 2; i < cs.length - 2; i++) {
    if (cs[i].l <= cs[i - 1].l && cs[i].l <= cs[i - 2].l && cs[i].l <= cs[i + 1].l && cs[i].l <= cs[i + 2].l) swingLows.push(i);
    if (cs[i].h >= cs[i - 1].h && cs[i].h >= cs[i - 2].h && cs[i].h >= cs[i + 1].h && cs[i].h >= cs[i + 2].h) swingHighs.push(i);
  }
  const rsiAt = idx => rs[idx - 14]; // rs[i] corresponds to closes index i+14
  const lastLows = swingLows.slice(-2), lastHighs = swingHighs.slice(-2);
  if (lastLows.length === 2) {
    const [a, b] = lastLows;
    const pa = cs[a].l, pb = cs[b].l, ra = rsiAt(a), rb = rsiAt(b);
    if (ra != null && rb != null) {
      if (pb < pa && rb > ra) return { type: 'Bullish Divergence', bn: 'বুলিশ ডাইভারজেন্স', dir: 'CALL', hint: 'প্রাইস নতুন লো, কিন্তু RSI উপরে — ঘুরে যাওয়ার আভাস' };
      if (pb > pa && rb < ra) return { type: 'Hidden Bullish Divergence', bn: 'হিডেন বুলিশ ডাইভারজেন্স', dir: 'CALL', hint: 'আপট্রেন্ড চলতে থাকার আভাস' };
    }
  }
  if (lastHighs.length === 2) {
    const [a, b] = lastHighs;
    const pa = cs[a].h, pb = cs[b].h, ra = rsiAt(a), rb = rsiAt(b);
    if (ra != null && rb != null) {
      if (pb > pa && rb < ra) return { type: 'Bearish Divergence', bn: 'বিয়ারিশ ডাইভারজেন্স', dir: 'PUT', hint: 'প্রাইস নতুন হাই, কিন্তু RSI নিচে — ঘুরে যাওয়ার আভাস' };
      if (pb < pa && rb > ra) return { type: 'Hidden Bearish Divergence', bn: 'হিডেন বিয়ারিশ ডাইভারজেন্স', dir: 'PUT', hint: 'ডাউনট্রেন্ড চলতে থাকার আভাস' };
    }
  }
  return null;
}
/* ---------- Volatility + expiry ---------- */
function volatility(cs) {
  if (cs.length < 15) return { level: '—', choppy: false, note: '' };
  const closes = cs.map(c => c.c);
  const a = analyze(closes);
  const atrPct = a ? (a.atr / a.last) * 100 : 0;
  const ad = adx(cs);
  const level = atrPct > 0.15 ? 'High' : atrPct > 0.05 ? 'Normal' : 'Low';
  const choppy = ad.adx != null && ad.adx < 20;
  return { level, choppy, atrPct, note: choppy ? '⚠️ মার্কেট choppy (রেঞ্জিং) — সিগন্যাল দুর্বল হতে পারে' : '' };
}
function suggestExpiry() {
  if (tf === '1') return 1;
  if (tf === '5') return 2;
  return 5; // 15m and 1h -> 5 min
}
/* ---------- Quality score (0-100), regime, news proximity ---------- */
function computeQuality(cs, dir, a, extra) {
  // Base = engine confidence (54-92). Then confluence adjustments.
  let q = a.conf;
  const reasons = [];
  if (extra.pat && extra.pat.dir !== 'NEUTRAL') {
    if (extra.pat.dir === dir) { q += 8; reasons.push('প্যাটার্ন ' + extra.pat.name + ' সিগন্যালের পক্ষে (+৮)'); }
    else { q -= 8; reasons.push('প্যাটার্ন ' + extra.pat.name + ' সিগন্যালের বিপক্ষে (−৮)'); }
  }
  if (extra.sr && extra.sr.sup != null && extra.sr.res != null) {
    const last = a.last;
    const tol = Math.max((a.atr || 0) * 0.5, last * 0.0001);
    if (dir === 'CALL' && Math.abs(last - extra.sr.sup) <= tol) { q += 7; reasons.push('সাপোর্ট লেভেল থেকে বাউন্স (+৭)'); }
    else if (dir === 'PUT' && Math.abs(last - extra.sr.res) <= tol) { q += 7; reasons.push('রেজিস্ট্যান্স লেভেল থেকে বাউন্স (+৭)'); }
  }
  if (extra.ad && extra.ad.adx != null) {
    if (extra.ad.adx >= 25) { q += 5; reasons.push('শক্তিশালী ট্রেন্ড (+৫)'); }
    else if (extra.ad.adx < 20) { q -= 12; reasons.push('মার্কেট choppy — ট্রেন্ড দুর্বল (−১২)'); }
    else { q -= 6; reasons.push('ট্রেন্ড মাঝারি — দুর্বল (−৬)'); }
  }
  if (extra.div && extra.div.dir === dir) { q += 5; reasons.push(extra.div.type + ' সিগন্যালের পক্ষে (+৫)'); }
  if (extra.tfAgree != null) {
    const adj = Math.round((extra.tfAgree - 0.5) * 16);
    q += adj;
    reasons.push('টাইমফ্রেম একমত: ' + Math.round(extra.tfAgree * 100) + '% (' + (adj >= 0 ? '+' : '') + adj + ')');
  }
  if (extra.proxy) {
    const p = extra.proxy;
    if (p.breakout && p.breakout.state === 'confirmed') {
      if (p.breakout.dir === dir) { q += 6; reasons.push('Breakout confirm হয়েছে — লেভেল ধরে রেখেছে (+৬)'); }
      else { q -= 10; reasons.push('Confirmed breakout সিগন্যালের বিপক্ষে (−১০)'); }
    } else if (p.breakout && p.breakout.state === 'failed' && p.breakout.dir !== dir) {
      q += 4; reasons.push('উল্টো দিকের breakout fail করেছে — reversal-এর পক্ষে (+৪)');
    }
    if (p.sweep) {
      if (p.sweep.dir === dir) { q += 8; reasons.push('Liquidity sweep-এর পর reversal সিগন্যালের পক্ষে (+৮)'); }
      else { q -= 10; reasons.push('Liquidity sweep সিগন্যালের বিপক্ষে reversal দেখাচ্ছে (−১০)'); }
    }
    if (p.wick && p.wick.adjustment !== 0) {
      q += p.wick.adjustment;
      reasons.push(p.wick.adjustment > 0
        ? 'Wick rejection সিগন্যালের পক্ষে (+' + p.wick.adjustment + ')'
        : 'Wick rejection সিগন্যালের বিপক্ষে (' + p.wick.adjustment + ')');
    }
  }
  if (extra.newsMin != null && Math.abs(extra.newsMin) <= 5) {
    q -= 15;
    reasons.push(extra.newsMin >= 0 ? ('HIGH নিউজ ' + Math.max(1, Math.round(extra.newsMin)) + ' মিনিট পর — সতর্কতা (−১৫)') : ('HIGH নিউজ ' + Math.max(1, Math.round(-extra.newsMin)) + ' মিনিট আগে গেছে — সতর্কতা (−১৫)'));
  }
  q = Math.max(0, Math.min(100, Math.round(q)));
  return { q, reasons };
}
function classifyRegime(cs, a) {
  const ad = adx(cs);
  const closes = cs.map(c => c.c);
  const e9 = emaArr(closes, 9);
  const slope = a.last ? (e9[e9.length - 1] - e9[Math.max(0, e9.length - 6)]) / a.last : 0;
  if (ad.adx != null && ad.adx >= 25) return { label: ad.plus > ad.minus ? 'ট্রেন্ডিং ↑ (আপট্রেন্ড)' : 'ট্রেন্ডিং ↓ (ডাউনট্রেন্ড)', choppy: false, adx: ad.adx };
  if (ad.adx != null && ad.adx < 20) return { label: 'রেঞ্জিং / Choppy — সিগন্যাল বন্ধ থাকে', choppy: true, adx: ad.adx };
  return { label: 'মাঝারি ট্রেন্ড' + (slope > 0 ? ' ↑' : slope < 0 ? ' ↓' : ''), choppy: false, adx: ad.adx };
}
function newsProximity() {
  if (!newsEvents.length) return null;
  const now = Date.now();
  let best = null;
  newsEvents.forEach(e => {
    if (e.utc == null) return;
    const diffMin = (e.utc - now) / 60000;
    if (Math.abs(diffMin) <= 30 && (best == null || Math.abs(diffMin) < Math.abs(best))) best = diffMin;
  });
  return best; // minutes until (positive) or since (negative) nearest HIGH event
}

/* ================= Signal display ================= */
function setWaiting(note) {
  const box = $('signalBox');
  box.className = 'signal wait';
  $('sigBig').textContent = 'অপেক্ষা…';
  $('sigSub').textContent = '';
  $('sigConf').textContent = '—';
  $('sigBar').style.width = '0%';
  $('sigExpiry').style.display = 'none';
  $('sigNote').textContent = note || 'লাইভ ডেটা আসছে…';
  ['indRsi', 'indStoch', 'indMacd', 'indAdx', 'indEma', 'indBb', 'indAtr', 'indSR', 'indTrend', 'indVol', 'indDiv', 'indQuality', 'indRegime'].forEach(id => { const el = $(id); if (el) el.textContent = '—'; });
  $('reasonList').innerHTML = '—';
  const hc = $('heroCard'); if (hc) hc.className = 'hero-card wait';
  const hb = $('heroBig'); if (hb) { hb.className = 'hero-big wait'; hb.textContent = 'অপেক্ষা…'; }
  const hs = $('heroSub'); if (hs) hs.textContent = '';
  const he = $('heroExp'); if (he) he.style.display = 'none';
  const hq = $('heroQuality'); if (hq) { hq.textContent = '—'; hq.className = 'num low'; }
  const hn = $('heroNote'); if (hn) hn.textContent = note || 'লাইভ ডেটা আসছে…';
  const hw = $('heroNewsWarn'); if (hw) hw.classList.remove('show');
  heroFacts('—', null, null, null);
}
function heroFacts(regimeLabel, pat, newsMin, proxy) {
  const hr = $('heroRegime'); if (hr) hr.textContent = regimeLabel || '—';
  const hp = $('heroPattern'); if (hp) hp.textContent = pat ? (pat.name + ' (' + pat.bn + ') — ' + pat.hint) : 'কোনো স্পষ্ট প্যাটার্ন নেই';
  const hn = $('heroNews'); if (hn) hn.textContent = newsMin == null ? 'কোনো HIGH নিউজ কাছাকাছি নেই' : (newsMin >= 0 ? ('HIGH নিউজ ' + Math.max(1, Math.round(newsMin)) + ' মিনিট পর') : ('HIGH নিউজ ' + Math.max(1, Math.round(-newsMin)) + ' মিনিট আগে গেছে'));
  const hb = $('heroBreakout');
  if (hb) {
    if (!proxy || !proxy.breakout || proxy.breakout.state === 'none') hb.textContent = 'কোনো breakout নেই — লেভেলের ভিতরে আছে';
    else if (proxy.breakout.state === 'unconfirmed') hb.textContent = proxy.breakout.dir + ' breakout — confirm হয়নি, পরের ক্যান্ডেল পর্যন্ত অপেক্ষা';
    else if (proxy.breakout.state === 'confirmed') hb.textContent = proxy.breakout.dir + ' breakout confirm হয়েছে — লেভেল ধরে রেখেছে';
    else hb.textContent = proxy.breakout.dir + ' breakout fail — confirm হয়নি, অপেক্ষা';
  }
  const hs = $('heroSweep');
  if (hs) {
    hs.textContent = proxy && proxy.sweep
      ? 'Liquidity sweep হয়েছে — ' + (proxy.sweep.type === 'high' ? 'উপরের stop hunt, PUT-এর দিকে ঝোঁক' : 'নিচের stop hunt, CALL-এর দিকে ঝোঁক')
      : 'কোনো sweep নেই — stop hunt দেখা যাচ্ছে না';
  }
  const hwk = $('heroWick');
  if (hwk) {
    hwk.textContent = proxy && proxy.wick
      ? 'উপরের wick ' + proxy.wick.upperRatio.toFixed(2) + '× · নিচের wick ' + proxy.wick.lowerRatio.toFixed(2) +
        '× body — বড় wick মানে ওই দিক থেকে rejection'
      : '—';
  }
  const hw = $('heroNewsWarn');
  if (hw) {
    if (newsMin != null && Math.abs(newsMin) <= 5) {
      hw.textContent = '⚠️ HIGH-impact নিউজ ' + (newsMin >= 0 ? (Math.max(1, Math.round(newsMin)) + ' মিনিট পর') : (Math.max(1, Math.round(-newsMin)) + ' মিনিট আগে গেছে')) + ' — এই সময় সিগন্যাল দুর্বল হতে পারে, সাবধানে ট্রেড করো।';
      hw.classList.add('show');
    } else hw.classList.remove('show');
  }
}
function updateSignal(c, source) {
  if (!c || c.length < 30) { setWaiting('ক্যান্ডেল ডেটা যথেষ্ট নয় — একটু পর আবার চেষ্টা হবে।'); return; }
  const closes = c.map(x => x.c);
  const a = analyze(closes);
  if (!a) { setWaiting('অ্যানালাইসিস করা যাচ্ছে না।'); return; }
  const st = stochastic(c);
  const ad = adx(c);
  const sr = supportResistance(c);
  const div = detectDivergence(c);
  const vol = volatility(c);
  const pat = detectPattern(c);
  const regime = classifyRegime(c, a);
  const newsMin = newsProximity();
  const dir = a.up ? 'CALL' : 'PUT';
  const label = activeOtc >= 0 ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  // Timeframe agreement from confluence cache (same pair only)
  let tfAgree = null;
  if (confCache && confCache.label === label && Array.isArray(confCache.results)) {
    const done = confCache.results.filter(r => r.up !== null);
    if (done.length) tfAgree = done.filter(r => r.up === a.up).length / done.length;
  }
  const proxy = analyzeProxyFilters(c, dir);
  const { q, reasons: qReasons } = computeQuality(c, dir, a, { pat, sr, ad, div, tfAgree, newsMin, proxy });
  // Indicator rows (always shown, so the user sees the data even when hidden)
  $('indRsi').textContent = a.r.toFixed(1) + (a.r > 70 ? ' (ওভারবট)' : a.r < 30 ? ' (ওভারসোল্ড)' : '');
  $('indStoch').textContent = st.k.toFixed(1) + ' / ' + st.d.toFixed(1) + (st.k > 80 ? ' (ওভারবট)' : st.k < 20 ? ' (ওভারসোল্ড)' : '');
  const m = $('indMacd'); m.textContent = a.macdBull ? 'Bullish ▲' : 'Bearish ▼'; m.className = a.macdBull ? 'up' : 'down';
  $('indAdx').textContent = ad.adx == null ? '—' : ad.adx.toFixed(1) + (ad.adx > 25 ? ' (শক্তিশালী ট্রেন্ড)' : ad.adx < 20 ? ' (দুর্বল ট্রেন্ড)' : ' (মাঝারি)');
  const e = $('indEma'); e.textContent = a.e9l > a.e21l ? 'গোল্ডেন ক্রস ▲' : 'ডেথ ক্রস ▼'; e.className = a.e9l > a.e21l ? 'up' : 'down';
  $('indBb').textContent = a.last > a.bbMid + a.bbSd ? 'আপার ব্যান্ডের উপরে' : a.last > a.bbMid ? 'মিডল ব্যান্ডের উপরে' : 'মিডল ব্যান্ডের নিচে';
  $('indAtr').textContent = a.atr.toFixed(4);
  $('indSR').textContent = (sr.sup != null && sr.res != null) ? ('সাপোর্ট ' + sr.sup.toFixed(2) + ' · রেজিস্ট্যান্স ' + sr.res.toFixed(2)) : '—';
  const t = $('indTrend'); t.textContent = a.up ? 'UPTREND ▲' : 'DOWNTREND ▼'; t.className = a.up ? 'up' : 'down';
  const vEl = $('indVol');
  vEl.textContent = vol.level === '—' ? '—' : vol.level + (vol.choppy ? ' · Choppy ⚠️' : ' · স্থির');
  vEl.className = vol.level === 'High' ? 'down' : vol.level === 'Low' ? 'up' : '';
  const dEl = $('indDiv');
  if (div) { dEl.textContent = div.type + ' (' + div.bn + ')'; dEl.className = div.dir === 'CALL' ? 'up' : 'down'; }
  else { dEl.textContent = 'কোনো ডাইভারজেন্স নেই'; dEl.className = ''; }
  const iq = $('indQuality'); if (iq) { iq.textContent = q + ' / ১০০'; iq.className = q >= qualityThreshold ? 'up' : 'down'; }
  const ir = $('indRegime'); if (ir) { ir.textContent = regime.label; ir.className = regime.choppy ? 'down' : 'up'; }
  const hq = $('heroQuality'); if (hq) { hq.textContent = q; hq.className = 'num ' + (q >= qualityThreshold ? 'good' : 'low'); }
  heroFacts(regime.label, pat, newsMin, proxy);
  // Suppression: quality below threshold, choppy market, or an
  // unconfirmed/failed breakout (never chase the breakout candle itself).
  const choppyBlock = regime.choppy;
  const breakoutBlock = proxy.breakoutBlock;
  if (q < qualityThreshold || choppyBlock || breakoutBlock) {
    const why = breakoutBlock
      ? (proxy.breakout.state === 'unconfirmed'
          ? 'Breakout confirm হয়নি — এই ক্যান্ডেলেই সিগন্যাল দেওয়া হবে না। পরের ক্যান্ডেল লেভেলের বাইরে close/hold করলে তবেই সিগন্যাল আসবে। স্কোর ' + q + '।'
          : 'Breakout confirm হয়নি — দাম লেভেলের ভিতরে ফিরে এসেছে, তাই ' + proxy.breakout.dir + ' সিগন্যাল আটকানো হয়েছে। অপেক্ষা করো। স্কোর ' + q + '।')
      : choppyBlock
        ? 'মার্কেট এখন রেঞ্জিং (choppy) — ট্রেন্ড পরিষ্কার না, তাই সিগন্যাল বন্ধ আছে। স্কোর ' + q + '।'
        : 'কোয়ালিটি স্কোর ' + q + ' — ' + qualityThreshold + '-এর নিচে বলে সিগন্যাল লুকানো আছে। শুধু ভালো সিগন্যালই দেখানো হয়।';
    const box = $('signalBox');
    box.className = 'signal wait';
    $('sigBig').textContent = 'সিগন্যাল নেই';
    $('sigSub').textContent = a.up ? 'ইঞ্জিন CALL-এর দিকে ঝুঁকছে, কিন্তু স্কোর কম' : 'ইঞ্জিন PUT-এর দিকে ঝুঁকছে, কিন্তু স্কোর কম';
    $('sigConf').textContent = q + '%';
    $('sigBar').style.width = q + '%';
    $('sigExpiry').style.display = 'none';
    $('sigNote').textContent = why;
    const hc = $('heroCard'); if (hc) hc.className = 'hero-card wait';
    const hb = $('heroBig'); if (hb) { hb.className = 'hero-big wait'; hb.textContent = 'সিগন্যাল নেই'; }
    const hs = $('heroSub'); if (hs) hs.textContent = breakoutBlock ? 'breakout confirm হয়নি — অপেক্ষা' : 'স্কোর কম / মার্কেট choppy — অপেক্ষা করো';
    const he = $('heroExp'); if (he) he.style.display = 'none';
    const hn = $('heroNote'); if (hn) hn.textContent = why + ' ' + qReasons.join(' · ');
    $('reasonList').innerHTML = qReasons.map(r => `<div>• ${r}</div>`).join('') || '—';
    $('srcLine').innerHTML = 'সিগন্যালের উৎস: <b>' + source + '</b> — কোয়ালিটি স্কোর ' + q + '। কোনো সিগন্যালই ১০০% না।';
    $('lastUpd').textContent = dhakaTime();
    return;
  }
  const box = $('signalBox');
  box.className = 'signal ' + (a.up ? 'buy' : 'sell');
  $('sigBig').textContent = a.up ? '▲ CALL' : '▼ PUT';
  $('sigSub').textContent = a.up ? 'BUY · উপরে যাবে বলে আভাস' : 'SELL · নিচে যাবে বলে আভাস';
  $('sigConf').textContent = q + '%';
  $('sigBar').style.width = q + '%';
  const exp = suggestExpiry();
  $('sigExpiry').style.display = '';
  $('sigExpiryVal').textContent = exp + ' মিনিট';
  $('sigNote').textContent = (newsMin != null && Math.abs(newsMin) <= 5)
    ? '⚠️ HIGH নিউজ কাছাকাছি — সাবধানে ট্রেড করো'
    : (a.up ? 'ট্রেন্ড উপরে — RSI, MACD ও EMA বাইয়ের পক্ষে' : 'ট্রেন্ড নিচে — RSI, MACD ও EMA সেলের পক্ষে');
  const hc = $('heroCard'); if (hc) hc.className = 'hero-card ' + (a.up ? 'buy' : 'sell');
  const hb = $('heroBig'); if (hb) { hb.className = 'hero-big ' + (a.up ? 'call' : 'put'); hb.textContent = a.up ? '▲ CALL' : '▼ PUT'; }
  const hs = $('heroSub'); if (hs) hs.textContent = a.up ? 'BUY · উপরে যাবে বলে আভাস' : 'SELL · নিচে যাবে বলে আভাস';
  const he = $('heroExp'); if (he) { he.style.display = ''; }
  const hev = $('heroExpVal'); if (hev) hev.textContent = exp + ' মিনিট';
  const hn = $('heroNote'); if (hn) hn.textContent = qReasons.join(' · ') || 'ইন্ডিকেটরগুলো একমত।';
  // Reason breakdown: votes + stochastic + ADX + pattern + quality
  const votes = [...a.votes];
  if (st.k > 80) votes.push({ name: 'Stochastic', dir: 'PUT', note: 'ওভারবট (' + st.k.toFixed(0) + ')' });
  else if (st.k < 20) votes.push({ name: 'Stochastic', dir: 'CALL', note: 'ওভারসোল্ড (' + st.k.toFixed(0) + ')' });
  else if (st.k > st.d) votes.push({ name: 'Stochastic', dir: 'CALL', note: '%K %D-এর উপরে' });
  else votes.push({ name: 'Stochastic', dir: 'PUT', note: '%K %D-এর নিচে' });
  if (ad.adx != null && ad.adx > 25) votes.push({ name: 'ADX', dir: ad.plus > ad.minus ? 'CALL' : 'PUT', note: 'শক্তিশালী ট্রেন্ড (' + ad.adx.toFixed(0) + ')' });
  if (pat && pat.dir !== 'NEUTRAL') votes.push({ name: 'প্যাটার্ন', dir: pat.dir, note: pat.name });
  if (div) votes.push({ name: 'ডাইভারজেন্স', dir: div.dir, note: div.type });
  qReasons.forEach(r => votes.push({ name: 'স্কোর', dir: dir, note: r }));
  $('reasonList').innerHTML = votes.map(v => {
    const icon = v.dir === 'CALL' ? '▲' : v.dir === 'PUT' ? '▼' : '•';
    const cls = v.dir === 'CALL' ? 'up' : v.dir === 'PUT' ? 'down' : '';
    return `<div><span class="${cls}">${icon} ${v.name}</span> — ${v.note}</div>`;
  }).join('');
  $('srcLine').innerHTML = 'সিগন্যালের উৎস: <b>' + source + '</b> — কোয়ালিটি স্কোর ' + q + '/১০০ (ইন্ডিকেটর + প্যাটার্ন + সাপোর্ট/রেজিস্ট্যান্স + ট্রেন্ড + টাইমফ্রেম একমত)। কোনো সিগন্যালই ১০০% না।';
  $('lastUpd').textContent = dhakaTime();
  // History + strong alert (quality score)
  logSignal(label, dir, q, a.last, tf);
  maybeAlert(label, dir, q);
}
function showTvSignalNote() {
  const box = $('signalBox');
  box.className = 'signal wait';
  $('sigBig').textContent = 'TradingView সিগন্যাল';
  $('sigSub').textContent = '';
  $('sigConf').textContent = '—';
  $('sigBar').style.width = '0%';
  $('sigExpiry').style.display = 'none';
  $('sigNote').textContent = 'এই পেয়ারের লাইভ Buy/Sell সারাংশ নিচের TradingView অ্যানালাইসিসে দেখো (কোনো ফ্রি key ছাড়া ক্যান্ডেল ডেটা নেই বলে নিজের ইঞ্জিন এখানে চলে না)। এটা আসল মার্কেটের রেফারেন্স — Quotex OTC প্রাইসের অনুমান হিসেবে দেখো, হুবহু মিলবে না।';
  ['indRsi', 'indStoch', 'indMacd', 'indAdx', 'indEma', 'indBb', 'indAtr', 'indSR', 'indTrend', 'indVol', 'indDiv', 'indQuality', 'indRegime'].forEach(id => { const el = $(id); if (el) el.textContent = '—'; });
  $('reasonList').innerHTML = '—';
  $('srcLine').innerHTML = 'সিগন্যালের উৎস: <b>TradingView অ্যানালাইসিস (লাইভ)</b> — নিচের উইজেটে Buy/Sell সারাংশ দেখো।';
  $('lastUpd').textContent = dhakaTime();
  const hc = $('heroCard'); if (hc) hc.className = 'hero-card wait';
  const hb = $('heroBig'); if (hb) { hb.className = 'hero-big wait'; hb.textContent = 'রেফারেন্স দেখো'; }
  const hs = $('heroSub'); if (hs) hs.textContent = 'এই পেয়ারে নিজের ইঞ্জিন চলে না — নিচে TradingView অ্যানালাইসিস দেখো';
  const he = $('heroExp'); if (he) he.style.display = 'none';
  const hq = $('heroQuality'); if (hq) { hq.textContent = '—'; hq.className = 'num low'; }
  const hn = $('heroNote'); if (hn) hn.textContent = 'OTC key বসালে এই পেয়ারের আসল OTC ক্যান্ডেল থেকে সিগন্যাল আসবে। এখন যা দেখছো তা আসল মার্কেটের রেফারেন্স।';
  heroFacts('—', null, newsProximity());
}
async function refreshEngine() {
  if (activeOtc >= 0) { fetchOtc(); return; }
  const p = PAIRS[active];
  if (p.engine === 'binance') {
    const d = await binGet('/api/v3/klines?symbol=' + p.bin + '&interval=' + BIN_TF[tf] + '&limit=100');
    if (Array.isArray(d) && d.length >= 30) {
      candles = d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] }));
      drawChartIfOtcHidden();
      updateSignal(candles, 'Binance লাইভ ক্যান্ডেল (নিজের ইঞ্জিন)');
      renderPattern();
    } else {
      setWaiting('Binance ক্যান্ডেল আসেনি — ইন্টারনেট চেক করো, একটু পর আবার চেষ্টা হবে।');
      $('srcLine').innerHTML = 'সিগন্যালের উৎস: <b>Binance লাইভ ক্যান্ডেল (নিজের ইঞ্জিন)</b> — ডেটা আসেনি।';
    }
  } else {
    showTvSignalNote();
  }
}
function drawChartIfOtcHidden() { /* TV pairs use the TradingView chart; nothing to draw */ }

/* ================= Canvas chart (OTC pairs) ================= */
function drawChart() {
  const cv = $('chart');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  if (!candles.length) return;
  const all = candles.flatMap(c => [c.h, c.l]);
  const hi = Math.max(...all), lo = Math.min(...all), pad = (hi - lo) * 0.12 || 1;
  const y = v => H - ((v - (lo - pad)) / ((hi - lo) + pad * 2)) * H;
  const bw = W / candles.length;
  candles.forEach((c, i) => {
    const x = i * bw + bw / 2, up = c.c >= c.o, col = up ? '#00e68a' : '#ff5c5c';
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y(c.h)); ctx.lineTo(x, y(c.l)); ctx.stroke();
    const top = y(Math.max(c.o, c.c)), bot = y(Math.min(c.o, c.c));
    ctx.fillRect(x - bw * 0.32, top, bw * 0.64, Math.max(2, bot - top));
  });
  const closes = candles.map(c => c.c);
  [[9, '#00c8ff'], [21, '#ffbf00']].forEach(([n, col]) => {
    ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath();
    emaArr(closes, n).forEach((v, i) => { const x = i * bw + bw / 2; i ? ctx.lineTo(x, y(v)) : ctx.moveTo(x, y(v)); });
    ctx.stroke();
  });
  // Support / Resistance levels (dashed lines)
  const sr = supportResistance(candles);
  ctx.setLineDash([6, 4]); ctx.lineWidth = 1.2; ctx.font = '12px sans-serif';
  if (sr.res != null) {
    ctx.strokeStyle = 'rgba(255,92,92,.65)'; ctx.fillStyle = '#ff5c5c';
    ctx.beginPath(); ctx.moveTo(0, y(sr.res)); ctx.lineTo(W, y(sr.res)); ctx.stroke();
    ctx.fillText('R ' + sr.res.toFixed(2), 6, y(sr.res) - 4);
  }
  if (sr.sup != null) {
    ctx.strokeStyle = 'rgba(0,230,138,.65)'; ctx.fillStyle = '#00e68a';
    ctx.beginPath(); ctx.moveTo(0, y(sr.sup)); ctx.lineTo(W, y(sr.sup)); ctx.stroke();
    ctx.fillText('S ' + sr.sup.toFixed(2), 6, y(sr.sup) - 4);
  }
  ctx.setLineDash([]);
  const last = closes[closes.length - 1];
  ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(255,255,255,.5)';
  ctx.beginPath(); ctx.moveTo(0, y(last)); ctx.lineTo(W, y(last)); ctx.stroke(); ctx.setLineDash([]);
}

/* ================= Multi-timeframe confluence ================= */
async function fetchCandlesFor(pair, tfKey) {
  if (pair.engine === 'binance') {
    const d = await binGet('/api/v3/klines?symbol=' + pair.bin + '&interval=' + BIN_TF[tfKey] + '&limit=100');
    if (Array.isArray(d) && d.length >= 30) return d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] }));
    return null;
  }
  return null;
}
async function fetchOtcCandlesFor(otcSym, tfKey) {
  if (!otcKey) return null;
  try {
    const r = await fetch('https://otcharts.com/v1/candles?venue=quotex&symbol=' + otcSym + '&tf=' + OTC_TF[tfKey] + '&limit=100', { headers: { 'Authorization': 'Bearer ' + otcKey } });
    if (!r.ok) return null;
    const d = await r.json();
    if (d.candles && d.candles.length >= 30) return d.candles.map(c => ({ o: c.open, h: c.high, l: c.low, c: c.close, t: c.time * 1000 }));
    return null;
  } catch (e) { return null; }
}
async function computeConfluence() {
  const rowsEl = $('confRows'), verdictEl = $('confVerdict');
  const isOtc = activeOtc >= 0;
  const label = isOtc ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  const isEngine = isOtc || PAIRS[active].engine === 'binance';
  if (!isEngine) {
    verdictEl.className = 'conf-verdict wait';
    verdictEl.textContent = 'এই পেয়ারের কনফ্লুয়েন্স TradingView অ্যানালাইসিসে দেখো (নিচে)';
    rowsEl.innerHTML = ['1', '5', '15', '60'].map(k =>
      `<div class="conf-row"><span class="tf">${k === '60' ? '1h' : k + 'm'}</span><span class="dir">—</span><span class="bar"><i style="width:0%"></i></span><span class="cf">—</span></div>`).join('');
    return;
  }
  verdictEl.className = 'conf-verdict wait';
  verdictEl.textContent = 'কনফ্লুয়েন্স হিসাব হচ্ছে…';
  const tfs = ['1', '5', '15', '60'];
  const results = [];
  for (const k of tfs) {
    let cs = null;
    if (isOtc) cs = await fetchOtcCandlesFor(OTC_PAIRS[activeOtc].otc, k);
    else cs = await fetchCandlesFor(PAIRS[active], k);
    if (cs && cs.length >= 30) {
      const a = analyze(cs.map(x => x.c));
      if (a) results.push({ tf: k, up: a.up, conf: a.conf, score: a.score });
    } else {
      results.push({ tf: k, up: null, conf: null, score: 0 });
    }
  }
  confCache = { label, results, at: Date.now() };
  const done = results.filter(r => r.up !== null);
  rowsEl.innerHTML = results.map(r => {
    const name = r.tf === '60' ? '1h' : r.tf + 'm';
    if (r.up === null) return `<div class="conf-row"><span class="tf">${name}</span><span class="dir">—</span><span class="bar"><i style="width:0%"></i></span><span class="cf">—</span></div>`;
    const col = r.up ? '#00e68a' : '#ff5c5c';
    return `<div class="conf-row"><span class="tf">${name}</span><span class="dir ${r.up ? 'up' : 'down'}">${r.up ? '▲ CALL' : '▼ PUT'}</span><span class="bar"><i style="width:${r.conf}%;background:${col}"></i></span><span class="cf">${r.conf}%</span></div>`;
  }).join('');
  if (done.length === 0) {
    verdictEl.className = 'conf-verdict wait';
    verdictEl.textContent = 'ক্যান্ডেল ডেটা আসেনি — ইন্টারনেট চেক করো';
    return;
  }
  let wSum = 0, wTot = 0, agree = 0;
  const firstUp = done[0].up;
  done.forEach(r => { wSum += CONF_W[r.tf] * r.score; wTot += CONF_W[r.tf]; if (r.up === firstUp) agree++; });
  const avgScore = wSum / wTot;
  const allAgree = agree === done.length;
  const majority = agree >= 3;
  if (allAgree && done.length === 4) {
    verdictEl.className = 'conf-verdict ' + (firstUp ? 'strong-buy' : 'strong-put');
    verdictEl.textContent = (firstUp ? '🔥 STRONG CALL' : '🔥 STRONG PUT') + ' — 4/4 টাইমফ্রেম একমত';
  } else if (majority) {
    verdictEl.className = 'conf-verdict ' + (firstUp ? 'strong-buy' : 'strong-put');
    verdictEl.textContent = (firstUp ? 'CALL' : 'PUT') + ' — ' + agree + '/' + done.length + ' টাইমফ্রেম একমত';
  } else {
    verdictEl.className = 'conf-verdict mixed';
    verdictEl.textContent = 'MIXED — টাইমফ্রেমগুলো একমত না, সাবধানে ট্রেড করো';
  }
}

/* ================= Signal history + accuracy ================= */
function loadHistory() { return lsGet('tradepulse_sig_history', []); }
function saveHistory(h) { lsSet('tradepulse_sig_history', h.slice(0, 20)); }
function logSignal(pair, dir, conf, price, tfKey) {
  if (price == null || isNaN(price)) return;
  const now = Date.now();
  const last = lastLogAt[pair];
  if (last && last.dir === dir && now - last.t < 4 * 60 * 1000) return;
  lastLogAt[pair] = { dir, t: now };
  const h = loadHistory();
  h.unshift({ t: now, pair, dir, conf, price, tf: tfKey || tf, outcome: null });
  saveHistory(h);
  renderHistory();
}
function currentPriceFor(pairLabel) {
  const o = OTC_PAIRS.find(x => x.label === pairLabel);
  if (o) return otcPrices[o.otc];
  const p = PAIRS.find(x => x.sym === pairLabel);
  return p ? p.price : null;
}
function resolveOutcomes() {
  const h = loadHistory();
  let changed = false;
  const now = Date.now();
  h.forEach(e => {
    if (e.outcome) return;
    if (now - e.t < 5 * 60 * 1000) return;
    const cur = currentPriceFor(e.pair);
    if (cur == null || isNaN(cur)) return;
    e.outcome = (e.dir === 'CALL' && cur > e.price) || (e.dir === 'PUT' && cur < e.price) ? 'WIN' : 'LOSS';
    changed = true;
  });
  if (changed) { saveHistory(h); renderHistory(); }
}
function renderHistory() {
  const h = loadHistory();
  const resolved = h.filter(e => e.outcome);
  const wins = resolved.filter(e => e.outcome === 'WIN').length;
  const wr = $('winRate');
  if (!resolved.length) wr.textContent = 'এখনো যাচাই করা সিগন্যাল নেই — ৫ মিনিট পর ফলাফল আসবে';
  else wr.textContent = `উইন রেট: ${Math.round((wins / resolved.length) * 100)}%  (${wins} WIN / ${resolved.length - wins} LOSS — মোট ${resolved.length}টি যাচাই করা সিগন্যাল)`;
  renderPairWinRate(resolved);
  const el = $('histList');
  if (!h.length) { el.innerHTML = '<div class="note">এখনো কোনো সিগন্যাল লগ হয়নি।</div>'; return; }
  el.innerHTML = h.map(e => {
    const badge = e.outcome === 'WIN' ? '<span class="win-badge win">WIN ✅</span>' :
      e.outcome === 'LOSS' ? '<span class="win-badge loss">LOSS ❌</span>' : '<span class="win-badge pend">অপেক্ষা…</span>';
    return `<div class="hist-row"><span class="t">${dhakaDateTime(e.t)}</span><b>${e.pair}</b>
      <span class="${e.dir === 'CALL' ? 'up' : 'down'}" style="font-weight:800">${e.dir === 'CALL' ? '▲ CALL' : '▼ PUT'}</span>
      <span>${e.conf}%</span><span style="color:#9fb8a8">@ ${e.price}</span><span style="margin-left:auto">${badge}</span></div>`;
  }).join('');
}
function renderPairWinRate(resolved) {
  const el = $('pairWinRate');
  if (!el) return;
  if (!resolved.length) { el.innerHTML = ''; return; }
  const byPair = {}, byTf = {};
  resolved.forEach(e => {
    const p = byPair[e.pair] || (byPair[e.pair] = { w: 0, l: 0 });
    if (e.outcome === 'WIN') p.w++; else p.l++;
    const k = e.tf ? (e.tf === '60' ? '১ঘণ্টা' : e.tf + 'মি') : 'আগের';
    const t = byTf[k] || (byTf[k] = { w: 0, l: 0 });
    if (e.outcome === 'WIN') t.w++; else t.l++;
  });
  const rows = Object.keys(byPair).map(k => {
    const p = byPair[k], tot = p.w + p.l;
    return { pair: k, w: p.w, l: p.l, pct: Math.round((p.w / tot) * 100), tot };
  }).sort((a, b) => b.pct - a.pct || b.tot - a.tot);
  const tfLine = Object.keys(byTf).map(k => {
    const t = byTf[k], tot = t.w + t.l;
    return `${k}: ${Math.round((t.w / tot) * 100)}% (${t.w}/${tot})`;
  }).join(' · ');
  el.innerHTML = `<div style="font-size:12px;letter-spacing:1.5px;color:#7fb894;text-transform:uppercase;margin-bottom:6px">প্রতি পেয়ারের উইন রেট — কোন পেয়ারে আগে কত জিতেছে</div>
    <table class="clean"><thead><tr><th>পেয়ার</th><th>WIN</th><th>LOSS</th><th>উইন রেট</th></tr></thead><tbody>${rows.map(r =>
      `<tr><td><b>${r.pair}</b></td><td class="up" style="font-weight:800">${r.w}</td><td class="down" style="font-weight:800">${r.l}</td><td style="font-weight:800" class="${r.pct >= 55 ? 'up' : r.pct < 45 ? 'down' : ''}">${r.pct}%</td></tr>`).join('')}</tbody></table>
    <div class="note" style="margin-top:6px">টাইমফ্রেম অনুযায়ী: ${tfLine} — এটা অতীতের হিসাব, ভবিষ্যতের গ্যারান্টি না।</div>`;
}
function clearHistory() { saveHistory([]); lastLogAt = {}; renderHistory(); }
function downloadCSV(filename, rows) {
  const csv = rows.map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportHistoryCSV() {
  const h = loadHistory();
  if (!h.length) { alert('হিস্ট্রি খালি — আগে সিগন্যাল আসতে দাও।'); return; }
  downloadCSV('tradepulse-signal-history.csv', [['Time (Dhaka)', 'Pair', 'Direction', 'Confidence %', 'Price at signal', 'Timeframe', 'Outcome'],
    ...h.map(e => [new Date(e.t).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }), e.pair, e.dir, e.conf, e.price, e.tf || '', e.outcome || 'PENDING'])]);
}

/* ================= Strong-signal alert (sound + flash) ================= */
function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* no audio support */ }
}
function beep() {
  if (!soundOn) return;
  try {
    ensureAudio();
    if (!audioCtx) return;
    [880, 1174].forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = f; o.type = 'sine';
      const t0 = audioCtx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.15, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + 0.16);
    });
  } catch (e) { /* ignore */ }
}
function maybeAlert(label, dir, conf) {
  if (conf < 80) return;
  const now = Date.now();
  if (lastStrongAlert && lastStrongAlert.pair === label && lastStrongAlert.dir === dir && now - lastStrongAlert.t < 10 * 60 * 1000) return;
  lastStrongAlert = { pair: label, dir, t: now };
  beep();
  const box = $('signalBox');
  box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
  $('alertText').textContent = `🔥 STRONG ${dir} — ${label} (${conf}% কনফিডেন্স) · এক্সপায়ারি ${suggestExpiry()} মিনিট`;
  $('alertBanner').classList.add('show');
}
function hideAlert() { $('alertBanner').classList.remove('show'); }
function toggleSound() {
  soundOn = !soundOn;
  try { localStorage.setItem('tradepulse_sound', soundOn ? 'on' : 'off'); } catch (e) {}
  $('soundBtn').textContent = soundOn ? '🔔 সাউন্ড অন' : '🔇 সাউন্ড অফ';
  if (soundOn) beep();
}
document.addEventListener('click', ensureAudio, { once: true });

/* ================= 1-minute early alert + quality threshold ================= */
function candlePeriodMs() { return { '1': 60000, '5': 300000, '15': 900000, '60': 3600000 }[tf] || 60000; }
function setThreshold(v) {
  qualityThreshold = +v || 65;
  try { localStorage.setItem('tradepulse_min_score', String(qualityThreshold)); } catch (e) {}
  const el = $('scoreThresholdVal'); if (el) el.textContent = qualityThreshold;
  const s = $('scoreThreshold'); if (s && +s.value !== qualityThreshold) s.value = qualityThreshold;
}
function toggleEarlyAlert() {
  earlyAlertOn = !earlyAlertOn;
  try { localStorage.setItem('tradepulse_early_alert', earlyAlertOn ? 'on' : 'off'); } catch (e) {}
  const b = $('earlyAlertBtn'); if (b) b.textContent = earlyAlertOn ? '⏰ আগাম অ্যালার্ট: চালু' : '⏰ আগাম অ্যালার্ট: বন্ধ';
  const hn = $('heroNote');
  if (hn) hn.textContent = earlyAlertOn ? 'ক্যান্ডেল শেষের ১৫ সেকেন্ড আগে আগাম সিগন্যাল আসবে — সাউন্ডসহ।' : 'আগাম অ্যালার্ট বন্ধ আছে — চালু করলে ক্যান্ডেল শেষের ১৫ সেকেন্ড আগে সিগন্যাল আসবে।';
}
function tickEarly() {
  // Countdown to next candle close (next evaluation)
  const period = candlePeriodMs();
  const now = Date.now();
  const remainMs = period - (now % period);
  const s = Math.floor(remainMs / 1000);
  const cd = $('heroCountdown');
  if (cd) cd.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  const tfNote = $('heroTfNote');
  if (tfNote) tfNote.textContent = (tf === '60' ? '১ ঘণ্টা' : tf + ' মিনিট') + 'র ক্যান্ডেল';
  if (!earlyAlertOn) return;
  if (!candles.length || candles.length < 30) return;
  if (activeOtc < 0 && PAIRS[active].engine !== 'binance') return; // no candle data on reference pairs
  if (remainMs > 15000 || remainMs <= 0) return; // fire only in the last 15 seconds
  const key = tf + '|' + Math.floor(now / period);
  if (earlyFiredFor === key) return;
  earlyFiredFor = key;
  const closes = candles.map(x => x.c);
  const a = analyze(closes);
  if (!a) return;
  const dir = a.up ? 'CALL' : 'PUT';
  const pat = detectPattern(candles), sr = supportResistance(candles), ad = adx(candles), div = detectDivergence(candles);
  const proxy = analyzeProxyFilters(candles, dir);
  if (proxy.breakoutBlock) return; // never alert on an unconfirmed/failed breakout
  const { q } = computeQuality(candles, dir, a, { pat, sr, ad, div, tfAgree: null, newsMin: newsProximity(), proxy });
  if (q < qualityThreshold) return; // never alert a weak signal
  const regime = classifyRegime(candles, a);
  if (regime.choppy) return; // choppy market — hold the alert
  const label = activeOtc >= 0 ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  const exp = suggestExpiry();
  beep();
  const box = $('signalBox');
  box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
  $('alertText').textContent = `⏰ আগাম সিগন্যাল — ${label}: ${dir} (${q}% স্কোর) · এক্সপায়ারি ${exp} মিনিট — পরের ক্যান্ডেলে ট্রেড`;
  $('alertBanner').classList.add('show');
  const hn = $('heroNote');
  if (hn) hn.textContent = `⏰ আগাম সিগন্যাল: ${label} ${dir} — ${q}% স্কোর, এক্সপায়ারি ${exp} মিনিট। পরের ক্যান্ডেল শুরু হতেই ট্রেড।`;
}

/* ================= Best-pair ranking (live, OTC) ================= */
async function renderRanking(manual) {
  const body = $('rankBody'), upd = $('rankUpd'), btn = $('rankBtn');
  if (!body) return;
  if (!otcKey) {
    body.innerHTML = '<tr><td colspan="5" style="color:#9fb8a8">OTC key বসালে এখানে সেরা পেয়ারের র‍্যাঙ্কিং আসবে — উপরের OTC সেটিংসে key বসাও।</td></tr>';
    if (upd) upd.textContent = '';
    return;
  }
  if (btn) btn.disabled = true;
  const rows = [];
  for (const o of OTC_PAIRS) {
    const cs = await fetchOtcCandlesFor(o.otc, '5');
    if (!cs || cs.length < 30) continue;
    const a = analyze(cs.map(x => x.c));
    if (!a) continue;
    const dir = a.up ? 'CALL' : 'PUT';
    const proxy = analyzeProxyFilters(cs, dir);
    let { q } = computeQuality(cs, dir, a, { pat: detectPattern(cs), sr: supportResistance(cs), ad: adx(cs), div: detectDivergence(cs), tfAgree: null, newsMin: newsProximity(), proxy });
    if (proxy.breakoutBlock) q = Math.min(q, qualityThreshold - 1); // unconfirmed breakout never ranks as ready
    rows.push({ o, dir, q, rsi: a.r });
  }
  rows.sort((x, y) => y.q - x.q);
  body.innerHTML = rows.length ? rows.map((r, i) => `<tr class="clickable" onclick="selectOtc(${OTC_PAIRS.indexOf(r.o)})"><td>${i + 1}</td><td><b>${r.o.label}</b></td><td class="${r.dir === 'CALL' ? 'up' : 'down'}" style="font-weight:800">${r.dir === 'CALL' ? '▲ CALL' : '▼ PUT'}</td><td style="font-weight:800">${r.q}</td><td>${r.rsi.toFixed(1)}</td></tr>`).join('')
    : '<tr><td colspan="5" style="color:#9fb8a8">OTC ক্যান্ডেল আসেনি — ইন্টারনেট / key চেক করো।</td></tr>';
  if (upd) upd.textContent = 'শেষ আপডেট: ' + dhakaTime() + ' (ঢাকা)';
  if (btn) btn.disabled = false;
}

/* ================= Money management ================= */
function calcMM() {
  const bal = parseFloat($('mmBalance').value);
  const risk = parseFloat($('mmRisk').value);
  const out = $('mmOut'), note = $('mmNote');
  if (!bal || bal <= 0) { out.textContent = 'ব্যালান্স বসাও আগে (যেমন 100)।'; note.textContent = ''; return; }
  const r = (!risk || risk <= 0) ? 2 : risk;
  const stake = Math.max(1, Math.round(bal * r / 100 * 100) / 100);
  try { localStorage.setItem('tradepulse_mm', JSON.stringify({ bal, risk: r })); } catch (e) {}
  out.innerHTML = `প্রতি ট্রেডে স্টেক: <span class="up">$${stake.toFixed(2)}</span> <span style="font-size:13px;color:#9fb8a8">(ব্যালান্স $${bal} × ${r}%)</span>`;
  note.textContent = `পরপর ৩টা LOSS হলে মোট ক্ষতি হবে $${(stake * 3).toFixed(2)}। হারলে স্টেক বাড়িও না — একই স্টেকে থাকো।`;
}

/* ================= Pair screener ================= */
async function scanAll() {
  const btn = $('scanBtn'), prog = $('scanProg'), body = $('scanBody');
  btn.disabled = true;
  const rows = [];
  const targets = [];
  PAIRS.forEach(p => { if (p.engine === 'binance') targets.push({ key: p.sym, kind: 'bin', p }); });
  if (otcKey) OTC_PAIRS.forEach(o => targets.push({ key: o.label, kind: 'otc', o }));
  let done = 0;
  for (const t of targets) {
    prog.textContent = `স্ক্যান চলছে… ${done + 1}/${targets.length}`;
    let cs = null;
    try {
      if (t.kind === 'bin') {
        const d = await binGet('/api/v3/klines?symbol=' + t.p.bin + '&interval=5m&limit=100');
        if (Array.isArray(d) && d.length >= 30) cs = d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] }));
      } else {
        cs = await fetchOtcCandlesFor(t.o.otc, '5');
      }
    } catch (e) { cs = null; }
    if (cs) {
      const a = analyze(cs.map(x => x.c));
      if (a) rows.push({ pair: t.key, up: a.up, conf: a.conf, rsi: a.r, score: a.score, src: t.kind === 'bin' ? 'Binance' : 'OTCharts', target: t });
    }
    done++;
  }
  rows.sort((x, y) => y.score - x.score);
  const all = rows;
  body.innerHTML = all.length ? all.map(r => {
    const dir = r.up ? '<span class="up" style="font-weight:800">▲ CALL</span>' : '<span class="down" style="font-weight:800">▼ PUT</span>';
    const click = r.target ? (r.target.kind === 'bin' ? `onclick="selectPair(${PAIRS.indexOf(r.target.p)})"` : `onclick="selectOtc(${OTC_PAIRS.indexOf(r.target.o)})"`) : '';
    return `<tr class="clickable" ${click}><td><b>${r.pair}</b></td><td>${dir}</td><td>${r.conf}%</td><td>${r.rsi.toFixed(1)}</td><td>${r.src}</td></tr>`;
  }).join('') : '<tr><td colspan="5" style="color:#9fb8a8">লাইভ সিগন্যাল পাওয়া যায়নি — OTC key / ইন্টারনেট চেক করো।</td></tr>';
  prog.textContent = `✅ স্ক্যান শেষ — ${rows.length}টি পেয়ারে লাইভ সিগন্যাল পাওয়া গেছে।`;
  btn.disabled = false;
}

/* ================= Currency strength meter ================= */
function renderStrength() {
  const el = $('strengthBars'), call = $('strengthCallout');
  if (!fxRates || !fxBase) { el.innerHTML = '<div class="note">কারেন্সি ডেটা আসছে…</div>'; return; }
  const CCYS = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF'];
  const scores = CCYS.map(c => {
    let sum = 0, n = 0;
    CCYS.forEach(o => {
      if (o === c) return;
      const cur = (c === 'USD' ? 1 : fxRates[c]) / (o === 'USD' ? 1 : fxRates[o]);
      const base = (c === 'USD' ? 1 : fxBase[c]) / (o === 'USD' ? 1 : fxBase[o]);
      if (cur && base) { sum += (cur / base - 1) * 100; n++; }
    });
    return { c, s: n ? sum / n : 0 };
  });
  const max = Math.max(...scores.map(x => Math.abs(x.s)), 0.01);
  const sorted = [...scores].sort((a, b) => b.s - a.s);
  call.innerHTML = `সবচেয়ে শক্তিশালী: <span class="up" style="font-weight:800">${sorted[0].c}</span> &nbsp;·&nbsp; সবচেয়ে দুর্বল: <span class="down" style="font-weight:800">${sorted[sorted.length - 1].c}</span>`;
  el.innerHTML = scores.map(x => {
    const w = Math.round((Math.abs(x.s) / max) * 100);
    const col = x.s >= 0 ? '#00e68a' : '#ff5c5c';
    return `<div style="display:flex;align-items:center;gap:10px;margin:7px 0;font-size:14px">
      <span style="width:38px;font-weight:800">${x.c}</span>
      <span style="flex:1;height:9px;background:rgba(255,255,255,.08);border-radius:6px;overflow:hidden"><i style="display:block;height:100%;width:${Math.max(w, 4)}%;background:${col}"></i></span>
      <span style="width:64px;text-align:right;font-variant-numeric:tabular-nums;font-weight:700">${x.s >= 0 ? '+' : ''}${x.s.toFixed(2)}%</span></div>`;
  }).join('');
}

/* ================= RSI heatmap ================= */
async function renderHeatmap() {
  const body = $('heatBody');
  if (!body) return;
  const rows = [];
  for (const p of PAIRS) {
    if (p.engine === 'binance') {
      const d = await binGet('/api/v3/klines?symbol=' + p.bin + '&interval=15m&limit=100');
      if (Array.isArray(d) && d.length >= 30) {
        const r = rsi(d.map(k => +k[4]));
        rows.push({ pair: p.sym, rsi: r, live: true });
        continue;
      }
      rows.push({ pair: p.sym, rsi: null, live: false });
    }
    // Reference (TV-only) pairs have no keyless candle source — no faked RSI.
  }
  if (otcKey) {
    for (const o of OTC_PAIRS) {
      const cs = await fetchOtcCandlesFor(o.otc, '15');
      if (cs && cs.length >= 30) rows.push({ pair: o.label, rsi: rsi(cs.map(x => x.c)), live: true });
      else rows.push({ pair: o.label, rsi: null, live: false });
    }
  }
  body.innerHTML = rows.map(r => {
    if (r.rsi == null) return `<tr><td><b>${r.pair}</b></td><td>—</td><td style="color:#9fb8a8">ডেটা নেই</td></tr>`;
    const st = r.rsi >= 70 ? ['ওভারবট 🔴', '#ff5c5c'] : r.rsi <= 30 ? ['ওভারসোল্ড 🟢', '#00e68a'] : r.rsi >= 60 ? ['শক্তিশালী', '#ffbf00'] : r.rsi <= 40 ? ['দুর্বল', '#ffbf00'] : ['নিরপেক্ষ', '#9fb8a8'];
    return `<tr><td><b>${r.pair}</b></td><td style="font-weight:800;color:${st[1]}">${r.rsi.toFixed(1)}</td><td style="color:${st[1]}">${st[0]}</td></tr>`;
  }).join('');
}

/* ================= Mini backtest ================= */
async function runBacktest() {
  const btn = $('btBtn'), res = $('btResult'), det = $('btDetail');
  btn.disabled = true;
  res.textContent = 'ব্যাকটেস্ট চলছে…';
  det.textContent = '';
  const isOtc = activeOtc >= 0;
  const label = isOtc ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  let cs = null;
  try {
    if (isOtc) cs = await fetchOtcCandlesFor(OTC_PAIRS[activeOtc].otc, tf);
    else if (PAIRS[active].engine === 'binance') {
      const d = await binGet('/api/v3/klines?symbol=' + PAIRS[active].bin + '&interval=' + BIN_TF[tf] + '&limit=100');
      if (Array.isArray(d) && d.length >= 30) cs = d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] }));
    }
  } catch (e) { cs = null; }
  if (!cs || cs.length < 40) {
    res.textContent = '❌ ব্যাকটেস্ট করা যায়নি — এই পেয়ারের ক্যান্ডেল ডেটা নেই (ফরেক্স পেয়ারে TradingView দেখো)।';
    btn.disabled = false;
    return;
  }
  const closes = cs.map(c => c.c);
  let wins = 0, losses = 0;
  for (let i = 30; i < closes.length - 1; i++) {
    const a = analyze(closes.slice(0, i + 1));
    if (!a) continue;
    const next = closes[i + 1], cur = closes[i];
    if ((a.up && next > cur) || (!a.up && next < cur)) wins++; else losses++;
  }
  const total = wins + losses;
  const pct = total ? Math.round((wins / total) * 100) : 0;
  res.innerHTML = `${label} · ${tf === '60' ? '1h' : tf + 'm'} — <span class="${pct >= 55 ? 'up' : 'down'}">${pct}% জিততো</span> (${wins} WIN / ${losses} LOSS, মোট ${total} সিগন্যাল)`;
  det.textContent = `গত ${cs.length}টা ক্যান্ডেলে পরীক্ষা করা হয়েছে। এটা শুধু অতীতের হিসাব — ভবিষ্যতে একই ফল হবে, এমন কোনো গ্যারান্টি নেই।`;
  btn.disabled = false;
}

/* ================= Trade journal ================= */
function loadJournal() { return lsGet('tradepulse_journal', []); }
function saveJournal(j) { lsSet('tradepulse_journal', j); }
function fillJournalPairs() {
  const sel = $('jPair');
  if (!sel) return;
  sel.innerHTML = [...PAIRS.map(p => p.sym), ...OTC_PAIRS.map(o => o.label)].map(s => `<option value="${s}">${s}</option>`).join('');
}
function addJournal() {
  const amt = parseFloat($('jAmt').value);
  if (!amt || amt <= 0) { alert('অ্যামাউন্ট বসাও (যেমন 5)।'); return; }
  const j = loadJournal();
  j.unshift({ t: Date.now(), pair: $('jPair').value, dir: $('jDir').value, exp: $('jExp').value, amt, res: $('jRes').value });
  saveJournal(j);
  $('jAmt').value = '';
  renderJournal();
}
function delJournal(i) {
  const j = loadJournal();
  j.splice(i, 1);
  saveJournal(j);
  renderJournal();
}
function renderJournal() {
  const j = loadJournal();
  const sum = $('jSummary');
  if (!j.length) {
    sum.textContent = 'এখনো কোনো ট্রেড লেখা হয়নি।';
    $('jList').innerHTML = '';
    return;
  }
  const wins = j.filter(x => x.res === 'WIN').length;
  const profit = j.filter(x => x.res === 'WIN').reduce((a, x) => a + x.amt * 0.8, 0);
  const loss = j.filter(x => x.res === 'LOSS').reduce((a, x) => a + x.amt, 0);
  const net = profit - loss;
  sum.innerHTML = `মোট ট্রেড: ${j.length} · উইন রেট: ${Math.round((wins / j.length) * 100)}% (${wins} WIN / ${j.length - wins} LOSS) · নেট: <span class="${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : ''}$${net.toFixed(2)}</span>`;
  $('jList').innerHTML = j.map((x, i) => `<div class="hist-row"><span class="t">${dhakaDateTime(x.t)}</span><b>${x.pair}</b>
    <span class="${x.dir === 'CALL' ? 'up' : 'down'}" style="font-weight:800">${x.dir === 'CALL' ? '▲ CALL' : '▼ PUT'}</span>
    <span>${x.exp} মিনিট</span><span>$${x.amt}</span>
    <span class="win-badge ${x.res === 'WIN' ? 'win' : 'loss'}">${x.res === 'WIN' ? 'WIN ✅' : 'LOSS ❌'}</span>
    <button style="margin-left:auto;background:none;border:none;color:#ff5c5c;cursor:pointer;font-size:15px" onclick="delJournal(${i})" title="মুছে ফেলো">✕</button></div>`).join('');
}
function clearJournal() { if (confirm('জার্নালের সব ট্রেড মুছে যাবে — নিশ্চিত?')) { saveJournal([]); renderJournal(); } }
function exportJournalCSV() {
  const j = loadJournal();
  if (!j.length) { alert('জার্নাল খালি — আগে ট্রেড যোগ করো।'); return; }
  downloadCSV('tradepulse-trade-journal.csv', [['Time (Dhaka)', 'Pair', 'Direction', 'Expiry (min)', 'Amount ($)', 'Result'],
    ...j.map(x => [new Date(x.t).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }), x.pair, x.dir, x.exp, x.amt, x.res])]);
}

/* ================= Market news (impact panel) ================= */
function tzOffsetMs(tz, date) {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = {};
  dtf.formatToParts(date).forEach(x => { p[x.type] = x.value; });
  return Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second) - date.getTime();
}
function etToUtcMs(dateStr, timeStr) {
  const m = dateStr.match(/(\d{1,2})-(\d{1,2})-(\d{4})/);
  const t = timeStr.match(/(\d{1,2}):(\d{2})(am|pm)/i);
  if (!m || !t) return null;
  let h = +t[1]; if (t[3].toLowerCase() === 'pm' && h !== 12) h += 12; if (t[3].toLowerCase() === 'am' && h === 12) h = 0;
  const wall = Date.UTC(+m[3], +m[1] - 1, +m[2], h, +t[2]);
  return wall - tzOffsetMs('America/New_York', new Date(wall));
}
function parseNum(s) {
  if (s == null) return null;
  const m = String(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}
const CCY_PAIR_HINTS = {
  USD: [['EUR/USD', 'PUT'], ['GBP/USD', 'PUT'], ['AUD/USD', 'PUT'], ['NZD/USD', 'PUT'], ['USD/JPY', 'CALL'], ['USD/CAD', 'CALL'], ['XAU/USD', 'PUT']],
  EUR: [['EUR/USD', 'CALL']],
  GBP: [['GBP/USD', 'CALL']],
  JPY: [['USD/JPY', 'PUT']],
  AUD: [['AUD/USD', 'CALL']],
  CAD: [['USD/CAD', 'PUT']],
  NZD: [['NZD/USD', 'CALL']],
};
function hintFor(ccy, stronger) {
  const map = CCY_PAIR_HINTS[ccy];
  if (!map) return null;
  return map.map(([pair, dir]) => ({ pair, dir: stronger ? dir : (dir === 'CALL' ? 'PUT' : 'CALL') }));
}
async function fetchNewsImpact() {
  const el = $('newsImpact');
  try {
    const r = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (!Array.isArray(d)) throw new Error('bad data');
    const now = Date.now();
    const upcoming = d
      .filter(e => (e.impact || '') === 'High' && e.date && e.time)
      .map(e => ({ ...e, utc: etToUtcMs(e.date, e.time) }))
      .filter(e => e.utc != null && e.utc > now - 60 * 60 * 1000 && e.utc < now + 24 * 60 * 60 * 1000)
      .sort((a, b) => a.utc - b.utc)
      .slice(0, 6);
    newsEvents = upcoming; // stored for the news filter (signals within 5 min of a HIGH event)
    if (!upcoming.length) {
      el.innerHTML = '<div class="note">আগামী ২৪ ঘণ্টায় কোনো HIGH-impact ইভেন্ট নেই। ক্যালেন্ডার উইজেটে সব ইভেন্ট দেখো।</div>';
      return;
    }
    el.innerHTML = upcoming.map(e => {
      const ccy = { US: 'USD', EU: 'EUR', GB: 'GBP', JP: 'JPY', AU: 'AUD', CA: 'CAD', NZ: 'NZD', CH: 'CHF' }[e.country] || e.country || '';
      const fc = parseNum(e.forecast), pv = parseNum(e.previous);
      let hint = '';
      if (fc != null && pv != null && ccy) {
        const stronger = fc > pv;
        const hints = hintFor(ccy, stronger);
        if (hints) {
          hint = `<div class="hint">আভাস: <span class="${stronger ? 'up' : 'down'}">${ccy} ${stronger ? 'শক্তিশালী' : 'দুর্বল'} হতে পারে</span> → ` +
            hints.map(h => `${h.pair} <span class="${h.dir === 'CALL' ? 'up' : 'down'}">${h.dir}</span>`).join(' · ') +
            ` <span style="color:#9fb8a8;font-weight:600">(আভাস মাত্র)</span></div>`;
        }
      }
      const dhaka = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(e.utc));
      return `<div class="news-item"><div class="nm">${e.title || 'ইভেন্ট'} <span class="win-badge" style="background:rgba(255,92,92,.15);color:#ff5c5c">HIGH</span></div>
        <div class="meta">${dhaka} (ঢাকা) · ${ccy} · Forecast: ${e.forecast || '—'} · Previous: ${e.previous || '—'}</div>${hint}</div>`;
    }).join('');
  } catch (e) {
    el.innerHTML = '<div class="note">📰 নিউজ ডেটা আসেনি — ইন্টারনেট চেক করো, তারপর পেজ রিফ্রেশ করো। ক্যালেন্ডার উইজেটে ইভেন্ট দেখা যাবে।</div>';
  }
}

/* ================= OTCharts (Quotex OTC) ================= */
function saveOtcKey() {
  const k = $('otcKey').value.trim();
  if (!k) { $('otcStatus').textContent = 'key বসাও আগে।'; return; }
  otcKey = k;
  try { localStorage.setItem('tradepulse_otc_key', k); } catch (e) {}
  $('otcStatus').textContent = 'চেক করা হচ্ছে…';
  $('otcKey').value = '';
  fetchOtc(true);
}
function clearOtcKey() {
  otcKey = '';
  try { localStorage.removeItem('tradepulse_otc_key'); } catch (e) {}
  otcCandles = {}; otcPrices = {};
  $('otcStatus').textContent = 'key মোছা হয়েছে।';
  renderOtcGrid(); renderPairs();
  if (activeOtc >= 0) selectPair(0);
}
function renderOtcGrid() {
  if (!otcKey) {
    $('otcGrid').innerHTML = '<div style="font-size:13px;color:#9fb8a8">OTC ডেটা দেখতে উপরে key বসাও।</div>';
    return;
  }
  $('otcGrid').innerHTML = OTC_PAIRS.map((o, i) => {
    const cs = otcCandles[o.otc] || [];
    let sig = '—';
    if (cs.length >= 30) {
      const a = analyze(cs.map(x => x.c));
      if (a) sig = a.up ? '▲ CALL ' + a.conf + '%' : '▼ PUT ' + a.conf + '%';
    }
    return `<div class="otc-card ${i === activeOtc ? 'active' : ''}" onclick="selectOtc(${i})">
      <div class="sym">${o.label}</div>
      <div class="prc">${fmt(o.dec, otcPrices[o.otc])}</div>
      <div class="sig ${sig.includes('CALL') ? 'up' : sig.includes('PUT') ? 'down' : ''}">${sig}</div>
    </div>`;
  }).join('');
}
async function fetchOtc(validate) {
  if (!otcKey) return;
  let ok = false;
  for (const o of OTC_PAIRS) {
    try {
      const r = await fetch('https://otcharts.com/v1/candles?venue=quotex&symbol=' + o.otc + '&tf=' + OTC_TF[tf] + '&limit=100', {
        headers: { 'Authorization': 'Bearer ' + otcKey }
      });
      if (!r.ok) { if (validate) $('otcStatus').textContent = 'key ঠিক না (HTTP ' + r.status + ') — otcharts.com থেকে নতুন key নাও।'; continue; }
      const d = await r.json();
      if (d.candles && d.candles.length) {
        otcCandles[o.otc] = d.candles.map(c => ({ o: c.open, h: c.high, l: c.low, c: c.close, t: c.time * 1000 }));
        otcPrices[o.otc] = d.candles[d.candles.length - 1].close;
        ok = true;
      }
    } catch (e) { /* offline or bad key */ }
  }
  if (validate) $('otcStatus').textContent = ok ? '✅ key ঠিক আছে — OTC লাইভ ডেটা চালু!' : '❌ key দিয়ে ডেটা আসেনি — key/ইন্টারনেট চেক করো।';
  renderOtcGrid(); renderPairs();
  if (activeOtc >= 0) {
    const o = OTC_PAIRS[activeOtc];
    candles = otcCandles[o.otc] || [];
    if (candles.length) { drawChart(); updateSignal(candles, 'OTCharts OTC লাইভ ক্যান্ডেল (নিজের ইঞ্জিন)'); renderPattern(); }
    updateHeader();
  }
}

/* ================= Crypto order flow (Binance spot aggTrades) =================
   Real taker buy/sell aggression from Binance public spot data.
   Binance aggTrades: m=true means the buyer was the maker, so the taker
   sold (sell aggression); m=false means the taker bought (buy aggression).
   This is NOT Quotex order data — Quotex OTC does not publish such data. */
// ORDER_FLOW_PURE_START
function orderFlowBucketTrades(trades, candleMs) {
  const step = candleMs || 60000;
  const sorted = (Array.isArray(trades) ? trades.slice() : [])
    .filter(t => t && isFinite(+t.p) && isFinite(+t.q) && isFinite(+t.T))
    .sort((a, b) => (+a.T - +b.T) || ((+a.a || 0) - (+b.a || 0)));
  const byStart = new Map();
  for (const t of sorted) {
    const price = +t.p, qty = +t.q, time = +t.T;
    const start = Math.floor(time / step) * step;
    let c = byStart.get(start);
    if (!c) {
      c = { start, open: price, high: price, low: price, close: price,
            buyVol: 0, sellVol: 0, delta: 0, trades: 0 };
      byStart.set(start, c);
    }
    c.high = Math.max(c.high, price);
    c.low = Math.min(c.low, price);
    c.close = price;
    if (t.m === true) c.sellVol += qty; else c.buyVol += qty;
    c.trades++;
  }
  const candles = Array.from(byStart.values()).sort((a, b) => a.start - b.start);
  candles.forEach(c => { c.delta = c.buyVol - c.sellVol; });
  return candles;
}
function orderFlowDivergence(candles) {
  const rows = (Array.isArray(candles) ? candles : []).filter(c => c && c.trades > 0);
  if (rows.length < 4) return null;
  const latest = rows[rows.length - 1];
  const prev = rows.slice(Math.max(0, rows.length - 15), -1);
  if (prev.length < 3) return null;
  const prevHigh = Math.max.apply(null, prev.map(c => c.high));
  const prevLow = Math.min.apply(null, prev.map(c => c.low));
  if (latest.high > prevHigh && latest.delta < 0) return { type: 'bearish', candle: latest };
  if (latest.low < prevLow && latest.delta > 0) return { type: 'bullish', candle: latest };
  return null;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Object.assign(module.exports || {}, { orderFlowBucketTrades, orderFlowDivergence });
}
// ORDER_FLOW_PURE_END

let ofSymbol = 'BTCUSDT';
let ofTradesById = new Map();
let ofBackfilled = false;
let ofLoading = false;
let ofPendingInitial = false;
let ofRequestSeq = 0;
let ofLastOk = 0;
let ofError = false;
let ofIncomplete = false;

function ofDhakaTime(ms, withSeconds) {
  return new Intl.DateTimeFormat('bn-BD', {
    timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined, hour12: false
  }).format(new Date(ms));
}
function ofFmtVol(v, signed) {
  if (!isFinite(v)) return '—';
  const decimals = ofSymbol === 'BTCUSDT' ? 3 : 2;
  const txt = Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals
  });
  return (signed ? (v > 0 ? '+' : v < 0 ? '−' : '') : '') + txt;
}
function ofFmtPrice(v) {
  if (!isFinite(v)) return '—';
  return '$' + v.toLocaleString('en-US', {
    minimumFractionDigits: ofSymbol === 'BTCUSDT' ? 0 : 2,
    maximumFractionDigits: ofSymbol === 'BTCUSDT' ? 0 : 2
  });
}
function ofSetButtons() {
  const btc = $('ofBtnBTC'), eth = $('ofBtnETH');
  if (btc) btc.classList.toggle('of-off', ofSymbol !== 'BTCUSDT');
  if (eth) eth.classList.toggle('of-off', ofSymbol !== 'ETHUSDT');
}
function ofClearMetrics(message) {
  ['ofPrice', 'ofBuyVol', 'ofSellVol', 'ofDelta', 'ofBuyRatio', 'ofCumDelta']
    .forEach(id => { const el = $(id); if (el) el.textContent = '—'; });
  const bars = $('ofBars');
  if (bars) bars.innerHTML = '<div class="note">' + message + '</div>';
  const alert = $('ofDivergence');
  if (alert) { alert.className = 'of-alert'; alert.textContent = ''; }
}
function selectOrderFlowSymbol(symbol) {
  if (symbol === ofSymbol && ofBackfilled) return;
  ofSymbol = symbol;
  ofTradesById = new Map();
  ofBackfilled = false;
  ofLastOk = 0;
  ofError = false;
  ofIncomplete = false;
  ofRequestSeq++; // invalidate any in-flight request for the old symbol
  ofSetButtons();
  const status = $('ofStatus');
  if (status) status.textContent = 'Binance ডেটা আসছে…';
  ofClearMetrics('ডেটা আসছে…');
  fetchOrderFlow(true);
}
function ofMergeTrades(rows) {
  let maxId = -1;
  for (const t of rows) {
    if (!t || !isFinite(+t.a) || !isFinite(+t.T)) continue;
    ofTradesById.set(+t.a, t);
    if (+t.a > maxId) maxId = +t.a;
  }
  return maxId;
}
function ofPruneTrades() {
  const currentStart = Math.floor(Date.now() / 60000) * 60000;
  const oldest = currentStart - 14 * 60000;
  for (const [id, t] of ofTradesById) {
    if (+t.T < oldest) ofTradesById.delete(id);
  }
}
async function fetchOrderFlow(initial) {
  if (ofLoading) {
    if (initial) ofPendingInitial = true;
    return;
  }
  const seq = ++ofRequestSeq;
  const symbol = ofSymbol;
  ofLoading = true;
  try {
    let complete = false;
    if (initial || !ofBackfilled || ofTradesById.size === 0) {
      const end = Date.now();
      const start = Math.floor(end / 60000) * 60000 - 14 * 60000;
      let path = '/api/v3/aggTrades?symbol=' + symbol +
        '&startTime=' + start + '&endTime=' + end + '&limit=1000';
      for (let page = 0; page < 50; page++) {
        const rows = await binGet(path);
        if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
        if (!Array.isArray(rows)) throw new Error('Binance aggTrades unavailable');
        ofMergeTrades(rows);
        if (rows.length < 1000) { complete = true; break; }
        const last = rows[rows.length - 1];
        if (+last.T >= end) { complete = true; break; }
        path = '/api/v3/aggTrades?symbol=' + symbol + '&fromId=' + (+last.a + 1) + '&limit=1000';
      }
      ofBackfilled = complete;
      ofIncomplete = !complete;
    } else {
      let nextId = Math.max.apply(null, Array.from(ofTradesById.keys())) + 1;
      for (let page = 0; page < 20; page++) {
        const rows = await binGet('/api/v3/aggTrades?symbol=' + symbol +
          '&fromId=' + nextId + '&limit=1000');
        if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
        if (!Array.isArray(rows)) throw new Error('Binance aggTrades unavailable');
        const maxId = ofMergeTrades(rows);
        if (rows.length < 1000) { complete = true; break; }
        nextId = maxId + 1;
      }
      ofIncomplete = !complete;
    }
    if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
    ofPruneTrades();
    ofError = false;
    ofLastOk = Date.now();
    renderOrderFlow();
  } catch (e) {
    if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
    ofError = true;
    renderOrderFlow();
  } finally {
    if (seq === ofRequestSeq) ofLoading = false;
    if (ofPendingInitial) {
      ofPendingInitial = false;
      ofLoading = false;
      fetchOrderFlow(true);
    }
  }
}
function renderOrderFlow() {
  const status = $('ofStatus');
  const trades = Array.from(ofTradesById.values());
  if (!trades.length) {
    if (status) status.textContent = ofError
      ? '⚠️ ডেটা আসছে না — Binance সংযোগ/ইন্টারনেট চেক করো।'
      : 'Binance ডেটা আসছে…';
    ofClearMetrics(ofError ? 'ডেটা আসছে না — কোনো সংখ্যা বানানো হচ্ছে না।' : 'ডেটা আসছে…');
    return;
  }

  const bucketed = orderFlowBucketTrades(trades, 60000);
  const byStart = new Map(bucketed.map(c => [c.start, c]));
  const currentStart = Math.floor(Date.now() / 60000) * 60000;
  const slots = [];
  for (let i = 14; i >= 0; i--) {
    const start = currentStart - i * 60000;
    slots.push(byStart.get(start) || {
      start, open: null, high: null, low: null, close: null,
      buyVol: 0, sellVol: 0, delta: 0, trades: 0
    });
  }
  const current = slots[slots.length - 1];
  const nonempty = slots.filter(c => c.trades > 0);
  const latest = nonempty[nonempty.length - 1];
  const cumDelta = slots.reduce((sum, c) => sum + c.delta, 0);
  const totalCurrent = current.buyVol + current.sellVol;
  const buyRatio = totalCurrent > 0 ? (current.buyVol / totalCurrent) * 100 : null;

  $('ofPrice').textContent = latest ? ofFmtPrice(latest.close) : '—';
  $('ofBuyVol').textContent = ofFmtVol(current.buyVol, false);
  $('ofSellVol').textContent = ofFmtVol(current.sellVol, false);
  const deltaEl = $('ofDelta');
  deltaEl.textContent = ofFmtVol(current.delta, true);
  deltaEl.className = 'of-value ' + (current.delta > 0 ? 'up' : current.delta < 0 ? 'down' : '');
  $('ofBuyRatio').textContent = buyRatio == null ? '—' : buyRatio.toFixed(1) + '%';
  const cumEl = $('ofCumDelta');
  cumEl.textContent = ofFmtVol(cumDelta, true);
  cumEl.className = 'of-value ' + (cumDelta > 0 ? 'up' : cumDelta < 0 ? 'down' : '');

  if (status) {
    if (ofError) {
      status.textContent = '⚠️ ডেটা আসছে না — শেষ আপডেট ' +
        (ofLastOk ? ofDhakaTime(ofLastOk, true) : '—') + ' (ঢাকা); পুরোনো সংখ্যা দেখানো হচ্ছে।';
    } else if (ofIncomplete) {
      status.textContent = '⚠️ ডেটা অসম্পূর্ণ — শেষ আপডেট ' + ofDhakaTime(ofLastOk, true) + ' (ঢাকা)।';
    } else {
      status.textContent = '✅ লাইভ · শেষ আপডেট ' + ofDhakaTime(ofLastOk, true) +
        ' (ঢাকা) · প্রতি ৫ সেকেন্ডে রিফ্রেশ';
    }
  }

  const divergence = orderFlowDivergence(slots);
  const alert = $('ofDivergence');
  if (alert) {
    if (divergence && divergence.type === 'bearish') {
      alert.className = 'of-alert show';
      alert.textContent = '⚠️ দাম আগের high ছাড়িয়েছে, কিন্তু এই ক্যান্ডেলের delta নেগেটিভ — বিক্রির চাপ বেশি, সাবধান। এটা আভাস মাত্র, নিশ্চয়তা না।';
    } else if (divergence && divergence.type === 'bullish') {
      alert.className = 'of-alert show';
      alert.textContent = '⚠️ দাম আগের low-এর নিচে গেছে, কিন্তু এই ক্যান্ডেলের delta পজিটিভ — কেনার চাপ আসছে, সাবধান। এটা আভাস মাত্র, নিশ্চয়তা না।';
    } else {
      alert.className = 'of-alert';
      alert.textContent = '';
    }
  }

  const bars = $('ofBars');
  if (bars) {
    bars.innerHTML = slots.slice().reverse().map(c => {
      const total = c.buyVol + c.sellVol;
      const buyPct = total > 0 ? (c.buyVol / total) * 100 : 50;
      const deltaClass = c.delta > 0 ? 'up' : c.delta < 0 ? 'down' : '';
      return '<div class="of-row">' +
        '<span class="of-time">' + ofDhakaTime(c.start, false) + '</span>' +
        '<span class="of-bar" title="Buy ' + ofFmtVol(c.buyVol, false) +
          ' · Sell ' + ofFmtVol(c.sellVol, false) + '">' +
          '<i style="width:' + buyPct.toFixed(1) + '%"></i></span>' +
        '<span class="of-delta ' + deltaClass + '">Δ ' + ofFmtVol(c.delta, true) + '</span>' +
        '<span class="of-price">' + (c.close == null ? '—' : ofFmtPrice(c.close)) + '</span>' +
        '</div>';
    }).join('');
  }
}

/* ================= Timeframe buttons ================= */
document.querySelectorAll('#tfBtns span').forEach(el => {
  el.addEventListener('click', () => {
    document.querySelectorAll('#tfBtns span').forEach(x => x.classList.remove('on'));
    el.classList.add('on');
    tf = el.dataset.tf;
    loadTV(); refreshEngine(); computeConfluence();
  });
});

/* ================= Init ================= */
if (otcKey) $('otcKey').placeholder = 'key সেভ করা আছে ✓ (বদলাতে নতুন key বসাও)';
$('soundBtn').textContent = soundOn ? '🔔 সাউন্ড অন' : '🔇 সাউন্ড অফ';
const _thr = $('scoreThreshold'); if (_thr) _thr.value = qualityThreshold;
const _thv = $('scoreThresholdVal'); if (_thv) _thv.textContent = qualityThreshold;
const _eab = $('earlyAlertBtn'); if (_eab) _eab.textContent = earlyAlertOn ? '⏰ আগাম অ্যালার্ট: চালু' : '⏰ আগাম অ্যালার্ট: বন্ধ';
const _mm = lsGet('tradepulse_mm', null);
if (_mm) { if ($('mmBalance')) $('mmBalance').value = _mm.bal; if ($('mmRisk')) $('mmRisk').value = _mm.risk; }
renderPairs(); renderOtcGrid(); updateHeader(); tickClock(); loadTV(); loadCalendar();
refreshEngine(); computeConfluence(); renderPattern(); renderHistory(); renderJournal(); fillJournalPairs(); renderHeatmap(); renderRanking(false);
fetchFx(); fetchGold(); fetchCryptoPrices(); fetchOtc(); fetchNewsImpact(); fetchOrderFlow(true);
setInterval(tickClock, 1000);
setInterval(tickEarly, 1000);
setInterval(fetchFx, 30000);
setInterval(fetchGold, 30000);
setInterval(fetchCryptoPrices, 5000);
setInterval(fetchOrderFlow, 5000);
setInterval(refreshEngine, 30000);
setInterval(computeConfluence, 60000);
setInterval(fetchOtc, 60000);
setInterval(renderRanking, 60000);
setInterval(resolveOutcomes, 30000);
setInterval(fetchNewsImpact, 30 * 60 * 1000);

/* PWA: service worker (only on http/https — not file:// previews) */
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) { navigator.serviceWorker.register('sw.js').catch(function () {}); }
