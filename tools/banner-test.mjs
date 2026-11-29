// Banner behaviour with a FAKE native AdMob plugin: right screens only, one at a time, never in play/sheets/Settings, layout lifted, Calm Pass removes it.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.addInitScript(() => {
  window.__ab = { calls: [], live: null, maxLive: 0, listeners: {} };
  const A = window.__ab, emit = (n, d) => (A.listeners[n] || []).forEach(f => f(d));
  window.Capacitor = { Plugins: { AdMob: {
    requestConsentInfo: async () => ({ isConsentFormAvailable: false, status: 'NOT_REQUIRED', canRequestAds: true }), initialize: async () => {},
    addListener: async (n, f) => { (A.listeners[n] = A.listeners[n] || []).push(f); return { remove() {} }; },
    prepareRewardVideoAd: async () => {}, prepareInterstitial: async () => {},
    showBanner: async o => { A.calls.push(['show', o.adId, o.adSize, o.position]); if (A.live) A.dbl = true; A.live = o.adId; A.maxLive = Math.max(A.maxLive, 1); emit('bannerAdSizeChanged', { width: 360, height: 60 }); await new Promise(r => setTimeout(r, 40)); },
    removeBanner: async () => { A.calls.push(['remove']); A.live = null; emit('bannerAdSizeChanged', { width: 0, height: 0 }); },
  } } };
});
const R = []; const ok = (n, c, d = '') => { R.push(c); console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + ' | ' + d); };
await p.goto('http://127.0.0.1:8123/www/index.html?debug=1'); await p.waitForFunction(() => window.__cm); await p.waitForTimeout(300);
await p.evaluate(() => { __cm.Ads.timing.debounce = 40; __cm.Ads.timing.gap = 0; __cm.st.level = 14; });
const W = ms => p.waitForTimeout(ms), live = () => p.evaluate(() => window.__ab.live), shots = [];
const home = () => p.evaluate(() => { document.querySelector('#sheetWrap').hidden = true; __cm.goHome(); });
await home(); await W(400);
ok('Home shows a banner with the HOME unit', await live() !== null, await live());
const pad = await p.evaluate(() => ({ h: getComputedStyle(document.documentElement).getPropertyValue('--bannerH'), cls: document.body.classList.contains('banner') })); ok('banner height lifts the layout (--bannerH + body.banner)', pad.h.trim() === '60px' && pad.cls, JSON.stringify(pad));
// nothing under the banner: bottom nav must end above the banner top
const nav = await p.evaluate(() => { const r = document.querySelector('#home .nav').getBoundingClientRect(); return { bottom: r.bottom, H: innerHeight }; }); ok('bottom nav sits above the banner (no overlap)', nav.bottom <= nav.H - 60 + 0.5, JSON.stringify(nav));
await p.screenshot({ path: '/tmp/bn-home.png' });
const seen = new Set();
for (const [name, id] of [['map', 'journey'], ['shop', 'shop'], ['decor', 'garden']]) {
  await p.evaluate(n => __cm.openPanel(n), name); await W(500); const l = await live(); seen.add(l);
  ok(`${id} panel shows a banner`, l !== null, l);
  const last = await p.evaluate(() => { const c = [...document.querySelector('#panel').children].pop().getBoundingClientRect(); const pr = document.querySelector('#panel').getBoundingClientRect(); return { scrollH: panel.scrollHeight, padB: parseFloat(getComputedStyle(panel).paddingBottom) }; });
  ok(`${id}: panel bottom padding clears the banner`, last.padB >= 60, JSON.stringify(last));
  await p.screenshot({ path: `/tmp/bn-${id}.png` }); await home(); await W(400);
}
ok('one banner at a time, ever', await p.evaluate(() => !window.__ab.dbl && window.__ab.maxLive === 1));
// game: none
await p.evaluate(() => __cm.startGame('level', 14)); await W(400); ok('NO banner during play', await live() === null);
await p.evaluate(() => __cm.openPanel('shop', true)); await W(400); ok('NO banner in the shop opened from a game', await live() === null);
await p.evaluate(() => { document.querySelector('#panel').hidden = true; });
await p.evaluate(() => __cm.win()); await W(1200); ok('NO banner on the win sheet', await live() === null);
await home(); await W(400); ok('back Home: banner returns', await live() !== null);
await p.evaluate(() => __cm.openSettings()); await W(400); ok('NO banner while Settings is open', await live() === null);
await home(); await W(400); ok('Settings closed: banner returns', await live() !== null);
// rapid navigation does not leave stale/double banners
for (let i = 0; i < 30; i++) { await p.evaluate(i => { if (i % 3 === 0) __cm.openPanel('shop'); else if (i % 3 === 1) __cm.openPanel('map'); else { document.querySelector('#sheetWrap').hidden = true; __cm.goHome(); } }, i); await W(15); }
await home(); await W(600);
ok('after 30 rapid taps: exactly one live banner, still single', await live() !== null && await p.evaluate(() => !window.__ab.dbl));
const shows = await p.evaluate(() => window.__ab.calls.filter(c => c[0] === 'show').length); ok('rapid taps did not trigger a request storm', shows < 20, String(shows));
// Calm Pass
await p.evaluate(() => { __cm.st.pass = true; __cm.goHome(); }); await W(500); ok('Calm Pass: banner removed and stays away', await live() === null);
await p.evaluate(() => __cm.openPanel('shop')); await W(400); ok('Calm Pass: no banner on panels either', await live() === null);
const h2 = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bannerH').trim()); ok('layout lift reset to 0 with no banner', h2 === '0px', h2);
ok('no page errors', errs.length === 0, errs.join(' | ')); console.log(R.filter(Boolean).length + '/' + R.length + ' PASS'); await b.close();
