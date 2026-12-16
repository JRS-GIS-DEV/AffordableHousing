# Claude sessions: Affordable Housing Site Explorer

Per-session record, newest first. Written by `/log-session`.

## 2026-12-16 — GitHub Pages, methodology write-up, collapsed results card, acreage presets

**Goal:** Put the app on GitHub Pages, write up the methodology, and fix the page gap, pop-up links, results card and acres filter.

**Changes:**
- Pages enabled on `JRS-GIS-DEV/AffordableHousing` (`main`, root): https://jrs-gis-dev.github.io/AffordableHousing/. The repo was already public and `.env` is ignored, so nothing new is exposed.
- `METHODOLOGY.md`: site search, fit score, estimated homes, road shed, ACS. States that the weights are placeholders.
- Desktop `.shell` clips overflow (page gap). Pop-ups re-measure after Street View joins. Sites Found starts folded. Minimum Site is 1+ / 5+ / Custom.

**Commits:**
- `2cda4cd` feat(ui): collapsed results card, acreage presets, one-row pop-up links
- `3a0f779` docs: methodology write-up for site search, fit score and estimates

**Usage & cost:** Estimated cost: $3.06 · Total duration (API): 6m 0s · Total duration (wall): 2h 13m 49s · Total code changes: 257 lines added, 1 line removed · claude-haiku-5-5: 1.2k input, 13 output, 0 cache read, 0 cache write ($0.0001) · claude-opus-5-5: 4.2k input, 37.4k output, 6.6m cache read, 121.5k cache write ($3.06)

**Follow-ups:**
- Jon to check the gap, pop-up width, folded card and acres buttons by eye. The element that overhung the shell was never identified.
- Update `Inventory/App Inventory.html` with the Pages URL (offered, not answered).

