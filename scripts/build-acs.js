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

/* Census sentinels (-666666666 and friends) and blanks mean "no estimate". */
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > -1e8 ? n : null;
}
const pct = (a, b) => (a == null || !b ? null : Math.round((1000 * a) / b) / 10);

async function fetchAcs(year, key) {
  const url = `https://api.census.gov/data/${year}/acs/acs5?get=NAME,${Object.keys(VARS).join(',')}`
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
    const v = {};
    if (r) { matched++; for (const [code, name] of Object.entries(VARS)) v[name] = num(r[code]); }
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
      },
    };
  });

  const out = {
    type: 'FeatureCollection',
    metadata: {
      source: `U.S. Census Bureau, ACS ${year - 4}-${year} 5-year estimates, tables B19013, B25064, B25003, B25070`,
      vintage: year,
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
