// Copies coin icons into public/coins at build time, so pages load them from
// this site (no outside image server). Icons: web3icons (MIT license),
// https://github.com/0xa3k5/web3icons. The package stores each icon as a tiny
// JavaScript file holding the SVG text; this reads that text without running it.
// Only plain drawings are kept: an icon with a script, event handler or outside
// link is skipped, and the page then shows a letter instead.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const src = path.join(process.cwd(), "node_modules/@web3icons/core/dist/svgs/tokens/branded");
const out = path.join(process.cwd(), "public/coins");
const NAME = /^([A-Z0-9]{1,15})\.svg\.js$/;
const UNSAFE = /<script|<foreignObject|<iframe|<image|javascript:|\son[a-z]+\s*=|href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)/i;

let files;
try {
  files = await readdir(src);
} catch {
  console.warn("coin icons: package not installed, letters will be shown instead");
  process.exit(0);
}
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

let kept = 0;
let skipped = 0;
for (const f of files) {
  const m = NAME.exec(f);
  if (!m) continue;
  const js = await readFile(path.join(src, f), "utf8");
  // The file looks like:  var BTC = '<svg ...>...</svg>'  then an export line
  const lit = /=\s*'((?:[^'\\]|\\.)*)'/s.exec(js);
  if (!lit) {
    skipped++;
    continue;
  }
  const svg = lit[1].replace(/\\(.)/g, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : c)).trim();
  if (!svg.startsWith("<svg") || !svg.endsWith("</svg>") || UNSAFE.test(svg) || svg.length > 50_000) {
    skipped++;
    continue;
  }
  await writeFile(path.join(out, `${m[1]}.svg`), svg);
  kept++;
}
await writeFile(
  path.join(out, "LICENSE.txt"),
  "Coin icons from web3icons (https://github.com/0xa3k5/web3icons), MIT License.\n" +
    "See https://github.com/0xa3k5/web3icons/blob/main/LICENSE for the full text.\n",
);
console.log(`coin icons: ${kept} copied, ${skipped} skipped`);
