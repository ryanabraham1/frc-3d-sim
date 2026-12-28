// node robot.mjs <season> <team|name,...> [poses] [views o:t:z|...] [out]
import { chromium } from 'playwright-core'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs';
const [season, teams, poses = 'idle,loaded,aim,intake', views = '0:0.35:0.62|3.14:0.35:0.62', out = 'r'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 900, height: 800 } }); await p.routeWebSocket(/.*/, () => {}); p.on('pageerror', e => console.log('ERR', e.message));
const vs = views.split('|').map(v => v.split(':').map(Number));
for (const t of teams.split(',')) {
  const files = [];
  await p.goto('http://localhost:5317/tools/robot-gallery.html?season=' + season + '&only=' + encodeURIComponent(t) + (process.env.PRESETS ? '&presets=1' : ''), { timeout: 120000 }); await p.waitForFunction(() => window.view && document.querySelector('.card'), null, { timeout: 180000 });
  for (const pose of poses.split(',')) {
    await p.evaluate(v => { const e = document.querySelector('#pose'); e.value = v; e.onchange(); }, pose); await p.waitForTimeout(200);
    const card = p.locator('.card').filter({ hasText: t }).first(); if (!await card.count()) { console.log('no', t); continue; }
    if (!await card.evaluate(e => e.classList.contains('focus'))) await card.evaluate(e => e.click());
    await p.evaluate(() => { document.querySelector('header').style.display = 'none'; scrollTo(0, 0); }); await card.evaluate(e => e.scrollIntoView({ block: 'start' }));
    for (const [i, v] of vs.entries()) { await p.evaluate(v => window.view(...v), v); await p.waitForTimeout(i ? 350 : 1300); const f = `shots/_${out}${t}_${pose}_${i}.png`; const bb = await card.boundingBox(); await p.screenshot({ path: f, clip: bb }); files.push(f); }
  }
  if (!files.length) continue;
  const n = vs.length, inputs = files.flatMap(f => ['-i', f]), rows = Math.ceil(files.length / n), w = 640, h = 480;
  const scale = files.map((_, i) => `[${i}]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}[s${i}]`).join(';');
  const layout = files.map((_, i) => `${Math.floor(i / n) * w}_${(i % n) * h}`).join('|');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', files.length > 1 ? `${scale};${files.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}` : scale.replace('[s0]',''), `shots/${out}_${t}.jpg`]);
  files.forEach(f => fs.unlinkSync(f)); console.log(t, 'ok');
}
await b.close();
