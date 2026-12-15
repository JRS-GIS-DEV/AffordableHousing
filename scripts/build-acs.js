'use strict';

/* Builds data/acs-tracts.geojson: renter housing need by census tract for
   Montgomery County, from the ACS 5-year estimates.

     node scripts/build-acs.js            newest vintage the API serves
     node scripts/build-acs.js 2024       a given vintage

   Run once a year, after the Census Bureau's December 5-year release.

   The Census API needs a key, so this runs here, never in the browser: the
   key comes from CENSUS_API_KEY in the environment or in the git-ignored
   .env beside the repo root, and is never printed. Tract shapes come from
   TIGERweb, which is keyless. */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'acs-tracts.geojson');
const STATE = '42';
const COUNTY = '091';
const TIGER = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/0/query';

/* Variables, all from detailed tables so one request covers them. */
const VARS = {
  B19013_001E: 'medIncome',     // median household income
  B25064_001E: 'medRent',       // median gross rent
  B25003_001E: 'occupied',      // occupied housing units
  B25003_003E: 'renterOcc',     // renter-occupied units
  B25070_001E: 'rentTotal',     // renter households, gross rent as % of income
  B25070_007E: 'rent30',        // 30.0-34.9%
  B25070_008E: 'rent35',        // 35.0-39.9%
  B25070_009E: 'rent40',        // 40.0-49.9%
  B25070_010E: 'rent50',        // 50% or more
  B25070_011E: 'rentNC',        // not computed
};

function readKey() {
  if (process.env.CENSUS_API_KEY) return process.env.CENSUS_API_KEY.trim();
  try {
    const text = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
    const m = /^\s*CENSUS_API_KEY\s*=\s*"?([^"\s]*)"?\s*$/m.exec(text);
    if (m) return m[1];
  } catch { /* no .env */ }
  return '';
}

/* Reliability: the coefficient of variation, CV = (MOE / 1.645) / estimate, the standard error as a share of the
   estimate. Under CAUTION% reads as reliable; CAUTION-LOW% as use with caution; over LOW%, a zero estimate or no
   published margin as unreliable. The app reads these cutoffs from the file's metadata. */
const CV = { caution: 15, low: 30 };

/* Census sentinels (-666666666 and friends) and blanks mean "no estimate". */
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > -1e8 ? n : null;
}
const pct = (a, b) => (a == null || !b ? null : Math.round((1000 * a) / b) / 10);

/* A margin of error. -555555555 marks an estimate controlled to be exact (margin 0); -333333333 a median in an
   open-ended top or bottom interval, which has no margin but is flagged "open"; other sentinels, no margin. */
