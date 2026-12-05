// Generates the PWA and app icons from scripts/icons/glyph.svg (run once after changing the mark):
//   node scripts/generate-icons.mjs
// Uses the Playwright browser already used by the E2E tests; no extra dependency.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const glyph = fs.readFileSync(path.join(root, "scripts/icons/glyph.svg"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
const DARK = "#111111";

// rounded: tile with rounded corners (browser tab, "any" purpose); full-bleed for maskable and Apple.
// scale: glyph size relative to the tile (maskable keeps it inside the 80 % safe zone).
const targets = [
  { file: "public/icons/icon-192.png", size: 192, rounded: true, scale: 0.86 },
  { file: "public/icons/icon-512.png", size: 512, rounded: true, scale: 0.86 },
  { file: "public/icons/icon-maskable-512.png", size: 512, rounded: false, scale: 0.62 },
  { file: "src/app/apple-icon.png", size: 180, rounded: false, scale: 0.72 },
  { file: "src/app/icon.png", size: 64, rounded: true, scale: 0.9 },
];

const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL || "msedge" });
const page = await browser.newPage();
for (const t of targets) {
  const g = Math.round(t.size * t.scale);
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">
      <div style="width:${t.size}px;height:${t.size}px;display:flex;align-items:center;justify-content:center;background:${DARK};border-radius:${t.rounded ? Math.round(t.size * 0.22) : 0}px">
        <div style="width:${g}px;height:${g}px">${glyph.replace("<svg ", '<svg width="100%" height="100%" ')}</div>
      </div></body></html>`,
  );
  await page.screenshot({ path: path.join(root, t.file), omitBackground: true });
  console.log(t.file);
}
await browser.close();
