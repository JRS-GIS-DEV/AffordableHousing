# Changelog

All notable changes to the Affordable Housing Site Explorer, most recent first.

## 2026-12-16

- **Now on the web** at https://jrs-gis-dev.github.io/AffordableHousing/.
- **Sites Found starts folded** to a strip on the right, giving the map more
  room. Find Sites or a municipality profile opens it; the arrow folds it again.
- **Minimum Site** is now three buttons, **1+**, **5+** and **Custom**. Custom
  opens a box for any acreage.
- **Pop-up links** (EPA Report, Google Street View) sit on one row.
- Fixed a blank band that could appear under the app after opening a site.
- **Methodology** is written up in `METHODOLOGY.md`.

## 2026-12-15 (late night)

- **Map pop-ups redesigned:** a blue title band with the layer's icon and the
  place's name, the address by a pin, and links along the bottom: **EPA
  Report** on brownfields and **Google Street View** on every pop-up.
- **How to Use and Fit Score Method match Data Sources:** the same header, an
  intro banner, and each section in its own card. Fit Score shows its 100-point
  maximum by the title.
- **North arrow** is now a sharp arrow without the N.
- **Print Summary** spans the full width of the Site Summary.
- The red **‡ unreliable** mark on census figures is larger and easier to see.

## 2026-12-15 (night)

- **Data Sources window redesigned:** a dataset count, a search box, category
  tabs and tables you can sort by any column. Each dataset has its own icon,
  and last-updated dates show as tags.
- **Map pop-ups are larger**, with bigger text and a bigger close button, and
  every pop-up has a **Google Street View** link. On brownfields it sits at
  the right of the EPA record link.
- **How to Use, Data Sources and Fit Score Method open centred** on the screen.
- **Site Summary spacing:** Site Information, Parcel Details and Census Tract
  no longer touch the card edges and dividing line.

## 2026-12-15 (evening)

- **Site Summary restyled:** the panel's header and bottom edge carry the
  county swoops, each section has a shaded heading band, and the site
  details sit under **Site Information** and **Parcel Details**. Within ½
  Mile is its own shaded box, with each group's card tinted to match its map
  symbol. Access and Census Tract sit on white cards.

## 2026-12-15 (late)

- **Stores and bus stops no longer doubled or missing:** large map layers
  were loading some places twice and skipping others. SNAP and grocery
  stores and SEPTA stops now all load once, so Access counts and fit scores
  may change a little.
- **Within ½ Mile moves up:** it now sits above Access and Census Tract,
  its groups sit two to a row, and every group starts closed. Click a group
  to open it. Clicking a place's pin now makes that point flash on the map.
- **Census figures marked with a dagger:** a gray † means use with caution
  and a red ‡ means unreliable, explained under the table. The eye icon is
  gone.
- **Map pop-ups** open at the top right of the map itself, so they no
  longer cover the button that opens and closes Sites Found.

## 2026-12-15 (evening)

- **How reliable is each census figure:** the Census Tract section of the
  Site Summary shows each figure's margin of error, and marks figures that
  should be used with caution or are unreliable. Hover the eye icon at the
  top right of the section to see how they are judged. On the map, tracts
  whose figure is unreliable are lighter with a dotted edge.
- **Pop-ups open at the top right:** How to Use, Data Sources, Fit Score
  Method, the layer window and the boxes from clicking the map all open in
  the top right, under the banner.
- **Within ½ Mile:** place names are no longer all capitals, and empty
  groups show just their 0.
- **Parcels** are fainter, so the map beneath reads through.

## 2026-12-15 (afternoon)

- **How to Use:** a new button, left of Data Sources, opens a guide to
  looking up a site, finding sites, municipality profiles and the map.
- **Sites Found:** shows just Vacant Sites and Total Acres.
- **A tidier Site Summary:** the site details sit in two columns, and only
  the chips that apply are shown. Access and Census Tract sit side by side,
  with the label at the left and the figure at the right of each row.