function moe(v) {
  const n = Number(v);
  if (n === -555555555) return 0;
  if (n === -333333333) return 'open';
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const rss = (...ms) => (ms.every((m) => typeof m === 'number') ? Math.sqrt(ms.reduce((a, m) => a + m * m, 0)) : null);
/* Margin of a proportion num/den (a share of the whole), per the Census Bureau's ACS handbook; when the term under
   the root goes negative, the ratio formula (+) is used instead, as the handbook directs. */
function moeProp(num, den, mNum, mDen) {
  if (num == null || !den || typeof mNum !== 'number' || typeof mDen !== 'number') return null;
  const p = num / den, under = mNum * mNum - p * p * mDen * mDen;
  return Math.sqrt(under >= 0 ? under : mNum * mNum + p * p * mDen * mDen) / den;
}
/* 'c' use with caution, 'l' unreliable, undefined reliable. */
function level(est, m) {
  if (m === 'open') return 'c';
  if (est == null) return undefined;          // no estimate at all: shown as "—", nothing to mark
  if (m == null || est === 0) return 'l';
  const cv = (100 * m) / 1.645 / Math.abs(est);
  return cv > CV.low ? 'l' : cv > CV.caution ? 'c' : undefined;
}

async function fetchAcs(year, key) {
  const url = `https://api.census.gov/data/${year}/acs/acs5?get=NAME,${Object.keys(VARS).flatMap((c) => [c, c.replace(/E$/, 'M')]).join(',')}`
    + `&for=tract:*&in=state:${STATE}%20county:${COUNTY}&key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) return null;          // the vintage isn't published yet (or the key was refused)
  const rows = await res.json();
  const head = rows[0];
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

async function fetchTracts() {
  const p = new URLSearchParams({
    where: `STATE='${STATE}' AND COUNTY='${COUNTY}'`,
    outFields: 'GEOID,BASENAME',
    outSR: '4326',
    maxAllowableOffset: '0.00005',
    geometryPrecision: '5',
    f: 'geojson',
  });
  const res = await fetch(`${TIGER}?${p}`);
  const j = await res.json();
  if (j.error || !j.features) throw new Error('TIGERweb: ' + JSON.stringify(j.error || 'no features'));
  return j.features;
}

/* Each figure's margin (in its own units: dollars, households, percentage points) and its reliability level.
   Sums take the root of the summed squares; shares use moeProp. Only levels other than reliable are stored. */
function reliability(v, m, computed, burdened) {
  const mComputed = rss(m.rentTotal, m.rentNC);
  const mBurdened = rss(m.rent30, m.rent35, m.rent40, m.rent50);
  const share = (n, d, mn, md) => { const x = moeProp(n, d, mn, md); return x == null ? null : 100 * x; };
  const ratio = (n, d) => (n == null || !d ? null : (100 * n) / d);
  const est = {
    medIncome: v.medIncome, medRent: v.medRent, renterHH: v.renterOcc,
    renterPct: ratio(v.renterOcc, v.occupied),
    rentBurdenPct: ratio(burdened, computed),
    severeBurdenPct: ratio(v.rent50, computed),
  };
  const margins = {
    medIncome: m.medIncome, medRent: m.medRent, renterHH: m.renterOcc,
    renterPct: share(v.renterOcc, v.occupied, m.renterOcc, m.occupied),
    rentBurdenPct: share(burdened, computed, mBurdened, mComputed),
    severeBurdenPct: share(v.rent50, computed, m.rent50, mComputed),
  };
  const moeOut = {}, rel = {};
  for (const k of Object.keys(est)) {
    const x = margins[k];
    moeOut[k] = typeof x === 'number' ? (k.endsWith('Pct') ? Math.round(x * 10) / 10 : Math.round(x)) : x ?? null;
    const lv = level(est[k] == null ? null : est[k], x);
    if (lv) rel[k] = lv;
  }
  return { moe: moeOut, rel };
}

async function main() {
  const key = readKey();
  if (!key) { console.error('No CENSUS_API_KEY in the environment or .env'); process.exit(1); }

  const asked = Number(process.argv[2]);
  const thisYear = new Date().getFullYear();
  const years = asked ? [asked] : [thisYear - 1, thisYear - 2, thisYear - 3];
  let year, rows;
  for (const y of years) {
    rows = await fetchAcs(y, key);
    if (rows) { year = y; break; }
    console.log(`ACS ${y} 5-year not available, trying the year before`);
  }
  if (!rows) { console.error('No ACS 5-year vintage found (check the key)'); process.exit(1); }

  const byGeoid = new Map(rows.map((r) => [r.state + r.county + r.tract, r]));
  const tracts = await fetchTracts();

  let matched = 0;
  const features = tracts.map((f) => {
    const r = byGeoid.get(f.properties.GEOID);
    const v = {}, m = {};
    if (r) {
      matched++;
      for (const [code, name] of Object.entries(VARS)) { v[name] = num(r[code]); m[name] = moe(r[code.replace(/E$/, 'M')]); }
    }
    const computed = v.rentTotal != null && v.rentNC != null ? v.rentTotal - v.rentNC : null;
    const burdened = [v.rent30, v.rent35, v.rent40, v.rent50].every((x) => x != null)
      ? v.rent30 + v.rent35 + v.rent40 + v.rent50 : null;
    return {
      type: 'Feature',
      geometry: f.geometry,
      properties: {
        GEOID: f.properties.GEOID,
        tract: f.properties.BASENAME,
        medIncome: v.medIncome ?? null,
        medRent: v.medRent ?? null,
        renterPct: pct(v.renterOcc, v.occupied),
        rentBurdenPct: pct(burdened, computed),   // paying 30%+ of income on rent
        severeBurdenPct: pct(v.rent50, computed), // paying 50%+
        renterHH: v.renterOcc ?? null,
        ...reliability(v, m, computed, burdened),
      },
    };
  });

  const out = {
    type: 'FeatureCollection',
    metadata: {
      source: `U.S. Census Bureau, ACS ${year - 4}-${year} 5-year estimates, tables B19013, B25064, B25003, B25070`,
      vintage: year,
      cv: CV,
      built: new Date().toISOString().slice(0, 10),
    },
    features,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`Wrote ${path.relative(ROOT, OUT)}: ${features.length} tracts, ${matched} with ACS ${year} data, `
    + `${Math.round(fs.statSync(OUT).size / 1024)} kB`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
