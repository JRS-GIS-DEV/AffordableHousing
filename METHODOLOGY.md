# Affordable Housing Site Explorer — Methodology

How the Site Explorer finds candidate sites, scores them, estimates homes, and
measures what is nearby. Built by Information Technology Solutions (ITS) for
Montgomery County Health and Human Services (HHS).

> **Status: mockup.** The fit score weights, distance thresholds, densities and
> buildable share below are **placeholder assumptions**. ITS proposed them and
> HHS has not yet set them. They are not zoning determinations, and a site's
> score is a sorting aid, not a finding about the site.

All values in this document come from constants at the top of `app.js`
(`SCORE_DIST`, `SCORE`, `DENSITY`, `BUILDABLE`). The app's **Fit Score
Method** window is generated from those same constants, so the app always
shows the live values. If this document and the app disagree, the app is right.

---

## 1. Finding sites

**Find Sites** starts from every parcel-sized polygon in the County's **2025
Land Use** map classed **Vacant** (land-use code 19), then keeps only those
that pass every filter the user turns on:

| Filter | Test |
|---|---|
| Minimum site (acres) | The land-use polygon's `Acres` (computed from its shape if blank). Default 1 acre. |
| Municipality | The municipal boundary containing the site's reference point. |
| Zoning category | The County municipal zoning category at the reference point. |
| In an Opportunity Zone / QCT / DDA | The reference point falls inside a HUD Opportunity Zone, a 2026 Qualified Census Tract or a 2026 Difficult Development Area. |
| In a public sewer / water service area | The reference point falls inside the County's existing sewer or water service areas. Sewer is on by default. |
| Outside the 100-year floodplain | **Any part** of the site touches FEMA's Special Flood Hazard Area (`SFHA_TF = 'T'`). A site that touches it is dropped. |
| Publicly owned | A parcel at the reference point carries a government or school assessment land-use code (99xx): federal, state, County, municipal, school district or college. |
| Distance to a SEPTA rail station | Straight-line distance to the nearest passenger rail station: ½, 1 or 2 miles. |

