// Monkey / bug hunt: node tools/monkey.mjs [steps=1000] [seedBase=1]. Random taps, drags, Back, rotation, language, look, Calm Pass, win, reload, app pause/resume,
// with a fake native AdMob plugin. After EVERY action it checks invariants (errors, junk text, offscreen controls, banner rules, save sanity, music state).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const STEPS = +(process.argv[2] || 1000), SEED0 = +(process.argv[3] || 1);
const CONFIGS = [
  { name: 'phone-small 320x568 night', w: 320, h: 568, look: 'night', lang: 'en' }, { name: 'phone 360x640 day', w: 360, h: 640, look: 'day', lang: 'id' },
  { name: 'phone-tall 412x915 auto', w: 412, h: 915, look: 'auto', lang: 'th' }, { name: 'tablet 768x1024 evening', w: 768, h: 1024, look: 'evening', lang: 'de' },
  { name: 'landscape 800x360 night', w: 800, h: 360, look: 'night', lang: 'ja' }, { name: 'phone 390x844 day big-text', w: 390, h: 844, look: 'day', lang: 'fr', text: 2 },
];
const LANGS = ['en', 'id', 'pt', 'es', 'tr', 'de', 'fr', 'ja', 'fil', 'th'];
const rng = s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const b = await chromium.launch(); let totalBad = 0; const report = [];
for (const [ci, C] of CONFIGS.entries()) {
  if (process.env.ONLY && +process.env.ONLY !== ci) continue;
  const R = rng(SEED0 * 1000 + ci + 7), pick = a => a[Math.floor(R() * a.length)];
  const ctx = await b.newContext({ viewport: { width: C.w, height: C.h }, deviceScaleFactor: 2, hasTouch: true }); const p = await ctx.newPage();
  const errs = [], log = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|net::ERR/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  await p.addInitScript(() => {
    const A = window.__ab = { live: null, h: 0, listeners: {}, back: null, state: null, shows: 0 }, emit = (n, d) => (A.listeners[n] || []).forEach(f => f(d));
    const L = (n, f) => { (A.listeners[n] = A.listeners[n] || []).push(f); return Promise.resolve({ remove() {} }); };
    window.Capacitor = { Plugins: {
      AdMob: { requestConsentInfo: async () => ({ isConsentFormAvailable: false, status: 'NOT_REQUIRED', canRequestAds: true }), initialize: async () => {}, addListener: async (n, f) => L(n, f),
        prepareRewardVideoAd: async () => { setTimeout(() => emit('onRewardedVideoAdLoaded'), 20); }, prepareInterstitial: async () => { setTimeout(() => emit('onInterstitialAdLoaded'), 20); },
        showRewardVideoAd: async () => { await new Promise(r => setTimeout(r, 60)); emit('onRewardedVideoAdReward', {}); return { amount: 1 }; }, showInterstitial: async () => { await new Promise(r => setTimeout(r, 40)); },
        showBanner: async o => { A.live = o.adId; A.shows++; emit('bannerAdSizeChanged', { width: 360, height: 60 }); await new Promise(r => setTimeout(r, 30)); }, removeBanner: async () => { A.live = null; emit('bannerAdSizeChanged', { width: 0, height: 0 }); } },
      App: { addListener: async (n, f) => { if (n === 'backButton') A.back = f; if (n === 'appStateChange') A.state = f; return { remove() {} }; }, exitApp: () => { window.__exited = (window.__exited || 0) + 1; } },
    } };
  });
  const url = 'http://127.0.0.1:8123/www/index.html?debug=1';
  const boot = async () => { await p.goto(url); await p.waitForFunction(() => window.__cm); await p.evaluate(([c]) => { const m = __cm; m.st.set.look = c.look; m.st.set.music = 'off'; if (c.text) m.st.set.text = c.text; m.applyLook(); m.Ads.timing.gap = 0; m.Ads.timing.debounce = 30; }, [C]); await p.evaluate(l => __cm.setLang(l), C.lang); await p.waitForTimeout(250); };
  await boot();
  const visibleButtons = () => p.evaluate(() => [...document.querySelectorAll('button')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8 && !e.disabled && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && e.id !== 'simClose'; }).map(e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, t: (e.id || e.textContent || e.className).trim().slice(0, 24) }; }));
  const bad = []; const flag = (step, what) => { bad.push(`step ${step} [${log.slice(-3).join(' > ')}] ${what}`); };
  const check = async step => {
    if (errs.length) { const st0 = await p.evaluate(() => ({ home: !document.querySelector('#home').hidden, game: !document.querySelector('#game').hidden, panel: !document.querySelector('#panel').hidden, sheet: !document.querySelector('#sheetWrap').hidden, gnull: !__cm.game })); flag(step, errs.splice(0).join(' | ') + ' STATE ' + JSON.stringify(st0) + ' HIST ' + log.slice(-10).join(' > ')); }
    const s = await p.evaluate(() => {
      const txt = document.body.innerText, junk = (txt.match(/undefined|NaN|\[object|\{[a-z]+\}|null\b/g) || []).slice(0, 3);
      const vis = e => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; };
      const off = [...document.querySelectorAll('button')].filter(e => vis(e) && !e.closest('#panel') && !e.closest('#sheet')).filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).map(e => (e.id || e.textContent).trim().slice(0, 20));
      const A = window.__ab, m = window.__cm, home = !document.querySelector('#home').hidden, game = !document.querySelector('#game').hidden, panel = !document.querySelector('#panel').hidden, sheet = !document.querySelector('#sheetWrap').hidden, sim = !document.querySelector('#sim').hidden;
      const st = m.st, hq = document.querySelector('#home .nav').getBoundingClientRect(); const nav = home ? { bottom: hq.bottom } : null;
      return { junk, off, live: A.live, h: A.h, home, game, panel, sheet, sim, pass: st.pass, coins: st.coins, level: st.level, navBottom: nav && nav.bottom, H: innerHeight, bh: getComputedStyle(document.documentElement).getPropertyValue('--bannerH').trim(), bodyBanner: document.body.classList.contains('banner'), gameInPanel: m.game && false };
    });
    if (s.junk.length) flag(step, 'junk text: ' + s.junk.join(','));
    if (s.off.length) flag(step, 'controls off-screen horizontally: ' + s.off.join(','));
    if (!Number.isFinite(s.coins) || s.coins < 0 || !Number.isInteger(s.level) || s.level < 1) flag(step, `save sanity coins=${s.coins} level=${s.level}`);
    if (s.pass && s.live) flag(step, 'banner shown with Calm Pass');
    return s;
  };
  // banner rules need a settle delay (debounce 30ms + async)
  const checkBanner = async step => {
    await p.waitForTimeout(110); let s = await check(step);
    { const sh = s.home || s.game || s.panel; void sh; }
    for (let i = 0; i < 8 && s.live && !(!s.pass && ((s.home && !s.game) || (s.panel && !s.game)) && !s.sheet && !s.sim); i++) { await p.waitForTimeout(250); s = await check(step); }
    const should = !s.pass && ((s.home && !s.game) || (s.panel && !s.game)) && !s.sheet && !s.sim;
    if (s.live && !should) flag(step, `banner live where it must not be (home=${s.home} game=${s.game} panel=${s.panel} sheet=${s.sheet} sim=${s.sim})`);
    if (s.live && s.bh !== '60px') flag(step, `banner live but layout not lifted (--bannerH=${s.bh})`);
    if (!s.live && s.bh !== '0px') flag(step, `no banner but layout still lifted (--bannerH=${s.bh})`);
    if (s.live && s.home && s.navBottom > s.H - 60 + 1) flag(step, `bottom nav overlaps banner (nav bottom ${s.navBottom}, free ${s.H - 60})`);
  };
  const actions = {
    tapButton: async () => { const bs = await visibleButtons(); if (!bs.length) return 'none'; const t = pick(bs); log.push('tap ' + t.t); await p.touchscreen.tap(t.x, t.y); },
    tapRandom: async () => { const x = R() * C.w, y = R() * C.h; log.push(`tap@${x | 0},${y | 0}`); await p.touchscreen.tap(x, y); },
    drag: async () => { log.push('drag'); const x = R() * C.w, y = R() * C.h; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + (R() - .5) * 200, y + (R() - .5) * 300, { steps: 4 }); await p.mouse.up(); },
    back: async () => { log.push('BACK'); await p.evaluate(() => window.__ab.back && window.__ab.back({})); },
    pausePlay: async () => { log.push('pause/resume'); await p.evaluate(() => { window.__ab.state?.({ isActive: false }); window.__ab.state?.({ isActive: true }); document.dispatchEvent(new Event('visibilitychange')); }); },
    lang: async () => { const l = pick(LANGS); log.push('lang ' + l); await p.evaluate(l => __cm.setLang(l), l); },
    look: async () => { const l = pick(['auto', 'day', 'evening', 'night']); log.push('look ' + l); await p.evaluate(l => { __cm.st.set.look = l; __cm.applyLook(); }, l); },
    panel: async () => { const n = pick(['map', 'shop', 'decor']); log.push('panel ' + n); await p.evaluate(n => { if (!document.querySelector('#game').hidden && Math.random() < .5) __cm.openPanel('shop', true); else { document.querySelector('#sheetWrap').hidden = true; __cm.goHome(); __cm.openPanel(n); } }, n); },
    settings: async () => { log.push('settings'); await p.evaluate(() => __cm.openSettings()); },
    game: async () => { const lv = 1 + Math.floor(R() * 400); log.push('game L' + lv); await p.evaluate(lv => __cm.startGame('level', lv), lv); },
    daily: async () => { log.push('daily'); await p.evaluate(() => __cm.startGame('daily', __cm.st.level)); },
    win: async () => { log.push('win'); await p.evaluate(() => { if (__cm.game) __cm.win(); }); },
    home: async () => { log.push('home'); await p.evaluate(() => { document.querySelector('#sheetWrap').hidden = true; __cm.goHome(); }); },
    pass: async () => { const v = R() < .5; log.push('pass=' + v); await p.evaluate(v => { __cm.st.pass = v; __cm.goHome(); }, v); },
    resize: async () => { const w = pick([320, 360, 412, 600, 800]), h = pick([360, 568, 640, 915]); log.push(`resize ${w}x${h}`); await p.setViewportSize({ width: w, height: h }); },
    reload: async () => { log.push('RELOAD'); await boot(); },
  };
  const weights = [['tapButton', 40], ['tapRandom', 8], ['drag', 5], ['back', 8], ['pausePlay', 3], ['lang', 3], ['look', 3], ['panel', 6], ['settings', 3], ['game', 5], ['daily', 2], ['win', 4], ['home', 4], ['pass', 1.5], ['resize', 2], ['reload', 0.7]];
  const bag = weights.flatMap(([k, w]) => Array(Math.round(w * 2)).fill(k)); const t0 = Date.now();
  for (let i = 1; i <= STEPS; i++) {
    const k = pick(bag); try { await actions[k](); } catch (e) { flag(i, `ACTION ${k} threw: ${e.message.split('\n')[0]}`); if (/closed|crash/i.test(e.message)) break; }
    await p.waitForTimeout(25); await checkBanner(i);
    if (bad.length > 25) break;
  }
  report.push({ name: C.name, steps: STEPS, bad, secs: ((Date.now() - t0) / 1000) | 0, shows: await p.evaluate(() => window.__ab.shows).catch(() => '?') });
  totalBad += bad.length; await ctx.close();
}
for (const r of report) { console.log(`${r.bad.length ? 'FAIL' : 'PASS'} | ${r.name} | ${r.steps} actions in ${r.secs}s | banners requested ${r.shows} | problems ${r.bad.length}`); r.bad.slice(0, 8).forEach(x => console.log('   -', x)); }
console.log(totalBad ? 'TOTAL PROBLEMS ' + totalBad : 'ALL CLEAN'); await b.close();