- **Click an Access row to see it on the map:** click anywhere on a row,
  such as Bus stops, and those places blink on the map.
- **Within ½ Mile:** each place sits in its own box, and its pin is always
  showing. The road shed is always on the map.

## 2026-12-15

- **Rail lines on the map:** a new **SEPTA rail and Metro lines** layer,
  drawn as a railway with black cross-ties. Click a line for its name.
- **Bus routes:** "SEPTA routes" is now **Bus routes**, in green, with
  rail, Metro and trolley routes left out. Bus stops are the same green.
- **Amenities come on with the travel shed:** opening a site summary turns
  on every Amenities layer; Start Over turns them off again.
- **No more double counting:** HOME, LIHTC and County-invested sites each
  show once per project. HOME phases at one location are one point that adds
  up their units and dollars.
- **HOME is purple:** so it no longer looks like the highlighted site.
- **More room to review sites:** stepping through Sites Found folds the list
  to a strip on the right and doubles the Site Summary into two columns.
- **Parcels:** outlines are a little lighter.

## 2026-12-14 (evening)

- **Vacant land stands out:** it's now a solid Evergreen, no longer a faint
  fill that read as grey on the grey basemap.
- **Who made each dataset:** the Data Sources window has a **Created by**
  column, taken from each source's own credits. Where a source names no
  creator, the window says so and gives who publishes it.

## 2026-12-14 (later)

- **Within ½ Mile, by road:** the site summary lists LIHTC, HOME,
  County-invested and brownfield sites within half a mile along the street
  network, draws that half-mile road shed on the map, and counts transit,
  schools, food stores, child care and medical care under **Access**.
- **A cleaner Within ½ Mile panel:** each group is a card with a coloured
  count, places show their distance in a chip, a search box narrows the
  list by name, and a pin button beside each place shows it on the map.
  The shed toggle is now a switch.
- **Data Sources window:** a new header button lists every dataset the app
  uses, who publishes it, what it's used for, a link to it, and when it was
  last updated.

## 2026-12-14

- **A new look after the Navy & Gold mockup:** four cards side by side
  (filters, map, site summary, sites found), with County-coloured icons
  traced from the mockup's icon sheet and a hillside landscape in the
  bottom-right corner.
- **Filters sit under Cobalt header bars**, and the Find Sites and Clear
  buttons have icons.
- **The map has a locate-me button**, layers and zoom buttons stacked in
  the top left, and a north arrow.
- **Site summary is its own column.** When opened from the results list,
  ‹ › arrows step through the found sites. On narrower screens it floats
  over the map.
- **Sites Found shows its totals as tiles**, with Export CSV and Print
  buttons, the by-municipality table and a note card. It stays in place
  with a prompt until you run a search.
- **New Amenities layers**, all read live: SEPTA rail and Metro stations,
  routes and bus stops (DVRPC); supermarkets and stores accepting SNAP
  (USDA); stores accepting WIC; child care and early learning providers
  (PA DHS); hospitals; doctors' offices and clinics. Each shows the date
  its data was last updated. Layer groups now fold up.
- **Site summaries and municipality profiles cover the new amenities**,
  and the fit score now also counts bus stops, child care and medical
  care. The CSV export adds their distances.
- **Results open in a panel on the right** of the map instead of below
  the filters, so the left panel no longer scrolls. It follows the Find
  sites and Municipality tabs and closes with ×.
- **The layer list is a window** opened from a layers button on the map.
- **The map opens fitted to the county.**
- **Find sites ranks sites by fit:** each site gets a 0–100 score from
  distance to rail, grocery and schools, QCT/DDA status, and public sewer
  and water. A switch sorts the list by best fit or by size.
- **Estimated homes** for each site, in totals and in the CSV, from acres
  and an assumed density for its zoning. The densities are placeholders
  for HHS to set.
- **Publicly owned filter:** limit results to government and school land
  from the county assessment roll. The site summary shows the owner type.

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
