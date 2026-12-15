'use strict';

/* Traces the bitmaps segment.py cut from icon-sheet.png with potrace, and writes
     assets/icons.svg      one <symbol id="i-NAME"> per icon, drawn in currentColor, then one per image in extra/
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

/* Extras: icons supplied one per image (extra/NAME.jpg or .png, dark on a light ground) rather than cut from the sheet.
   Each is traced at full size, then moved into a square box around its own bounds with EXTRA_PAD each side and scaled
   to EXTRA_BOX units. Potrace writes absolute commands, so the numbers alternate x, y. */
const EXTRA = path.join(__dirname, 'extra');
const EXTRA_BOX = 120, EXTRA_PAD = 0.06;
function fitBox(d) {
  const n = d.match(/-?\d+(\.\d+)?/g).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), side = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0);
  const k = EXTRA_BOX * (1 - 2 * EXTRA_PAD) / side, ox = (EXTRA_BOX - (Math.max(...xs) - x0) * k) / 2, oy = (EXTRA_BOX - (Math.max(...ys) - y0) * k) / 2;
  let i = 0;
  return d.replace(/-?\d+(\.\d+)?/g, (s) => String(Math.round(((i++ % 2 === 0) ? (+s - x0) * k + ox : (+s - y0) * k + oy) * 10) / 10));
}

async function main() {
  const symbols = [];
  for (const icon of manifest.icons) {
    const d = shrink(await trace(path.join(OUT, icon.name + '.png')));
    const v = icon.size / S;
    symbols.push(`<symbol id="i-${icon.name}" viewBox="0 0 ${v} ${v}"><path fill="currentColor" fill-rule="evenodd" d="${d}"/></symbol>`);
  }
  const extras = fs.existsSync(EXTRA) ? fs.readdirSync(EXTRA).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort() : [];
  for (const f of extras) {
    const d = fitBox(await trace(path.join(EXTRA, f)));
    symbols.push(`<symbol id="i-${f.replace(/\.\w+$/, '')}" viewBox="0 0 ${EXTRA_BOX} ${EXTRA_BOX}"><path fill="currentColor" fill-rule="evenodd" d="${d}"/></symbol>`);
  }
  fs.writeFileSync(path.join(ASSETS, 'icons.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg">\n<!-- Traced with potrace from scripts/trace/icon-sheet.png and scripts/trace/extra/ by scripts/trace/trace.js. Do not edit by hand. -->\n'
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
