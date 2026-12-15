'use strict';

/* Traces the bitmaps segment-datasets.py cut from dataset-sheet.jpg with potrace, and writes
     assets/dataset-icons.svg   one <symbol id="d-NAME"> per Data Sources dataset, drawn in currentColor

     cd scripts/trace && npm install
     "C:/Program Files/ArcGIS/Pro/bin/Python/envs/arcgispro-py3/python.exe" -I segment-datasets.py
     node trace-datasets.js

   Run only when the sheet changes. NAME is the dataset's key in SOURCES (app.js). */

const fs = require('node:fs');
const path = require('node:path');
const potrace = require('potrace');

const OUT = path.join(__dirname, 'out-datasets');
const ASSETS = path.join(__dirname, '..', '..', 'assets');
const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
const S = manifest.scale;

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

// Potrace works in upscaled pixels; divide back to sheet pixels and round to whole ones: these show at about 20px
// in a ~130-unit box, so a unit is a sixth of a screen pixel, and whole numbers make the file about 30% smaller.
const shrink = (d) => d.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round(+n / S)));

async function main() {
  const symbols = [];
  for (const icon of manifest.icons) {
    const d = shrink(await trace(path.join(OUT, icon.name + '.png')));
    const v = icon.size / S;
    symbols.push(`<symbol id="d-${icon.name}" viewBox="0 0 ${v} ${v}"><path fill="currentColor" fill-rule="evenodd" d="${d}"/></symbol>`);
  }
  fs.writeFileSync(path.join(ASSETS, 'dataset-icons.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg">\n<!-- Traced with potrace from scripts/trace/dataset-sheet.jpg by scripts/trace/trace-datasets.js. Do not edit by hand. -->\n'
    + symbols.join('\n') + '\n</svg>\n');
  console.log(`${symbols.length} icons -> assets/dataset-icons.svg`);
}

main().catch((e) => { console.error(e); process.exit(1); });