**The reference point** is one point guaranteed to lie inside the site
(Turf's `pointOnFeature`). Every test except the floodplain test uses it, so a
site that straddles a zoning, tract or service-area line takes the value at
that one point.

**If a dataset fails to load,** its filter is skipped rather than excluding
every site, and the app says which datasets are missing.

---

## 2. Fit score (0–100)

Every site that Find Sites returns gets a fit score. The results list is
sorted by it ("Best fit"). A higher score means the site is closer to daily
needs and already has public utilities.

### 2.1 Distance factors — 65 points

Each factor measures the straight-line distance from the site's reference
point to the **nearest** feature of that kind.

| Nearest… | Points | Full points within | No points beyond | Source |
|---|---:|---:|---:|---|
| Rail station | 15 | ½ mi | 2 mi | DVRPC passenger rail stations |
| Bus stop | 10 | ¼ mi | 1 mi | SEPTA stops, via DVRPC |
| Grocery | 15 | ½ mi | 2 mi | USDA SNAP retailers typed Supermarket, Super Store or Grocery Store |
| School | 10 | ½ mi | 2 mi | County schools |
| Child care | 10 | ½ mi | 2 mi | PA DHS certified providers |
| Hospital or doctor | 5 | ½ mi | 2 mi | County hospitals and doctors' offices/clinics, whichever is nearer |

Between the two distances, points fall off in a straight line:

```
points = weight × clamp( (noPointsBeyond − distance) / (noPointsBeyond − fullPointsWithin), 0, 1 )
```

For example, a grocery store 1¼ miles away earns 15 × (2 − 1.25) / (2 − 0.5) =
**7.5** of its 15 points.

### 2.2 Location and service factors — 35 points

| Site is… | Points |
|---|---:|
| In a Qualified Census Tract **or** a Difficult Development Area | 15 |
| In the public sewer service area | 10 |
| In the public water service area | 10 |

QCT and DDA share one award: a site in both still earns 15.

### 2.3 Total

The score is the sum of all factors, rounded to a whole number. The maximum is
**100**. A factor whose data did not load scores zero for every site.

**Worked example.** The site is 0.3 mi from rail, 0.6 mi from a bus stop,
1.25 mi from a grocery, 0.4 mi from a school, 1.0 mi from child care and 2.5 mi
from a doctor. It is in a QCT with sewer and water.

| Factor | Points |
|---|---:|
| Rail (inside ½ mi) | 15.0 |
| Bus stop: 10 × (1 − 0.6) / 0.75 | 5.3 |
| Grocery: 15 × (2 − 1.25) / 1.5 | 7.5 |
| School (inside ½ mi) | 10.0 |
| Child care: 10 × (2 − 1.0) / 1.5 | 6.7 |
| Hospital or doctor (beyond 2 mi) | 0.0 |
| QCT | 15.0 |
| Sewer + water | 20.0 |
| **Fit score** | **80** |

### 2.4 What the score leaves out

- **Floodplain.** It's a filter, not a score factor. The test downloads about
  2.5 MB of FEMA zones and checks the full site shape, which is too slow to run
  on every vacant parcel.
- **Opportunity Zones.** Also a filter only. OZ is a federal tax incentive for
  investors; it says nothing about access for residents.
- **SNAP stores in general.** They're shown on the map, but only full grocery
  stores score, because grocery already covers food access.
- **Acreage, zoning, ownership and estimated homes.** These are filters, or a
  separate sort ("Largest"), so that a big site doesn't outrank a
  well-located one.

---

## 3. Where the points and distances came from

**The weights and distance thresholds are placeholder assumptions, not
results of a study or a County policy.** ITS proposed them while building the
mockup, and they were accepted as placeholders until HHS sets the real values.
They went through two rounds:

1. **First version (2026-12-14).** Rail 30, grocery 20, school 15, QCT/DDA 15,
   sewer 10, water 10. Every distance factor gave full points within ½ mi and
   none beyond 2 mi.
2. **With the amenity layers (2026-12-14).** Bus stops, child care and medical
   joined the score. Rail went to 15 and grocery to 15, and school stayed at 10,
   which freed 25 points for bus (10), child care (10) and medical (5). Bus stops
   got shorter thresholds (¼ / 1 mi). The total stayed at 100.

### Reasoning behind the placeholders

- **Distances follow common transit-planning rules of thumb.** About ¼ mile
  is roughly a 5-minute walk, the usual catchment for a **bus stop**. About ½
  mile is roughly a 10-minute walk, the usual catchment for **rail stations**
  and the distance used for walkable access to daily needs. **2 miles** is a
  short drive or bike ride; past it, the amenity no longer counts as nearby.
  Bus stops get the tighter ¼ / 1 mile band because they are far more
  common than stations, and people expect to walk only a short way to one.
- **Weights reflect what lower-income households rely on most.** Transit
  (rail + bus, 25 points) and food (15) get the most, because a household
  without a car depends on them every day. Schools and child care (10 each)
  matter to families. Medical gets 5 because visits are less frequent.
- **QCT/DDA (15)** marks sites that qualify for HUD's 30% LIHTC basis boost,
  which directly improves a tax-credit deal's finances.
- **Sewer and water (10 each)** stand in for development cost and
  feasibility. A site without them needs extensions or on-site systems.

### Before HHS sets final values

- Compare the factors and distances with the scoring criteria HHS and its
  funders already use. PHFA's LIHTC Qualified Allocation Plan scores proximity
  to amenities and is the obvious reference point.
- Decide whether distance should be **by road** (as in the site summary,
  section 5) rather than straight-line. Road distance is more realistic, but
  running it across every vacant parcel would be much slower.
- Changing any weight changes every ranked list. CSV exports from before the
  change won't match new ones.

---

## 4. Estimated homes

```
estimated homes = floor( acres × 75% buildable × homes per acre )
```

| Zoning category (at the reference point) | Homes per acre |
|---|---:|
| Residential | 6 |
| Mixed Use | 15 |
| Any other category | 0 |

The **75% buildable** share allows for roads, setbacks, stormwater and other
land that won't hold buildings. The densities are **not read from any
municipal ordinance**: they are rough placeholders, and the real density
depends on each municipality's district rules. Example: a 3-acre Residential
site gives floor(3 × 0.75 × 6) = **13** homes.

---

## 5. Site summary: the ½-mile road shed

When a user opens a site, the summary counts what is within **½ mile by road**,
not in a straight line:

- **Network.** The County's 911 street centerlines. Segments break at
  intersections and carry a z-level at each end, so an overpass doesn't
  connect to the road beneath it. Limited-access highways (NENA class
  Primary) and their ramps are excluded, because nobody walks them.
- **Start and end points.** The site and each place snap to the nearest point
  on the nearest road. The short leg between the road and the site isn't added.
- **Search.** Shortest paths (Dijkstra) from the site out to ½ mile. A place
  counts if its snapped point is reachable within ½ mile.
- **The shed on the map** is the set of reachable road segments, widened by
  300 ft and drawn as an area.

The **fit score** (section 2) uses straight-line distance; the **summary**
uses road distance. The two can disagree, for example when a station is
across a river or a highway with no crossing nearby.

---

## 6. Census tract context (ACS)

The census tract figures come from the **ACS 2020–2024 5-year estimates**
(tables B19013, B25064, B25003, B25070). `scripts/build-acs.js` writes them
to `data/acs-tracts.geojson`; the Census API needs a key, so this step runs
offline.

| Measure | Definition |
|---|---|
| Renters paying 30%+ of income on rent | B25070 cells 30% and over ÷ renter households whose burden is computed |
| Renters paying 50%+ | B25070 "50% or more" ÷ the same base |
| Median household income | B19013 |
| Median gross rent | B25064 |
| Share of homes renter-occupied | B25003 renter ÷ occupied |

**Reliability.** Each estimate is flagged by its coefficient of variation
(CV = margin of error ÷ 1.645 ÷ estimate):

- **15–30%, or an open-ended median (such as "$250,000+"): use with caution.**
- **Over 30%, an estimate of zero, or no published margin: unreliable.**

Census tracts are small samples, so many rent-burden figures fall into one of
the two flagged bands.

The ACS doesn't feed the fit score. It's context for judging need around a
site.

---

## 7. Known limitations

- Most tests use **one point inside the site** (see section 1). A site that
  straddles a boundary takes the value at that point.
- **Straight-line distances** in the score understate travel where roads are
  indirect.
- **Land use "Vacant"** is the County's 2025 classification. It doesn't mean
  for sale, available or free of constraints (slopes, wetlands, easements).
- **Flood risk** covers only FEMA's mapped 100-year floodplain.
- The **doctors' offices and clinics** list is commercial business data.
  Confirm the County's licence allows public display before the app goes
  public.
- **Live data.** Every layer except the ACS table is read live from its
  publisher. Scores can change when a publisher updates its data, for example
  after a SEPTA service change or a new child care certification.
