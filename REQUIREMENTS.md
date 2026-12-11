# Requirements

_Last updated: 2026-12-11_

## Audience
- **HHS housing staff** (client) and **municipal planners** in the county's 62 municipalities.
- Not, for now, the general public or outside developers.
- They need to see in one place what makes a site suitable and fundable for affordable housing.
  Today that information is spread across HUD, EPA/DEP, DVRPC and county sources.

## Goal
- **Find candidate sites** for affordable housing development in Montgomery County.
- Reporting on where HOME and LIHTC money has gone is secondary: those projects are context layers, not the purpose.
- **Current stage: a mockup** showing HHS what can be done, for a first client meeting.
  It is not a production app yet.

## Success criteria
- For the meeting: a working, County-branded viewer that shows the layers below with live data,
  and shows the click, filter, stats and export interactions convincingly enough for HHS to react to.
- Production success criteria: to be set with HHS after the meeting.

## Functional scope
### Must have (mockup)
- Map layers, each toggleable:
  - **Site-screening layers:** brownfields, vacant land, land use, zoning, public sewer and water service areas, FEMA flood zones.
  - **Funding and eligibility layers:** Opportunity Zones, HUD QCT / DDA, LIHTC properties, HOME-funded projects.
  - **Context layers:** transit (SEPTA) and services (schools, grocery), ACS housing demographics (cost burden, income, rent).
- **Parcel click → site summary:** acreage, land use, and flags (inside an OZ / QCT / flood zone / sewer area,
  brownfield nearby), plus nearby LIHTC and HOME projects.
- **Filter and search:** address and parcel search; filter for sites, e.g. vacant land over N acres inside an OZ.
- **Summary stats:** totals for the current filter (count and acres, by municipality),
  and a per-municipality profile (vacant acres, LIHTC units, HOME projects, OZ/QCT coverage).
- **Export / print:** CSV of matching sites; printable map.
- Branded with `montco-brand-gis` (Cobalt banner, white County logo, brand panels).

### Nice to have
- Proximity scoring (distance to transit, schools, grocery).
- Saved or shareable filter URLs.

### Constraints
- Vanilla HTML/CSS/JS with no build step, pinned CDNs, and a bare Node static server. Matches the sibling viewers (Leaflet + OpenFreeMap).
- Keyless, read-only public services only. The Census API key is used build-side only (ACS precomputed to static files).
- WCAG 2.2 AA.
- **HOME data:** HUD's *HOME Program Activity* point layer (quarterly; addresses from IDIS, which HUD notes are often unvalidated).
  Check it against the county's Action Plans and CAPERs.

## Open questions
- **Hosting and access:** a public URL, or login-restricted? Municipal users are outside the county network.
  This decides whether any internal HHS data can ever be shown.
- **Deadline:** none set; the mockup is for an upcoming client meeting.
- **Zoning:** does a compiled countywide zoning layer exist, or does zoning come only from 62 municipal ordinances?
- **Sewer and water service areas:** which agency's layer is authoritative?
- **Brownfields source:** EPA ACRES, PA DEP Land Recycling, or both?
- **Vacant land definition:** DVRPC land-use "vacant", county assessment class, or HHS's own list?
- Does HHS hold its own project or pipeline data (HOME, housing trust fund) that should replace or supplement HUD's?
