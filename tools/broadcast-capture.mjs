/**
 * Offline capture of the broadcast studio (tools/broadcast-studio.html): frame-exact video with full shutter motion
 * blur, run through a real two-generation H.264 chain like an event stream (the production switcher's live encode,
 * then the platform's re-encode), plus ground-truth labels for every frame.
 *
 * Setup (keeps Playwright out of the project's dependencies; ffmpeg with libx264 on PATH):
 *   mkdir -p /tmp/pw && cd /tmp/pw && npm init -y && npm install playwright-core
 *   npm run dev -- --port 5173 --strictPort        # in the repo, in the background
 *   NODE_PATH=/tmp/pw/node_modules node tools/broadcast-capture.mjs --query "season=2025-reefscape&venue=gym" \
 *     --start 0 --seconds 20 --out ./broadcast-out/qm12
 *
 * Options:
 *   --query "<k=v&...>"  broadcast settings (src/engine/broadcast/settings.ts); season, venue, camera, lens, light…
 *   --randomize <seed>   domain-randomise the look from a seed (venue, camera placement and zoom, light, lens, sensor)
 *   --start <s>          match time to start recording at, skipping ahead without rendering (default 0)
 *   --seconds <s>        length to record (default 15)
 *   --encode stream|single|none   stream (default): live CBR encode then a VBR re-encode; single: one encode;
 *                        none: keep the frames as JPEGs only
 *   --bitrate <k>        final video bitrate in kbit/s (default 4500, like event streams on YouTube)
 *   --transport h264|jpeg   how frames leave the browser. h264 (default): encoded in the browser (WebCodecs, the GPU's
 *                        encoder) as the live encode, and re-encoded by ffmpeg while the capture runs. jpeg: every
 *                        frame read off the canvas as a JPEG and both encodes done by ffmpeg (several times slower;
 *                        the fallback when the browser cannot encode H.264, and what `--encode none` uses)
 *   --fast               speed over fidelity: at most 3 motion-blur sub-frames per frame
 *   --url <url>          studio page (default http://localhost:5173/tools/broadcast-studio.html)
 *   CHROME=<path>        browser binary; a GPU is needed for usable speed (defaults to Edge on Windows)
 *
 * Speed (RTX 3060, 1080p30, three views): see docs/BROADCAST.md "Capture speed".
 *
 * Writes <out>/video.mp4, <out>/labels.jsonl (one FrameRecord per frame: robot boxes per view, AprilTag corners,
 * camera pose and intrinsics, score, clock) and <out>/meta.json (settings, query, fps, frames).
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, createWriteStream, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const query = opt('query', 'season=2025-reefscape&venue=gym');
const randomize = opt('randomize', null);
const start = Number(opt('start', '0'));
const seconds = Number(opt('seconds', '15'));
const encode = opt('encode', 'stream');
const bitrate = Number(opt('bitrate', '4500'));
let transport = encode === 'none' ? 'jpeg' : opt('transport', 'h264');
const fast = args.includes('--fast');
const out = path.resolve(opt('out', './broadcast-out'));
const url = opt('url', 'http://localhost:5173/tools/broadcast-studio.html');
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const chrome = process.env.CHROME ?? (existsSync(edge) ? edge : undefined);

mkdirSync(out, { recursive: true });
const full = `${url}?${query}${randomize !== null ? `&randomize=${randomize}` : ''}${fast ? '&blurSamples=3&blurStep=5' : ''}&capture=1`;
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
console.log(`loading ${full}`);
await page.goto(full);
await page.waitForFunction(() => window.__broadcastReady === true, null, { timeout: 300_000 });
const settings = await page.evaluate(() => window.__broadcast.settings());
const fps = settings.fps;
const frames = Math.round(seconds * fps);

await page.evaluate(() => window.__broadcast.begin());
if (start > 0) await page.evaluate((ms) => window.__broadcast.skip(ms), start * 1000);

const framesDir = path.join(out, 'frames');
const gop = ['-g', String(2 * fps)];
// Generation 2: the platform's re-encode of the stream (VBR, B-frames, a lower bitrate than the ingest).
const platform = ['-c:v', 'libx264', '-preset', 'medium', '-b:v', `${bitrate}k`, '-maxrate', `${Math.round(bitrate * 1.4)}k`, '-bufsize', `${bitrate * 2}k`, ...gop, '-bf', '2',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
const run = (argv, stdin = 'ignore') => {
  const child = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...argv], { stdio: [stdin, 'inherit', 'inherit'] });
  // The page's render loop is one busy thread: the encoder takes what is left over instead of competing with it.
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not permitted: run as is */ }
  const done = new Promise((res, rej) => child.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`)))));
  return { child, done };
};
const feed = async (child, bytes) => {
  if (bytes.length && !child.stdin.write(bytes)) await new Promise((res) => child.stdin.once('drain', res));
};
const labels = createWriteStream(path.join(out, 'labels.jsonl'));
const t0 = Date.now();
let written = 0;
const progress = (record) => {
  const rate = written / ((Date.now() - t0) / 1000);
  process.stdout.write(`\rframe ${written}/${frames}  ${rate.toFixed(1)} fps (${(rate / fps).toFixed(2)}x real time)  match ${record.clock} ${record.state}   `);
};
const label = (record) => labels.write(`${JSON.stringify({ ...record, index: written++ })}\n`);

let encoderKind = null;
const timing = { page: 0, feed: 0 };
if (transport === 'h264') {
  // Generation 1 is the browser's encode: constant bitrate, short GOP, no B-frames, as a production's live encoder
  // sends to the ingest. For a single generation it is a high-bitrate mezzanine instead.
  encoderKind = await page.evaluate(([b, cbr]) => window.__broadcast.encoderStart(b, cbr), encode === 'stream' ? [6_000_000, true] : [40_000_000, false]);
  if (!encoderKind) {
    console.log('this browser cannot encode H.264: falling back to --transport jpeg');
    transport = 'jpeg';
  }
}
if (transport === 'h264') {
  console.log(`browser H.264 encoder: ${encoderKind}`);
  const ff = run(['-f', 'h264', '-framerate', String(fps), '-i', '-', ...platform, path.join(out, 'video.mp4')], 'pipe');
  const keep = args.includes('--keep') ? createWriteStream(path.join(out, 'gen1-live.h264')) : null;
  const batch = Math.max(1, Math.round(fps / 2));
  for (let i = 0; i < frames; i += batch) {
    const tA = Date.now();
    const { records, data } = await page.evaluate((n) => window.__broadcast.grabEncoded(n), Math.min(batch, frames - i));
    const tB = Date.now();
    const bytes = Buffer.from(data, 'base64');
    keep?.write(bytes);
    // No waiting on the re-encode here: the bitstream is small, so it queues in memory and the page keeps rendering.
    if (bytes.length) ff.child.stdin.write(bytes);
    timing.page += tB - tA;
    timing.feed += Date.now() - tB;
    for (const r of records) label(r);
    progress(records[records.length - 1]);
  }
  const tail = Buffer.from(await page.evaluate(() => window.__broadcast.encoderEnd()), 'base64');
  keep?.end(tail);
  await feed(ff.child, tail);
  ff.child.stdin.end();
  await ff.done;
} else {
  let ff = null;
  const gen1 = path.join(out, encode === 'stream' ? 'gen1-live.mp4' : 'video.mp4');
  if (encode === 'none') mkdirSync(framesDir, { recursive: true });
  else {
    // Generation 1: the production's live encoder. Constant bitrate, fast preset, short GOP, as for an RTMP ingest.
    const live = encode === 'stream'
      ? ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-b:v', '6000k', '-maxrate', '6000k', '-bufsize', '3000k', ...gop, '-x264-params', 'nal-hrd=cbr', '-pix_fmt', 'yuv420p']
      : platform;
    ff = run(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', ...live, gen1], 'pipe');
  }
  for (let i = 0; i < frames; i++) {
    const { record, data } = await page.evaluate(() => window.__broadcast.grab('image/jpeg', 0.97));
    const jpeg = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    if (ff) await feed(ff.child, jpeg);
    else writeFileSync(path.join(framesDir, `${String(i).padStart(6, '0')}.jpg`), jpeg);
    label(record);
    if (i % fps === 0) progress(record);
  }
  if (ff) {
    ff.child.stdin.end();
    await ff.done;
    if (encode === 'stream') {
      await run(['-i', gen1, ...platform, path.join(out, 'video.mp4')]).done;
      if (!args.includes('--keep')) rmSync(gen1);
    }
  }
}
const renderSeconds = (Date.now() - t0) / 1000;
if (process.env.CAPTURE_TIMING) console.log('\n', timing, await page.evaluate(() => window.__broadcast.timing?.()));
labels.end();
process.stdout.write('\n');
const query2 = await page.evaluate(() => window.__broadcast.query());
writeFileSync(path.join(out, 'meta.json'), JSON.stringify({ url: full, query: query2, settings, fps, frames, start, encode, bitrate, transport, encoder: encoderKind, captureSeconds: +renderSeconds.toFixed(1), problems }, null, 2));
await browser.close();
console.log(`wrote ${out} (${frames} frames = ${(frames / fps).toFixed(1)} s of match in ${renderSeconds.toFixed(0)} s, ${(frames / fps / renderSeconds).toFixed(2)}x real time)${problems.length ? `, ${problems.length} page problems in meta.json` : ''}`);
