import { chromium } from 'playwright-core'; import fs from 'node:fs';
const jobs = JSON.parse(fs.readFileSync(process.argv[2])); const only = process.argv[3]?.split(',');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] });
const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type()==='error' && console.log('C', m.text().slice(0,300)));
await p.goto('http://localhost:5317/tmpcap/index.html'); await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
for (const [n, o] of Object.entries(jobs)) { if (only && !only.includes(n)) continue; try { const r = await p.evaluate(o => window.cap(o), o); fs.writeFileSync(`shots/${n}.jpg`, Buffer.from(r.png.split(',')[1], 'base64')); console.log(n, JSON.stringify(r.info)); } catch (e) { console.log(n, 'FAIL', e.message.slice(0,400)); } }
await b.close();
