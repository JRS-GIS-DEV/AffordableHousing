# Changelog

All notable changes to the Affordable Housing Site Explorer, most recent first.

## 2026-12-11

First version: a mockup for HHS to react to, running locally.

- **A County-branded map of what makes a site suitable for affordable
  housing.** Layers come in three groups, each with a legend and a count:
  - **Site screening:** vacant land and land use (2025), zoning by
    category, public sewer and water service areas, FEMA flood zones and
    EPA brownfields.
  - **Funding and eligibility:** Opportunity Zones, Qualified Census
    Tracts and Difficult Development Areas (2026), LIHTC properties,
    HOME-funded activities and county-invested affordable housing.
  - **Context:** housing need by census tract, SEPTA rail and bus,
    schools, grocery stores, municipal boundaries and parcels.
- **Click any parcel for a site summary:**
  - the parcel's ID, address, size, land use, zoning and flood zone
  - tags for Opportunity Zone, QCT, DDA, sewer, water, floodplain and
    nearby brownfields
  - affordable housing within ½ mile
  - the nearest rail station, school and grocery store
  - the census tract's income, rent and renter cost burden

  The summary prints on its own.
- **Search by address or 12-digit parcel ID** to jump to a site and see
  its summary.
- **Find sites** filters the county's vacant land by:
  - municipality and minimum size
  - zoning category
  - Opportunity Zone, QCT or DDA
  - public sewer and water
  - outside the 100-year floodplain
  - distance to a rail station

  The results show totals and a breakdown by municipality, highlight the
  sites on the map and list the largest ones. They can be exported to CSV
  or printed.
- **Municipality profiles:**
  - vacant acres, including how many have public sewer
  - LIHTC, HOME and county-invested projects already there
  - the share of the municipality in each funding area
  - renter cost burden and income range
  - rail stations, schools and grocery stores

  Profiles can be exported to CSV or printed.
- **Housing need by census tract** from the Census Bureau's 2020–2024
  American Community Survey. It shows renter cost burden, income, rent
  and renter share, with a yearly refresh script.
