'use strict';

/* Traces the bitmaps segment.py cut from icon-sheet.png with potrace, and writes
     assets/icons.svg      one <symbol id="i-NAME"> per icon, drawn in currentColor
     assets/landscape.svg  the hills, trees, steeple and stripes, one filled path per colour layer

     cd scripts/trace && npm install
     "C:/Program Files/ArcGIS/Pro/bin/Python/envs/arcgispro-py3/python.exe" -I segment.py
     node trace.js

   Run only when the icon sheet changes. Landscape colours are the County brand's, not the sheet's
   (CLAUDE.md: new colours are tints of the six brand colours). */

const fs = require('node:fs');
const path = require('node:path');
const potrace = require('potrace');

const OUT = path.join(__dirname, 'out');
const ASSETS = path.join(__dirname, '..', '..', 'assets');
const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
const S = manifest.scale;

const LANDSCAPE_FILL = {
  light: '#a9dcd6',   // Frost
  mid: '#35687d',     // Cobalt, 80% tint
  navy: '#03425c',    // Cobalt
  gold: '#fab223',    // Marigold
};

// turdSize scales with area, so it grows with the upscale; optTolerance keeps curve joins faithful to the sheet.
const OPTS = { threshold: 128, turdSize: 4 * S * S, alphaMax: 1, optCurve: true, optTolerance: 0.2 };

function trace(file) {
  return new Promise((resolve, reject) => {
    potrace.trace(file, OPTS, (err, svg) => {
      if (err) return reject(err);
      const d = (svg.match(/ d="([^"]+)"/) || [])[1];
      if (!d) return reject(new Error('no path traced from ' + file));
      resolve(d);
    });
  });
}

// Potrace works in upscaled pixels; divide back to sheet pixels and keep one decimal, which is ample at icon sizes.
const shrink = (d) => d.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round((+n / S) * 10) / 10));

async function main() {
  const symbols = [];
  for (const icon of manifest.icons) {
    const d = shrink(await trace(path.join(OUT, icon.name + '.png')));
    const v = icon.size / S;
    symbols.push(`<symbol id="i-${icon.name}" viewBox="0 0 ${v} ${v}"><path fill="currentColor" fill-rule="evenodd" d="${d}"/></symbol>`);
  }
  fs.writeFileSync(path.join(ASSETS, 'icons.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg">\n<!-- Traced with potrace from scripts/trace/icon-sheet.png by scripts/trace/trace.js. Do not edit by hand. -->\n'
    + symbols.join('\n') + '\n</svg>\n');

  const L = manifest.landscape;
  const paths = [];
  for (const layer of L.layers) {
    const d = shrink(await trace(path.join(OUT, `landscape-${layer}.png`)));
    paths.push(`<path fill="${LANDSCAPE_FILL[layer]}" fill-rule="evenodd" d="${d}"/>`);
  }
  fs.writeFileSync(path.join(ASSETS, 'landscape.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.width / S} ${L.height / S}" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">\n`
    + '<!-- Traced with potrace from scripts/trace/icon-sheet.png by scripts/trace/trace.js. Do not edit by hand. -->\n'
    + paths.join('\n') + '\n</svg>\n');
  console.log(`${symbols.length} icons -> assets/icons.svg; ${paths.length} landscape layers -> assets/landscape.svg`);
}

main().catch((e) => { console.error(e); process.exit(1); });
