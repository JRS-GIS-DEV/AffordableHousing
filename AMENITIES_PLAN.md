# Plan: amenity layers, SNAP stores and childcare

Status: **approved 2026-12-14 and built** (uncommitted). Decisions are recorded at the end.

## Decisions already made

- **No employers layer.**
- **Current data only.** Any layer that hasn't been updated in roughly the last 18 months is replaced with a live source or dropped.

## Sources

All of these were checked on 2026-12-14. Every one is keyless and read-only, and every one allows requests from the browser (CORS `*`).

| Amenity | Source | Last updated | Montgomery records | Verdict |
|---|---|---|---|---|
| SNAP stores | USDA FNS `snap_retailer_location_data` (official FNS account) | **2026-12-02** | 436 | **Use.** Live national list. |
| Grocery (for scoring) | Same USDA layer, `Store_Type` = Supermarket, Super Store or Grocery Store | 2026-12-02 | 158 | **Use.** Replaces the county grocery layer. |
| Childcare | PA DHS on data.pa.gov, dataset `ajn5-kaxt` (Socrata API) | **2026-11-19**, refreshed monthly | 455 | **Use.** Has facility coordinates (`geocoded_column`). |
| Hospitals | County `Montgomery_County_Hospitals` | 2026-02-05 | 18 | Use |
| Doctors and clinics | County `Doctors_Clinics` | 2025-10-21 | 852 | Use, with a licensing caution (see below) |
| Bus stops | DVRPC `septa_transitstops` | Spring 2026 | 12,170 rows (one per route and direction) | Use |
| Schools | County `Montgomery_County_Schools` (already in the app) | 2026-02-03 | — | Keep |
| WIC stores | No live source found | — | — | **Decision needed** (see below) |
| Pharmacies | County `Pharmacies` | 2022-10-28 | 166 | **Drop.** Too old, and no current source found. |
| Grocery (county) | County `GroceryStores` (in the app now) | 2022-10-28 | 109 | **Replace** with the USDA subset above |
| Rail stations | County `SEPTA_Rail_Stations_Montco_2050` (in the app now) | 2023-07-13 | — | **Replace** with DVRPC `passengerrailstations` |
| Bus routes | County `SEPTA_Bus_Routes` (in the app now) | 2023-10-09 | — | **Replace** with DVRPC `septa_transitroutes` |
| ~~SNAP/WIC (county)~~ | County `SNAP_or_WIC_Retailers` | 2025-02-26 | 512 | Superseded by the USDA layer |
| ~~Employers~~ | County `Employers__50_Plus_Emp` | 2019 | — | Rejected |

The grocery, rail and bus layers already in the app fail the "current" bar, so they are in scope here too.

DVRPC's route and station services carry no edit date in their metadata. I'll confirm their vintage with DVRPC's item pages before building.

### Endpoints

- USDA SNAP: `https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0`, filtered with `State='PA' AND County='MONTGOMERY'`.
- Childcare: `https://data.pa.gov/resource/ajn5-kaxt.json`, filtered with `facility_county='Montgomery'`.
- DVRPC: `https://arcgis.dvrpc.org/portal/rest/services/transportation/`, using the services `septa_transitstops`, `septa_transitroutes` and `passengerrailstations`. Rail stations are filtered on their `county` field.

## WIC: decision needed

Pennsylvania's WIC store finder (wic.health.pa.gov) is a search page. It has no API and no download. The only WIC point data in the county is the county layer's 62 WIC stores, last updated February 2025.

- **Option A (recommended):** leave WIC off the map and add a link to the state's WIC store finder, next to the SNAP layer.
- **Option B:** show the county's 62 WIC stores and label them "as of Feb 2025". This breaks the current-data rule.

## Childcare: decision needed

The state list includes 17 family childcare homes and 8 group childcare homes. These are private residences.

- **Recommended:** map child care centers (416) and "Other" early-learning programs (14) only, leaving the homes out of the map and the score.
- **Alternative:** include the homes on the map with no address shown in the popup.

Either way, the query requests only name, provider type, address, STAR level and coordinates. It never requests email or phone, even though the dataset includes them.

## What changes

**`app.js`**

- New sources in `SRC`. The grocery, rail and bus layers switch to the live sources above.
- A small `socrata()` helper: a GET request with `$select`, `$where` and `$limit=5000` that returns GeoJSON points. It is used only for childcare.
- A new **Amenities** layer group:
  - SNAP stores, plus the WIC link (or WIC points, under option B)
  - Childcare
  - Hospitals
  - Doctors and clinics
  - Bus stops, drawn only at zoom 14 and closer because there are 12,000 of them
