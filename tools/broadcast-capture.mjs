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
 *   --workers <n>        browser processes rendering the match at once, each its own segment (default 2). The pages
 *                        all play the identical match (each skips to its segment without drawing), so the joined
 *                        video is the same as one page's. They share one GPU: more than two rarely helps
 *   --encode-threads <n> cap ffmpeg's threads (default: its own choice)
 *   --fast               with `blur=accumulate` only: at most 3 motion-blur sub-frames per frame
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
// The page renders on one busy thread, so one match is rendered by several browser processes at once: every page
// plays the identical match (same query, manual clock from the start), skips to its own segment without drawing, and
// renders that. Segments start on a keyframe and are joined in order.
const workerCount = transport === 'h264' ? Math.max(1, Number(opt('workers', String(Math.min(2, Math.max(1, Math.floor(os.cpus().length / 4))))))) : 1;
const problems = [];
const open = async (id) => {
  const browser = await chromium.launch({
    executablePath: chrome,
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => problems.push(`page ${id} pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`page ${id} console: ${m.text()}`); });
  await page.goto(full);
  await page.waitForFunction(() => window.__broadcastReady === true, null, { timeout: 300_000 });
  return { id, browser, page };
};
console.log(`loading ${full}${workerCount > 1 ? ` on ${workerCount} pages` : ''}`);
const tLoad = Date.now();
let pages = await Promise.all(Array.from({ length: workerCount }, (_, i) => open(i)));
const page = pages[0].page;
const settings = await page.evaluate(() => window.__broadcast.settings());
const fps = settings.fps;
const frames = Math.round(seconds * fps);
const startFrames = Math.round(start * fps);
const gopFrames = 2 * fps;
const gop = ['-g', String(gopFrames)];

const framesDir = path.join(out, 'frames');
// Generation 2: the platform's re-encode of the stream (VBR, B-frames, a lower bitrate than the ingest).
const encodeThreads = Number(opt('encode-threads', '0'));
const platform = [...(encodeThreads > 0 ? ['-threads', String(encodeThreads)] : []), '-c:v', 'libx264', '-preset', 'medium', '-b:v', `${bitrate}k`, '-maxrate', `${Math.round(bitrate * 1.4)}k`, '-bufsize', `${bitrate * 2}k`, ...gop, '-bf', '2',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
const run = (argv, stdin = 'ignore') => {
  const child = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...argv], { stdio: [stdin, 'inherit', 'inherit'] });
  // The pages' render loops are busy threads: the encoder takes what is left over instead of competing with them.
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not permitted: run as is */ }
  const done = new Promise((res, rej) => child.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`)))));
  return { child, done };
};
const feed = async (child, bytes) => {
  if (bytes.length && !child.stdin.write(bytes)) await new Promise((res) => child.stdin.once('drain', res));
};
/** Advance a page to frame `n` without drawing (in slices, so no single call runs for minutes). */
const skipTo = async (pg, n) => {
  for (let at = 0; at < n; at += 300) await pg.evaluate((k) => window.__broadcast.skipFrames(k), Math.min(300, n - at));
};
const labels = createWriteStream(path.join(out, 'labels.jsonl'));
const t0 = Date.now();
let written = 0, rendered = 0;
const progress = (record) => {
  const rate = rendered / ((Date.now() - t0) / 1000);
  process.stdout.write(`\rframe ${rendered}/${frames}  ${rate.toFixed(1)} fps (${(rate / fps).toFixed(2)}x real time)  match ${record.clock} ${record.state}   `);
};
const label = (record) => labels.write(`${JSON.stringify({ ...record, index: written++ })}\n`);