**Derivation:**
- **Page gap:** the page scrolled about 250px past the shell. Rather than hunt for the overhanging element, desktop `.shell` got `overflow: clip`. `hidden` would still allow `focus()` to scroll it.
- **Pop-up links, two attempts:** first, `maxWidth` went from 380 to 440 with `nowrap` links. It did nothing, because Leaflet fixes the width before the `popupopen` hook adds Street View. Second, `_updateLayout()` after the append. 440 stays under the dock's 28rem cap.
- **Acres presets:** vacant land counts at 0 / 0.5 / 1 / 2 / 3 / 5 / 10 / 20 acres were 994 / 928 / 812 / 600 / 490 / 335 / 150 / 51. The first version had 1+ / 5+ / 10+ / Custom, about 4–11, 22–56 and 45–112 homes at the placeholder densities. Withdrawn as too cramped (Jon's call); 10+ dropped, since Custom covers it.
- **Results card:** asked whether a search opens it; Jon chose open on search.


## 2026-12-15 — Pop-up cards, matching windows, north arrow, EPA and clinics data questions

**Goal:** Rebuild pop-ups to Jon's mock, give How to Use and Fit Score the Data Sources look, and answer whether EPA's site detail and the app's data are open.

**Changes:**
- One `popHtml` renderer builds every pop-up; Street View joins each footer via the `popupopen` hook. Globe and report icons traced with potrace via a new `extra/` step in `trace.js`.
- `.method-win` carries the Data Sources frame; Fit Score tables use `.ds-table.plain`. Full-width Print Summary, split-SVG north arrow, ‡ at 1.25em.
- Answered: EPA's CIMC detail has no API (Jon keeps the link); the clinics layer exposes Esri Business Analyst fields publicly.

**Commits:**
- `ba2585d` feat(ui): pop-up cards, matching How to Use and Fit Score windows

**Usage & cost:** Estimated cost: $3.62 · Total duration (API): 8m 42s · Total duration (wall): 37m 6s · Total code changes: 23 lines added, 4 lines removed · claude-opus-5-5: 6.8k input, 46.3k output, 8.1m cache read, 131.1k cache write ($3.62) · claude-haiku-5-5: 1.2k input, 888 output, 10.9k cache read, 7.1k cache write ($0.0016) · Current session 46% used · Current week 39% used

**Follow-ups:**
- Jon to check pop-up, window, north arrow (2.1rem) and ‡ sizes, all set by eye.
- HHS to confirm the Doctors_Clinics licence allows the layer's public sharing.

## 2026-12-15 — Bigger pop-ups with Street View, centred windows, Data Sources redesign with traced icons

**Goal:** Pad the summary's lists, enlarge map pop-ups and add Street View, centre the header windows, and rebuild Data Sources to Jon's mock with icons traced from his sheet.

**Changes:**
- `.summary dl` had `margin: 0` overriding the section inset (same specificity, later); now `margin-block: 0`. Pop-ups a size up (`maxWidth` 380, `minWidth` 220); a `popupopen` hook adds Street View except where brownfields build their own beside the EPA link. `.method-win` is `margin: auto`.
- 31 dataset icons traced with potrace (`segment-datasets.py`, `trace-datasets.js`, `assets/dataset-icons.svg`); Data Sources has search, nine category tabs, sortable columns and date pills. The basemap rows got keys `basemap` and `aerial`.
- `server.js` allowlist gained `dataset-icons.svg`; without it the icons were missing in Jon's browser.

**Commits:**
- `c625821` feat(ui): Data Sources redesign with traced icons; larger pop-ups with Street View

**Usage & cost:** Estimated cost $4.77; Total duration (API) 10m 0s; Total duration (wall) 1h 10m 29s; Total code changes 260 lines added, 7 lines removed; claude-opus-5-5: 6.4k input, 58.3k output, 11.7m cache read, 155.1k cache write ($4.77); claude-haiku-5-5: 1.3k input, 17 output, 0 cache read, 0 cache write ($0.0001); Prompt cache 84 requests, 99% of input tokens from cache, no misses. Session 37% used; week 38% used.

**Derivation:**
- **Withdrawn:** Street View on every pop-up, then merged into the EPA row, then brownfields only, then every pop-up again with brownfields' at the bottom right. Jon's call at each step; the final shape is the brownfields function building its own row, the hook skipping any pop-up that already has `.sv-link`. Brownfields shown from Within ½ Mile first lacked the link because that call site didn't pass the feature (fixed, `app.js` shed markers).
- Dataset icon paths rounded to whole units (~130-unit box at ~25px): 398 KB to 284 KB. Mock's funnel button, Sort-by menu and "Live feed" labels left out, as agreed in the plan.

**Follow-ups:**
- Check Data Sources and pop-ups in a real browser (verified only in headless screenshots).

## 2026-12-15 — Site Summary restyled to the mock: swoops, heading bands, tinted cards

**Goal:** Format the Site Summary like Jon's mock (swoop, headers that pop) without adding buttons or functions; tests for filter counts were also asked for.

**Changes:**
- Summary head gets the banner gradient and swoops and a white icon tile; a Cobalt and Frost swoop sits fixed along the card's foot (hidden in print). The card's `--card` background had been hiding the panel waves.
- Details split under Site Information and Parcel Details; every section heading is a tinted band; Access, Census and the details are white cards; Within ½ Mile is a pale box, its groups tinted by layer (LIHTC blue, HOME purple, County-Invested green, Brownfields amber) with rounded badges.
- `.sum-grid` is a one-column grid with named areas at every width; without them the `grid-area` names would scatter items into implicit tracks.

**Commits:**
- `0510521` feat(summary): mock's formatting with swoops, heading bands and tinted cards

**Usage & cost:** Estimated cost $2.19; Total duration (API) 4m 27s; Total duration (wall) 20m 39s; Total code changes 81 lines added, 50 lines removed; claude-opus-5-5: 1.7k input, 31.8k output, 3.1m cache read, 115.5k cache write ($2.19); claude-haiku-5-5: 1.3k input, 150 output, 0 cache read, 0 cache write ($0.0002); Prompt cache 26 requests, 96% of input tokens from cache, no misses. Session 26% used; week 36% used.

**Derivation:**
- **Withdrawn:** the first pass also enlarged and bolded the text to match the mock (title 1.25rem/800, section headings 1.08rem/800, Cobalt detail labels, larger Access and Census figures, bolder badges and place names). Jon's call: "change just the text back to how it was". Every font size, weight and text colour is the pre-session value; only boxes, bands, tints, badges' shape and swoops changed.
- Not built: a `core.js` extraction plus `node --test` suites (fake paging server; live `returnCountOnly` check per layer). Jon said no new functions for the panel; the tests await his go-ahead. `queryAll` stops at 25 pages without warning.

**Follow-ups:**
- Nothing verified in a browser; check single- and double-width summaries.
- Filter and count tests pending Jon's go-ahead on `core.js`.

## 2026-12-15 — Within ½ Mile moved up, ACS daggers, paging fix for duplicated stores

**Goal:** Rework the summary's Within ½ Mile and Census Tract sections, move map pop-ups into the map frame, and explain a doubled SNAP store.

**Changes:**
- Within ½ Mile sits above Access and Census Tract, two groups to a row at double width, all closed to start; a place's pin button blinks its point.
- Census Tract: warning words and eye icon removed; gray † use with caution, red ‡ unreliable, key under the table. Map pop-ups dock at the top right of the map frame.
- `queryAll` pages in object-ID order: unordered pages repeated rows and dropped as many.

**Commits:**
- `fdfd7c2` fix(data): page large layers in ID order so rows aren't repeated or lost
- `94cc1c0` feat(summary): Within 1/2 Mile above Access, two-up and closed; ACS marks

**Usage & cost:** Estimated cost $3.28; Total duration (API) 5m 52s; Total duration (wall) 1h 36m 58s; Total code changes 74 lines added, 33 lines removed; claude-opus-5-5: 4.6k input, 35.7k output, 8.1m cache read, 115.4k cache write ($3.28); claude-haiku-5-5: 1.2k input, 24 output, 0 cache read, 0 cache write ($0.0001); Prompt cache 66 requests, 98% of input tokens from cache, no misses. Session 19% used; week 35% used.

**Derivation:**
- **Withdrawn:** the eye icon and its method tip (built in `d497291`) are removed at Jon's request; the CV explanation now lives in the key under the table. The tip's `methodHtml` read a module-level `D` that doesn't exist, a latent error hidden because it ran only on hover; the first version of `acsKey` copied it and hung the summary at "Looking up this site…". `acsKey(acs)` now takes the data.
- Jon asked for "the cross" plus a red cross; no earlier cross was found in code or logs, so † was used, and ‡ for unreliable so colour isn't the only cue (WCAG 1.4.1). Red `#b3261e` is 6.5:1 on white and `#ff9e94` 5.7:1 on `#063f57`.
- Paging measured against live services: SNAP 1,577 rows → 1,205 unique unordered, 1,577 ordered; SEPTA stops 12,314 → 10,663 vs 12,314. The ID fallback dedupe rarely fires: GeoJSON omits `id` unless the OID is in `outFields`.

**Follow-ups:**
- Nothing verified in a browser; layer window and How to Use still dock to the window's top right.
- Access counts and fit scores using SNAP, grocery, WIC or bus stops may shift now that missing rows load.

## 2026-12-15 — ACS reliability marks, top-right pop-ups, brownfield parcel trial

**Goal:** Flag shaky ACS figures, move every pop-up to the top right, tidy Within ½ Mile, and test whether brownfields can be tied to parcels.

**Changes:**
- `build-acs.js` fetches margins and rates each figure by CV (15/30%); summary shows ± and marks, eye icon opens the method tip right of the column; unreliable tracts dotted and lighter on the map.
- Windows, layer window and map popups dock top right under the banner (map popups via a `L.Popup.include` override of Leaflet 1.9.4 internals).
- Within ½ Mile: all-caps names in normal case (`nameCase`), "No sites within radius" removed; parcels 0.7 → 0.5 → 0.3 opacity at Jon's request.

**Commits:**
- `d497291` feat(summary): ACS reliability marks, top-right pop-ups, normal-case names

**Usage & cost:** Estimated cost $4.14; Total duration (API) 8m 18s; Total duration (wall) 32m 26s; Total code changes 149 lines added, 18 lines removed; claude-opus-5-5: 2.5k input, 54.8k output, 9.1m cache read, 151.7k cache write ($4.14); claude-haiku-5-5: 1.2k input, 16 output, 0 cache read, 0 cache write ($0.0001); Prompt cache 74 requests, 98% of input tokens from cache, no misses. Session 10% used; week 33% used.

**Derivation:**
- **Brownfield → parcel trial (scratch only, nothing built):** of 88 EPA ACRES sites, 80 EPA points sit on no parcel (street-centerline geocodes). County composite locator: 69 PointAddress, 13 StreetAddress, 3 StreetInt, 2 StreetName, 1 none; 66 landed on a parcel, but the locator **drops E/W/N/S** ("300 E" and "300 W Washington St" return one point), so ≥5 were wrong parcels, up to 2,631 ft off. County address points (`St_PreDir`, `UPI` = TAXPIN) gave 55 exact single-parcel matches; ~10 more need a better parser; ~20 need hand placement (9 on E Main St, Norristown, with no address points; 5 intersections). Recommendation: address points first, locator only for undirected addresses, override list for the rest. Awaiting Jon's go-ahead.
- CV cutoffs 15/30% are the common Census/planning convention (Esri uses 12/40); Jon approved 15/30. They live in `CV` in `build-acs.js` and ship in the file's metadata. At tract level only 18 of 215 tracts rate reliable for 30%+ rent burden, 4 for 50%+.
- **Withdrawn:** the eye tip first toggled on click; a tap fires mouseover then click, closing it at once, so a click now only opens and an outside click closes.
- "No sites within radius" has been in the code since `4890355`; no commit or log records a removal, so Jon's "changed back" could not be traced.

**Follow-ups:**
- Docked popups no longer point at their feature; a highlight ring on the clicked point is offered. Nothing verified in a browser.
- Brownfield parcel matching plan awaits a yes.

## 2026-12-15 — Summary layout, Access blink rows, boxed places, How to Use

**Goal:** Tighten the double-width site summary and add a How to Use window.

**Changes:**
- Sites Found: only Vacant Sites and Total Acres. Summary: details in two columns, chips that apply only, Access beside Census Tract, then Within ½ Mile and the note full width.
- Access rows are full-width buttons that blink their places (markers built into the shed on first click). Census rows share the layout. Within ½ Mile: every place boxed, no bullets; pin always shown; road-shed switch removed.
- How to Use window, left of Data Sources; static text in `index.html`.

**Commits:**
- `0ed500d` feat(summary): site summary layout, Access blink rows, How to Use window

**Usage & cost:** Estimated cost $3.50; Total duration (API) 6m 11s; Total duration (wall) 1h 45m 38s; Total code changes 1 line added, 9 lines removed; claude-opus-5-5: 7.8k input, 38.9k output, 8.7m cache read, 119.2k cache write ($3.50); claude-haiku-5-5: 1.2k input, 229 output, 0 cache read, 0 cache write ($0.0002); Prompt cache 61 requests, 98% of input tokens from cache, no misses. Session 19% used; week 32% used.

**Derivation:**
- **Withdrawn:** Access counts first blinked only from the number, keeping the hover list of places; Jon had the hover list removed and the whole row made the button. The road-shed switch is gone too, so the shed always shows.
- Pin button went 1.8 → 2.2rem (icon 1.1 → 1.45rem) at Jon's request, then to 1.9rem with places boxed, so one-line boxes stay slim; icon kept, still over the 24px target minimum.
- Jon asked whether the summary's size and spacing are ADA-driven: they aren't; only targets (2.5.8, 24px) are.

**Follow-ups:**
- "Make Vacant Sites and Total Acres dynamic" is unanswered: they already follow the search. Nothing verified in a browser.

## 2026-12-15 — Rail lines, bus routes, one point per project, double-width review

**Goal:** Fix transit layers, stop the site summary double counting housing, and give the summary room while stepping through found sites.

**Changes:**
- Transit: new SEPTA rail and Metro lines layer (DVRPC `passengerrail`; Cobalt line, black ties `1.5 12` px). "SEPTA routes" is now Bus routes in `#4d7a5f`, with `RAIL_ROUTES` filtered out. Every Amenities layer comes on with the shed. HOME is purple `#7b3fa0`. Parcels are at 0.7 opacity. Jon said map colours need not be brand colours.
- `onePerProject` merges HOME by geocoded point, LIHTC by address+city+units, and County-invested by name. It runs in the browser; no service was touched. The county layer itself holds Elon @ Montgomery Park II twice, and its owner should delete one.
- Stepping through Sites Found makes the summary 40rem (38rem under 1500px) and two columns, and folds the list to a strip.

**Commits:**
- `77f632c` feat(map): rail lines, bus routes, one point per project, review layout

**Usage & cost:** Estimated cost $3.69; Total duration (API) 7m 34s; Total duration (wall) 3h 9m 23s; Total code changes 15 lines added, 0 lines removed; claude-haiku-5-5: 1.2k input, 13 output, 0 cache read, 0 cache write ($0.0001); claude-opus-5-5: 6.3k input, 50.0k output, 8.2m cache read, 127.3k cache write ($3.69); Prompt cache 64 requests, 98% of input tokens from cache, no misses. Session 10% used; week 30% used.

**Derivation:**
- **Withdrawn:** HOME grouped by address + ZIP missed PHFA MF Montgomery Park's three phases (Lot #1, plain, Lot 3), which share one point. It was replaced by grouping on point: units take the max per address and are summed across addresses. A county-wide check showed that point grouping merges only the 9 known groups (114 → 104).
- The rail lines layer, withdrawn on 2026-12-14, is back at Jon's request, drawn with ties.

**Follow-ups:**
- Jon to check the two-column summary for scroll balance. Nothing has been verified in a browser.

## 2026-12-14 — Vacant land colour, Data Sources "Created by", transit and park layers withdrawn

**Goal:** Fix grey-on-grey vacant land, credit each dataset's creator in Data Sources, and try transit, park and water reference layers.

**Changes:**
- Vacant land: Evergreen at 0.6 opacity, no outline. Frost with a teal outline was tried first and replaced (Jon's call). DDAs are back to their original Frost style.
- Data Sources: new "Created by" column, taken from each source's own metadata. Five sources name no creator and say so: geocoder, sewer, water, County-invested, WIC. Land Use credits the Montgomery County Planning Commission; Jon clarified that the root rule covers authorship of his work, not data credits.
- Everything below was built and then fully reverted at Jon's request. Uncommitted: app.js and styles.css.

**Commits:**
- none (uncommitted)

**Usage & cost:** Estimated cost $8.62; Total duration (API) 21m 19s; Total duration (wall) 1h 5m 17s; Total code changes 287 lines added, 70 lines removed; claude-haiku-5-5: 1.2k input, 13 output, 0 cache read, 0 cache write ($0.0001); claude-opus-5-5: 8.4k input, 109.9k output, 16.4m cache read, 388.7k cache write ($8.62); Prompt cache 125 requests, 97% of input tokens from cache, 1 miss. Session 24% used; week 28% used. These are whole-conversation totals and include the previous entry's $2.01.

**Derivation:**
- **Withdrawn, all reverted to the state above. Backup in the session scratchpad, not kept.**
  - Within ½ Mile groups for Rail Stations (cards showing line and type) and Bus Stops (rows with routes). Count pills said "stations"/"stops".
  - Summary chips showing only those that apply (Jon's ask). The "No public sewer"/"No public water" chips went with it.
  - Reference layers, not clickable and drawn faintly: DVRPC `passengerrail` (SEPTA rail lines, Cobalt 2.5 px at 0.5) and DVRPC `planning/dvrpc_protectedopenspace` (public land only, about 4,450 polygons, 1.4 MB).
  - County `Montgomery_County_Water_Features` and `Montgomery_County_Streams`: "too busy" (Jon).
  - The rollback was prompted by blank icons in Jon's screenshot. The icons were not caused by these edits: `icons.svg` and `index.html` were unchanged and served correctly.
- **"Under the basemap"** was a misreading. The layers were in pane 410, above tilePane at 200. Positron's water (rgb 194,200,202) swallowed a faint Cobalt overlay.
- **Proposed, not done:** override Positron's paint colours for water, parks, road casings and labels after the style loads.

**Follow-ups:**
- Jon: do the icons still render after a fresh tab? Do the vacant colour and the 4-column dialog look right?
- Supply creators for the five "Not stated" sources.
- Reword the root CLAUDE.md Planning Commission rule? Asked, no answer yet.

## 2026-12-14 — Within ½ Mile restyle and Data Sources window

**Goal:** Restyle the summary's Within ½ Mile section after Jon's mockup, and add a Data Sources window with last-updated dates.

**Changes:**
- Within ½ Mile: pin tile and "by road" pill, shed toggle as a switch, name search with "n of N" counts, per-layer cards with tinted count pills and distance chips (all 12.6:1+), place cards/rows with a pin button that pans and opens the popup; groups open by default. Filter button skipped (Jon's call).
- Header "Data Sources" button opens a dialog listing 29 sources by publisher, links from `SRC`, last updated read live via `asOfMs` (17 of 27 services report a date; ACS uses its build date).
- Committed together with the earlier uncommitted road-distance shed and Access work in the same files.

**Commits:**
- see `git log` (feat + docs commits for this entry)

**Usage & cost:** Estimated cost $2.01; Total duration (API) 5m 28s; Total duration (wall) 14m 19s; Total code changes 220 lines added, 41 lines removed; claude-haiku-5-5: 1.2k input, 13 output, 0 cache read, 0 cache write ($0.0001); claude-opus-5-5: 2.3k input, 30.9k output, 3.0m cache read, 98.8k cache write ($2.01); Prompt cache 29 requests, 96% of input tokens from cache, no misses. Session 8% used; week 26% used.

**Follow-ups:**
- Jon's visual check at http://localhost:5181/ (bullet alignment, card spacing, dialog width).

## 2026-12-14 — Navy & Gold restyle: potrace icons, four-column layout

**Goal:** Restyle the app after Jon's Navy & Gold mockup, with the sheet's icons and landscape traced as vectors.

**Changes:**
- `scripts/trace/` (Pillow `segment.py` + npm `potrace` `trace.js`) traces the icon sheet into `assets/icons.svg` (53 symbols) and `assets/landscape.svg` (4 brand-colour layers); server allowlist adds both.
- Four-card grid: filters with Cobalt header bars, map with locate/layers/zoom stack and north arrow, Site Summary column with a results pager, Sites Found tiles/table/note card, landscape bottom right, banner stripes. Logo untouched; badge stays "Mockup".

**Commits:**
- `dceaac6` feat(ui): Navy & Gold restyle with potrace-traced icons and landscape
- `9777eea` docs: changelog and session log for the Navy & Gold restyle

**Usage & cost:** Estimated cost $4.16; Total duration (API) 11m 27s; Total duration (wall) 35m 45s; Total code changes 437 lines added, 2 lines removed; claude-haiku-5-5: 1.3k input, 22 output, 0 cache read, 0 cache write ($0.0001); claude-opus-5-5: 2.9k input, 67.9k output, 7.8m cache read, 152.5k cache write ($4.16); Prompt cache 56 requests, 98% of input tokens from cache, no misses. Session 34% used; week 20% used.

**Follow-ups:**
- Jon's visual check at http://localhost:5182/; old 5181 server still runs without the new allowlist.
- `npm audit`: 5 moderate in potrace's Jimp deps (dev-only, not shipped).

**Derivation:**
- Tracing: proposed OpenCV/skimage contours (both in arcgispro-py3); Jon overruled — "always use potrace" (saved as memory). Official potrace.exe rejected for the npm port (no binary download on a county machine).
- Trace values: 4× Lanczos upscale before tracing, threshold 128, turdSize 4·S², optTolerance 0.2; ink = min(R,G,B) so navy and gold both trace. Landscape classes are nearest-colour (white/light/mid/navy/gold), stacked cumulatively back to front, one-pixel opening to drop anti-alias slivers; fills Frost, Cobalt 80% `#35687d`, Cobalt, Marigold.
- Layout: 1500px breakpoint (below it the summary floats over the map, 22rem, and `openSite` pads fitBounds 360px right); summary print button moved from the head into the body because the head overflowed at 22rem; north arrow is the sheet's navigate icon rotated −30°. Checked by headless Chrome screenshots at 1900 and 1400px via a scratch iframe harness.

## 2026-12-14 — Live amenity layers, SNAP/WIC stores, child care

**Goal:** Add current amenity layers (transit, food, child care, medical), with SNAP/WIC stores and no employers.

**Changes:**
- New Amenities group read live from DVRPC, USDA FNS, data.pa.gov (PA DHS) and county services, with "data as of" dates and collapsible groups.
- Site summary, municipality profile, fit score and CSV now use the amenities; plan in `AMENITIES_PLAN.md`.

**Commits:**
- `71a57f4` feat(app): live amenity layers, SNAP/WIC stores and child care

**Usage & cost:** Cumulative for the whole conversation, including the earlier entry's $3.06: Estimated cost $7.90; Total duration (API) 54m 45s; Total duration (wall) 3h 47m 27s; Total code changes 410 lines added, 55 lines removed; claude-haiku-5-5: 83.7k input, 5.9k output, 0 cache read, 0 cache write, 6 web search ($0.0713); claude-opus-5-5: 6.0k input, 126.8k output, 13.5m cache read, 320.8k cache write ($7.83); Prompt cache (main): 97 requests, 97% of input tokens from cache, no misses, 1 expected rebuild

**Follow-ups:**
- Jon's visual check of layers window, shapes, summary and profile.
- Confirm the Doctors_Clinics licence allows public display; HHS to set score weights.

**Derivation:**
- Currency bar ("current data only", Jon): checked each source's last edit on 2026-12-14. Dropped: county Pharmacies (2022-10-28, no current source found), county GroceryStores (2022-10-28), county SEPTA rail (2023-07-13) and bus routes (2023-10-09), Employers 50+ (2019, Jon rejected outright). County SNAP_or_WIC (2025-02-26) superseded by USDA FNS `snap_retailer_location_data` (2026-12-02, owner FNS_SNAP_RPMD).
- WIC: no live source exists. PA's WIC store finder is a search page with no API or download; ArcGIS search found only Allegheny County. Jon chose the county's 62 WIC points (Feb 2025) over a link to the state finder.
- Child care: data.pa.gov `ajn5-kaxt` is monthly (dataUpdatedAt 2026-11-19) and has `geocoded_column` facility points; the county copy is bi-annual (2026-06-08). Jon chose to include family/group homes; their popups omit the address. Email and phone are never selected.
- Grocery = USDA Store_Type Supermarket, Super Store or Grocery Store (158 in county, 644 in the load box).
- Score weights (Jon accepted as placeholders): rail 15, bus stop 10 (full ¼ mi, none 1 mi), grocery 15, school 10, child care 10, medical 5 (others full ½ mi, none 2 mi), QCT/DDA 15, sewer 10, water 10. SNAP not scored: grocery covers food access.
- DVRPC stops: 12,314 rows (one per stop/route/direction), 6,533 distinct stops, about 333 KB per 2,000-row page. Drawn on canvas from zoom 14. DVRPC services carry no edit date, so no "as of" date is shown.
- `nearest()` ranks with a flat-earth distance (cos 40.2°) because roughly 1,000 sites × 6,500 stops was too many turf.distance calls. Bus routes are clipped for drawing by testing every 4th vertex, chosen over `clipPolys`'s full intersect for speed; this was never measured.

## 2026-12-14 — Results panel, layers window, fit score, homes estimate, public land

**Goal:** Stop the left panel scrolling, then add three site-finding features from a recommendations list.

**Changes:**
- Results (Find sites, municipality profile) moved to a right-hand panel; the layer list moved to a floating window behind a map button; the opening view fits the county.
- Find sites gains a 0–100 fit score with a Best fit / Largest sort, an estimated-homes figure, and a Publicly owned filter; the site summary shows owner type.
- Amenity audit: the county publishes SNAP_or_WIC_Retailers, childcare, clinics, hospitals, pharmacies and employers; DVRPC publishes countywide SEPTA stops. None are added yet.

**Commits:**
- none (uncommitted: `app.js`, `index.html`, `styles.css`)

**Usage & cost:** Estimated cost $3.06; Total duration (API) 38m 39s; Total duration (wall) 2h 0m 21s; Total code changes 29 lines added, 2 lines removed; claude-haiku-5-5: 69.3k input, 5.1k output, 0 cache read, 0 cache write, 5 web search ($0.0595); claude-opus-5-5: 2.0k input, 46.5k output, 4.9m cache read, 134.3k cache write ($3.00); Prompt cache (main): 43 requests, 97% of input tokens from cache, no misses

**Follow-ups:**
- HHS to set the score weights (`SCORE`), densities (`DENSITY`) and the 75% `BUILDABLE` share; Jon approved them as placeholders.
- Plan adding the amenity layers above (bus stops, medical, pharmacies, childcare, employers, SNAP/WIC) and which ones join the score.
- Browser check by Jon: opening view, layers window, public filter progress, sort switch.

**Derivation:**
- **Public ownership.** The parcel layer has no owner field. The county `Montgomery_County_Assessment_Data` table has `LAND_USE`, and `PARCEL` matches the parcels' `TAXPIN` (12 digits). `LAND_USE LIKE '99%'` returns 5,251 parcels. Sampling owners per code gave the `OWNER_TYPES` labels: 9910 federal, 9920 state, 9930 county, 9940 municipal, 9950–9970 and 9990 school district, 9980 college. Owners are mixed within codes (townships appear under 9910 and 9920), so the labels are approximate. `CLASS 'E'` (9,208 parcels) was rejected because it includes churches and nonprofits. Owner names are deliberately never queried.
- **Join cost, measured live:** 3 pages of the table, then 21 `TAXPIN IN (…)` batches of 250 at about 65 KB and 300 ms each, about 1.4 MB in all. Four requests run at once to spare the county server.
- **Score and density values** are Claude's placeholders, approved by Jon pending HHS: rail 30, grocery 20, school 15, QCT/DDA 15, sewer 10, water 10. Distance factors get full points within 0.5 mi and none beyond 2 mi. Densities are 6/acre Residential and 15/acre Mixed Use, with no housing on other zoning. Flood is excluded from the score because its test is slow (about 2.5 MB from FEMA).
- **Opening view:** the old bounds were roughly right; the margin came from whole-step zoom snapping. Fixed with `zoomSnap: 0.25` and the municipal boundaries' own extent.
