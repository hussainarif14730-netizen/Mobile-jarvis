/* JARVIS Mobile — no API keys. Brain: local command engine; open questions go to the Claude app via link. */
{
const $ = s => document.querySelector(s);
const log = $('#log'), q = $('#q'), mic = $('#mic'), core = $('#core'), stateEl = $('#state');

/* ---------- storage (safe) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('jv_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('jv_' + k, JSON.stringify(v)); } catch {} }
};
const cfg = Object.assign({ name: '', lang: 'hi-IN', voice: 1 }, store.get('cfg', {}));
let notes = store.get('notes', []);
let reminders = store.get('rem', []);   // {id, at, text}
let alerts = store.get('alerts', []);   // {id, sym, op, price}

/* ---------- helpers ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 2) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: d });
const inr = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
const claudeLink = t => link('https://claude.ai/new?q=' + encodeURIComponent(t), 'Claude se pucho →');

function setState(s) {
  core.classList.remove('listening', 'speaking');
  if (s === 'LISTENING') core.classList.add('listening');
  if (s === 'SPEAKING') core.classList.add('speaking');
  stateEl.textContent = s;
}

function add(who, html) {
  const d = document.createElement('div');
  d.className = 'm ' + who;
  d.innerHTML = html;
  log.appendChild(d);
  if (window.gsap) { d.style.animation = 'none'; gsap.fromTo(d, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .4, ease: 'power2.out', clearProps: 'transform' }); }
  log.scrollTop = log.scrollHeight;
  const all = log.querySelectorAll('.m');
  if (all.length > 80) all[0].remove();
}

/* ---------- speech out ---------- */
let voices = [];
const loadVoices = () => { try { voices = speechSynthesis.getVoices(); } catch {} };
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function speak(text) {
  if (!cfg.voice || !('speechSynthesis' in window) || !text) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*_#→]/g, ''));
    const v = voices.find(v => v.lang === 'hi-IN') || voices.find(v => /en-IN/.test(v.lang)) || null;
    if (v) u.voice = v;
    u.lang = v ? v.lang : 'hi-IN';
    u.rate = 1.02; u.pitch = .95;
    u.onstart = () => setState('SPEAKING');
    u.onend = u.onerror = () => setState('READY');
    speechSynthesis.speak(u);
  } catch {}
}
function reply(html, say) { add('j', html); speak(say ?? html.replace(/<[^>]+>/g, ' ')); }

/* ---------- speech in ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false;
if (SR) {
  rec = new SR();
  rec.interimResults = true; rec.continuous = false;
  rec.onresult = e => {
    let t = ''; for (const r of e.results) t += r[0].transcript;
    q.value = t;
    if (e.results[e.results.length - 1].isFinal) { stopListen(); handle(t); q.value = ''; }
  };
  rec.onerror = e => { stopListen(); if (e.error === 'not-allowed') reply('Mic ki permission nahi mili. Chrome settings mein is site ko microphone allow karo.'); };
  rec.onend = () => stopListen();
}
function startListen() {
  if (!rec) return reply('Is browser mein voice input nahi hai. Android par Chrome use karo, tab tak type karke kaam chalao.');
  try { speechSynthesis.cancel(); } catch {}
  rec.lang = cfg.lang;
  try { rec.start(); listening = true; mic.classList.add('on'); setState('LISTENING'); vibrate(30); } catch {}
}
function stopListen() { listening = false; mic.classList.remove('on'); if (stateEl.textContent === 'LISTENING') setState('READY'); }
mic.addEventListener('click', () => listening ? (rec.stop(), stopListen()) : startListen());

/* ---------- device ---------- */
const vibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };
async function notify(title, body) {
  vibrate([200, 100, 200]);
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) reg.showNotification(title, { body, icon: 'icon-192.png', vibrate: [200, 100, 200] });
      else new Notification(title, { body });
    }
  } catch {}
}
function askNotify() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch {} }

