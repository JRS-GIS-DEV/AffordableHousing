# Claude sessions: Affordable Housing Site Explorer

Per-session record, newest first. Written by `/log-session`.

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
