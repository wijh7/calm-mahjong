// Every tappable control must show a visible edge: sample the pixel just OUTSIDE vs ON the border, require WCAG non-text contrast >= 3:1 (or a filled accent control).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'node:fs';
fs.mkdirSync('/tmp/ct', { recursive: true }); const OUT = [];
const b = await chromium.launch(); let bad = 0, total = 0; const issues = [];
for (const look of ['night', 'day']) for (const hc of [false, true]) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:8123/www/index.html?debug=1'); await p.waitForFunction(() => window.__cm);
  await p.evaluate(([l, h]) => { __cm.st.set.look = l; __cm.st.set.contrast = h; __cm.st.set.music = 'off'; __cm.st.level = 14; __cm.st.coins = 340; __cm.applyLook(); }, [look, hc]);
  const scenes = { home: () => { }, map: () => __cm.openPanel('map'), shop: () => __cm.openPanel('shop'), garden: () => __cm.openPanel('decor'), game: () => __cm.startGame('level', 14), settings: () => __cm.openSettings(), win: () => { __cm.startGame('level', 14); setTimeout(() => __cm.win(), 300); } };
  for (const [name, fn] of Object.entries(scenes)) {
    await p.evaluate(() => { document.querySelector('#sheetWrap').hidden = true; __cm.goHome(); }); await p.waitForTimeout(250);
    await p.evaluate(fn); await p.waitForTimeout(name === 'win' ? 1700 : 600);
    const els = await p.evaluate(() => [...document.querySelectorAll('button,a.btn')].filter(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 20 && r.height > 20 && cs.visibility !== 'hidden' && !e.closest('[hidden]') && !e.disabled && e.id !== 'simClose' && !e.closest('#toast') && cs.display !== 'none' && !e.classList.contains('tog') && (() => { const q = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return q && e.contains(q); })(); }).map(e => { const r = e.getBoundingClientRect(); return { t: (e.textContent || e.getAttribute('aria-label') || e.id || '').trim().slice(0, 22), x: r.left, y: r.top, w: r.width, h: r.height, bw: parseFloat(getComputedStyle(e).borderTopWidth), cls: e.className }; }));
    const f = `/tmp/ct/${look}${hc ? '-hc' : ''}-${name}.png`; await p.screenshot({ path: f }); OUT.push({ tag: `${look}${hc ? '+HC' : ''}/${name}`, f, els });
  }
  if (errs.length) { issues.push('page errors: ' + errs.join('|')); bad++; } await ctx.close();
}
fs.writeFileSync('/tmp/ct/scenes.json', JSON.stringify({ OUT, errs: issues })); console.log('scenes', OUT.length, 'page errors', issues.length); await b.close();