/* ---------- safe math ---------- */
function calc(expr) {
  let e = expr.toLowerCase()
    .replace(/,/g, '')
    .replace(/\b(plus|jod|aur)\b/g, '+').replace(/\b(minus|ghata|kam)\b/g, '-')
    .replace(/\b(into|times|guna|x)\b/g, '*').replace(/[×]/g, '*')
    .replace(/\b(divide(d)? by|divide|bhag|by)\b/g, '/').replace(/÷/g, '/')
    .replace(/(\d+(\.\d+)?)\s*%\s*of\s*(\d+(\.\d+)?)/g, '($1/100*$3)')
    .replace(/\s+/g, '');
  if (!e || !/^[\d+\-*/().%]+$/.test(e) || !/\d/.test(e)) return null;
  e = e.replace(/%/g, '/100');
  try { const r = Function('"use strict";return (' + e + ')')(); return Number.isFinite(r) ? r : null; } catch { return null; }
}

/* ---------- network: public, no-key APIs ---------- */
async function getJSON(url) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const COINS = { btc: 'BTC', bitcoin: 'BTC', eth: 'ETH', ethereum: 'ETH', sol: 'SOL', solana: 'SOL', bnb: 'BNB', xrp: 'XRP', doge: 'DOGE', ada: 'ADA', matic: 'POL', pol: 'POL', ton: 'TON', trx: 'TRX', link: 'LINK', avax: 'AVAX' };
function findCoin(t) { for (const k in COINS) if (new RegExp('\\b' + k + '\\b').test(t)) return COINS[k]; const m = t.match(/\b([a-z]{2,6})usdt\b/); return m ? m[1].toUpperCase() : null; }
async function price(sym) {
  const d = await getJSON('https://data-api.binance.vision/api/v3/ticker/24hr?symbol=' + sym + 'USDT')
    .catch(() => getJSON('https://api.binance.com/api/v3/ticker/24hr?symbol=' + sym + 'USDT'));
  return { last: +d.lastPrice, ch: +d.priceChangePercent, hi: +d.highPrice, lo: +d.lowPrice };
}
const WMO = { 0: 'Saaf aasmaan', 1: 'Zyada tar saaf', 2: 'Halke baadal', 3: 'Baadal', 45: 'Kohra', 48: 'Kohra', 51: 'Halki boonda-baandi', 53: 'Boonda-baandi', 55: 'Tez boonda-baandi', 61: 'Halki baarish', 63: 'Baarish', 65: 'Tez baarish', 71: 'Halki barf', 73: 'Barf', 75: 'Bhaari barf', 80: 'Bauchhaar', 81: 'Tez bauchhaar', 82: 'Bahut tez bauchhaar', 95: 'Toofan', 96: 'Toofan + ole', 99: 'Toofan + ole' };
async function weather(city) {
  const g = await getJSON('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=' + encodeURIComponent(city));
  if (!g.results || !g.results.length) return null;
  const p = g.results[0];
  const w = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`);
  return { place: p.name + (p.admin1 ? ', ' + p.admin1 : ''), c: w.current, d: w.daily };
}

/* ---------- reminders & alerts loop ---------- */
function saveAll() { store.set('notes', notes); store.set('rem', reminders); store.set('alerts', alerts); }
function tickReminders() {
  const now = Date.now(); const due = reminders.filter(r => r.at <= now);
  if (!due.length) return;
  reminders = reminders.filter(r => r.at > now); saveAll();
  for (const r of due) { reply(`⏰ <b>Reminder:</b> ${esc(r.text)}`, 'Reminder. ' + r.text); notify('JARVIS reminder', r.text); }
}
async function tickAlerts() {
  if (!alerts.length || !navigator.onLine) return;
  for (const a of [...alerts]) {
    try {
      const p = await price(a.sym);
      if ((a.op === '>' && p.last >= a.price) || (a.op === '<' && p.last <= a.price)) {
        alerts = alerts.filter(x => x.id !== a.id); saveAll();
        const msg = `${a.sym} ab $${fmt(p.last)} par hai (target ${a.op === '>' ? 'upar' : 'neeche'} $${fmt(a.price)})`;
        reply(`🚨 <b>Price alert:</b> ${esc(msg)}`, 'Price alert. ' + msg); notify('JARVIS price alert', msg);
      }
    } catch {}
  }
}
setInterval(tickReminders, 3000);
setInterval(tickAlerts, 30000);

/* ---------- time parsing ---------- */
function parseDuration(t) {
  const m = t.match(/(\d+(?:\.\d+)?)\s*(second|sec|seconds|s|minute|minutes|min|mins|ghante|ghanta|hour|hours|hr|hrs|din|day|days)\b/);
  if (!m) return null;
  const n = +m[1], u = m[2];
  const mult = /^s/.test(u) ? 1e3 : /^m/.test(u) ? 6e4 : /^(g|h)/.test(u) ? 36e5 : 864e5;
  return { ms: n * mult, label: m[0] };
}

/* ---------- command engine ---------- */
const H = d => d.getHours() < 12 ? 'Good morning' : d.getHours() < 17 ? 'Good afternoon' : 'Good evening';
const JOKES = [
  'Programmer ne chai kyun chhodi? Kyunki usme bahut saare "bugs" the… matlab, patti.',
  'Maine WiFi ka naam rakha "Padosi mat churao". Ab password bhi wahi hai.',
  'Excel ne Word se kaha: tum sirf baatein karte ho, kaam toh main cells mein karta hoon.',
  'Bitcoin aur mera mood ek jaise hain: kab upar, kab neeche, kisi ko nahi pata.'
];

async function handle(raw) {
  const text = String(raw || '').trim();
  if (!text) return;
  add('u', esc(text));
  const t = text.toLowerCase().replace(/^(jarvis|hey jarvis|ok jarvis)[,\s]*/, '');
  const name = cfg.name ? ' ' + cfg.name : '';
  try {
    // help
    if (/^(help|madad|kya kar sakte|commands?)\b/.test(t)) return reply(
`<b>Main yeh sab kar sakta hoon:</b>
• "time" / "aaj ki date"
• "250 x 18" / "18% of 5000" / "calculate 1200+450"
• "note: kal bank jana" / "notes dikhao" / "notes clear"
• "5 minute ka timer" / "10 min baad yaad dilana chai"
• "BTC price" / "alert BTC above 95000" / "alerts"
• "mausam Delhi"
• "bill 12 x 4500 gst 18" / "gst 18 on 25000"
• "google …" / "youtube …" / "maps …" / "whatsapp"
• "battery" / "joke"
Jo main na samjhoon, woh Claude se puch lena.`, 'Main time, calculator, notes, timer, reminder, crypto price aur alert, mausam, billing, aur search kar sakta hoon.');

    // greet
    if (/^(hi|hello|hey|namaste|namaskar|salam|hii+|jarvis)\b/.test(t)) return reply(`${H(new Date())}${esc(name)}. JARVIS online hai. Boliye, kya karna hai?`);

    // time/date
    if (/\b(time|samay|kitne baje|baje)\b/.test(t)) { const s = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); return reply(`<span class="big">${s}</span>`, 'Abhi ' + s + ' baje hain'); }
    if (/\b(date|tareekh|tarikh|aaj kya din|day)\b/.test(t) && !/\bdays?\b.*\b(timer|baad)/.test(t)) { const s = new Date().toLocaleDateString('hi-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return reply(`<span class="big">${esc(s)}</span>`, 'Aaj ' + s + ' hai'); }

    // notes
    let m;
    if ((m = text.match(/^(?:jarvis[,\s]*)?(?:note|likh lo|likho|yaad rakho)\b\s*[:\-]?\s*(.+)/i))) {
      notes.unshift({ t: m[1].trim(), at: Date.now() }); notes = notes.slice(0, 200); saveAll();
      return reply(`✅ Note save: <i>${esc(m[1].trim())}</i>`, 'Note save kar liya');
    }
    if (/\bnotes?\b.*\b(clear|delete|mitao|hatao)\b/.test(t)) { notes = []; saveAll(); return reply('Saare notes mita diye.'); }
    if (/\bnotes?\b/.test(t)) {
      if (!notes.length) return reply('Abhi koi note nahi hai. Likho: "note: kal bank jana"');
      return reply('<b>Aapke notes:</b>\n' + notes.slice(0, 15).map((n, i) => `${i + 1}. ${esc(n.t)}`).join('\n'), `Aapke ${notes.length} notes hain`);
    }

    // reminders / timer
    const dur = parseDuration(t);
    if (dur && /\b(timer|baad|reminder|yaad|remind|alarm)\b/.test(t)) {
      let what = text.replace(/.*?(yaad dilana|yaad dila|remind me( to)?|reminder)\s*/i, '').replace(new RegExp(dur.label, 'i'), '').replace(/\b(ka|ki|ke|baad|timer|lagao|set|after|in)\b/gi, '').trim();
      if (!what || /^\d/.test(what)) what = 'Timer khatam (' + dur.label + ')';
      reminders.push({ id: Date.now(), at: Date.now() + dur.ms, text: what }); saveAll(); askNotify();
      const at = new Date(Date.now() + dur.ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
      return reply(`⏱ Set: <b>${esc(what)}</b> — ${at} par.\n<small>App khula/background mein rehna chahiye.</small>`, `Theek hai, ${dur.label} baad yaad dila dunga`);
    }
    if (/\b(reminders?|timers?)\b/.test(t)) {
      if (/\b(clear|cancel|hatao|mitao)\b/.test(t)) { reminders = []; saveAll(); return reply('Saare reminders cancel.'); }
      if (!reminders.length) return reply('Koi active reminder nahi hai.');
      return reply('<b>Active reminders:</b>\n' + reminders.map(r => `• ${esc(r.text)} — ${new Date(r.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`).join('\n'), `${reminders.length} reminders active hain`);
    }

    // crypto alerts
    if (/\balerts?\b/.test(t) && /\b(clear|cancel|hatao)\b/.test(t)) { alerts = []; saveAll(); return reply('Saare price alerts hata diye.'); }
    if (/\balert\b/.test(t) && findCoin(t)) {
      const sym = findCoin(t); const pm = t.replace(/,/g, '').match(/(\d+(?:\.\d+)?)(k)?/);
      if (!pm) return reply('Target price bhi batao, jaise: "alert BTC above 95000"');
      const target = +pm[1] * (pm[2] ? 1000 : 1);
      let op = /\b(below|neeche|niche|under|gire)\b/.test(t) ? '<' : /\b(above|upar|over|cross)\b/.test(t) ? '>' : null;
      if (!op) { try { op = target >= (await price(sym)).last ? '>' : '<'; } catch { op = '>'; } }
      alerts.push({ id: Date.now(), sym, op, price: target }); saveAll(); askNotify();
      return reply(`🔔 Alert set: <b>${sym}</b> ${op === '>' ? 'upar' : 'neeche'} <b>$${fmt(target)}</b>\n<small>Har 30 sec check hoga jab app khula ho. Sirf alert hai, koi trading nahi.</small>`, `${sym} ke liye alert set kar diya`);
    }
    if (/\balerts?\b/.test(t)) {
      if (!alerts.length) return reply('Koi price alert nahi hai. Likho: "alert BTC above 95000"');
      return reply('<b>Price alerts:</b>\n' + alerts.map(a => `• ${a.sym} ${a.op === '>' ? '≥' : '≤'} $${fmt(a.price)}`).join('\n'));
    }

    // crypto price
    const coin = findCoin(t);
    if (coin && /\b(price|rate|kitna|kya chal|bhav|value)\b|^\w+$/.test(t)) {
      add('j', `${coin} ka price la raha hoon…`);
      try {
        const p = await price(coin); const up = p.ch >= 0;
        return reply(`<span class="big">$${fmt(p.last, p.last < 1 ? 6 : 2)}</span>${coin}/USDT · 24h <b style="color:${up ? '#3ddc84' : '#ff6b6b'}">${up ? '▲' : '▼'} ${fmt(Math.abs(p.ch))}%</b>\nHigh $${fmt(p.hi)} · Low $${fmt(p.lo)}\n<small>Source: Binance public data</small>`,
          `${coin} abhi ${fmt(p.last)} dollar par hai, 24 ghante mein ${fmt(Math.abs(p.ch))} percent ${up ? 'upar' : 'neeche'}`);
      } catch { return reply('Price nahi mil paaya. Internet check karo ya thodi der baad try karo.'); }
    }

    // weather
    if ((m = t.match(/\b(?:weather|mausam|mosam|temperature|temp)\b\s*(?:in|of|ka|ki|kaisa hai)?\s*([a-z .]+)?/))) {
      const city = (m[1] || '').replace(/\b(ka|ki|kaisa|hai|aaj|today|kya)\b/g, '').trim() || store.get('city', '');
      if (!city) return reply('Kaunse shehar ka? Likho: "mausam Ludhiana"');
      store.set('city', city);
      add('j', `${esc(city)} ka mausam dekh raha hoon…`);
      try {
        const w = await weather(city);
        if (!w) return reply('Yeh shehar nahi mila. Spelling check karo.');
        const desc = WMO[w.c.weather_code] || 'Mausam';
        return reply(`<span class="big">${Math.round(w.c.temperature_2m)}°C</span>${esc(w.place)} · ${desc}\nAaj ${Math.round(w.d.temperature_2m_min[0])}° – ${Math.round(w.d.temperature_2m_max[0])}° · Baarish ${w.d.precipitation_probability_max[0] ?? 0}%\nHumidity ${w.c.relative_humidity_2m}% · Hawa ${Math.round(w.c.wind_speed_10m)} km/h`,
          `${w.place} mein abhi ${Math.round(w.c.temperature_2m)} degree hai, ${desc}`);
      } catch { return reply('Mausam nahi mil paaya. Internet check karo.'); }
    }

    // billing helper
    if ((m = t.replace(/,/g, '').match(/\b(?:bill|invoice)\b\s*(\d+(?:\.\d+)?)\s*(?:x|\*|into|×)\s*(\d+(?:\.\d+)?)(?:.*?\bgst\b\s*(\d+(?:\.\d+)?))?/))) {
      const qty = +m[1], rate = +m[2], g = m[3] != null ? +m[3] : 0;
      const sub = qty * rate, tax = sub * g / 100, tot = sub + tax;
      return reply(`<b>Bill</b>\n${fmt(qty)} × ${inr(rate)} = ${inr(sub)}` + (g ? `\nGST ${g}% (CGST ${g / 2}% + SGST ${g / 2}%) = ${inr(tax)}` : '') + `\n<span class="big">${inr(tot)}</span>`, `Total ${fmt(tot)} rupaye`);
    }
    if ((m = t.replace(/,/g, '').match(/\bgst\b\s*(\d+(?:\.\d+)?)\s*%?\s*(?:on|of|par)?\s*(\d+(?:\.\d+)?)/))) {
      const g = +m[1], base = +m[2], tax = base * g / 100;
      return reply(`Base ${inr(base)}\nGST ${g}% = ${inr(tax)} (CGST ${inr(tax / 2)} + SGST ${inr(tax / 2)})\n<span class="big">${inr(base + tax)}</span>\nAgar ${inr(base)} GST samet hai: base ${inr(base / (1 + g / 100))}, GST ${inr(base - base / (1 + g / 100))}`, `GST ${fmt(tax)} rupaye, total ${fmt(base + tax)}`);
    }

    // search / open
    const open = (url, label) => reply(`${link(url, label)}`, label);
    if ((m = t.match(/^(?:youtube|yt)\s+(?:pe|par|me|mein)?\s*(.+)/)) || (m = t.match(/(.+?)\s+youtube\s+(?:pe|par)\s+(?:chalao|lagao|dikhao)/))) return open('https://www.youtube.com/results?search_query=' + encodeURIComponent(m[1]), 'YouTube par "' + m[1] + '" kholo →');
    if ((m = t.match(/^(?:maps?|rasta|route|direction)\s+(?:to|tak)?\s*(.+)/))) return open('https://www.google.com/maps/search/' + encodeURIComponent(m[1]), 'Maps par "' + m[1] + '" kholo →');
    if ((m = t.match(/^(?:wiki|wikipedia)\s+(.+)/))) return open('https://hi.wikipedia.org/w/index.php?search=' + encodeURIComponent(m[1]), 'Wikipedia: ' + m[1] + ' →');
    if ((m = t.match(/^(?:google|search|dhundo|khojo)\s+(.+)/))) return open('https://www.google.com/search?q=' + encodeURIComponent(m[1]), 'Google par "' + m[1] + '" →');
    if (/\bwhatsapp\b/.test(t)) return open('https://wa.me/', 'WhatsApp kholo →');
    if (/\b(gmail|email|mail)\b.*\b(kholo|open)\b/.test(t)) return open('https://mail.google.com/', 'Gmail kholo →');
    if (/\bclaude\b.*\b(kholo|open)\b/.test(t)) return open('https://claude.ai/new', 'Claude kholo →');

    // battery
    if (/\b(battery|charge|charging)\b/.test(t)) {
      if (!navigator.getBattery) return reply('Is browser mein battery info nahi milti.');
      const b = await navigator.getBattery(); const pct = Math.round(b.level * 100);
      return reply(`<span class="big">${pct}%</span>${b.charging ? 'Charging ho raha hai ⚡' : 'Charging nahi ho raha'}`, `Battery ${pct} percent hai`);
    }

    // joke / thanks / who
    if (/\b(joke|chutkula|hasao)\b/.test(t)) return reply(JOKES[Math.floor(Math.random() * JOKES.length)]);
    if (/\b(thanks|thank you|shukriya|dhanyawad)\b/.test(t)) return reply(`Hamesha haazir${esc(name)}.`);
    if (/\b(kaun ho|who are you|tum kya ho)\b/.test(t)) return reply('Main JARVIS hoon, aapka personal mobile assistant. Main bina kisi API key ke aapke phone par chalta hoon.');

    // pure math
    const r = calc(t.replace(/^(calculate|calc|hisab|kitna hota hai|kitna hai)\s*/, '').replace(/\b(kitna|hota|hai|hoga)\b/g, ''));
    if (r != null) return reply(`<span class="big">${fmt(r, 4)}</span>`, 'Jawab hai ' + fmt(r, 4));

    // fallback → Claude app (no key)
    reply(`Yeh main khud nahi kar sakta. Claude se pooch lete hain:\n${claudeLink(text)}\n<small>Ya Google: ${link('https://www.google.com/search?q=' + encodeURIComponent(text), 'search karo')}</small>`, 'Yeh sawaal Claude se pooch lete hain. Neeche button dabaiye.');
  } catch (err) {
    reply('Kuch gadbad ho gayi. Dobara try karo.');
  }
}

/* ---------- UI wiring ---------- */
$('#f').addEventListener('submit', e => { e.preventDefault(); const v = q.value; q.value = ''; handle(v); });
const CHIPS = ['BTC price', 'mausam Ludhiana', '5 minute ka timer', 'notes dikhao', 'bill 10 x 4500 gst 18', 'help'];
$('#chips').innerHTML = CHIPS.map(c => `<button type="button">${esc(c)}</button>`).join('');
$('#chips').addEventListener('click', e => { if (e.target.tagName === 'BUTTON') handle(e.target.textContent); });

const dlg = $('#dlg');
$('#setBtn').addEventListener('click', () => {
  $('#sName').value = cfg.name; $('#sLang').value = cfg.lang; $('#sVoice').value = String(cfg.voice);
  try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
});
$('#sSave').addEventListener('click', () => {
  cfg.name = $('#sName').value.trim().slice(0, 30); cfg.lang = $('#sLang').value; cfg.voice = +$('#sVoice').value;
  store.set('cfg', cfg); dlg.close(); reply('Settings save ho gayi.');
});
$('#sClear').addEventListener('click', () => {
  if (!$('#sClear').dataset.sure) { $('#sClear').dataset.sure = 1; $('#sClear').textContent = 'Pakka? Dobara dabao'; return; }
  notes = []; reminders = []; alerts = []; saveAll(); store.set('city', '');
  delete $('#sClear').dataset.sure; $('#sClear').textContent = 'Saara data mitao'; dlg.close(); reply('Saara local data mita diya.');
});

function net() { const on = navigator.onLine; $('#net').classList.toggle('off', !on); $('#netTxt').textContent = on ? 'Online' : 'Offline'; }
addEventListener('online', net); addEventListener('offline', net); net();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// intro
window.addEventListener('load', () => {
  if (window.gsap) {
    gsap.from('#core svg', { scale: .4, opacity: 0, duration: 1.2, ease: 'expo.out' });
    gsap.from('header, .chips, form', { y: 20, opacity: 0, duration: .7, stagger: .1, delay: .3 });
  }
});
const d = new Date();
add('j', `${H(d)}${esc(cfg.name ? ' ' + cfg.name : '')}. <b>JARVIS online.</b>\nMic dabao aur bolo, ya "help" likho.`);
tickReminders();
}
