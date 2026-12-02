// Regression tests for JARVIS Mobile command engine.
// Run: cd mobile && npm i --no-save jsdom@24 && node tests/commands.test.cjs
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path'); const assert = require('assert');
const dir = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace(/<script src=[^>]+><\/script>/g, '');
const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://x.test/' }); const w = dom.window;
w.HTMLDialogElement.prototype.showModal = () => {}; w.HTMLDialogElement.prototype.close = () => {};
w.fetch = async u => ({ ok: true, json: async () => u.includes('binance') ? { lastPrice: '94321.5', priceChangePercent: '-1.2', highPrice: '96000', lowPrice: '93000' }
  : u.includes('geocoding') ? { results: [{ name: 'Ludhiana', admin1: 'Punjab', latitude: 30.9, longitude: 75.8 }] }
  : { current: { temperature_2m: 14.2, relative_humidity_2m: 70, weather_code: 2, wind_speed_10m: 6 }, daily: { temperature_2m_min: [8], temperature_2m_max: [22], precipitation_probability_max: [5] } } });
w.eval(fs.readFileSync(path.join(dir, 'app.js'), 'utf8'));
const send = async c => { const q = w.document.querySelector('#q'); q.value = c; w.document.querySelector('#f').dispatchEvent(new w.Event('submit', { cancelable: true })); await new Promise(r => setTimeout(r, 30)); const ms = w.document.querySelectorAll('.m.j'); return ms[ms.length - 1].textContent; };
const cases = [
  ['250 x 18', '4,500'], ['18% of 5000', '900'], ['calculate 1200+450', '1,650'],
  ['note: kal bank jana', 'Note save'], ['notes dikhao', 'kal bank jana'], ['notes clear', 'mita diye'],
  ['5 minute ka timer', 'Set:'], ['BTC price', '94,321.5'], ['alert BTC above 95000', 'Alert set'],
  ['mausam Ludhiana', '14°C'], ['bill 12 x 4500 gst 18', '₹63,720'], ['gst 18 on 25000', '₹29,500'],
  ['google best biryani', 'Google'], ['what is quantum physics', 'Claude se pucho'],
];
(async () => {
  let fail = 0;
  for (const [cmd, want] of cases) { const got = await send(cmd); try { assert(got.includes(want)); console.log('PASS', cmd); } catch { fail++; console.log('FAIL', cmd, '=>', got); } }
  await send('<img src=x onerror=alert(1)>');
  if (w.document.querySelector('#log img')) { fail++; console.log('FAIL html injection'); } else console.log('PASS html escaped');
  console.log(fail ? fail + ' failed' : 'ALL PASS'); process.exit(fail ? 1 : 0);
})();