- Rail stations, bus routes, schools and grocery move from Context into Amenities.
- Each new layer gets a point shape plus a colour, so no layer depends on colour alone. Two new shapes are needed, `plus` and `pentagon`, added to `shapeSvg()`.
- Bus stops are de-duplicated by `stopid`, because the service has one row per route and direction.
- **Site summary:** new lines for nearest childcare, nearest hospital or clinic, nearest bus stop, and nearest SNAP store.
- **Municipality profile:** counts of each amenity in the municipality.
- **Fit score:** the weights become (placeholders for HHS to set):

  | Factor | Weight | Full credit within | No credit beyond |
  |---|---|---|---|
  | Rail station | 15 | ½ mi | 2 mi |
  | Bus stop | 10 | ¼ mi | 1 mi |
  | Grocery | 15 | ½ mi | 2 mi |
  | School | 10 | ½ mi | 2 mi |
  | Childcare | 10 | ½ mi | 2 mi |
  | Medical (hospital or clinic) | 5 | ½ mi | 2 mi |
  | QCT or DDA | 15 | | |
  | Public sewer | 10 | | |
  | Public water | 10 | | |

  The weights total 100. SNAP stores are shown on the map but not scored, because grocery already covers food access.
- **CSV export:** new columns `bus_stop_miles`, `childcare_miles`, `medical_miles` and `snap_miles`.
- **Layers window:**
  - Groups are collapsible and remember which ones are open.
  - Each layer shows a small "as of" date. For ArcGIS layers it comes from `editingInfo.dataLastEditDate`; for childcare it comes from Socrata's `rowsUpdatedAt`.
- **Doctors and clinics popups:** show only name, address and type. They never show employee counts or sales volume.

**`styles.css`**

- Collapsible group headers in the layers window.
- The "as of" label style, using a tint of Gray checked to 4.5:1 contrast.
- Styles for the `plus` and `pentagon` shapes.

**`index.html`**

- Probably no change, since the layer list is built in JavaScript.

**Not touched:** `server.js`, `CHANGELOG.md`, `CLAUDE_SESSIONS.md`, `CLAUDE.md`.

## Tradeoffs

- **Live sources over county copies.** The data is always current, but the app now depends on three outside hosts (USDA, the state data portal, DVRPC). If one is down, only its own layers fail. The rest of the app keeps working, as it already does for each layer.
- **Doctors and clinics data** looks like a commercial business list (CONAME, NAICS, EMPNUM and SALESVOL columns). The county may hold it under a licence that limits public display. Before this goes public, confirm with whoever published the layer.
- **First load gets heavier.** 12,000 bus stop rows are about 1–1.5 MB. Stops load only when the layer is turned on or a site search runs, and they are trimmed to the fields that are used.
- **Changing the score weights changes everyone's ranked lists.** Earlier CSV exports won't match new ones.

## Maintenance

- **No data refreshes on our side.** Every amenity reads its source live:
  - USDA updates its list continually.
  - DHS updates childcare monthly.
  - DVRPC updates transit each SEPTA service change.
- **Endpoint drift is the risk.** USDA has republished its SNAP service under new IDs before, and Socrata column names can change. Each source is one line in `SRC`, and the "as of" dates make a stale or broken layer visible to users.
- **Check yearly**, or when a layer shows no data: confirm the five source URLs still answer and still have the expected fields. That takes about 15 minutes.
- **Score weights** are placeholders until HHS sets them. They live in one `SCORE` constant.

## Security

- Every new endpoint is a keyless, read-only, public GET. No secrets are added.
- Query filters are fixed strings in code. No user input reaches a `where` or `$where` clause.
- All popup and summary text goes through the existing `esc()` function before it is put in the page.
- Personal data is kept out: the childcare query never requests email or phone. Under the recommended option, home-based providers are not mapped at all.
- Three new outside domains are contacted: `data.pa.gov`, `arcgis.dvrpc.org`, and USDA's ArcGIS Online host. The app has no Content Security Policy today. If it gets one at hosting time, these domains must be on the list.

## Effort

Medium: about 300–400 changed lines in `app.js` plus some CSS, done in one working session. Jon then does a visual check in the browser of:

- the layers window
- the new point shapes
- the site summary
- the municipality profile

## Decisions (2026-12-14)

1. **WIC:** use the points. There is no live WIC feed, so this is the county's copy of the state list (Feb 2025); the layer shows its "data as of" date.
2. **Childcare:** map and score centers, early-learning programs and home-based providers. Home-based providers show no address in their popups.
3. **Rail and bus:** switched to DVRPC.
4. **Score weights:** accepted as placeholders.

## Built differently from the plan

- Amenities load for a box a little larger than the county, so a site near the county line can find a stop or store across it. The map draws only what is inside the county.
- The "as of" text reuses the layer list's existing muted ink, which already passes contrast, instead of adding a new Gray tint.
- Bus stops: the service returns 12,314 rows, which merge to 6,533 stops (about 2 MB, loaded once).
