/*
 * Builds the app icons from the brand SVG (BRAND-1). Brief: docs/phase-one/briefs/header-brand.md
 *
 *   npm run icons
 *
 * Writes assets/icon.png (512), assets/icon.ico (16 to 256), assets/tray.png (32) and assets/tray@2x.png (64).
 * Rendering uses the project's own Electron (a tiny temporary main script and webContents.capturePage),
 * so no image library is needed in the app. png-to-ico (dev only) packs the .ico.
 * public/favicon.svg is the same drawing, kept by hand.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = path.join(root, 'assets');
const electronPath = require('electron'); // the path to the electron binary

const TILE = '#4988C4';
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const TILE_SIZES = [...new Set([...ICO_SIZES, 512])];
const TRAY_SIZES = [32, 64];

// The growing h (approved drawing), at 56% of the tile height.
const hSvg = (stroke, leaf, boxH) => `<svg viewBox="5 -6 36 50" height="${boxH}" fill="none" stroke="${stroke}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" style="display:block">
  <path d="M17 40V12"/><path d="M17 28a8 8 0 0 1 16 0V40"/>
  <path d="M17 12.5C17 5 21.5 0.5 29 -0.5 28.6 7.2 24 11.8 17 12.5Z" fill="${leaf}" stroke="none"/></svg>`;

const tileHtml = (n) => `<body style="margin:0;background:transparent"><div style="width:${n}px;height:${n}px;border-radius:${n * 0.22}px;background:${TILE};display:flex;align-items:center;justify-content:center">${hSvg('#fff', '#d8ecff', n * 0.56)}</div></body>`;
const trayHtml = (n) => `<body style="margin:0;background:transparent"><div style="width:${n}px;height:${n}px;display:flex;align-items:center;justify-content:center">${hSvg('#fff', '#d8ecff', n * 0.92)}</div></body>`;

const jobs = [
    ...TILE_SIZES.map((n) => ({ name: `tile-${n}.png`, size: n, html: tileHtml(n) })),
    ...TRAY_SIZES.map((n) => ({ name: `tray-${n}.png`, size: n, html: trayHtml(n) })),
];

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'shuuchuu-icons-'));
fs.writeFileSync(path.join(work, 'jobs.json'), JSON.stringify(jobs));
fs.writeFileSync(path.join(work, 'main.cjs'), `
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();
const dir = ${JSON.stringify(work)};
const jobs = JSON.parse(fs.readFileSync(path.join(dir, 'jobs.json'), 'utf8'));
process.on('unhandledRejection', (e) => { console.error(e); process.exit(1); });
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 600, height: 600, useContentSize: true, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  for (const j of jobs) {
    win.setContentSize(j.size, j.size);
    fs.writeFileSync(path.join(dir, j.name + '.html'), '<!doctype html><meta charset="utf-8">' + j.html);
    await win.loadFile(path.join(dir, j.name + '.html'));
    await new Promise((r) => setTimeout(r, 300));
    let img = await win.webContents.capturePage({ x: 0, y: 0, width: j.size, height: j.size });
    const s = img.getSize();
    if (s.width !== j.size || s.height !== j.size) img = img.resize({ width: j.size, height: j.size, quality: 'best' });
    fs.writeFileSync(path.join(dir, j.name), img.toPNG());
  }
  app.quit();
});
`);

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE; // must run as Electron, not as plain Node
const run = spawnSync(electronPath, [path.join(work, 'main.cjs')], { stdio: 'inherit', env });
if (run.status !== 0) { console.error('Electron render failed'); process.exit(1); }

fs.mkdirSync(assets, { recursive: true });
fs.copyFileSync(path.join(work, 'tile-512.png'), path.join(assets, 'icon.png'));
fs.copyFileSync(path.join(work, 'tray-32.png'), path.join(assets, 'tray.png'));
fs.copyFileSync(path.join(work, 'tray-64.png'), path.join(assets, 'tray@2x.png'));

const { default: pngToIco } = await import('png-to-ico');
const ico = await pngToIco(ICO_SIZES.map((n) => path.join(work, `tile-${n}.png`)));
fs.writeFileSync(path.join(assets, 'icon.ico'), ico);

fs.rmSync(work, { recursive: true, force: true });
console.log('Wrote assets/icon.png, icon.ico, tray.png, tray@2x.png');