let encoderKind = null;
const timing = { load: (t0 - tLoad) / 1000 };
if (transport === 'h264') {
  // Generation 1 is the browser's encode: constant bitrate, short GOP, no B-frames, as a production's live encoder
  // sends to the ingest. For a single generation it is a high-bitrate mezzanine instead.
  const encoderArgs = encode === 'stream' ? [6_000_000, true] : [40_000_000, false];
  const kinds = await Promise.all(pages.map(({ page: pg }) => pg.evaluate(([b, cbr]) => window.__broadcast.encoderStart(b, cbr), encoderArgs)));
  encoderKind = [...new Set(kinds)].join(', ');
  if (kinds.some((k) => !k)) {
    console.log('this browser cannot encode H.264: falling back to --transport jpeg on one page');
    transport = 'jpeg';
    await Promise.all(pages.slice(1).map((w) => w.browser.close()));
    pages = pages.slice(0, 1);
  }
}
if (transport === 'h264') {
  console.log(`browser H.264 encoder: ${encoderKind}; ${pages.length} page${pages.length > 1 ? 's' : ''}`);
  const ff = run(['-f', 'h264', '-framerate', String(fps), '-i', '-', ...platform, path.join(out, 'video.mp4')], 'pipe');
  const keep = args.includes('--keep') ? createWriteStream(path.join(out, 'gen1-live.h264')) : null;
  // Segments: whole GOPs, one per page.
  const per = Math.max(gopFrames, Math.ceil(frames / pages.length / gopFrames) * gopFrames);
  const segments = pages.map((w, k) => ({ ...w, from: Math.min(frames, k * per), to: Math.min(frames, (k + 1) * per), chunks: [], records: [], done: false })).filter((sg) => sg.to > sg.from);
  await Promise.all(pages.filter((w) => !segments.some((sg) => sg.id === w.id)).map((w) => w.browser.close()));
  // The bitstream goes to ffmpeg in segment order: a later segment's chunks wait until the earlier ones are complete.
  let cursor = 0;
  const flush = () => {
    while (cursor < segments.length) {
      const sg = segments[cursor];
      for (const bytes of sg.chunks.splice(0)) {
        keep?.write(bytes);
        if (bytes.length) ff.child.stdin.write(bytes);
      }
      if (!sg.done) break;
      for (const r of sg.records.splice(0)) label(r);
      cursor++;
    }
  };
  const batch = Math.max(1, Math.round(fps / 2));
  await Promise.all(segments.map(async (sg) => {
    await skipTo(sg.page, startFrames + sg.from);
    for (let i = sg.from; i < sg.to; i += batch) {
      const { records, data } = await sg.page.evaluate((n) => window.__broadcast.grabEncoded(n), Math.min(batch, sg.to - i));
      sg.chunks.push(Buffer.from(data, 'base64'));
      sg.records.push(...records);
      rendered += records.length;
      progress(records[records.length - 1]);
      flush();
    }
    sg.chunks.push(Buffer.from(await sg.page.evaluate(() => window.__broadcast.encoderEnd()), 'base64'));
    sg.done = true;
    flush();
  }));
  timing.capture = (Date.now() - t0) / 1000;
  keep?.end();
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
  await skipTo(page, startFrames);
  for (let i = 0; i < frames; i++) {
    const { record, data } = await page.evaluate(() => window.__broadcast.grab('image/jpeg', 0.97));
    const jpeg = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    if (ff) await feed(ff.child, jpeg);
    else writeFileSync(path.join(framesDir, `${String(i).padStart(6, '0')}.jpg`), jpeg);
    label(record);
    rendered++;
    if (i % fps === 0) progress(record);
  }
  timing.capture = (Date.now() - t0) / 1000;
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
timing.total = renderSeconds;
if (process.env.CAPTURE_TIMING) console.log('\n', timing, await page.evaluate(() => window.__broadcast.timing?.()));
labels.end();
process.stdout.write('\n');
const query2 = await page.evaluate(() => window.__broadcast.query());
writeFileSync(path.join(out, 'meta.json'), JSON.stringify({ url: full, query: query2, settings, fps, frames, start, encode, bitrate, transport, encoder: encoderKind, pages: pages.length, captureSeconds: +renderSeconds.toFixed(1), problems }, null, 2));
await Promise.all(pages.map((w) => w.browser.close().catch(() => undefined)));
console.log(`wrote ${out} (${frames} frames = ${(frames / fps).toFixed(1)} s of match in ${renderSeconds.toFixed(0)} s, ${(frames / fps / renderSeconds).toFixed(2)}x real time)${problems.length ? `, ${problems.length} page problems in meta.json` : ''}`);
