/* Affordable Housing Site Explorer: a mockup for Montgomery County HHS.

   Everything is read live from public, keyless services (county, HUD, EPA,
   FEMA, USDA FNS, DVRPC on ArcGIS; PA DHS on data.pa.gov) straight from the
   browser, except the ACS tract table, which scripts/build-acs.js writes to
   data/ because the Census API needs a key.

   Sections: config, helpers, data, map and layers, layer list, site summary,
   search, find sites, municipality profile, tabs and print. */
(() => {
  'use strict';

  /* ---------- Config: every endpoint lives here, so a renamed service is a one-line fix ---------- */
  const COUNTY = 'https://services1.arcgis.com/kOChldNuKsox8qZD/arcgis/rest/services';
  const MCGIS = 'https://gis.montcopa.org/arcgis/rest/services';
  const HUD = 'https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services';
  const DVRPC = 'https://arcgis.dvrpc.org/portal/rest/services/transportation';
  const SRC = {
    munis: COUNTY + '/Montgomery_County_Municipal_Boundaries/FeatureServer/0',
    parcels: MCGIS + '/Parcels/Montgomery_County_Parcels/FeatureServer/10',
    assess: COUNTY + '/Montgomery_County_Assessment_Data/FeatureServer/0',   // a table: PARCEL = parcels' TAXPIN
    address: COUNTY + '/Montgomery_County_Address_Points/FeatureServer/2',
    geocoder: MCGIS + '/Locators/Composite_Locator/GeocodeServer',   // the county's composite locator: keyless, CORS
    landuse: COUNTY + '/Montgomery_County_Land_Use_2025/FeatureServer/0',
    zoning: MCGIS + '/Zoning/Montgomery_County_Municipal_Zoning/FeatureServer/11',
    sewer: COUNTY + '/Existing_Sewer_Service_Areas/FeatureServer/2',
    water: COUNTY + '/Existing_Water_Service_Areas/FeatureServer/1',
    flood: 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28',
    floodExport: 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/export',
    brownfields: 'https://geopub.epa.gov/arcgis/rest/services/EMEF/efpoints/MapServer/5',
    oz: HUD + '/Opportunity_Zones/FeatureServer/13',
    qct: HUD + '/QUALIFIED_CENSUS_TRACTS_2026/FeatureServer/0',
    dda: HUD + '/Difficult_Development_Areas_2026/FeatureServer/0',
    lihtc: HUD + '/LIHTC/FeatureServer/0',
    home: HUD + '/HOME_Program_Activity/FeatureServer/0',
    invested: COUNTY + '/MontCo_Invested_Affordable_Housing/FeatureServer/3',
    /* Amenities. The county's own grocery (2022), rail (2023) and bus (2023) layers were too old to use. */
    rail: DVRPC + '/passengerrailstations/FeatureServer/0',
    railLines: DVRPC + '/passengerrail/FeatureServer/0',
    bus: DVRPC + '/septa_transitroutes/FeatureServer/0',   // every SEPTA route; RAIL_ROUTES are taken out of it
    busStops: DVRPC + '/septa_transitstops/FeatureServer/0',   // one row per stop, route and direction
    schools: COUNTY + '/Montgomery_County_Schools/FeatureServer/0',
    streets: MCGIS + '/Streets/Montgomery_County_Streets/FeatureServer/9',   // 911 centerline: roadway distance in the site summary
    snap: 'https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0',   // USDA FNS
    wic: COUNTY + '/SNAP_or_WIC_Retailers/FeatureServer/0',   // no live WIC source exists; the county's copy of the state list
    childcare: 'https://data.pa.gov/resource/ajn5-kaxt.json',   // PA DHS certified providers (Socrata), refreshed monthly
    childcareMeta: 'https://data.pa.gov/api/views/metadata/v1/ajn5-kaxt',
    hospitals: COUNTY + '/Montgomery_County_Hospitals/FeatureServer/0',
    /* A commercial business list (it carries employee counts and sales volume): only name and address are read.
       Confirm the county's licence allows public display before this app goes public. */
    clinics: COUNTY + '/Doctors_Clinics/FeatureServer/1',
    acs: 'data/acs-tracts.geojson',
  };
  /* SEPTA's rail, Metro and trolley routes in the routes layer, left out of Bus routes. Bus stand-ins ("T4 BUS",
     "D1 BUS") and owls ("L1 OWL") stay. Check this list when SEPTA renames its lines. */
  const RAIL_ROUTES = ['MFL', 'L1', 'B1', 'B2', 'B3', 'M1', 'T1', 'T2', 'T3', 'T4', 'T5', 'D1', 'D2', 'G1'];
  const GROCERY_TYPES = ['Supermarket', 'Super Store', 'Grocery Store'];   // USDA store types that count as a grocery
  const VACANT_CODE = 19;               // Land Use 2025 class "Vacant"
  const NEARBY_MI = 0.5;
  const COUNTY_BOUNDS = [[39.977, -75.6966], [40.4471, -75.015]];   // the municipal boundaries' own extent

  /* Fit score for Find sites: points per factor, summing to 100. Distance factors are [points, full points within
     (miles), none beyond (miles)], with a straight line between. Placeholder weights for HHS to set. */
  const SCORE_DIST = { rail: [15, 0.5, 2], busStops: [10, 0.25, 1], grocery: [15, 0.5, 2], schools: [10, 0.5, 2],
    childcare: [10, 0.5, 2], medical: [5, 0.5, 2] };
  const SCORE = { qctDda: 15, sewer: 10, water: 10 };
  const DIST_LABEL = { rail: 'rail station', busStops: 'bus stop', grocery: 'grocery', schools: 'school',
    childcare: 'child care', medical: 'hospital or doctor', snap: 'SNAP store' };
  /* Estimated homes = acres x BUILDABLE x homes per acre for the zoning category. Placeholder densities, not read
     from any ordinance; a category not listed is assumed to allow no housing. */
  const DENSITY = { 'Residential': 6, 'Mixed Use': 15 };
  const BUILDABLE = 0.75;
  /* Assessment land-use codes for government and school property, and the owner type each mostly holds. */
  const OWNER_TYPES = { 9910: 'Federal', 9920: 'State', 9930: 'County', 9940: 'Municipal', 9950: 'School district',
    9960: 'School district', 9970: 'School district', 9980: 'College', 9990: 'School district' };
  const ownerType = (code) => (/^99\d\d$/.test(code) ? OWNER_TYPES[code] || 'Public' : null);
  /* Services that don't filter by county get this box, then are clipped to the municipal boundaries. */
  const ENV = { geometry: '-75.72,39.98,-75.0,40.48', geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' };

  /* County brand colours and tints of them (CLAUDE.md: no new hues). */
  const C = { cobalt: '#03425c', marigold: '#fab223', frost: '#a9dcd6', evergreen: '#223f33', gray: '#999999', linen: '#f4e3cf' };
  /* Food stores on the map: the symbol says the store type, and a Marigold ring says it also takes WIC. */
  const STORE_KINDS = {
    grocery: { label: 'Supermarket or grocery store', shape: 'cart', fill: C.evergreen },
    convenience: { label: 'Convenience store', shape: 'store', fill: C.cobalt },
    other: { label: 'Specialty store, market or other', shape: 'basket', fill: '#4e655c' },   // Evergreen with 20% white
  };
  let storesWicOk = true;   // false when the WIC list did not load, so the map has no rings
  const ZONING = {
    'Residential': '#fdd17b', 'Mixed Use': '#e09b10', 'Commercial': '#6f93a3', 'Business Park/Office': '#b9cbd3',
    'Industrial': '#8c8c8c', 'Institutional': '#a9dcd6', 'Open Space/Recreation': '#8fa199', 'No Data': '#f4e3cf',
  };
  const ACS_RAMP = ['#e8f4f2', '#a9dcd6', '#5fa3b0', '#2b6f8c', '#03425c'];   // Frost to Cobalt
  const ACS_VARS = {
    rentBurdenPct: { label: 'Renters paying 30%+ of income on rent', fmt: (v) => v + '%' },
    severeBurdenPct: { label: 'Renters paying 50%+ of income on rent', fmt: (v) => v + '%' },
    medIncome: { label: 'Median household income', fmt: (v) => usd(v) },
    medRent: { label: 'Median gross rent', fmt: (v) => usd(v) },
    renterPct: { label: 'Share of homes renter-occupied', fmt: (v) => v + '%' },
  };

  /* ---------- Helpers ---------- */
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* Addresses and towns in normal case, not capitals: "100 W MAIN ST" reads "100 W Main St". Directions, the state,
     route prefixes and unit letters stay capitals; ordinals go lower ("2ND" reads "2nd"). */
  const ADDR_CAPS = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW', 'PA', 'US', 'SR', 'PO']);
  const addr = (v) => (v == null ? v : String(v).replace(/[A-Za-z0-9]+(?:'[A-Za-z]+)*/g, (w) => {
    const u = w.toUpperCase();
    if (ADDR_CAPS.has(u)) return u;
    if (/^\d/.test(w)) return /^\d+(ST|ND|RD|TH)$/.test(u) ? w.toLowerCase() : u;   // 2nd, but 12B and #104 as written
    return (u[0] + w.slice(1).toLowerCase()).replace(/^(Mc|O')([a-z])/, (m, a, b) => a + b.toUpperCase());   // McKean, O'Neill
  }));
  /* Place names in all capitals read in normal case too; a name already in mixed case is left as its source wrote it. */
  const nameCase = (v) => (v && /[A-Z]/.test(v) && v === String(v).toUpperCase() ? addr(v) : v);
  /* Icons come from the traced sprite (assets/icons.svg, built by scripts/trace). */
  const icon = (name) => `<svg class="ico" aria-hidden="true" focusable="false"><use href="assets/icons.svg#i-${name}"/></svg>`;
  const num = (v, d = 0) => (v == null || !Number.isFinite(+v) ? '—' : (+v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));
  const usd = (v) => (v == null || !Number.isFinite(+v) ? '—' : '$' + Math.round(+v).toLocaleString('en-US'));
  const acresOf = (f) => turf.area(f) / 4046.8564;
  const mi = (a, b) => turf.distance(a, b, { units: 'miles' });

  /* POST so long geometries never hit URL limits; a form POST is a CORS "simple request", so no preflight.
     ArcGIS answers a bad query with HTTP 200 and an error body, so check for it. */
  async function query(url, params) {
    const body = new URLSearchParams({ where: '1=1', outFields: '*', outSR: '4326', f: 'geojson', ...params });
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(url + '/query', { method: 'POST', body, signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.error) throw new Error(j.error.message || 'query error');
      return j;
    } finally { clearTimeout(t); }
  }
  /* The county geocoder: suggest as the user types, then resolve the chosen suggestion's magicKey to a point.
     Like /query, a rejected request comes back as HTTP 200 with an error body. */
  async function locate(op, params) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(SRC.geocoder + '/' + op + '?' + new URLSearchParams({ f: 'json', ...params }), { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.error) throw new Error(j.error.message || 'locator error');
      return j;
    } finally { clearTimeout(t); }
  }
  /* Pages past maxRecordCount. resultOffset is only sent after the first page: the parcel
     service returns nothing for some paged spatial queries (see the services memo).
     A layer that needs more than one page is paged in ID order: unordered pages overlap, repeating some rows and
     skipping as many (SNAP stores lost about 370 of 1,577, bus stops about 1,650 of 12,314). A layer that fits in
     one page costs no extra request. If the ID field can't be read or ordering is refused, the pages go unordered
     as before, and repeats are dropped by ID where the service returns one. */
  const oidFields = new Map();
  function oidField(url) {
    if (!oidFields.has(url)) oidFields.set(url, (async () => {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
      try {
        const j = await (await fetch(url + '?f=json', { signal: ctl.signal })).json();
        return j.objectIdField || ((j.fields || []).find((f) => f.type === 'esriFieldTypeOID') || {}).name || null;
      } catch (err) { return null; } finally { clearTimeout(t); }
    })());
    return oidFields.get(url);
  }
  async function queryAll(url, params) {
    const more = (j) => j.exceededTransferLimit || (j.properties && j.properties.exceededTransferLimit);
    async function pages(p, first) {
      const feats = [];
      let offset = 0;
      for (let i = 0; i < 25; i++) {
        const j = i === 0 && first ? first : await query(url, offset ? { ...p, resultOffset: String(offset) } : p);
        const got = j.features || [];
        feats.push(...got);
        if (!more(j) || !got.length) break;
        offset += got.length;
      }
      return feats;
    }
    const first = await query(url, params);
    let feats = null;
    if (more(first) && (first.features || []).length && !params.orderByFields) {
      const oid = await oidField(url);
      if (oid) feats = await pages({ ...params, orderByFields: oid }).catch((err) => { console.warn(err); return null; });
    }
    if (!feats) feats = await pages(params, first);
    const seen = new Set();
    return { type: 'FeatureCollection', features: feats.filter((f) => {
      if (!f.geometry) return false;
      if (f.id == null) return true;
      if (seen.has(f.id)) return false;
      seen.add(f.id); return true;
    }) };
  }
  /* Socrata (data.pa.gov) GET. Filters are fixed strings in code, never user input. Rows become GeoJSON points
     from pointCol; rows without a point are dropped. */
  async function socrata(url, params, pointCol) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(url + '?' + new URLSearchParams(params), { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const rows = await r.json();
      return { type: 'FeatureCollection', features: rows.filter((p) => p[pointCol] && p[pointCol].coordinates).map((p) => {
        const geometry = p[pointCol];
        delete p[pointCol];
        return { type: 'Feature', geometry, properties: p };
      }) };
    } finally { clearTimeout(t); }
  }
  /* When a source last changed: ArcGIS layers report it in editingInfo, Socrata in its metadata. Some services
     (DVRPC's) report nothing, and then no date is shown. */
  async function asOfMs(src) {
    const r = await fetch(src === 'childcare' ? SRC.childcareMeta : SRC[src] + '?f=json');
    const j = await r.json();
    const ms = src === 'childcare' ? Date.parse(j.dataUpdatedAt) : j.editingInfo && (j.editingInfo.dataLastEditDate || j.editingInfo.lastEditDate);
    return Number.isFinite(ms) ? ms : null;
  }
  async function asOfDate(src) {
    const ms = await asOfMs(src);
    return ms == null ? null : new Date(ms).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
  const atPoint = (lng, lat) => ({ geometry: lng + ',' + lat, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' });

  /* Bounding-box prefilter, then the exact test. */
  const bboxOf = (f) => f._bb || (f._bb = turf.bbox(f));
  function polysAt(fc, xy) {
    if (!fc) return [];
    const [x, y] = xy;
    return fc.features.filter((f) => {
      const b = bboxOf(f);
      return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && turf.booleanPointInPolygon(xy, f);
    });
  }
  const within = (fc, xy, miles) => (fc ? fc.features.filter((f) => mi(xy, f.geometry.coordinates) <= miles) : []);
  /* Ranks by a flat-earth distance (fine at county scale, and fast enough for ~1,000 sites x ~7,000 bus stops),
     then measures the winner properly. */
  const KX = Math.cos((40.2 * Math.PI) / 180);
  function nearest(fc, xy) {
    let best = null, d = Infinity;
    if (fc) for (const f of fc.features) {
      const c = f.geometry.coordinates, dx = (c[0] - xy[0]) * KX, dy = c[1] - xy[1], k = dx * dx + dy * dy;
      if (k < d) { d = k; best = f; }
    }
    return best ? { f: best, d: mi(xy, best.geometry.coordinates) } : null;
  }

  /* ---------- Roadway distance ---------- */
  /* The site summary measures along the county's 911 street centerline, not in a straight line. Its segments break
     at intersections and carry a z-level at each end, so an overpass doesn't join the road under it. Limited-access
     highways (NENA class Primary) and their ramps are left out: nobody walks them. Distance runs from the point where
     the site, and each place, meets its nearest road; the short leg off the road isn't added. Everything is worked in
     flat local miles around the site, good to well under a metre at this scale. */
  const NET_FETCH_MI = NEARBY_MI + 0.3;   // roads, and candidate places, this far out in a straight line
  const SHED_BUFFER_MI = 300 / 5280;      // the shed drawn on the map: reachable roads widened by 300 ft
  const MI_LAT = 69.05, MI_LNG = 69.05 * KX;
  /* The WIC list has no store type and its own geocoding, up to a few hundred feet off USDA's. A WIC store matches
     the nearest SNAP store within ½ mile that shares its first name word (3+ letters) or its store number. */
  const storeKey = (name) => {
    const u = String(name || '').toUpperCase().replace(/[^A-Z0-9# ]/g, '');
    return { w: u.split(' ').find((x) => x.length > 2) || '', n: (u.match(/\d{2,}/) || [''])[0] };
  };
  function wicMatch(w, feats) {
    const [x, y] = w.geometry.coordinates, kw = storeKey(w.properties.Store_Name);
    let best = null, bd = 0.5;
    for (const f of feats) {
      const [fx, fy] = f.geometry.coordinates, d = Math.hypot((fx - x) * MI_LNG, (fy - y) * MI_LAT);
      if (d > bd) continue;
      const ks = storeKey(f.properties.Store_Name);
      if ((kw.n && kw.n === ks.n) || (kw.w && kw.w === ks.w)) { best = f; bd = d; }
    }
    return best;
  }
  function storeKind(p) {
    if (GROCERY_TYPES.includes(p.Store_Type)) return 'grocery';
    if (p.Store_Type === 'Convenience Store') return 'convenience';
    if (p.Store_Type) return 'other';
    return /farm/i.test(p.Store_Name || '') ? 'other' : 'grocery';   // an unmatched WIC store: by name, nearly all supermarkets
  }
  async function roadNet(xy) {
    const dx = NET_FETCH_MI / MI_LNG, dy = NET_FETCH_MI / MI_LAT;
    const fc = await queryAll(SRC.streets, { where: "RoadClass IS NULL OR RoadClass NOT IN ('Primary', 'Ramp')", outFields: 'From_ZLEV,To_ZLEV',
      geometry: [xy[0] - dx, xy[1] - dy, xy[0] + dx, xy[1] + dy].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects', geometryPrecision: '7' });
    const P = ([lng, lat]) => [(lng - xy[0]) * MI_LNG, (lat - xy[1]) * MI_LAT];
    const ids = new Map(), adj = [], edges = [];
    const node = (c, z) => {
      const k = c[0].toFixed(6) + ',' + c[1].toFixed(6) + ',' + (z || 0);
      let i = ids.get(k);
      if (i === undefined) { i = adj.length; ids.set(k, i); adj.push([]); }
      return i;
    };
    for (const f of fc.features) {
      const g = f.geometry, parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      parts.forEach((ll, pi) => {
        if (ll.length < 2) return;
        const pts = ll.map(P), cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        const a = node(ll[0], pi === 0 ? f.properties.From_ZLEV : 0);
        const b = node(ll[ll.length - 1], pi === parts.length - 1 ? f.properties.To_ZLEV : 0);
        const e = { a, b, ll, pts, cum, len: cum[cum.length - 1] };
        edges.push(e); adj[a].push([b, e.len]); adj[b].push([a, e.len]);
      });
    }
    return edges.length ? { P, adj, edges } : null;
  }
  /* The nearest point on the network to p (local miles): its edge and how far along it. */
  function snap(net, p) {
    let best = null, bd = Infinity;
    for (const e of net.edges) {
      const q = e.pts;
      for (let i = 1; i < q.length; i++) {
        const x1 = q[i - 1][0], y1 = q[i - 1][1], vx = q[i][0] - x1, vy = q[i][1] - y1, L2 = vx * vx + vy * vy;
        const t = L2 ? Math.max(0, Math.min(1, ((p[0] - x1) * vx + (p[1] - y1) * vy) / L2)) : 0;
        const ex = x1 + t * vx - p[0], ey = y1 + t * vy - p[1], d = ex * ex + ey * ey;
        if (d < bd) { bd = d; best = { e, s: e.cum[i - 1] + t * Math.sqrt(L2) }; }
      }
    }
    return best;
  }
  /* Shortest road distance from a snapped start to every node, out to NEARBY_MI (Dijkstra; a few thousand nodes). */
  function walk(net, from) {
    const n = net.adj.length, dist = new Float64Array(n).fill(Infinity), done = new Uint8Array(n);
    dist[from.e.a] = from.s;
    dist[from.e.b] = Math.min(dist[from.e.b], from.e.len - from.s);
    for (;;) {
      let u = -1, du = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < du) { du = dist[i]; u = i; }
      if (u < 0 || du > NEARBY_MI) break;
      done[u] = 1;
      for (const [v, w] of net.adj[u]) if (du + w < dist[v]) dist[v] = du + w;
    }
    return dist;
  }
  function roadMi(route, q) {
    const { dist, from } = route;
    let d = Math.min(dist[q.e.a] + q.s, dist[q.e.b] + q.e.len - q.s);
    if (q.e === from.e) d = Math.min(d, Math.abs(q.s - from.s));
    return d;
  }
  /* The part of an edge between two distances along it, as lng/lat. */
  function slice(e, s0, s1) {
    const at = (s) => {
      let i = 1;
      while (i < e.cum.length - 1 && e.cum[i] < s) i++;
      const seg = e.cum[i] - e.cum[i - 1], t = seg ? (s - e.cum[i - 1]) / seg : 0, p = e.ll[i - 1], q = e.ll[i];
      return [[p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])], i];
    };
    const [p0, i0] = at(s0), [p1, i1] = at(s1);
    return [p0, ...e.ll.slice(i0, i1), p1];
  }
  /* Every stretch of road reachable within NEARBY_MI, as lng/lat lines: an edge can be reached from either end
     (or from the start, if it's on it) and is cut where the half mile runs out. */
  function reached(route) {
    const { net, dist, from } = route, R = NEARBY_MI, out = [];
    for (const e of net.edges) {
      const iv = [];
      if (R - dist[e.a] > 0) iv.push([0, Math.min(e.len, R - dist[e.a])]);
      if (R - dist[e.b] > 0) iv.push([Math.max(0, e.len - (R - dist[e.b])), e.len]);
      if (e === from.e) iv.push([Math.max(0, from.s - R), Math.min(e.len, from.s + R)]);
      iv.sort((x, y) => x[0] - y[0]);
      const merged = [];
      for (const v of iv) {
        const last = merged[merged.length - 1];
        if (last && v[0] <= last[1]) last[1] = Math.max(last[1], v[1]); else merged.push(v);
      }
      for (const [s0, s1] of merged) if (s1 > s0) out.push(slice(e, s0, s1));
    }
    return out;
  }
  /* Roads around a site, walked out from it: { net, from, dist }, or null if the street service didn't answer. */
  async function routeFrom(xy) {
    const net = await roadNet(xy);
    if (!net) return null;
    const from = snap(net, net.P(xy));
    return { net, from, dist: walk(net, from) };
  }
  /* Places in fc within NEARBY_MI by road, nearest first, as [feature, miles]. */
  const byRoad = (route, fc, xy) => within(fc, xy, NET_FETCH_MI)
    .map((f) => [f, roadMi(route, snap(route.net, route.net.P(f.geometry.coordinates)))])
    .filter(([, d]) => d <= NEARBY_MI).sort((x, y) => x[1] - y[1]);
  /* The shed: reachable roads widened into an area. Falls back to the bare lines if the buffer fails. */
  function shedShape(route) {
    const lines = reached(route);
    if (!lines.length) return null;
    const ml = turf.multiLineString(lines);
    try { return turf.buffer(ml, SHED_BUFFER_MI, { units: 'miles', steps: 4 }) || ml; } catch { return ml; }
  }
  /* ---------- end roadway distance ---------- */

  /* CSV with a spreadsheet-formula guard on text cells (numbers, including negative longitudes, pass as-is). */
  function csvCell(v) {
    if (v == null) return '';
    if (typeof v === 'number') return String(v);
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv(name, rows) {
    const text = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Data: each source loads once, on first use ---------- */
  /* One feature per project. The sources repeat a project: HOME has a row per funding activity and per phase,
     LIHTC re-lists a property (its repeat has no service year, 8888), and the county layer entered one project
     twice at two addresses. keyOf(properties, feature) groups the rows; merge(rows) gives the one kept, whose point is the first row's. */
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function onePerProject(fc, keyOf, merge) {
    const groups = new Map();
    for (const f of fc.features) { const k = keyOf(f.properties, f); groups.has(k) ? groups.get(k).push(f) : groups.set(k, [f]); }
    return { ...fc, features: [...groups.values()].map((fs) => (fs.length === 1 ? fs[0]
      : { ...fs[0], properties: merge(fs.map((f) => f.properties)) })) };
  }
  const maxOf = (rows, k) => Math.max(...rows.map((p) => +p[k] || 0));
  /* HOME: grouped by the point HUD geocoded (a project's phases share one). Rows at one address fund the same units
     again, so they count once (the most a row gives); different addresses (Lot #1, Lot 3) are separate phases and
     add up. Dollars always add up. The name is what the phases share ("PHFA MF - Montgomery Park"), or else the
     longest, the most specific ("GLORIA DEI TOWERS - REHABILITATION" over "REHABILITATION"). */
  const homeKey = (p, f) => f.geometry.coordinates.map((c) => c.toFixed(5)).join();
  function mergeHome(rows) {
    const byAddr = new Map();
    for (const p of rows) { const k = norm(p.ADDRESS); byAddr.has(k) ? byAddr.get(k).push(p) : byAddr.set(k, [p]); }
    const units = (k) => [...byAddr.values()].reduce((a, rs) => a + maxOf(rs, k), 0);
    const names = rows.map((p) => String(p.NAME || '').trim()), words = names.map((n) => n.split(/\s+/));
    let n = 0;
    while (words.every((w) => w[n] !== undefined && w[n].toLowerCase() === words[0][n].toLowerCase())) n++;
    const shared = words[0].slice(0, n).join(' ').replace(/[\s,:-]+$/, '');
    return { ...rows[0], NAME: shared.split(' ').length >= 2 ? shared : names.reduce((a, b) => (b.length > a.length ? b : a)),
      ADDRESS: byAddr.size > 1 ? rows.map((p) => p.ADDRESS).reduce((a, b) => (b.length < a.length ? b : a)) : rows[0].ADDRESS,
      TOTAL_UNITS: units('TOTAL_UNITS'), TOTAL_HOME_UNITS: units('TOTAL_HOME_UNITS'),
      TOTAL_HOME_FUND: rows.reduce((a, p) => a + (+p.TOTAL_HOME_FUND || 0), 0),
      COMPLETED_DT: rows.map((p) => p.COMPLETED_DT).filter(Boolean).sort((x, y) => Date.parse(y) - Date.parse(x))[0] || null,   // "MM/DD/YYYY" text
      activities: rows.length };
  }
  const LOADERS = {
    munis: () => queryAll(SRC.munis, { outFields: 'Muni_Short_Name', maxAllowableOffset: '0.00005', geometryPrecision: '6' }),
    oz: () => queryAll(SRC.oz, { where: "STATE='42' AND COUNTY='091'", outFields: 'GEOID10,TRACT' }),
    qct: () => queryAll(SRC.qct, { where: "STATE='42' AND COUNTY='091'", outFields: 'GEOID,NAME' }),
    dda: async () => clipPolys(await queryAll(SRC.dda, { ...ENV, outFields: 'ZCTA5,DDA_NAME,DDA_TYPE' })),
    /* LIHTC: same address and unit count is one property (different counts are separate phases); keep the dated row. */
    lihtc: async () => onePerProject(await queryAll(SRC.lihtc, { where: "STATE2KX='42' AND CNTY2KX='91'",
      outFields: 'PROJECT,PROJ_ADD,PROJ_CTY,N_UNITS,LI_UNITS,YR_PIS,YR_ALLOC,NON_PROF,TRGT_ELD,TRGT_FAM' }),
      (p) => (p.PROJ_ADD ? norm(p.PROJ_ADD) + '|' + norm(p.PROJ_CTY) + '|' + p.N_UNITS : Math.random()),
      (rows) => rows.find((p) => p.YR_PIS && p.YR_PIS !== 8888 && p.YR_PIS !== 9999) || rows[0]),
    home: async () => onePerProject(await clipPoints(await queryAll(SRC.home, { ...ENV, where: "STATE='PA'",
      outFields: 'NAME,ADDRESS,CITY,ZIP,GRANTEE,TOTAL_HOME_FUND,TOTAL_UNITS,TOTAL_HOME_UNITS,COMPLETED_DT' })),
      homeKey, mergeHome),
    invested: async () => onePerProject(await queryAll(SRC.invested, { outFields: 'Project_Name,Address,Number_of_Units,Senior__Multi_family', orderByFields: 'OBJECTID' }),
      (p) => norm(p.Project_Name), (rows) => rows[0]),
    brownfields: () => queryAll(SRC.brownfields, { where: "state_code='PA' AND county_name='MONTGOMERY'",
      outFields: 'primary_name,location_address,city_name,pgm_sys_id,facility_url' }),
    /* Amenities that a border site might reach across the county line load for the whole ENV box; the map
       clips what it draws to the county (def.clip), but distances use everything. */
    rail: () => queryAll(SRC.rail, { ...ENV, where: "operator='SEPTA'", outFields: 'station,line,type' }),
    railLines: () => queryAll(SRC.railLines, { ...ENV, where: "operator LIKE '%SEPTA%'", outFields: 'line_name,type',
      maxAllowableOffset: '0.0002', geometryPrecision: '5' }),
    bus: () => queryAll(SRC.bus, { ...ENV, where: `lineabbr NOT IN (${RAIL_ROUTES.map((r) => `'${r}'`).join(',')})`, outFields: 'lineabbr,linename', maxAllowableOffset: '0.0004', geometryPrecision: '5' }),
    busStops: async () => {   // about 12,300 rows (2 MB): merged to one point per stop, listing its routes
      const fc = await queryAll(SRC.busStops, { ...ENV, outFields: 'stopid,stopname,lineabbr', geometryPrecision: '5' });
      const stops = new Map();
      for (const f of fc.features) {
        const p = f.properties, s = stops.get(p.stopid);
        if (s) s.routes.add(p.lineabbr);
        else stops.set(p.stopid, { geometry: f.geometry, name: p.stopname, routes: new Set([p.lineabbr]) });
      }
      return { type: 'FeatureCollection', features: [...stops.values()].map((s) => ({ type: 'Feature', geometry: s.geometry,
        properties: { name: s.name, routes: [...s.routes].filter(Boolean).sort((a, b) => String(a).localeCompare(String(b), 'en', { numeric: true })).join(', ') } })) };
    },
    schools: () => queryAll(SRC.schools, { where: "Status='Open'", outFields: 'Name,Type,School_Level,District' }),
    snap: () => queryAll(SRC.snap, { ...ENV, where: "State='PA'", outFields: 'Store_Name,Store_Street_Address,City,Store_Type' }),
    grocery: async () => { const s = await getData('snap'); return { type: 'FeatureCollection', features: s.features.filter((f) => GROCERY_TYPES.includes(f.properties.Store_Type)) }; },
    wic: () => queryAll(SRC.wic, { where: "SNAP_WIC='WIC'", outFields: 'Store_Name,FullAdress,City' }),
    /* The map's one store layer: every SNAP store with its type, flagged where it also takes WIC. A WIC store with
       no SNAP match (see wicMatch) is added as its own point. Access counts and scoring still use the three lists above. */
    stores: async () => {
      const [snap, wic] = await Promise.all([getData('snap'), getData('wic').catch(() => null)]);
      const feats = snap.features.filter((f) => f.geometry)
        .map((f) => ({ ...f, properties: { ...f.properties, kind: storeKind(f.properties), wic: false } }));
      for (const w of wic ? wic.features : []) {
        if (!w.geometry) continue;
        const m = wicMatch(w, feats);
        if (m) { m.properties.wic = true; continue; }
        const p = { Store_Name: w.properties.Store_Name, Store_Street_Address: w.properties.FullAdress, City: '', Store_Type: null, wic: true };
        feats.push({ type: 'Feature', geometry: w.geometry, properties: { ...p, kind: storeKind(p) } });
      }
      storesWicOk = !!wic;
      return { type: 'FeatureCollection', features: feats };
    },
    /* Never email or phone, though the dataset has both. */
    childcare: () => socrata(SRC.childcare, { $select: 'facility_name,provider_type,facility_address,facility_city,star_level,capacity,geocoded_column',
      $where: 'within_box(geocoded_column, 40.48, -75.72, 39.98, -75.0)', $limit: '5000' }, 'geocoded_column'),
    hospitals: () => queryAll(SRC.hospitals, { outFields: 'Name,Type,Address,City' }),
    clinics: () => queryAll(SRC.clinics, { outFields: 'CONAME,ADDR,CITY' }),
    medical: async () => {   // hospitals and doctors together, for "nearest"; either alone will do
      const [h, c] = await Promise.allSettled([getData('hospitals'), getData('clinics')]);
      if (h.status === 'rejected' && c.status === 'rejected') throw h.reason;
      return { type: 'FeatureCollection', features: [h, c].flatMap((r) => (r.status === 'fulfilled' ? r.value.features : [])) };
    },
    vacant: () => queryAll(SRC.landuse, { where: 'MC_LU=' + VACANT_CODE, outFields: 'OBJECTID,Acres', maxAllowableOffset: '0.00002', geometryPrecision: '6' }),
    sewer: () => queryAll(SRC.sewer, { outFields: 'OBJECTID', maxAllowableOffset: '0.00005', geometryPrecision: '6' }),
    water: () => queryAll(SRC.water, { outFields: 'OBJECTID', maxAllowableOffset: '0.00005', geometryPrecision: '6' }),
    zoning: () => queryAll(SRC.zoning, { outFields: 'Code,Name,Category,Municipality', maxAllowableOffset: '0.00005', geometryPrecision: '6' }),
    acs: async () => { const r = await fetch(SRC.acs); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
    luInfo: async () => {   // the county's own land-use classes and colours, read from the service
      const r = await fetch(SRC.landuse + '?f=json');
      const j = await r.json();
      const out = {};
      for (const u of (j.drawingInfo && j.drawingInfo.renderer.uniqueValueInfos) || []) {
        const c = u.symbol && u.symbol.color;
        out[u.value] = { label: u.label, color: c ? `rgb(${+c[0] | 0},${+c[1] | 0},${+c[2] | 0})` : C.gray };   // numbers only: it lands in a style attribute
      }
      return out;
    },
  };
  const CACHE = {};
  const getData = (name) => CACHE[name] || (CACHE[name] = LOADERS[name]().catch((e) => { delete CACHE[name]; throw e; }));

  async function clipPoints(fc) {
    const m = await getData('munis');
    return { type: 'FeatureCollection', features: fc.features.filter((f) => polysAt(m, f.geometry.coordinates).length) };
  }
  async function clipPolys(fc) {
    const m = await getData('munis');
    return { type: 'FeatureCollection', features: fc.features.filter((f) => m.features.some((g) => turf.booleanIntersects(f, g))) };
  }
  /* For drawing only. Lines are kept when any vertex is in the county: much cheaper than a full intersect test. */
  async function clipFc(fc) {
    const type = fc.features.length ? fc.features[0].geometry.type : '';
    if (type === 'Point') return clipPoints(fc);
    if (!/LineString$/.test(type)) return clipPolys(fc);
    const m = await getData('munis');
    return { type: 'FeatureCollection', features: fc.features.filter((f) => turf.coordAll(f).some((c, i) => i % 4 === 0 && polysAt(m, c).length)) };
  }

  /* ---------- Map ---------- */
  /* zoomSnap 0.25 lets the opening view fill the map instead of falling back a whole zoom step. */
  const map = L.map('map', { zoomControl: false, minZoom: 9, maxZoom: 20, zoomSnap: 0.25, preferCanvas: false });
  /* Map popups dock at the top right of the map frame, clear of the side panels and their collapse button, instead
     of over the point clicked. Leaflet still opens, fills and closes them; this only moves them out of the map pane
     (whose transform would pin a fixed element to the map) and switches off positioning and auto-pan. Leaflet 1.9.4
     internals: re-check on a Leaflet upgrade. The dock carries leaflet-container so Leaflet's popup CSS applies. */
  const popupDock = document.createElement('div');
  popupDock.className = 'leaflet-container popup-dock';
  document.querySelector('.map-wrap').append(popupDock);   // beside #map, not in a pane
  L.Popup.include({ getPane: () => popupDock, _updatePosition() {}, _animateZoom() {}, _adjustPan() {} });
  L.Popup.mergeOptions({ maxWidth: 440, minWidth: 220 });   // wide enough for the link row on one line; the dock's CSS max-width still wins on small maps
  /* Every popup's footer ends with a Google Street View link at its point (the clicked spot, for a line). Keyless Maps
     URL; Leaflet rewrites the content on each open, so the link is added once per opening. */
  map.on('popupopen', (e) => {
    const ll = e.popup.getLatLng(), foot = e.popup.getElement() && e.popup.getElement().querySelector('.pop-foot');
    if (!ll || !foot || foot.querySelector('.sv-link')) return;
    const a = document.createElement('a');
    a.className = 'sv-link';
    a.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll.lat.toFixed(6)},${ll.lng.toFixed(6)}`;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.innerHTML = icon('globe') + '<span>Google Street View</span>';
    foot.append(a);
    e.popup._updateLayout();   // Leaflet sized the popup before the link was here: measure again so the links share a row
  });
  map.fitBounds(COUNTY_BOUNDS, { padding: [12, 12] });
  L.control.zoom({ position: 'topleft', zoomInText: icon('plus'), zoomOutText: icon('minus') }).addTo(map);
  L.control.scale({ position: 'bottomleft', metric: false }).addTo(map);
  [['context', 405], ['zones', 410], ['flood', 415], ['elig', 420], ['shed', 425], ['sites', 430], ['matches', 435], ['parcels', 440], ['bounds', 445], ['highlight', 450], ['dots', 455]]
    .forEach(([name, z]) => { map.createPane(name).style.zIndex = z; });

  /* Basemap: OpenFreeMap's keyless Positron vector style through the maplibre-gl-leaflet bridge, as CrashViewer
     and HomeSales do. The credit is fixed text, not read off the style, so the style can't inject markup. */
  const OFM_CREDIT = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> '
    + '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> '
    + 'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const glOK = () => {
    if (!(window.maplibregl && L.maplibreGL)) return false;
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
  };
  if (glOK()) {
    L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/positron', attributionControl: { customAttribution: OFM_CREDIT },
      canvasContextAttributes: { preserveDrawingBuffer: true } }).addTo(map);   // keeps the basemap in printouts
  } else {
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
      { attribution: '&copy; OpenStreetMap &copy; CARTO', subdomains: 'abcd', maxNativeZoom: 19, maxZoom: 20 }).addTo(map);
  }
  /* Aerial imagery: PASDA's tile cache of the PEMA 2021-2023 orthos, as ParcelViewer uses (see its app.js for why
     not the county's uncached service or Esri World Imagery). Laid over the basemap rather than swapped for it. */
  const imagery = L.tileLayer('https://imagery.pasda.psu.edu/arcgis/rest/services/PEMAImagery2021_2023cache/MapServer/tile/{z}/{y}/{x}',
    { attribution: 'PA PEMA imagery via <a href="https://www.pasda.psu.edu" target="_blank" rel="noopener">PASDA</a>', maxNativeZoom: 20, maxZoom: 20, zIndex: 5 });
  const imageryBtn = document.getElementById('imagery-btn');
  imageryBtn.addEventListener('click', () => {
    const on = !map.hasLayer(imagery);
    if (on) imagery.addTo(map); else map.removeLayer(imagery);
    imageryBtn.setAttribute('aria-pressed', String(on));
  });
  map.attributionControl.addAttribution('HUD, EPA, FEMA, USDA FNS, PA DHS, DVRPC, U.S. Census Bureau, Montgomery County');

  /* Pictograms on a 24-unit grid. The cart, store and basket are Lucide's shopping-cart, store and shopping-basket
     (ISC licence, lucide.dev). */
  const PICTO = {
    store: '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>',
    basket: '<path d="m15 11-1 9"/><path d="m19 11-4-7"/><path d="M2 11h20"/><path d="m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4"/><path d="M4.5 15.5h15"/><path d="m5 11 4-7"/><path d="m9 11 1 9"/>',
    cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  };
  /* Point symbols: shape plus colour, so no layer depends on colour alone. */
  const RING = 4;   // px the WIC ring adds on each side of a store badge
  function shapeSvg(shape, fill, stroke, s = 14, banded = false) {
    const h = s / 2;
    const path = (pts) => `<path d="M${pts.map((p) => p.map((v) => +v.toFixed(2)).join(' ')).join('L')}Z"/>`;
    const ring = (n, r, inner) => {   // regular polygon, point up; with inner, a star of n points
      const k = inner ? n * 2 : n;
      return Array.from({ length: k }, (_, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / k, rr = inner && i % 2 ? inner : r;
        return [h + rr * Math.cos(a), h + rr * Math.sin(a)];
      });
    };
    const a = 2.4, e = s - 1;   // plus: arm half-width, outer edge
    const el = {
      circle: `<circle cx="${h}" cy="${h}" r="${h - 1.5}"/>`,
      square: `<rect x="1.5" y="1.5" width="${s - 3}" height="${s - 3}" rx="1.5"/>`,
      diamond: `<path d="M${h} 0.8L${s - 0.8} ${h}L${h} ${s - 0.8}L0.8 ${h}Z"/>`,
      triangle: `<path d="M${h} 1L${s - 1} ${s - 1.5}L1 ${s - 1.5}Z"/>`,
      pentagon: path(ring(5, h - 1)),
      hexagon: path(ring(6, h - 1)),
      star: path(ring(5, h - 0.3, (h - 0.3) * 0.45)),
      plus: path([[h - a, 1], [h + a, 1], [h + a, h - a], [e, h - a], [e, h + a], [h + a, h + a], [h + a, e], [h - a, e], [h - a, h + a], [1, h + a], [1, h - a], [h - a, h - a]]),
    }[shape];
    if (PICTO[shape]) {   // a white pictogram on a round badge, white-ringed so it stands off the basemap;
      // banded, a Marigold band edged in Cobalt around it (Marigold alone is too pale on the basemap)
      const R = banded ? RING : 0, S = s + 2 * R, c = S / 2, k = (s * 0.62) / 24, o = R + (s - 24 * k) / 2;
      return `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" aria-hidden="true" focusable="false">`
        + (banded ? `<circle cx="${c}" cy="${c}" r="${c - 0.6}" fill="${C.marigold}" stroke="${C.cobalt}" stroke-width="1.2"/>` : '')
        + `<circle cx="${c}" cy="${c}" r="${h - 0.75}" fill="${fill}" stroke="#ffffff" stroke-width="1.5"/>`
        + `<g transform="translate(${o.toFixed(2)} ${o.toFixed(2)}) scale(${k.toFixed(4)})" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${PICTO[shape]}</g></svg>`;
    }
    return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true" focusable="false"><g fill="${fill}" stroke="${stroke}" stroke-width="1.5">${el}</g></svg>`;
  }
  function swatchSvg(def) {
    if (def.shape) return shapeSvg(def.shape, def.fill, def.stroke || '#fff', 14);
    if (def.kind === 'dots') return `<svg viewBox="0 0 20 16" aria-hidden="true"><circle cx="10" cy="8" r="4" fill="${def.fill}" stroke="#ffffff" stroke-width="1.2"/></svg>`;
    if (def.kind === 'line' && def.ties) return `<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M1 8H19" fill="none" stroke="${def.style.color}" stroke-width="2"/>`
      + `<path d="M1 8H19" fill="none" stroke="${def.ties.color}" stroke-width="8" stroke-dasharray="1.5 6" stroke-dashoffset="-2"/></svg>`;
    if (def.kind === 'line') return `<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M1 12C6 4 12 14 19 5" fill="none" stroke="${def.style.color}" stroke-width="2.5"/></svg>`;
    if (def.id === 'flood') return '<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="1" y="1" width="18" height="14" rx="2" fill="#5fa3d9" fill-opacity="0.6" stroke="#2f6fa6"/></svg>';
    if (def.id === 'acs') return `<svg viewBox="0 0 20 16" aria-hidden="true">${ACS_RAMP.map((c, i) => `<rect x="${1 + i * 3.6}" y="1" width="3.6" height="14" fill="${c}"/>`).join('')}</svg>`;
    if (def.id === 'landuse' || def.id === 'zoning') {
      const cs = def.id === 'zoning' ? Object.values(ZONING).slice(0, 4) : ['#ffff00', '#522426', '#ff5757', '#c2ffc2'];
      return `<svg viewBox="0 0 20 16" aria-hidden="true">${cs.map((c, i) => `<rect x="${1 + (i % 2) * 9}" y="${1 + Math.floor(i / 2) * 7}" width="9" height="7" fill="${c}"/>`).join('')}</svg>`;
    }
    const s = def.style || {};
    const fill = s.fill === false ? 'none' : (s.fillColor || s.color);
    return `<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="13" rx="2" fill="${fill}" fill-opacity="${s.fill === false ? 0 : Math.max(s.fillOpacity || 0.3, 0.3)}"`
      + ` stroke="${s.stroke === false ? fill : s.color}" stroke-width="${s.stroke === false ? 0 : 1.6}"${s.dashArray ? ` stroke-dasharray="3 2"` : ''}/></svg>`;
  }
  /* Store key rows, for the Layers window (all of them) and the map legend (those in view). */
  const WIC_RING = `<svg viewBox="0 0 22 22" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="10.4" fill="${C.marigold}" stroke="${C.cobalt}" stroke-width="1.2"/><circle cx="11" cy="11" r="7" fill="#ffffff"/></svg>`;
  function storeRows(kinds, wic) {
    return [...kinds.map((k) => [shapeSvg(STORE_KINDS[k].shape, STORE_KINDS[k].fill, '#ffffff', 14), STORE_KINDS[k].label]),
      ...(wic ? [[WIC_RING, 'Ring: also accepts WIC']] : [])];
  }
  function storeLegendRows(l, b) {
    const kinds = new Set();
    let wic = false;
    for (const m of l.getLayers()) {
      if (!b.contains(m.getLatLng())) continue;
      kinds.add(m.feature.properties.kind); wic = wic || m.feature.properties.wic;
    }
    return storeRows(Object.keys(STORE_KINDS).filter((k) => kinds.has(k)), wic);
  }

  /* Popups: a Cobalt band with the layer's traced icon (assets/dataset-icons.svg) and the name; the address by a pin;
     detail lines in muted ink; a footer of links. Google Street View joins every footer on opening (the popupopen hook).
     Entries hand popHtml plain text, and popHtml escapes all of it. */
  const POP_ICON = { stores: 'snap' };   // a layer whose icon has another key in dataset-icons.svg
  const place = (...parts) => parts.map(addr).filter((s) => s && String(s).trim()).join(', ');
  function popHtml(k, { title, address, lines = [], links = [] }) {
    const body = (address ? `<p class="pop-addr">${icon('pin')}${esc(address)}</p>` : '')
      + lines.filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join('');
    return `<div class="pop-head"><svg class="pop-ico" aria-hidden="true" focusable="false"><use href="assets/dataset-icons.svg#d-${POP_ICON[k] || k}"/></svg>`
      + `<h4>${esc(title)}</h4></div><div class="pop-body${address ? ' has-addr' : ''}">${body}</div><div class="pop-foot">${links.join('')}</div>`;
  }
  const popLink = (url, ico, text) => (/^https:\/\//i.test(url || '')
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon(ico)}<span>${esc(text)}</span></a>` : '');
  const POPUPS = {
    lihtc: (p) => popHtml('lihtc', { title: p.PROJECT || 'LIHTC property', address: place(p.PROJ_ADD, p.PROJ_CTY),
      lines: [`${num(p.LI_UNITS)} low-income of ${num(p.N_UNITS)} units`, `Placed in service ${p.YR_PIS || '—'}`] }),
    home: (p) => popHtml('home', { title: p.NAME || 'HOME-funded project', address: place(p.ADDRESS, p.CITY),
      lines: [`${num(p.TOTAL_HOME_UNITS)} HOME units of ${num(p.TOTAL_UNITS)} · ${usd(p.TOTAL_HOME_FUND)} HOME${p.activities > 1 ? ` over ${p.activities} activities` : ''}`,
        `Grantee: ${p.GRANTEE || '—'}`] }),
    invested: (p) => popHtml('invested', { title: p.Project_Name || 'County-invested project', address: place(p.Address),
      lines: [`${num(p.Number_of_Units)} units${p.Senior__Multi_family ? ' · ' + p.Senior__Multi_family : ''}`] }),
    brownfields: (p) => popHtml('brownfields', { title: p.primary_name || 'Brownfield', address: place(p.location_address, p.city_name),
      lines: [`EPA ACRES ${p.pgm_sys_id}`], links: [popLink(p.facility_url, 'report', 'EPA Report')] }),
    rail: (p) => popHtml('rail', { title: p.station, lines: [`SEPTA ${p.line} · ${p.type}`] }),
    railLines: (p) => popHtml('railLines', { title: p.line_name, lines: [`SEPTA ${p.type}`] }),
    busStops: (p) => popHtml('busStops', { title: p.name, lines: [`SEPTA stop · routes ${p.routes}`] }),
    schools: (p) => popHtml('schools', { title: p.Name, lines: [[p.Type, p.School_Level].filter(Boolean).join(' '), p.District] }),
    /* A store with no USDA type came from the WIC list alone: it isn't known to take SNAP. */
    stores: (p) => popHtml('stores', { title: p.Store_Name, address: place(p.Store_Street_Address, p.City),
      lines: [p.Store_Type ? `${p.Store_Type} · accepts SNAP${p.wic ? ' and WIC' : ''}` : 'Accepts WIC'] }),
    /* Family and group child care homes are private houses: no address in their popups. */
    childcare: (p) => {
      const home = /home/i.test(p.provider_type || '');
      const stars = p.star_level && p.star_level !== 'N/A' ? ' · Keystone ' + p.star_level : '';
      return popHtml('childcare', { title: p.facility_name, address: home ? '' : place(p.facility_address, p.facility_city),
        lines: [`${p.provider_type || ''}${stars}`, p.capacity && p.capacity !== 'N/A' ? `Licensed for ${num(p.capacity)} children` : ''] });
    },
    hospitals: (p) => popHtml('hospitals', { title: p.Name, address: place(p.Address, p.City), lines: [p.Type || 'Hospital'] }),
    clinics: (p) => popHtml('clinics', { title: p.CONAME, address: place(p.ADDR, p.CITY), lines: ["Doctor's office or clinic"] }),
  };
  const TITLE = { lihtc: 'PROJECT', home: 'NAME', invested: 'Project_Name', brownfields: 'primary_name', rail: 'station', schools: 'Name',
    stores: 'Store_Name', childcare: 'facility_name', hospitals: 'Name', clinics: 'CONAME' };

  /* ---------- Layers ---------- */
  const BUS = '#4d7a5f';   // Evergreen tint for bus routes and stops: 4.9:1 on white
  const LAYERS = [
    { id: 'vacant', group: 'Site screening', label: 'Vacant land (2025 land use)', data: 'vacant', pane: 'sites', on: true,
      style: { stroke: false, fillColor: C.evergreen, fillOpacity: 0.6 },   // 0.6, not 0.32: at a third it read as grey on the grey basemap
      count: (fc) => `${num(fc.features.length)} parcels · ${num(fc.features.reduce((a, f) => a + (f.properties.Acres || 0), 0))} acres` },
    { id: 'landuse', group: 'Site screening', label: 'Land use (2025)', kind: 'bbox', minZoom: 14, url: SRC.landuse, outFields: 'MC_LU', pane: 'zones' },
    { id: 'zoning', group: 'Site screening', label: 'Zoning (by category)', kind: 'bbox', minZoom: 13, url: SRC.zoning, outFields: 'Code,Name,Category', pane: 'zones' },
    { id: 'sewer', group: 'Site screening', label: 'Public sewer service area', data: 'sewer', pane: 'zones',
      style: { stroke: false, fillColor: '#5fa3b0', fillOpacity: 0.3 } },
    { id: 'water', group: 'Site screening', label: 'Public water service area', data: 'water', pane: 'zones',
      style: { stroke: false, fillColor: C.cobalt, fillOpacity: 0.12 } },
    { id: 'flood', group: 'Site screening', label: 'FEMA flood zones', kind: 'image', minZoom: 12 },
    { id: 'brownfields', group: 'Site screening', label: 'Brownfields (EPA ACRES)', data: 'brownfields', shape: 'triangle', fill: '#8a5a00',
      count: (fc) => `${fc.features.length} sites` },

    { id: 'oz', group: 'Funding & eligibility', label: 'Opportunity Zones', data: 'oz', pane: 'elig', on: true,
      style: { color: '#b77b00', weight: 2, dashArray: '6 4', fillColor: C.marigold, fillOpacity: 0.22 }, count: (fc) => `${fc.features.length} tracts` },
    { id: 'qct', group: 'Funding & eligibility', label: 'Qualified Census Tracts (2026)', data: 'qct', pane: 'elig', on: true,
      style: { color: C.cobalt, weight: 2, dashArray: '2 4', fillColor: C.cobalt, fillOpacity: 0.1 }, count: (fc) => `${fc.features.length} tracts` },
    { id: 'dda', group: 'Funding & eligibility', label: 'Difficult Development Areas (2026)', data: 'dda', pane: 'elig',
      style: { color: '#3d8a80', weight: 1.5, fillColor: C.frost, fillOpacity: 0.35 }, count: (fc) => `${fc.features.length} ZIP areas` },
    { id: 'lihtc', group: 'Funding & eligibility', label: 'LIHTC properties', data: 'lihtc', shape: 'circle', fill: C.cobalt, on: true,
      count: (fc) => `${fc.features.length} properties · ${num(fc.features.reduce((a, f) => a + (+f.properties.LI_UNITS || 0), 0))} low-income units` },
    { id: 'home', group: 'Funding & eligibility', label: 'HOME-funded projects', data: 'home', shape: 'diamond', fill: '#7b3fa0', stroke: '#ffffff', on: true,   // purple: Marigold is the picked site's colour
      count: (fc) => `${fc.features.length} projects · ${num(fc.features.reduce((a, f) => a + (+f.properties.TOTAL_HOME_UNITS || 0), 0))} HOME units` },
    { id: 'invested', group: 'Funding & eligibility', label: 'County-invested affordable housing', data: 'invested', shape: 'square', fill: C.evergreen, on: true,
      count: (fc) => `${fc.features.length} projects · ${num(fc.features.reduce((a, f) => a + (+f.properties.Number_of_Units || 0), 0))} units` },

    /* Amenities. clip: draw only what is in the county. asOf: the source whose last-edit date is shown. */
    { id: 'rail', group: 'Amenities', label: 'SEPTA rail and Metro stations', data: 'rail', clip: true, shape: 'square', fill: '#ffffff', stroke: C.cobalt,
      count: (fc) => `${fc.features.length} stations` },
    { id: 'railLines', group: 'Amenities', label: 'SEPTA rail and Metro lines', data: 'railLines', clip: true, kind: 'line', pane: 'zones',
      style: { color: C.cobalt, weight: 2.5, opacity: 0.9 }, ties: { color: '#000000', weight: 8, dashArray: '1.5 12', lineCap: 'butt', opacity: 0.9 }, count: (fc) => `${new Set(fc.features.map((f) => f.properties.line_name)).size} lines` },
    { id: 'bus', group: 'Amenities', label: 'Bus routes', data: 'bus', clip: true, kind: 'line', pane: 'zones', style: { color: BUS, weight: 2, opacity: 0.8 },
      count: (fc) => `${fc.features.length} routes` },
    { id: 'busStops', group: 'Amenities', label: 'SEPTA bus and trolley stops', data: 'busStops', clip: true, kind: 'dots', minZoom: 14, fill: BUS,
      count: (fc) => `${num(fc.features.length)} stops` },
    { id: 'schools', group: 'Amenities', label: 'Schools', data: 'schools', asOf: 'schools', shape: 'circle', fill: '#ffffff', stroke: C.evergreen,
      count: (fc) => `${fc.features.length} schools` },
    /* One point per store; symbol(p) gives each its own badge, and legendRows its own legend rows. */
    { id: 'stores', group: 'Amenities', label: 'Food stores (SNAP and WIC)', data: 'stores', clip: true, asOf: 'snap', shape: 'cart', size: 20, fill: C.evergreen, stroke: '#ffffff',
      symbol: (p) => ({ ...STORE_KINDS[p.kind], stroke: '#ffffff', ring: p.wic, alt: STORE_KINDS[p.kind].label + (p.wic ? ', accepts WIC' : '') }),
      legendRows: storeLegendRows,
      count: (fc) => `${num(fc.features.length)} stores · `
        + (storesWicOk ? `${num(fc.features.filter((f) => f.properties.wic).length)} take WIC` : 'WIC list unavailable') },
    { id: 'childcare', group: 'Amenities', label: 'Child care and early learning', data: 'childcare', clip: true, asOf: 'childcare', shape: 'hexagon', fill: C.frost, stroke: C.cobalt,
      count: (fc) => `${fc.features.length} providers` },
    { id: 'hospitals', group: 'Amenities', label: 'Hospitals', data: 'hospitals', asOf: 'hospitals', shape: 'plus', fill: C.cobalt, stroke: '#ffffff',
      count: (fc) => `${fc.features.length} hospitals` },
    { id: 'clinics', group: 'Amenities', label: "Doctors' offices and clinics", data: 'clinics', asOf: 'clinics', shape: 'plus', fill: '#ffffff', stroke: C.cobalt,
      count: (fc) => `${fc.features.length} offices` },

    { id: 'acs', group: 'Context', label: 'Housing need by census tract (ACS)', data: 'acs', pane: 'context' },
    { id: 'munis', group: 'Context', label: 'Municipal boundaries', data: 'munis', pane: 'bounds', on: true,
      style: { color: C.cobalt, weight: 1.2, opacity: 0.75, fill: false } },
    { id: 'parcels', group: 'Context', label: 'Parcels', kind: 'bbox', minZoom: 16, url: SRC.parcels, outFields: 'TAXPIN', pane: 'parcels', on: true,
      style: { color: '#4d4d4d', weight: 0.7, opacity: 0.3, fill: false } },
  ];
  const byId = Object.fromEntries(LAYERS.map((d) => [d.id, d]));

  /* Layers too big to load countywide are fetched for the view, from a zoom level up. */
  function bboxLayer(def) {
    const group = L.geoJSON(null, { pane: def.pane, interactive: false, style: def.styleFn || def.style });
    let seq = 0;
    async function refresh() {
      if (!map.hasLayer(group)) return;
      if (map.getZoom() < def.minZoom) { group.clearLayers(); return; }
      const b = map.getBounds().pad(0.15);
      const my = ++seq;
      const degPerPx = (b.getEast() - b.getWest()) / map.getSize().x;
      try {
        const fc = await queryAll(def.url, {
          outFields: def.outFields, geometry: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(','),
          geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
          maxAllowableOffset: String(degPerPx * 0.5), geometryPrecision: '6',
        });
        if (my !== seq) return;
        group.clearLayers(); group.addData(fc); setMeta(def, '');
      } catch (e) { if (my === seq) setMeta(def, 'Unavailable: the source did not respond', true); }
    }
    map.on('moveend', refresh);
    group.on('add', refresh);
    return group;
  }

  /* FEMA's own rendering of its flood zones, re-requested for each view. */
  const FloodImage = L.Layer.extend({
    onAdd(m) { this._m = m; m.on('moveend', this._update, this); this._update(); },
    onRemove(m) { m.off('moveend', this._update, this); if (this._img) m.removeLayer(this._img); this._img = null; this._m = null; },
    _update() {
      const m = this._m;
      if (!m) return;
      if (m.getZoom() < byId.flood.minZoom) { if (this._img) { m.removeLayer(this._img); this._img = null; } return; }
      const b = m.getBounds(), size = m.getSize();
      const sw = L.CRS.EPSG3857.project(b.getSouthWest()), ne = L.CRS.EPSG3857.project(b.getNorthEast());
      const p = new URLSearchParams({ bbox: [sw.x, sw.y, ne.x, ne.y].join(','), bboxSR: '3857', imageSR: '3857',
        size: size.x + ',' + size.y, layers: 'show:28', transparent: 'true', format: 'png32', f: 'image' });
      const img = L.imageOverlay(SRC.floodExport + '?' + p, b, { pane: 'flood', opacity: 0.6, interactive: false });
      this._seq = (this._seq || 0) + 1;
      const seq = this._seq;
      img.once('load', () => {
        if (seq !== this._seq || !this._m) { m.removeLayer(img); return; }
        if (this._img) m.removeLayer(this._img);
        this._img = img; setMeta(byId.flood, '');
      });
      img.once('error', () => { m.removeLayer(img); if (seq === this._seq) setMeta(byId.flood, 'FEMA did not respond; try again shortly', true); });
      img.addTo(m);
    },
  });

  function makeGeoLayer(def, fc) {
    if (def.shape) {
      const z = def.size || 14, icons = {};
      const iconOf = (sym) => {   // one icon per symbol, shared by every marker that wears it
        const key = sym.shape + sym.fill + (sym.ring ? '+ring' : '');
        if (!icons[key]) {
          const w = z + (sym.ring ? 2 * RING : 0);
          icons[key] = L.divIcon({ className: 'pt-icon', html: shapeSvg(sym.shape, sym.fill, sym.stroke || '#ffffff', z, sym.ring), iconSize: [w, w], iconAnchor: [w / 2, w / 2] });
        }
        return icons[key];
      };
      return L.geoJSON(fc, {
        pointToLayer: (f, ll) => {
          const sym = def.symbol ? def.symbol(f.properties) : def;
          return L.marker(ll, { icon: iconOf(sym), title: String(f.properties[TITLE[def.id]] || def.label), alt: sym.alt || def.label,
            riseOnHover: true, zIndexOffset: sym.ring ? 100 : 0 });   // ringed stores sit over their neighbours
        },
        onEachFeature: (f, lyr) => lyr.bindPopup(POPUPS[def.id](f.properties)),
      });
    }
    if (def.kind === 'dots') {   // thousands of points: small circles on one canvas, not one DOM marker each
      const renderer = L.canvas({ pane: 'dots', padding: 0.3 });
      return L.geoJSON(fc, {
        pointToLayer: (f, ll) => L.circleMarker(ll, { renderer, pane: 'dots', radius: 3.5, color: '#ffffff', weight: 1, fillColor: def.fill, fillOpacity: 1 }),
        onEachFeature: (f, lyr) => lyr.bindPopup(POPUPS[def.id](f.properties)),
      });
    }
    if (def.id === 'acs') return L.geoJSON(fc, { pane: def.pane, interactive: false, style: acsStyle });
    if (def.kind === 'line' && POPUPS[def.id]) {
      const line = L.geoJSON(fc, { pane: def.pane, style: def.style, onEachFeature: (f, lyr) => lyr.bindPopup(POPUPS[def.id](f.properties)) });
      if (!def.ties) return line;
      /* Railway symbol: short, wide dashes laid over the line read as cross-ties. Pixel dashes, so they hold at every zoom. */
      return L.featureGroup([L.geoJSON(fc, { pane: def.pane, interactive: false, style: def.ties }), line]);
    }
    return L.geoJSON(fc, { pane: def.pane || 'overlayPane', interactive: false, style: def.style });
  }

  /* ACS choropleth: quantile classes of the chosen variable. */
  let acsVar = 'rentBurdenPct', acsBreaks = [];
  function computeBreaks(fc) {
    const vals = fc.features.map((f) => f.properties[acsVar]).filter((v) => v != null).sort((a, b) => a - b);
    acsBreaks = [1, 2, 3, 4].map((i) => vals[Math.floor((i * vals.length) / 5)]);
    return vals;
  }
  function acsStyle(f) {
    const v = f.properties[acsVar];
    if (v == null) return { color: '#ffffff', weight: 0.5, fillColor: '#d9d9d9', fillOpacity: 0.4 };
    let k = 0;
    while (k < 4 && v >= acsBreaks[k]) k++;
    // Unreliable for this figure (CV over the cutoff, build-acs.js): lighter, with a dotted edge.
    if (f.properties.rel && f.properties.rel[acsVar] === 'l') return { color: '#41505a', weight: 1, dashArray: '2 3', fillColor: ACS_RAMP[k], fillOpacity: 0.28 };
    return { color: '#ffffff', weight: 0.5, fillColor: ACS_RAMP[k], fillOpacity: 0.62 };
  }

  /* ---------- Layer list ---------- */
  function setMeta(def, text, warn) {
    if (!def.meta) return;
    def.meta.textContent = text || def.countText || '';
    def.meta.classList.toggle('warn', !!warn);
  }
  async function ensureLayer(def) {
    if (def.layer) return def.layer;
    if (!def._p) {
      def._p = (async () => {
        if (def.kind === 'bbox') {
          if (def.id === 'landuse') { const lu = await getData('luInfo'); def.styleFn = (f) => ({ color: '#ffffff', weight: 0.4, fillColor: (lu[f.properties.MC_LU] || {}).color || C.gray, fillOpacity: 0.6 }); }
          if (def.id === 'zoning') def.styleFn = (f) => ({ color: '#ffffff', weight: 0.6, fillColor: ZONING[f.properties.Category] || C.linen, fillOpacity: 0.55 });
          def.layer = bboxLayer(def);
        } else if (def.kind === 'image') {
          def.layer = new FloodImage();
        } else {
          setMeta(def, 'Loading…');
          let fc = await getData(def.data);
          if (def.clip) fc = await clipFc(fc);
          if (def.id === 'acs') { computeBreaks(fc); renderAcsLegend(); }
          def.layer = makeGeoLayer(def, fc);
          const when = def.asOf ? await asOfDate(def.asOf).catch(() => null) : null;
          def.countText = [def.count ? def.count(fc) : '', when ? 'data as of ' + when : ''].filter(Boolean).join(' · ');
          setMeta(def, '');
        }
        return def.layer;
      })().catch((e) => { def._p = null; setMeta(def, 'Unavailable: the source did not respond', true); throw e; });
    }
    return def._p;
  }
  /* Municipal scale: zoomed out past it the map draws only vacant land and municipal boundaries. Every other layer
     is fetched and drawn from this zoom in (or its own minZoom, if closer), so the county view opens fast and uncluttered. */
  const MUNI_ZOOM = 13, ALWAYS = new Set(['vacant', 'munis']);
  const zoomedOut = (def) => !ALWAYS.has(def.id) && map.getZoom() < Math.max(def.minZoom || 0, MUNI_ZOOM);
  async function setVisible(def) {
    if (def.legend) def.legend.hidden = !def.box.checked;
    if (def.extraCtl) def.extraCtl.hidden = !def.box.checked;
    try {
      if (def.box.checked && !zoomedOut(def)) {
        const lyr = await ensureLayer(def);
        if (def.box.checked && !zoomedOut(def)) lyr.addTo(map);   // still wanted once it has loaded
      } else if (def.layer) map.removeLayer(def.layer);
    } catch (e) {
      console.warn(def.id, e);
      def.box.checked = false;
    }
    noteZoom(def);
  }
  function noteZoom(def) {
    if (def.box.checked && zoomedOut(def)) setMeta(def, 'Zoom in closer to see this layer');
    else if (!def.meta.classList.contains('warn')) setMeta(def, '');
  }
  function updateZoomNotes() {
    for (const def of LAYERS) {
      if (!def.box) continue;
      const want = def.box.checked && !zoomedOut(def);
      if (want !== !!(def.layer && map.hasLayer(def.layer))) setVisible(def); else noteZoom(def);
    }
  }
  map.on('zoomend', updateZoomNotes);

  function legendList(items) {
    const ul = document.createElement('ul');
    ul.className = 'legend';
    ul.innerHTML = items.map(([c, t]) => `<li><i style="background:${c}"></i>${esc(t)}</li>`).join('');
    return ul;
  }
  function renderAcsLegend() {
    const def = byId.acs;
    if (!def.legend) return;
    const f = ACS_VARS[acsVar].fmt;
    const b = acsBreaks;
    const items = [[ACS_RAMP[0], 'under ' + f(b[0])], [ACS_RAMP[1], f(b[0]) + ' – ' + f(b[1])], [ACS_RAMP[2], f(b[1]) + ' – ' + f(b[2])],
      [ACS_RAMP[3], f(b[2]) + ' – ' + f(b[3])], [ACS_RAMP[4], f(b[3]) + ' and up'], ['#d9d9d9', 'no estimate']];
    def.legend.innerHTML = legendList(items).innerHTML + '<li><i class="lg-low"></i>unreliable estimate (CV over '
      + num(((D.acs && D.acs.metadata.cv) || { low: 30 }).low) + '%)</li>';
  }

  /* Groups collapse; the closed ones are remembered in this browser. */
  const GROUPS_KEY = 'ahse-closed-layer-groups';
  const closedGroups = new Set((() => { try { return JSON.parse(localStorage.getItem(GROUPS_KEY)) || []; } catch { return []; } })());
  function buildLayerList() {
    const host = $('#layer-list');
    let groupEl = null, groupName = null;
    for (const def of LAYERS) {
      if (def.group !== groupName) {
        groupName = def.group;
        const name = groupName, bodyId = 'lg-' + name.replace(/[^A-Za-z]+/g, '-').toLowerCase();
        const open = !closedGroups.has(name);
        const wrap = document.createElement('div');
        wrap.className = 'layer-group';
        wrap.innerHTML = `<h3><button type="button" class="group-toggle" aria-expanded="${open}" aria-controls="${bodyId}">${esc(name)}</button></h3>`
          + `<div class="group-body" id="${bodyId}"${open ? '' : ' hidden'}></div>`;
        const btn = wrap.querySelector('button'), body = wrap.querySelector('.group-body');
        groupEl = body;
        btn.addEventListener('click', () => {
          const nowOpen = btn.getAttribute('aria-expanded') !== 'true';
          btn.setAttribute('aria-expanded', String(nowOpen));
          body.hidden = !nowOpen;
          if (nowOpen) closedGroups.delete(name); else closedGroups.add(name);
          try { localStorage.setItem(GROUPS_KEY, JSON.stringify([...closedGroups])); } catch { /* storage blocked: fine */ }
        });
        host.append(wrap);
      }
      const row = document.createElement('div');
      row.className = 'layer-row';
      const id = 'lyr-' + def.id;
      row.innerHTML = `<input type="checkbox" id="${id}"${def.on ? ' checked' : ''}><span class="swatch">${swatchSvg(def)}</span>`
        + `<label for="${id}">${esc(def.label)}</label><span class="meta"></span>`;
      groupEl.append(row);
      def.box = row.querySelector('input');
      def.meta = row.querySelector('.meta');
      if (def.id === 'zoning') { def.legend = legendList(Object.entries(ZONING)); row.append(def.legend); }
      if (def.id === 'landuse') {
        def.legend = document.createElement('ul'); def.legend.className = 'legend'; row.append(def.legend);
        getData('luInfo').then((lu) => { def.legend.innerHTML = legendList(Object.values(lu).map((v) => [v.color, v.label])).innerHTML; }).catch(() => {});
      }
      if (def.id === 'stores') {
        def.legend = document.createElement('ul'); def.legend.className = 'legend legend-1col';
        def.legend.innerHTML = storeRows(Object.keys(STORE_KINDS), true).map(([sw, t]) => `<li><span class="swatch">${sw}</span>${esc(t)}</li>`).join('');
        row.append(def.legend);
      }
      if (def.id === 'acs') {
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', 'Housing need measure');
        sel.innerHTML = Object.entries(ACS_VARS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
        sel.addEventListener('change', async () => {
          acsVar = sel.value;
          const fc = await getData('acs');
          computeBreaks(fc); renderAcsLegend();
          if (def.layer) def.layer.setStyle(acsStyle);
        });
        def.extraCtl = sel; row.append(sel);
        def.legend = document.createElement('ul'); def.legend.className = 'legend'; row.append(def.legend);
      }
      def.box.addEventListener('change', () => { shedAuto.delete(def.id); setVisible(def); });
      if (def.legend) def.legend.hidden = !def.on;
      if (def.extraCtl) def.extraCtl.hidden = !def.on;
      if (def.on) setVisible(def);
    }
  }

  /* The layer list lives in a floating window opened from the map's layers button. */
  const layersBtn = $('#layers-btn'), layersWin = $('#layers-win');
  function setLayersOpen(open, focusBack) {
    layersWin.hidden = !open;
    layersBtn.setAttribute('aria-expanded', String(open));
    if (open) layersWin.querySelector('input, select, button').focus();
    else if (focusBack) layersBtn.focus();
  }
  layersBtn.addEventListener('click', () => setLayersOpen(layersWin.hidden));
  $('#layers-close').addEventListener('click', () => setLayersOpen(false, true));
  layersWin.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); setLayersOpen(false, true); } });

  /* ---------- Site summary ---------- */
  const highlight = L.layerGroup().addTo(map);
  let summarySeq = 0;
  function showHighlight(geom) {
    highlight.clearLayers();
    if (!geom) return;
    L.geoJSON(geom, { pane: 'highlight', interactive: false, style: { color: C.marigold, weight: 7, opacity: 0.9, fill: false } }).addTo(highlight);
    L.geoJSON(geom, { pane: 'highlight', interactive: false, style: { color: C.cobalt, weight: 2.5, fill: true, fillColor: C.marigold, fillOpacity: 0.15 } }).addTo(highlight);
  }
  /* A summary chip, shown only when it applies. */
  function flag(on, label, warn) {
    return on ? `<li class="flag ${warn ? 'warn' : 'yes'}">${warn ? icon('warning') : ''}${esc(label)}</li>` : '';
  }
  const settled = (r) => (r.status === 'fulfilled' ? r.value : null);
  /* The summary's Access section, counted within ½ mile: data source, label, how to name each one in the hover list. */
  const ACCESS = [
    ['rail', 'Rail stations', (p) => `${esc(p.station)} <span class="hint-inline">(${esc(p.line)})</span>`],
    ['busStops', 'Bus stops', (p) => `${esc(p.name)} <span class="hint-inline">(routes ${esc(p.routes)})</span>`],
    ['schools', 'Schools', (p) => esc(p.Name)],
    ['grocery', 'Grocery stores', (p) => esc(p.Store_Name)],
    ['snap', 'SNAP stores', (p) => esc(p.Store_Name)],
    ['wic', 'WIC stores', (p) => esc(p.Store_Name)],
    ['childcare', 'Child care', (p) => esc(p.facility_name)],
    ['medical', 'Hospitals and doctors', (p) => esc(p.Name || p.CONAME)],
  ];

  /* The summary's Within ½ Mile groups: layer, heading, each place's name, and its second line (units). A group
     with a second line lists its places as cards; one without, as compact rows. */
  const NEAR_GROUPS = [
    ['lihtc', 'LIHTC', (p) => nameCase(p.PROJECT), (p) => `${num(p.LI_UNITS)} low-income units`],
    ['home', 'HOME', (p) => nameCase(p.NAME) || addr(p.ADDRESS), (p) => `${num(p.TOTAL_HOME_UNITS)} units`],
    ['invested', 'County-Invested', (p) => nameCase(p.Project_Name), (p) => `${num(p.Number_of_Units)} units`],
    ['brownfields', 'Brownfields', (p) => nameCase(p.primary_name), null],
  ];
  const sitesN = (n) => `${num(n)} ${n === 1 ? 'site' : 'sites'}`;

  /* An ACS figure with its margin of error, marked when its CV says the estimate is shaky: a gray † for use with
     caution, a red ‡ for unreliable (a different mark, so colour isn't the only cue: WCAG 1.4.1). scripts/build-acs.js
     writes the margins (t.moe) and levels (t.rel: 'c' use with caution, 'l' unreliable) and the CV cutoffs. */
  const REL_WORD = { c: 'Use with caution', l: 'Unreliable' };
  const REL_MARK = { c: '†', l: '‡' };
  const relMark = (lv) => `<span class="rel rel-${lv}" aria-hidden="true">${REL_MARK[lv]}</span>`;
  /* The key under the table: what the marks mean, with the cutoffs build-acs.js used. */
  function acsKey(acs) {
    const md = (acs && acs.metadata) || {};
    const cv = { caution: num((md.cv && md.cv.caution) ?? 15), low: num((md.cv && md.cv.low) ?? 30) };   // numbers only: this is innerHTML
    return '<p class="hint acs-key">Figures are survey estimates ± their margin of error at 90% confidence.</p>'
      + `<p class="hint acs-key">${relMark('c')} <strong>Use with caution</strong>: the margin is wide; the coefficient of variation (CV) is ${cv.caution}–${cv.low}%.</p>`
      + `<p class="hint acs-key">${relMark('l')} <strong>Unreliable</strong>: CV over ${cv.low}%, an estimate of zero, or no published margin.</p>`;
  }
  function acsVal(t, k) {
    const v = t[k];
    if (v == null) return '—';
    const isPct = k.endsWith('Pct');
    const fmt = isPct ? (x) => num(x, 1) + '%' : k === 'renterHH' ? (x) => num(x) : (x) => usd(x);
    if (!t.moe) return fmt(v);
    const m = t.moe[k], lv = t.rel && t.rel[k];
    const margin = typeof m === 'number' ? '± ' + (isPct ? num(m, 1) + ' pts' : fmt(m))
      : m === 'open' ? 'open-ended median' : 'no margin published';
    return `<span class="acs-v${lv === 'l' ? ' is-low' : ''}">${fmt(v)}</span>`
      + (lv ? `${relMark(lv)}<span class="sr-only"> (${REL_WORD[lv]})</span>` : '') + ` <span class="moe">${margin}</span>`;
  }
  /* The ½-mile shed on the map: the reachable roads as an area, and the accordion's places in it, drawn whether or
     not their layers are on. Opening an accordion group blinks that group's points. */
  const shed = L.layerGroup().addTo(map);
  let shedPts = {};
  function drawShed(shape, groups) {
    shed.clearLayers(); shedPts = {};
    if (shape) L.geoJSON(shape, { pane: 'shed', interactive: false,
      style: { color: C.cobalt, weight: 2, dashArray: '6 4', fillColor: C.frost, fillOpacity: 0.3 } }).addTo(shed);
    for (const { k, fs } of groups) {
      if (!fs) continue;
      const def = byId[k];
      const ic = L.divIcon({ className: 'pt-icon shed-pt', html: shapeSvg(def.shape, def.fill, def.stroke || '#ffffff', 18), iconSize: [18, 18], iconAnchor: [9, 9] });
      shedPts[k] = fs.map(([f]) => {
        const [lng, lat] = f.geometry.coordinates;
        return L.marker([lat, lng], { icon: ic, title: String(f.properties[TITLE[k]] || def.label), alt: def.label, zIndexOffset: 500 })
          .bindPopup(POPUPS[k](f.properties)).addTo(shed);
      });
    }
  }
  function blinkOne(m) {
    const el = m.getElement();
    if (!el) return;
    el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink');   // restart if it's already blinking
    m.setZIndexOffset(1000);
    clearTimeout(m._blinkT);
    m._blinkT = setTimeout(() => { el.classList.remove('blink'); m.setZIndexOffset(500); }, 3100);
  }
  function blink(k) { for (const m of shedPts[k] || []) blinkOne(m); }
  /* Access places blink like the accordion's: drawn into the shed on first click, with their layer's symbol. */
  let accessFs = {};
  const STORE_SYM = { shape: 'cart', fill: C.evergreen, stroke: '#ffffff', size: 20 };
  const ACCESS_SYM = { rail: byId.rail, busStops: { shape: 'circle', fill: BUS, stroke: '#ffffff', size: 12 }, schools: byId.schools,
    grocery: STORE_SYM, snap: STORE_SYM, wic: STORE_SYM, childcare: byId.childcare, medical: byId.hospitals };
  /* Their popups: the layer's icon (medical is a hospital or a clinic), the name, the line or routes, the road distance. */
  const ACCESS_ICON = { rail: 'rail', busStops: 'busStops', schools: 'schools', grocery: 'snap', snap: 'snap', wic: 'wic', childcare: 'childcare' };
  const ACCESS_SUB = { rail: (p) => `SEPTA ${p.line}`, busStops: (p) => `Routes ${p.routes}` };
  const placeName = (p) => p.station || p.name || p.Name || p.Store_Name || p.facility_name || p.CONAME || '';
  function blinkAccess(k) {
    const fs = accessFs[k], key = 'acc:' + k;
    if (!fs || !fs.length) return;
    if (!shedPts[key]) {
      const sym = ACCESS_SYM[k], sz = sym.size || 18;
      const ic = L.divIcon({ className: 'pt-icon shed-pt', html: shapeSvg(sym.shape, sym.fill, sym.stroke || '#ffffff', sz), iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2] });
      shedPts[key] = fs.map(([f, d]) => {
        const [lng, lat] = f.geometry.coordinates;
        return L.marker([lat, lng], { icon: ic, title: String(placeName(f.properties)), zIndexOffset: 500 })
          .bindPopup(popHtml(ACCESS_ICON[k] || (f.properties.CONAME ? 'clinics' : 'hospitals'), { title: placeName(f.properties),
            lines: [ACCESS_SUB[k] ? ACCESS_SUB[k](f.properties) : '', `${num(d, 2)} mi by road`] })).addTo(shed);
      });
    }
    blink(key);
  }
  function fitClear(bounds) { map.fitBounds(bounds, { maxZoom: 18, padding: [20, 20] }); }
  /* With a shed on the map, every Amenities layer comes on. Start Over turns off only those the shed turned on;
     ticking or unticking one by hand takes it out of the shed's hands. */
  const SHED_LAYERS = LAYERS.filter((d) => d.group === 'Amenities').map((d) => d.id), shedAuto = new Set();
  function shedLayersOn() {
    for (const id of SHED_LAYERS) {
      const def = byId[id];
      if (!def.box || def.box.checked) continue;
      def.box.checked = true; shedAuto.add(id); setVisible(def);
    }
  }
  function shedLayersOff() {
    for (const id of shedAuto) { const def = byId[id]; def.box.checked = false; setVisible(def); }
    shedAuto.clear();
  }

  /* The pager steps through the Sites Found list while a summary came from it; a map click or search ends it. */
  let pager = null;   // { list, i }
  /* The results card starts folded to a strip at the right edge; Find Sites or a municipality profile opens it
     (listOpen), and the strip or the card's chevron toggles it by hand. While stepping, the summary doubles in width
     and splits in two, and the list folds again. The map's width changes with it, so Leaflet re-measures. */
  const appEl = $('.app');
  let listOpen = false;
  function drawLayout() {
    const was = appEl.className;
    appEl.classList.toggle('reviewing', !!pager);
    appEl.classList.toggle('list-open', listOpen);
    $('#results-expand').setAttribute('aria-expanded', String(listOpen));
    const n = $('#results-find').hidden ? null : pager ? pager.list.length : lastMatches.query ? lastMatches.length : null;
    $('#results-expand-n').textContent = n == null ? '' : `(${num(n)})`;
    if (appEl.className !== was) map.invalidateSize({ pan: false });
  }
  function drawPager() {
    drawLayout();
    $('#pager').hidden = !pager;
    if (!pager) return;
    $('#pg-pos').textContent = `${num(pager.i + 1)} of ${num(pager.list.length)}`;
    $('#pg-prev').disabled = pager.i === 0;
    $('#pg-next').disabled = pager.i === pager.list.length - 1;
  }
  function openSite(list, i) {
    const fromList = $('#results').contains(document.activeElement);
    pager = { list, i }; listOpen = false;
    drawPager();   // the layout first, so the map fits the site at its new width
    const s = list[i];
    fitClear(L.geoJSON(s.f).getBounds().pad(0.4));   // at once; the summary then fits the ½-mile shed
    siteSummary(L.latLng(s.xy[1], s.xy[0]), true);   // shows the summary before its first await
    if (fromList) $('#summary-title').focus();   // the list folded away from under the focus
  }
  $('#pg-prev').addEventListener('click', () => { if (pager && pager.i > 0) openSite(pager.list, pager.i - 1); });
  $('#pg-next').addEventListener('click', () => { if (pager && pager.i < pager.list.length - 1) openSite(pager.list, pager.i + 1); });
  $('#results-expand').addEventListener('click', () => {
    listOpen = true; drawLayout();
    const pick = $('#find-results button'); (pick || $('#results-collapse')).focus();
  });
  $('#results-collapse').addEventListener('click', () => { listOpen = false; drawLayout(); $('#results-expand').focus(); });
  const SUMMARY_EMPTY = $('#summary-body').innerHTML;

  /* The summary takes the filters panel's place; the filters are hidden (not just covered), so nothing under it
     takes focus. Focus follows it when it opens from the panel, as from a search pick. */
  const sidePanel = $('.side');
  function showSummary() {
    const fromSide = sidePanel.contains(document.activeElement);
    $('#summary').classList.remove('is-empty');
    sidePanel.hidden = true;
    if (fromSide) $('#summary-title').focus();
  }
  function closeSummary() {
    const hadFocus = $('#summary').contains(document.activeElement);
    if (pager) listOpen = true;   // back from stepping: the list it came from opens again
    summarySeq++; pager = null; drawPager();
    $('#summary').classList.add('is-empty'); sidePanel.hidden = false;
    $('#summary-body').innerHTML = SUMMARY_EMPTY; highlight.clearLayers();
    shed.clearLayers(); shedPts = {}; if (!map.hasLayer(shed)) shed.addTo(map);
    if (hadFocus) $('#search-input').focus();
  }

  async function siteSummary(latlng, keepPager) {
    const my = ++summarySeq;
    const card = $('#summary'), body = $('#summary-body');
    if (!keepPager) pager = null;
    drawPager();
    showSummary();
    body.innerHTML = '<p class="loading">Looking up this site…</p>';
    shed.clearLayers(); shedPts = {};
    if (!map.hasLayer(shed)) shed.addTo(map);   // its checkbox starts ticked on every summary
    const xy = [latlng.lng, latlng.lat];
    const pt = atPoint(xy[0], xy[1]);
    const noGeom = { ...pt, returnGeometry: 'false' };

    const [parcelR, luR, zonR, sewerR, waterR, floodR] = await Promise.allSettled([
      query(SRC.parcels, { ...pt, outFields: 'TAXPIN,ALTERNATEID,CALCACREAGE' }),   // no resultRecordCount: see services memo
      query(SRC.landuse, { ...noGeom, outFields: 'MC_LU' }),
      query(SRC.zoning, { ...noGeom, outFields: 'Code,Name,Category,Municipality' }),
      query(SRC.sewer, { ...noGeom, outFields: 'OBJECTID' }),
      query(SRC.water, { ...noGeom, outFields: 'OBJECTID' }),
      query(SRC.flood, { ...noGeom, outFields: 'FLD_ZONE,ZONE_SUBTY,SFHA_TF' }),
    ]);
    const parcel = settled(parcelR) && settled(parcelR).features[0];
    let address = null, owner;   // owner: undefined = unknown, null = not public, else the owner type
    const pin = parcel && String(parcel.properties.TAXPIN || '').trim();
    if (pin && /^\d{12}$/.test(pin)) {
      const [addrR, asmtR] = await Promise.allSettled([
        query(SRC.address, { where: `UPI='${pin}'`, outFields: 'Full_Address', returnGeometry: 'false', resultRecordCount: '3' }),
        query(SRC.assess, { where: `PARCEL='${pin}'`, outFields: 'LAND_USE', returnGeometry: 'false', f: 'json' }),   // code only, no owner names
      ]);
      const a = settled(addrR), asmt = settled(asmtR);
      if (a) address = a.features.map((f) => f.properties.Full_Address).filter(Boolean)[0] || null;
      if (asmt && asmt.features && asmt.features.length) owner = ownerType(String(asmt.features[0].attributes.LAND_USE || '').trim());
    }
    const centre = parcel && parcel.geometry ? turf.pointOnFeature(parcel).geometry.coordinates : xy;
    const names = ['munis', 'oz', 'qct', 'dda', 'lihtc', 'home', 'invested', 'brownfields', 'acs', 'luInfo', ...ACCESS.map((a) => a[0])];
    const [got, route] = await Promise.all([Promise.allSettled(names.map(getData)), routeFrom(centre).catch((err) => { console.warn(err); return null; })]);
    const D = Object.fromEntries(names.map((n, i) => [n, settled(got[i])]));
    if (my !== summarySeq) return;

    showHighlight(parcel && parcel.geometry);
    const muni = polysAt(D.munis, centre)[0];
    const lu = settled(luR) && settled(luR).features[0];
    const luLabel = lu ? ((D.luInfo || {})[lu.properties.MC_LU] || {}).label || 'Class ' + lu.properties.MC_LU : null;
    const zon = settled(zonR) && settled(zonR).features[0];
    const flood = settled(floodR);
    const fz = flood && flood.features[0];
    const inSfha = !!(fz && fz.properties.SFHA_TF === 'T');
    const sewer = settled(sewerR), water = settled(waterR);
    const tract = polysAt(D.acs, centre)[0];
    const oz = polysAt(D.oz, centre).length > 0, qct = polysAt(D.qct, centre).length > 0, dda = polysAt(D.dda, centre).length > 0;
    /* [feature, road miles] within ½ mile by road, nearest first; null when the layer or the streets didn't load. */
    const near = (k) => (D[k] && route ? byRoad(route, D[k], centre) : null);
    const groups = NEAR_GROUPS.map(([k, label, name, sub]) => ({ k, label, name, sub, fs: near(k) }));
    const nBf = groups.find((g) => g.k === 'brownfields').fs;
    const acres = parcel ? (parcel.properties.CALCACREAGE || acresOf(parcel)) : null;

    const rows = [
      ['Site address', esc(addr(address) || (parcel ? 'No address point on this parcel' : 'Map location'))],
      ['Parcel ID', parcel ? `${esc(pin || '—')}${parcel.properties.ALTERNATEID ? ' · map ' + esc(parcel.properties.ALTERNATEID) : ''}` : 'No parcel here (street, rail or water)'],
      ['Municipality', esc(muni ? muni.properties.Muni_Short_Name : '—')],
      ['Total area', acres != null ? `${num(acres, 2)} acres <span class="hint-inline">(${num(acres * 43560)} sq ft)</span>` : '—'],
      ['Owner type', owner === undefined ? '—' : owner ? `Public: ${esc(owner)}` : 'Not government-owned'],
      ['Land use (2025)', luR.status === 'fulfilled' ? esc(luLabel || '—') : 'Unavailable'],
      ['Zoning', zonR.status === 'fulfilled' ? (zon ? `${esc(zon.properties.Code)} — ${esc(zon.properties.Name)} <span class="hint-inline">(${esc(zon.properties.Category)})</span>` : 'No zoning mapped') : 'Unavailable'],
      ['Flood zone', floodR.status === 'fulfilled' ? (fz ? `Zone ${esc(fz.properties.FLD_ZONE)}${inSfha ? ' — in the 100-year floodplain' : ''}` : 'No mapped flood hazard') : 'FEMA did not respond'],
    ];
    const flags = [
      flag(oz, 'Opportunity Zone'),
      flag(qct, 'Qualified Census Tract'),
      flag(dda, 'Difficult Development Area'),
      flag(sewer && sewer.features.length > 0, 'Public sewer'),
      flag(water && water.features.length > 0, 'Public water'),
      flag(inSfha, '100-year floodplain', true),
      flag(nBf && nBf.length > 0, `Brownfield within ½ mi (${nBf && nBf.length})`, true),
    ].join('');
    /* Within ½ Mile: one card per layer, all closed to start. A group with nothing in it can't open.
       Each place has a pin button that opens it on the map; data-i is its index in shedPts[k]. */
    const accHtml = groups.map(({ k, label, name, sub, fs }) => {
      const def = byId[k], n = fs ? fs.length : null;
      const head = `<span class="acc-sym" aria-hidden="true">${shapeSvg(def.shape, def.fill, def.stroke || '#ffffff', 14)}</span>`
        + `<span class="acc-label">${esc(label)}</span><span class="acc-n" data-total="${n == null ? '' : sitesN(n)}">${n == null ? 'Unavailable' : n ? sitesN(n) : '0'}</span>`;
      if (!n) return `<li class="acc is-empty" data-cat="${k}"><div class="acc-head">${head}`   // an empty group: its 0 badge says it
        + (n == null ? '<span class="acc-sub">Not available right now</span>' : '') + '</div></li>';
      const places = fs.map(([f, d], i) => {
        const p = f.properties, nm = esc(name(p) || def.label), mi = `<span class="mi">${num(d, 2)} mi</span>`;
        const main = sub ? `<span class="place-name">${nm}</span><span class="place-sub">${esc(sub(p))} · ${mi}</span>`
          : `<span class="place-name">${nm}</span> ${mi}`;
        return `<li class="place"><span class="place-main">${main}</span>`
          + `<button type="button" class="place-go" data-cat="${k}" data-i="${i}" aria-label="Show ${nm} on the map" title="Show on the map">${icon('pin')}</button></li>`;
      }).join('');
      return `<li class="acc" data-cat="${k}"><h4><button type="button" class="acc-head" aria-expanded="false" aria-controls="acc-${k}" data-cat="${k}">${head}</button></h4>`
        + `<ul class="acc-body" id="acc-${k}" hidden>${places}</ul></li>`;
    }).join('');
    const nPlaces = groups.reduce((s, g) => s + (g.fs ? g.fs.length : 0), 0);
    /* Access: how many are within ½ mile. A row with any is a button, the whole row wide, that blinks them on the map. */
    accessFs = {};
    const access = ACCESS.map(([k, label]) => {
      const fs = near(k);
      accessFs[k] = fs;
      const n = fs ? num(fs.length) : 'Unavailable', inner = `<span class="access-label">${esc(label)}</span><span class="access-n">${n}</span>`;
      return fs && fs.length
        ? `<li><button type="button" class="access-row" data-acc="${k}" aria-label="${esc(label)}, ${n}, show on the map">${inner}</button></li>`
        : `<li class="access-row">${inner}</li>`;
    }).join('');
    const t = tract && tract.properties;
    const acsRows = t ? [['Median household income', acsVal(t, 'medIncome')], ['Median gross rent', acsVal(t, 'medRent')],
      ['Renter households', acsVal(t, 'renterHH')], ['Share of homes rented', acsVal(t, 'renterPct')],
      ['Renters paying 30%+', acsVal(t, 'rentBurdenPct')], ['Renters paying 50%+', acsVal(t, 'severeBurdenPct')]] : [];
    const dl = (rs) => `<dl>${rs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;

    /* One column in order; at double width, Within ½ Mile full width, then Access and Census Tract side by side (styles.css). */
    body.innerHTML = '<div class="sum-grid"><div class="sum-a">'
      + `<section class="sum-sec"><h3>${icon('pin')} Site Information</h3>${dl(rows.slice(0, 4))}</section>`
      + `<section class="sum-sec"><h3>${icon('home')} Parcel Details</h3>${dl(rows.slice(4))}</section></div>`
      + (flags ? `<ul class="flags sum-flags" aria-label="Site flags">${flags}</ul>` : '')
      + `<div class="sum-near"><h3 class="near-h"><span class="h-tile">${icon('pin')}</span> Within ½ Mile <span class="pill">by road</span></h3>`
      + (route ? '' : '<p class="hint">The county street service did not respond, so distances by road are unavailable.</p>')
      + (nPlaces ? `<div class="near-search">${icon('search')}<input type="search" id="near-q" autocomplete="off" spellcheck="false"`
        + ` placeholder="Search places by name…" aria-label="Search places within ½ mile" aria-controls="near-list" aria-describedby="near-status"></div>`
        + '<p id="near-status" class="sr-only" aria-live="polite"></p>' : '')
      + `<ul class="acc-list" id="near-list">${accHtml}</ul></div>`
      + `<div class="sum-access"><h3>${icon('car')} Access <span class="hint-inline">(within ½ mile)</span></h3><ul class="access-list">${access}</ul></div>`
      + (t ? `<div class="sum-census"><h3>${icon('bars')} Census Tract ${esc(t.tract)} <span class="hint-inline">(ACS 5-year)</span>`
        + `</h3>${dl(acsRows)}${acsKey(D.acs)}</div>` : '')
      + '<div class="sum-note"><p class="note-card">' + icon('info') + '<span>Flags are tested at a point inside the parcel. Distances run along the county street centerline, from where the site and each place meet their nearest road, leaving out limited-access highways and ramps. Confirm zoning and flood status with the municipality and FEMA before any decision.</span></p>'
      + `<div class="result-tools"><button type="button" id="summary-print">${icon('print')} Print Summary</button></div></div></div>`;
    $('#summary-print').addEventListener('click', () => printPage(true));
    if (route) {
      const shape = shedShape(route);
      drawShed(shape, groups);
      if (shape) fitClear(L.geoJSON(shape).getBounds());
      shedLayersOn();
    }
  }
  map.on('click', (e) => siteSummary(e.latlng));
  /* Within ½ Mile: opening a group lists it and blinks its points on the map; a place's pin button pans to it,
     opens its popup and blinks it. */
  $('#summary-body').addEventListener('click', (e) => {
    const acc = e.target.closest('button.access-row');
    if (acc) { blinkAccess(acc.dataset.acc); return; }
    const go = e.target.closest('button.place-go');
    if (go) {
      const m = (shedPts[go.dataset.cat] || [])[+go.dataset.i];
      if (!m) return;
      map.panTo(m.getLatLng());
      m.openPopup();
      blinkOne(m);
      return;
    }
    const b = e.target.closest('button.acc-head');
    if (!b) return;
    const open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    document.getElementById(b.getAttribute('aria-controls')).hidden = !open;
    if (!open) return;
    blink(b.dataset.cat);
  });
  /* Within ½ Mile search: hides places whose name doesn't contain the text, and counts what's left in each group
     ("2 of 29"). A group with no matches closes; one with matches opens. Clearing the search closes them all again. */
  $('#summary-body').addEventListener('input', (e) => {
    if (e.target.id !== 'near-q') return;
    const q = e.target.value.trim().toLowerCase();
    let shown = 0;
    for (const g of document.querySelectorAll('#near-list .acc:not(.is-empty)')) {
      const places = [...g.querySelectorAll('.place')];
      let n = 0;
      for (const li of places) {
        const hit = !q || li.querySelector('.place-name').textContent.toLowerCase().includes(q);
        li.hidden = !hit; n += hit;
      }
      shown += n;
      const pill = g.querySelector('.acc-n'), b = g.querySelector('button.acc-head');
      pill.textContent = q ? `${num(n)} of ${num(places.length)}` : pill.dataset.total;
      b.setAttribute('aria-expanded', String(!!q && n > 0)); g.querySelector('.acc-body').hidden = !q || !n;
    }
    $('#near-status').textContent = q ? `${num(shown)} ${shown === 1 ? 'place matches' : 'places match'}` : '';
  });
  $('#summary-close').addEventListener('click', closeSummary);
  /* Start Over: filters back to their defaults, Sites Found emptied, the summary and shed gone, the county in view. */
  $('#summary-restart').addEventListener('click', () => {
    closeSummary();
    clearFind();
    listOpen = false; drawLayout();
    sInput.value = ''; sList.hidden = true;
    selectTab($('#tab-find'));
    shedLayersOff();
    map.fitBounds(COUNTY_BOUNDS, { padding: [12, 12] });
    sInput.focus();
  });

  /* ---------- Search: the county geocoder, or a 12-digit parcel ID ---------- */
  const sInput = $('#search-input'), sList = $('#search-results');
  let sTimer = 0, sSeq = 0;
  function goTo(latlng, zoom) { map.setView(latlng, zoom || 18); siteSummary(latlng); }
  sInput.addEventListener('input', () => { clearTimeout(sTimer); sTimer = setTimeout(runSearch, 300); });
  sInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { const b = sList.querySelector('button'); if (b) { e.preventDefault(); b.focus(); } }
    if (e.key === 'Escape') { sList.hidden = true; }
  });
  sList.addEventListener('keydown', (e) => {
    const items = [...sList.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); items[i + 1].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? items[i - 1] : sInput).focus(); }
    if (e.key === 'Escape') { sList.hidden = true; sInput.focus(); }
  });
  async function runSearch() {
    const raw = sInput.value.trim();
    const my = ++sSeq;
    if (raw.length < 3) { sList.hidden = true; return; }
    const digits = raw.replace(/\D/g, '');
    let items = [];
    try {
      if (/^\d[\d\s-]*$/.test(raw) && digits.length === 12) {
        const fc = await query(SRC.parcels, { where: `TAXPIN='${digits}'`, outFields: 'TAXPIN' });
        items = fc.features.map((f) => ({ text: 'Parcel ' + f.properties.TAXPIN, ll: turf.pointOnFeature(f).geometry.coordinates }));
      } else {
        const j = await locate('suggest', { text: raw.slice(0, 120), maxSuggestions: '8' });
        items = (j.suggestions || []).filter((x) => !x.isCollection && x.magicKey).map((x) => ({ text: x.text, key: x.magicKey }));
      }
    } catch { items = null; }
    if (my !== sSeq) return;
    sList.hidden = false;
    if (!items) { sList.innerHTML = '<li class="empty">Search is unavailable right now.</li>'; return; }
    if (!items.length) { sList.innerHTML = '<li class="empty">No matches.</li>'; return; }
    sList.innerHTML = '';
    for (const it of items) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = it.text;
      b.addEventListener('click', async () => {
        sList.hidden = true; sInput.value = it.text;
        let ll = it.ll;
        if (!ll) {   // a geocoder suggestion: its magicKey resolves to the matched point
          try {
            const j = await locate('findAddressCandidates', { SingleLine: it.text, magicKey: it.key, outSR: '4326', maxLocations: '1' });
            const c = (j.candidates || [])[0];
            if (c && c.location) ll = [c.location.x, c.location.y];
          } catch { /* reported below */ }
        }
        if (ll) { goTo(L.latLng(ll[1], ll[0])); return; }
        sList.innerHTML = '<li class="empty">That address could not be located right now.</li>'; sList.hidden = false;
      });
      li.append(b); sList.append(li);
    }
  }

  /* ---------- Results column ----------
     The right-hand card holds Sites Found or the municipality profile, following the tabs. It is always there, so the
     map's width never changes; each view shows an empty-state line (CSS, :empty) until it has content. */
  const RESULT_VIEWS = { find: ['Sites Found', 'chart'], muni: ['Municipality Profile', 'map'] };
  function showResults(view) {
    for (const v of Object.keys(RESULT_VIEWS)) $('#results-' + v).hidden = v !== view;
    $('#results-title').textContent = RESULT_VIEWS[view][0];
    $('#results-icon').setAttribute('href', 'assets/icons.svg#i-' + RESULT_VIEWS[view][1]);
    $('#results-expand-t').textContent = RESULT_VIEWS[view][0];
    $('#results-expand').setAttribute('aria-controls', 'results-' + view);
    $('#results-collapse').setAttribute('aria-label', 'Collapse ' + RESULT_VIEWS[view][0]);
    drawLayout();   // the strip's count belongs to Sites Found only
  }
  /* Opening a view: Find Sites and a municipality profile unfold the card so their results are seen. */
  const openResults = (view) => { listOpen = true; showResults(view); };

  /* ---------- Find sites ---------- */
  const matchLayer = L.geoJSON(null, { pane: 'matches', interactive: false,
    style: { color: C.cobalt, weight: 2.5, fillColor: C.marigold, fillOpacity: 0.6 } }).addTo(map);
  let SITES = null, lastMatches = [], floodFc = null, publicFc = null, resultSort = 'score';
  const status = (html) => { $('#find-status').innerHTML = html; if (html) showResults('find'); };

  async function prepareSites() {
    if (SITES) return SITES;
    status('Loading vacant land, zoning, sewer and water areas, and amenities (about 6 MB, first search only)…');
    const distKeys = Object.keys(DIST_LABEL);   // every amenity measured; SCORE_DIST says which ones score
    const names = ['vacant', 'munis', 'oz', 'qct', 'dda', 'sewer', 'water', 'zoning', ...distKeys];
    const got = await Promise.allSettled(names.map(getData));
    const D = Object.fromEntries(names.map((n, i) => [n, settled(got[i])]));
    if (!D.vacant || !D.munis) throw new Error('vacant land or municipal boundaries did not load');
    SITES = D.vacant.features.map((f) => {
      const xy = turf.pointOnFeature(f).geometry.coordinates;
      const z = polysAt(D.zoning, xy)[0];
      const m = polysAt(D.munis, xy)[0];
      const near = Object.fromEntries(distKeys.map((k) => [k, nearest(D[k], xy)]));
      const s = {
        f, xy, id: f.properties.OBJECTID,
        acres: f.properties.Acres != null ? +f.properties.Acres : acresOf(f),
        muni: m ? m.properties.Muni_Short_Name : 'Outside county boundary',
        oz: polysAt(D.oz, xy).length > 0, qct: polysAt(D.qct, xy).length > 0, dda: polysAt(D.dda, xy).length > 0,
        sewer: D.sewer ? polysAt(D.sewer, xy).length > 0 : null, water: D.water ? polysAt(D.water, xy).length > 0 : null,
        zCat: z ? z.properties.Category : null, zCode: z ? z.properties.Code : null,
        dist: Object.fromEntries(distKeys.map((k) => [k, near[k] ? near[k].d : null])),
        railName: near.rail ? near.rail.f.properties.station : null, flood: undefined, owner: undefined,
      };
      s.railMi = s.dist.rail;
      s.score = fitScore(s);
      s.homes = s.zCat ? Math.floor(s.acres * BUILDABLE * (DENSITY[s.zCat] || 0)) : null;
      return s;
    });
    const missing = names.filter((n) => !D[n]);
    status(missing.length ? `Ready, but these did not load, so their filters and score points are skipped: ${esc(missing.join(', '))}.` : '');
    return SITES;
  }

  /* Fit score, 0-100: see SCORE_DIST and SCORE. A factor whose data did not load scores nothing. */
  function fitScore(s) {
    let pts = 0;
    for (const [k, [p, nearMi, farMi]] of Object.entries(SCORE_DIST)) {
      const d = s.dist[k];
      if (d != null) pts += p * Math.max(0, Math.min(1, (farMi - d) / (farMi - nearMi)));
    }
    return Math.round(pts + (s.qct || s.dda ? SCORE.qctDda : 0) + (s.sewer ? SCORE.sewer : 0) + (s.water ? SCORE.water : 0));
  }
  const scoreNote = () => 'Fit score (0–100): '
    + Object.entries(SCORE_DIST).map(([k, [p, n, f]]) => `${DIST_LABEL[k]} ${p} (full within ${n} mi, none beyond ${f} mi)`).join(', ')
    + `, QCT or DDA ${SCORE.qctDda}, public sewer ${SCORE.sewer}, `
    + `public water ${SCORE.water}. Estimated homes: acres × ${BUILDABLE * 100}% buildable × `
    + Object.entries(DENSITY).map(([k, v]) => `${v}/acre ${k}`).join(', ')
    + ', none for other zoning. Weights and densities are placeholder assumptions, not zoning determinations.';

  /* The Fit Score Method window, opened from the header. Built from SCORE_DIST, SCORE and DENSITY, so it can't drift from the scoring. */
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const maxPts = Object.values(SCORE_DIST).reduce((a, [p]) => a + p, 0) + SCORE.qctDda + SCORE.sewer + SCORE.water;
  $('#method-count').textContent = `${maxPts} points max`;
  const mGroup = (ico, title, table) => `<section class="ds-group"><div class="ds-group-head"><h3>${icon(ico)} ${title}</h3></div>${table}</section>`;
  $('#method-body').innerHTML = '<p class="ds-banner">' + icon('info') + '<span>Every vacant site that Find Sites returns gets a fit score from 0 to '
    + `${maxPts}. Higher means closer to daily needs and already served by public utilities. The list of found sites is sorted by it.</span></p>`
    + mGroup('car', 'Distance factors', '<table class="ds-table plain"><caption class="sr-only">Distance factors</caption><thead><tr><th scope="col">Nearest…</th><th scope="col" class="n">Points</th>'
      + '<th scope="col" class="n">Full points within</th><th scope="col" class="n">No points beyond</th></tr></thead><tbody>'
      + Object.entries(SCORE_DIST).map(([k, [p, n, f]]) => `<tr><th scope="row">${esc(cap(DIST_LABEL[k]))}</th><td class="n">${p}</td><td class="n">${n} mi</td><td class="n">${f} mi</td></tr>`).join('')
      + '</tbody></table>'
      + '<p>Between the two distances the points fall off in a straight line. Distances are straight-line from a point inside the site. '
      + '(The site summary\'s ½-mile counts are measured along roads instead.)</p>')
    + mGroup('pin', 'Location and service factors', '<table class="ds-table plain"><caption class="sr-only">Location and service factors</caption><thead><tr><th scope="col">Site is…</th><th scope="col" class="n">Points</th></tr></thead><tbody>'
      + [['In a Qualified Census Tract or Difficult Development Area', SCORE.qctDda], ['In the public sewer service area', SCORE.sewer], ['In the public water service area', SCORE.water]]
        .map(([k, v]) => `<tr><th scope="row">${k}</th><td class="n">${v}</td></tr>`).join('')
      + `</tbody><tfoot><tr><th scope="row">Most points possible</th><td class="n">${maxPts}</td></tr></tfoot></table>`)
    + mGroup('home', 'Estimated homes', `<p class="help-card"><strong>Estimated homes</strong> = acres × ${BUILDABLE * 100}% buildable × homes per acre for the zoning category: `
      + Object.entries(DENSITY).map(([k, v]) => `${v} per acre ${esc(k)}`).join(', ') + '; none for other zoning.</p>')
    + '<p class="note-card">' + icon('info') + '<span>A factor whose data did not load scores nothing. The weights and densities are placeholder '
    + 'assumptions, not zoning determinations.</span></p>';
  const methodWin = $('#method-win');
  $('#method-btn').addEventListener('click', () => methodWin.showModal());
  $('#method-close').addEventListener('click', () => methodWin.close());
  methodWin.addEventListener('click', (e) => { if (e.target === methodWin) methodWin.close(); });   // a click on the backdrop

  /* Data Sources window: every dataset the app reads, by publisher. Links come from SRC, so the list can't drift
     from what the app queries; a new or swapped source needs its line here. Last updated is read live, once per page
     load, on first open: ArcGIS editingInfo or Socrata metadata via asOfMs, the ACS file's own build date, or "—"
     where a service reports none (DVRPC, FEMA, the locator, basemaps). */
  /* Rows: [key, dataset, created by, used for, link if not SRC]. The key names the row's SRC entry, its icon
     (assets/dataset-icons.svg#d-KEY) and its category (DS_CAT); only keys in SRC are asked for a date. "Created by" is what the source's own metadata
     says (ArcGIS copyrightText, item credits or service description; Socrata attribution), checked Dec 2026. Where a
     source names no creator, the row says so and gives who publishes it. */
  const NOT_STATED = (pub) => `Not stated by the source; published by ${pub}`;
  const SOURCES = [
    ['Montgomery County', [
      ['munis', 'Municipal boundaries', 'Montgomery County GIS', 'Municipality filter and profiles; clips regional layers to the county'],
      ['parcels', 'Parcels', 'Montgomery County GIS; line work originally created for the county by BAE Systems ADR', 'Site shapes, parcel IDs and acreage'],
      ['assess', 'Assessment data', 'Montgomery County Board of Assessments; Montgomery County GIS', 'Publicly owned land (government and school land-use codes only)'],
      ['address', 'Address points', 'Montgomery County GIS; Montgomery County Department of Public Safety', 'Site addresses in the summary'],
      ['geocoder', 'Composite address locator', NOT_STATED('Montgomery County GIS'), 'Address and parcel search'],
      ['landuse', 'Land Use 2025', 'Montgomery County GIS; Montgomery County Planning Commission; Delaware Valley Regional Planning Commission', 'Vacant land searched by Find Sites'],
      ['zoning', 'Municipal zoning', 'Montgomery County GIS', 'Zoning category filter and estimated homes'],
      ['sewer', 'Existing sewer service areas', NOT_STATED('Montgomery County'), 'Public sewer filter, flag and fit score'],
      ['water', 'Existing water service areas', NOT_STATED('Montgomery County'), 'Public water filter, flag and fit score'],
      ['streets', 'Street centerlines (911)', 'Montgomery County GIS; Montgomery County Department of Public Safety', 'Distances by road and the ½-mile road shed'],
      ['invested', 'County-invested affordable housing', NOT_STATED('Montgomery County Health and Human Services'), 'Map layer and Within ½ Mile'],
      ['schools', 'Schools', 'Montgomery County GIS', 'Map layer, Access and fit score'],
      ['hospitals', 'Hospitals', 'Montgomery County GIS', 'Map layer, Access and fit score'],
      ['clinics', "Doctors' offices and clinics", 'Esri Business Analyst (commercial data); published by Montgomery County Health and Human Services', 'Map layer, Access and fit score (name and address only)'],
      ['wic', 'SNAP or WIC retailers', NOT_STATED('Montgomery County (a copy of the state WIC retailer list, Feb 2025)'), 'WIC stores'],
    ]],
    ['U.S. Department of Housing and Urban Development (HUD)', [
      ['lihtc', 'Low-Income Housing Tax Credit properties', 'U.S. Department of Housing and Urban Development; U.S. Census Bureau', 'Map layer and Within ½ Mile'],
      ['home', 'HOME Program activity', 'U.S. Department of Housing and Urban Development; U.S. Census Bureau', 'Map layer and Within ½ Mile'],
      ['qct', 'Qualified Census Tracts, 2026', 'U.S. Department of Housing and Urban Development; U.S. Census Bureau', 'Filter, flag and fit score'],
      ['dda', 'Difficult Development Areas, 2026', 'U.S. Department of Housing and Urban Development; U.S. Census Bureau', 'Filter, flag and fit score'],
      ['oz', 'Opportunity Zones', 'U.S. Department of Housing and Urban Development', 'Filter and flag'],
    ]],
    ['Federal Emergency Management Agency (FEMA)', [
      ['flood', 'National Flood Hazard Layer: flood hazard zones', 'Federal Emergency Management Agency', 'Floodplain filter, flag and map layer'],
    ]],
    ['U.S. Environmental Protection Agency (EPA)', [
      ['brownfields', 'Brownfields (ACRES)', 'U.S. Environmental Protection Agency (Envirofacts)', 'Map layer, flag and Within ½ Mile'],
    ]],
    ['Delaware Valley Regional Planning Commission (DVRPC)', [
      ['rail', 'Passenger rail stations', 'Delaware Valley Regional Planning Commission', 'Rail filter, map layer, Access and fit score'],
      ['railLines', 'Passenger rail lines', 'Delaware Valley Regional Planning Commission', 'Rail lines map layer'],
      ['bus', 'SEPTA transit routes, Spring 2026', 'SEPTA; republished by the Delaware Valley Regional Planning Commission', 'Bus routes map layer (rail and trolley routes left out)'],
      ['busStops', 'SEPTA transit stops, Spring 2026', 'SEPTA; republished by the Delaware Valley Regional Planning Commission', 'Map layer, Access and fit score'],
    ]],
    ['U.S. Department of Agriculture (USDA)', [
      ['snap', 'SNAP retailer locations', 'USDA Food and Nutrition Service', 'Food stores layer, grocery stores, Access and fit score'],
    ]],
    ['Commonwealth of Pennsylvania', [
      ['childcare', 'Certified child care providers', 'Pennsylvania Department of Human Services', 'Map layer, Access and fit score', 'https://data.pa.gov/d/ajn5-kaxt'],
    ]],
    ['U.S. Census Bureau', [
      ['acs', 'American Community Survey 5-year estimates (2020–2024), by tract', 'U.S. Census Bureau', 'Census Tract section and map layer', 'https://www.census.gov/programs-surveys/acs'],
    ]],
    ['Basemaps', [
      ['basemap', 'Street basemap tiles', 'OpenStreetMap contributors; OpenMapTiles; served by OpenFreeMap', 'Street basemap', 'https://openfreemap.org'],
      ['aerial', 'Aerial imagery, 2021–2023', 'Pennsylvania Emergency Management Agency (PEMA); served by PASDA', 'Aerial imagery', 'https://www.pasda.psu.edu'],
    ]],
  ];
  const fullDate = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  function updatedOf(k) {
    if (!k) return Promise.resolve(null);
    if (k === 'acs') return getData('acs').then((fc) => Date.parse(fc.metadata.built + 'T12:00'));
    return asOfMs(k);
  }
  /* Category tabs in the Data Sources window, and each dataset's category by key. */
  const DS_CATS = [['bounds', 'Boundaries & Parcels'], ['land', 'Land & Zoning'], ['infra', 'Infrastructure'], ['housing', 'Housing & Funding'],
    ['hazards', 'Hazards'], ['transit', 'Transit'], ['services', 'Services'], ['census', 'Census'], ['basemaps', 'Basemaps']];
  const DS_CAT = {
    munis: 'bounds', parcels: 'bounds', assess: 'bounds', address: 'bounds', geocoder: 'bounds',
    landuse: 'land', zoning: 'land',
    sewer: 'infra', water: 'infra', streets: 'infra',
    invested: 'housing', lihtc: 'housing', home: 'housing', qct: 'housing', dda: 'housing', oz: 'housing',
    flood: 'hazards', brownfields: 'hazards',
    rail: 'transit', railLines: 'transit', bus: 'transit', busStops: 'transit',
    schools: 'services', hospitals: 'services', clinics: 'services', wic: 'services', snap: 'services', childcare: 'services',
    acs: 'census', basemap: 'basemaps', aerial: 'basemaps',
  };
  const dsIcon = (k) => `<svg class="ico ds-ico" aria-hidden="true" focusable="false"><use href="assets/dataset-icons.svg#d-${k}"/></svg>`;
  const SORT_MARK = '<svg class="sort-mark" viewBox="0 0 8 12" aria-hidden="true" focusable="false"><path class="up" d="M4 0 8 5H0Z"/><path class="down" d="M4 12 0 7H8Z"/></svg>';
  const dsTotal = SOURCES.reduce((n, [, rows]) => n + rows.length, 0);

  /* Built once, on first open. Search and the tabs hide rows and empty groups; a column header sorts every group's
     rows by that column (again to reverse, a third time back to the list order). */
  let sourcesBuilt = false;
  function buildSources() {
    sourcesBuilt = true;
    $('#sources-count').textContent = `${dsTotal} Datasets`;
    const head = ['Dataset', 'Created by', 'Used for', 'Last updated'].map((h, i) =>
      `<th scope="col"${i === 3 ? ' class="n"' : ''} aria-sort="none"><button type="button" class="sort-btn" data-col="${i}">${h} ${SORT_MARK}</button></th>`).join('');
    let order = 0;
    const body = $('#sources-body');
    body.innerHTML = '<p class="ds-banner">' + icon('info') + '<span><strong>Live public services</strong> · Everything is read live from '
      + 'these public services when the app needs it, except the Census ACS table, which is built once a year. <strong>Created by</strong> is who the '
      + "source's own metadata credits; <strong>Last updated</strong> is the date it reports for its last edit.</span></p>"
      + '<div class="ds-tools"><div class="ds-search">' + icon('search')
      + '<input type="search" id="ds-q" autocomplete="off" spellcheck="false" placeholder="Search datasets, creators or uses…" aria-label="Search data sources" aria-controls="sources-groups"></div>'
      + '<div class="ds-tabs" role="group" aria-label="Category">'
      + `<button type="button" data-cat="" aria-pressed="true">All (${dsTotal})</button>`
      + DS_CATS.map(([c, label]) => `<button type="button" data-cat="${c}" aria-pressed="false">${esc(label)}</button>`).join('') + '</div></div>'
      + '<p id="ds-status" class="sr-only" aria-live="polite"></p>'
      + '<div id="sources-groups">' + SOURCES.map(([pub, rows]) => '<section class="ds-group">'
        + `<div class="ds-group-head"><h3>${icon('pin')} ${esc(pub)}</h3><span class="ds-n"></span></div>`
        + `<table class="ds-table"><caption class="sr-only">${esc(pub)}</caption><thead><tr>${head}</tr></thead><tbody>`
        + rows.map(([k, name, by, use, url]) => {
          const text = [name, by, use, pub].join(' ').toLowerCase();
          return `<tr data-cat="${DS_CAT[k]}" data-order="${order++}" data-text="${esc(text)}">`
            + `<th scope="row"><span class="ds-name">${dsIcon(k)}<a href="${esc(url || SRC[k])}" target="_blank" rel="noopener">${esc(name)}`
            + `${icon('external')}<span class="sr-only"> (opens in a new tab)</span></a></span></th>`
            + `<td${by.startsWith('Not stated') ? ' class="unstated"' : ''}>${esc(by)}</td><td>${esc(use)}</td>`
            + `<td class="n" data-src="${k in SRC ? k : ''}">${k in SRC ? '<span class="ds-date is-wait">Checking…</span>' : '—'}</td></tr>`;
        }).join('') + '</tbody></table></section>').join('') + '</div>'
      + '<p class="ds-none" hidden>No datasets match. Try another word or the All tab.</p>'
      + '<p class="note-card">' + icon('info') + '<span>A dash means the source does not report an edit date. Dates are when the data last changed '
      + 'at its source, not when this app last read it.</span></p>';

    let cat = '', sortCol = -1, sortDir = 1;
    const cellKey = (tr, col) => col === 3 ? Number(tr.cells[3].dataset.ms || -Infinity) : tr.cells[col].textContent.trim().toLowerCase();
    function applyFilter() {
      const q = $('#ds-q').value.trim().toLowerCase();
      let shown = 0;
      for (const sec of body.querySelectorAll('.ds-group')) {
        let n = 0;
        for (const tr of sec.querySelectorAll('tbody tr')) {
          const on = (!cat || tr.dataset.cat === cat) && (!q || tr.dataset.text.includes(q));
          tr.hidden = !on;
          if (on) n++;
        }
        sec.hidden = !n;
        sec.querySelector('.ds-n').textContent = `${n} source${n === 1 ? '' : 's'}`;
        shown += n;
      }
      body.querySelector('.ds-none').hidden = shown > 0;
      $('#ds-status').textContent = `${shown} of ${dsTotal} datasets shown`;
    }
    function applySort() {
      for (const tb of body.querySelectorAll('.ds-table tbody')) {
        const trs = [...tb.rows];
        trs.sort((a, b) => {
          if (sortCol < 0) return a.dataset.order - b.dataset.order;
          const x = cellKey(a, sortCol), y = cellKey(b, sortCol);
          return (x < y ? -1 : x > y ? 1 : 0) * sortDir || a.dataset.order - b.dataset.order;
        });
        tb.append(...trs);
      }
      for (const th of body.querySelectorAll('.ds-table thead th')) {
        const col = +th.querySelector('.sort-btn').dataset.col;
        th.setAttribute('aria-sort', col !== sortCol ? 'none' : sortDir > 0 ? 'ascending' : 'descending');
      }
    }
    $('#ds-q').addEventListener('input', applyFilter);
    body.addEventListener('click', (e) => {
      const tab = e.target.closest('.ds-tabs button');
      if (tab) {
        cat = tab.dataset.cat;
        for (const b of body.querySelectorAll('.ds-tabs button')) b.setAttribute('aria-pressed', String(b === tab));
        applyFilter();
        return;
      }
      const sb = e.target.closest('.sort-btn');
      if (!sb) return;
      const col = +sb.dataset.col, first = col === 3 ? -1 : 1;   // dates newest first, text A to Z
      if (col !== sortCol) { sortCol = col; sortDir = first; }
      else if (sortDir === first) sortDir = -first;
      else sortCol = -1;
      applySort();
    });
    applyFilter();
    for (const td of body.querySelectorAll('td[data-src]:not([data-src=""])')) {
      updatedOf(td.dataset.src).then((ms) => {
        if (ms == null) { td.textContent = '—'; return; }
        td.dataset.ms = String(ms);
        td.innerHTML = `<span class="ds-date">${fullDate(ms)}</span>`;
      }, () => { td.innerHTML = '<span class="ds-date is-wait">Unavailable</span>'; });
    }
  }
  const helpWin = $('#help-win');
  $('#help-btn').addEventListener('click', () => helpWin.showModal());
  $('#help-close').addEventListener('click', () => helpWin.close());
  const sourcesWin = $('#sources-win');
  $('#sources-btn').addEventListener('click', () => { if (!sourcesBuilt) buildSources(); sourcesWin.showModal(); });
  $('#sources-close').addEventListener('click', () => sourcesWin.close());
  sourcesWin.addEventListener('click', (e) => { if (e.target === sourcesWin) sourcesWin.close(); });

  /* Publicly owned land: the assessment table's government and school land-use codes (99xx, about 5,250
     parcels), joined to parcel shapes by TAXPIN. Only the parcel number and code are read, never owner names.
     Loaded on first use of the filter. */
  async function loadPublic() {
    if (publicFc) return publicFc;
    status('Loading publicly owned parcels from the county assessment roll (first time only)…');
    const codes = new Map();
    let offset = 0;
    for (let i = 0; i < 10; i++) {
      const p = { where: "LAND_USE LIKE '99%'", outFields: 'PARCEL,LAND_USE', returnGeometry: 'false', orderByFields: 'OBJECTID', f: 'json' };
      if (offset) p.resultOffset = String(offset);
      const j = await query(SRC.assess, p);
      const got = j.features || [];
      for (const { attributes: a } of got) {
        const pin = String(a.PARCEL || '').trim();
        if (/^\d{12}$/.test(pin)) codes.set(pin, String(a.LAND_USE || '').trim());
      }
      if (!j.exceededTransferLimit || !got.length) break;
      offset += got.length;
    }
    const pins = [...codes.keys()], size = 250, batches = [];
    for (let i = 0; i < pins.length; i += size) batches.push(pins.slice(i, i + size));
    const feats = [];
    let done = 0, next = 0;
    async function worker() {   // four at a time, so the county server isn't hit with 20+ at once
      while (next < batches.length) {
        const b = batches[next++];
        const fc = await query(SRC.parcels, { where: `TAXPIN IN (${b.map((p) => "'" + p + "'").join(',')})`,
          outFields: 'TAXPIN', maxAllowableOffset: '0.00002', geometryPrecision: '6' });
        for (const f of fc.features || []) {
          if (!f.geometry) continue;
          f.properties.owner = ownerType(codes.get(String(f.properties.TAXPIN).trim()));
          feats.push(f);
        }
        status(`Loading publicly owned parcel shapes, ${++done} of ${batches.length} (first time only)…`);
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    publicFc = { type: 'FeatureCollection', features: feats };
    return publicFc;
  }

  /* The floodplain test uses each site's whole shape against FEMA's 100-year zones (about 2.5 MB), fetched in
     tiles on first use. One tile at a time, with a retry: FEMA drops connections when several arrive at once. */
  async function loadFlood() {
    if (floodFc) return floodFc;
    const [w, s, e, n] = [-75.72, 39.98, -75.0, 40.48];
    const feats = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const x0 = w + ((e - w) * i) / 3, x1 = w + ((e - w) * (i + 1)) / 3, y0 = s + ((n - s) * j) / 2, y1 = s + ((n - s) * (j + 1)) / 2;
      const params = { where: "SFHA_TF='T'", outFields: 'FLD_ZONE', geometry: [x0, y0, x1, y1].join(','),
        geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', maxAllowableOffset: '0.0001', geometryPrecision: '5' };
      status(`Fetching FEMA 100-year flood zones, part ${i * 2 + j + 1} of 6 (first time only)…`);
      let part;
      for (let attempt = 0; ; attempt++) {
        try { part = await queryAll(SRC.flood, params); break; } catch (err) {
          if (attempt >= 2) throw err;
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        }
      }
      feats.push(...part.features);
    }
    floodFc = { type: 'FeatureCollection', features: feats };
    return floodFc;
  }
  function siteInFlood(site) {
    const a = bboxOf(site.f);
    return floodFc.features.some((z) => {
      const b = bboxOf(z);
      return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1] && turf.booleanIntersects(site.f, z);
    });
  }

  /* Minimum site: presets 1 and 5 acres (about 4–11 and 22–56 estimated homes at the placeholder densities), or
     Custom, which opens a box for any value. */
  const acresCustom = $('#f-acres-custom');
  const acresChoice = () => $('input[name="f-acres-pick"]:checked');
  const acresPick = () => (acresChoice().value === 'custom' ? Math.max(0, +$('#f-acres').value || 0) : +acresChoice().value);
  function syncAcres(focus) {
    acresCustom.hidden = acresChoice().value !== 'custom';
    if (focus && !acresCustom.hidden) $('#f-acres').focus();
  }
  $('#f-acres-seg').addEventListener('change', () => syncAcres(true));
  function readFilter() {
    const zc = [...document.querySelectorAll('#f-zoning input:checked')].map((i) => i.value);
    return {
      muni: $('#f-muni').value, minAcres: acresPick(), zoning: zc,
      oz: $('#f-oz').checked, qct: $('#f-qct').checked, dda: $('#f-dda').checked,
      sewer: $('#f-sewer').checked, water: $('#f-water').checked, flood: $('#f-flood').checked,
      railMi: $('#f-rail').value ? +$('#f-rail').value : null, pub: $('#f-public').checked,
    };
  }
  function describeFilter(q) {
    const parts = [`vacant, ${q.minAcres}+ acres`, q.muni || 'countywide'];
    if (q.zoning.length) parts.push('zoned ' + q.zoning.join('/'));
    if (q.oz) parts.push('in an OZ'); if (q.qct) parts.push('in a QCT'); if (q.dda) parts.push('in a DDA');
    if (q.sewer) parts.push('public sewer'); if (q.water) parts.push('public water'); if (q.flood) parts.push('outside floodplain');
    if (q.railMi) parts.push(`within ${q.railMi} mi of rail`);
    if (q.pub) parts.push('publicly owned');
    return parts.join(' · ');
  }

  $('#find-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#find-run');
    btn.disabled = true;
    openResults('find');
    try {
      const sites = await prepareSites();
      const q = readFilter();
      let floodOk = true;
      if (q.flood) {
        try { await loadFlood(); } catch { floodOk = false; }
      }
      let pubOk = true;
      if (q.pub) {
        try {
          await loadPublic();
          for (const s of sites) if (s.owner === undefined) { const p = polysAt(publicFc, s.xy)[0]; s.owner = p ? p.properties.owner : null; }
        } catch (err) { console.warn(err); pubOk = false; }
      }
      const out = sites.filter((s) => {
        if (s.acres < q.minAcres) return false;
        if (q.muni && s.muni !== q.muni) return false;
        if (q.zoning.length && !q.zoning.includes(s.zCat)) return false;
        if (q.oz && !s.oz) return false;
        if (q.qct && !s.qct) return false;
        if (q.dda && !s.dda) return false;
        if (q.sewer && s.sewer === false) return false;
        if (q.water && s.water === false) return false;
        if (q.railMi != null && !(s.railMi != null && s.railMi <= q.railMi)) return false;
        if (q.flood && floodOk) { if (s.flood === undefined) s.flood = siteInFlood(s); if (s.flood) return false; }
        if (q.pub && pubOk && !s.owner) return false;
        return true;
      });
      lastMatches = out;
      lastMatches.query = q;
      matchLayer.clearLayers();
      matchLayer.addData({ type: 'FeatureCollection', features: out.map((s) => s.f) });
      if (out.length) map.fitBounds(matchLayer.getBounds().pad(0.1), { maxZoom: 16 });
      status([floodOk ? '' : 'FEMA did not respond, so the floodplain filter was skipped this time.',
        pubOk ? '' : 'The assessment roll did not load, so the publicly owned filter was skipped this time.'].filter(Boolean).join(' '));
      renderResults(out, q);
    } catch (err) {
      console.warn(err);
      status('Could not load the site data. Check the connection and try again.');
    } finally { btn.disabled = false; }
  });
  function clearFind() {
    $('#find-form').reset(); syncAcres(false);
    matchLayer.clearLayers(); lastMatches = []; $('#find-results').innerHTML = ''; status('');
  }
  $('#find-reset').addEventListener('click', clearFind);

  function renderResults(out, q) {
    const host = $('#find-results');
    const total = out.reduce((a, s) => a + s.acres, 0);
    const sortBtn = (k, label) => `<button type="button" data-sort="${k}" aria-pressed="${resultSort === k}">${label}</button>`;
    pager = null; drawPager();   // a new search ends stepping through the old list
    host.innerHTML = `<div class="kpis"><div class="kpi"><b>${num(out.length)}</b><span>Vacant Sites</span></div>`
      + `<div class="kpi"><b>${num(total, 1)}</b><span>Total Acres</span></div></div>`
      + `<p class="status"><strong>${num(out.length)} sites</strong> match: ${esc(describeFilter(q))}</p>`
      + `<div class="result-tools"><button type="button" class="primary" id="r-csv">${icon('download')} Export CSV</button><button type="button" id="r-print">${icon('print')} Print Results</button></div>`
      + (out.length ? `<div class="list-head"><h3 class="sub" id="r-list-title"></h3><div class="sort" role="group" aria-label="Sort sites">${sortBtn('score', 'Best fit')}${sortBtn('acres', 'Largest')}</div></div>`
        + '<ul class="site-list" id="r-list" aria-labelledby="r-list-title"></ul>'
        + `<p class="note-card">${icon('info')}<span>Sites are sorted by fit score; Fit Score Method, top right, explains it.${out.some((s) => s.owner) ? ' Owner type is from the county assessment land-use code; a site counts as public when its interior point is on a public parcel.' : ''}</span></p>`
        : '<p class="note">Try fewer criteria or a smaller minimum size.</p>');
    const list = $('#r-list');
    const drawList = () => {
      const sorted = [...out].sort(resultSort === 'score' ? (a, b) => b.score - a.score || b.acres - a.acres : (a, b) => b.acres - a.acres);
      $('#r-list-title').textContent = `${resultSort === 'score' ? 'Best-fit sites' : 'Largest sites'}${out.length > 100 ? ' (top 100)' : ''}`;
      list.replaceChildren();
      const shown = sorted.slice(0, 100);
      shown.forEach((s, i) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        const score = document.createElement('span');
        score.className = 'score';
        score.textContent = s.score;
        score.title = 'Fit score out of 100';
        const zone = s.zCat ? ' · ' + s.zCat + (s.zCode ? ' (' + s.zCode + ')' : '') : '';
        const extra = [s.homes ? '≈' + num(s.homes) + ' homes' : '', s.owner ? 'Public: ' + s.owner : ''].filter(Boolean).join(' · ');
        b.append(score, `${num(s.acres, 2)} ac · ${s.muni}${zone}${extra ? ' · ' + extra : ''}`);
        b.setAttribute('aria-label', `Fit score ${s.score}. ${b.textContent.slice(String(s.score).length)}`);
        b.addEventListener('click', () => openSite(shown, i));
        li.append(b); list.append(li);
      });
    };
    if (list) {
      drawList();
      for (const btn of host.querySelectorAll('[data-sort]')) {
        btn.addEventListener('click', () => {
          resultSort = btn.dataset.sort;
          for (const o of host.querySelectorAll('[data-sort]')) o.setAttribute('aria-pressed', String(o === btn));
          drawList();
        });
      }
    }
    $('#r-csv').addEventListener('click', () => {
      const yn = (v) => (v == null ? '' : v ? 'Y' : 'N');
      const d2 = (v) => (v == null ? null : +v.toFixed(2));
      downloadCsv('vacant-sites.csv', [
        ['land_use_id', 'municipality', 'acres', 'fit_score', 'est_homes', 'zoning_category', 'zoning_code', 'owner_type',
          'opportunity_zone', 'qct', 'dda', 'public_sewer', 'public_water', 'in_100yr_floodplain', 'nearest_rail_station', 'rail_miles',
          'bus_stop_miles', 'grocery_miles', 'school_miles', 'childcare_miles', 'medical_miles', 'snap_miles', 'lat', 'lon'],
        ...[...out].sort((a, b) => b.score - a.score).map((s) => [s.id, s.muni, +s.acres.toFixed(2), s.score, s.homes, s.zCat, s.zCode,
          s.owner === undefined ? '' : s.owner || 'Not public', yn(s.oz), yn(s.qct), yn(s.dda), yn(s.sewer), yn(s.water),
          s.flood === undefined ? '' : yn(s.flood), s.railName, d2(s.dist.rail), d2(s.dist.busStops), d2(s.dist.grocery), d2(s.dist.schools),
          d2(s.dist.childcare), d2(s.dist.medical), d2(s.dist.snap), +s.xy[1].toFixed(6), +s.xy[0].toFixed(6)]),
        [], ['Filter: ' + describeFilter(q)], [scoreNote()],
        ['Sources: Montgomery County Land Use 2025, Municipal Zoning, Sewer/Water Service Areas, Assessment Data, Schools, Hospitals, Doctors and Clinics; '
          + 'HUD; FEMA NFHL; DVRPC (SEPTA stations, routes and stops); USDA FNS SNAP retailers; PA DHS child care providers. Exported ' + new Date().toLocaleDateString('en-US')],
      ]);
    });
    $('#r-print').addEventListener('click', () => printPage(false));
  }

  /* ---------- Municipality profile ---------- */
  const PROFILE_ACCESS = [['rail', 'SEPTA rail and Metro stations'], ['busStops', 'SEPTA bus and trolley stops'], ['schools', 'Schools'],
    ['grocery', 'Supermarkets and grocery stores'], ['snap', 'Stores accepting SNAP'], ['wic', 'Stores accepting WIC'],
    ['childcare', 'Child care providers'], ['hospitals', 'Hospitals'], ['clinics', "Doctors' offices and clinics"]];
  async function renderProfile(name) {
    const host = $('#muni-profile');
    if (!name) { host.innerHTML = ''; return; }
    host.innerHTML = '<p class="loading">Building the profile…</p>';
    openResults('muni');
    const names = ['munis', 'vacant', 'lihtc', 'home', 'invested', 'brownfields', 'oz', 'qct', 'dda', 'acs', 'sewer', ...PROFILE_ACCESS.map((a) => a[0])];
    const got = await Promise.allSettled(names.map(getData));
    const D = Object.fromEntries(names.map((n, i) => [n, settled(got[i])]));
    if ($('#m-muni').value !== name) return;
    const m = D.munis && D.munis.features.find((f) => f.properties.Muni_Short_Name === name);
    if (!m) { host.innerHTML = '<p class="note">Municipal boundaries did not load.</p>'; return; }
    map.fitBounds(L.geoJSON(m).getBounds(), { padding: [20, 20] });
    showHighlight(m.geometry);

    const inM = (xy) => polysAt({ features: [m] }, xy).length > 0;
    const pts = (k) => (D[k] ? D[k].features.filter((f) => inM(f.geometry.coordinates)) : null);
    const sum = (fs, key) => fs.reduce((a, f) => a + (+f.properties[key] || 0), 0);
    const area = acresOf(m);
    const vac = D.vacant ? D.vacant.features.filter((f) => inM(turf.pointOnFeature(f).geometry.coordinates)) : null;
    const vacAc = vac ? sum(vac, 'Acres') : null;
    const vacSewer = vac && D.sewer ? vac.filter((f) => polysAt(D.sewer, turf.pointOnFeature(f).geometry.coordinates).length).reduce((a, f) => a + (+f.properties.Acres || 0), 0) : null;
    const lihtc = pts('lihtc'), home = pts('home'), inv = pts('invested');
    const coverage = (k) => {
      if (!D[k]) return null;
      let ac = 0;
      for (const z of D[k].features) {
        try { const x = turf.intersect(turf.featureCollection([m, z])); if (x) ac += acresOf(x); } catch { /* bad ring: skip */ }
      }
      return (100 * ac) / area;
    };
    const tracts = D.acs ? D.acs.features.filter((t) => inM(turf.pointOnFeature(t).geometry.coordinates)) : [];
    const w = tracts.filter((t) => t.properties.rentBurdenPct != null && t.properties.renterHH);
    const wSum = w.reduce((a, t) => a + t.properties.renterHH, 0);
    const burden = wSum ? w.reduce((a, t) => a + t.properties.rentBurdenPct * t.properties.renterHH, 0) / wSum : null;
    const incomes = tracts.map((t) => t.properties.medIncome).filter((v) => v != null);
    const shaky = w.filter((t) => t.properties.rel && t.properties.rel.rentBurdenPct === 'l').length;
    const c = (v) => (v == null ? '—' : num(v));
    const pct = (v) => (v == null ? '—' : num(v, 1) + '%');

    const rows = {
      land: [['Land area', num(area) + ' acres'], ['Vacant land (2025)', vac ? `${num(vac.length)} parcels · ${num(vacAc, 1)} acres` : '—'],
        ['Vacant acres with public sewer', vacSewer == null ? '—' : num(vacSewer, 1)], ['Brownfields (EPA)', c(pts('brownfields') && pts('brownfields').length)]],
      housing: [['LIHTC properties', lihtc ? `${lihtc.length} · ${num(sum(lihtc, 'LI_UNITS'))} low-income units` : '—'],
        ['HOME projects', home ? `${home.length} · ${num(sum(home, 'TOTAL_HOME_UNITS'))} units · ${usd(sum(home, 'TOTAL_HOME_FUND'))}` : '—'],
        ['County-invested projects', inv ? `${inv.length} · ${num(sum(inv, 'Number_of_Units'))} units` : '—']],
      elig: [['Area in Opportunity Zones', pct(coverage('oz'))], ['Area in QCTs (2026)', pct(coverage('qct'))], ['Area in DDAs (2026)', pct(coverage('dda'))]],
      need: [['Census tracts', String(tracts.length)], ['Renters paying 30%+ of income', pct(burden)],
        ['Median household income', incomes.length ? (incomes.length > 1 ? `${usd(Math.min(...incomes))} – ${usd(Math.max(...incomes))}` : usd(incomes[0])) : '—']],
      access: PROFILE_ACCESS.map(([k, label]) => [label, c(pts(k) && pts(k).length)]),
    };
    const table = (cap, rs) => `<table class="stats"><caption>${esc(cap)}</caption><tbody>${rs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td class="n">${esc(v)}</td></tr>`).join('')}</tbody></table>`;
    host.innerHTML = `<div class="kpis"><div class="kpi"><b>${vac ? num(vacAc, 0) : '—'}</b><span>Vacant Acres</span></div>`
      + `<div class="kpi"><b>${lihtc ? num(sum(lihtc, 'LI_UNITS')) : '—'}</b><span>LIHTC Units</span></div>`
      + `<div class="kpi"><b>${pct(burden)}</b><span>Renters Cost-Burdened</span></div></div>`
      + table('Land', rows.land) + table('Affordable housing already here', rows.housing) + table('Funding eligibility', rows.elig)
      + table('Housing need (ACS 5-year)', rows.need) + table('Access', rows.access)
      + `<div class="result-tools"><button type="button" class="primary" id="m-csv">${icon('download')} Export CSV</button><button type="button" id="m-print">${icon('print')} Print Profile</button></div>`
      + `<p class="note-card">${icon('info')}<span>Tract figures use tracts whose interior point is in the municipality; the cost-burden share is weighted by renter households.`
      + (shaky ? ` ${shaky} of those ${w.length} tracts have an unreliable cost-burden estimate on their own; pooled, the figure is steadier, but no margin is computed for it.` : '')
      + '</span></p>';
    $('#m-csv').addEventListener('click', () => downloadCsv(`${name.replace(/[^A-Za-z0-9]+/g, '-')}-profile.csv`,
      [['municipality', 'section', 'measure', 'value'], ...Object.entries(rows).flatMap(([sec, rs]) => rs.map(([k, v]) => [name, sec, k, v]))]));
    $('#m-print').addEventListener('click', () => printPage(false));
  }
  $('#m-muni').addEventListener('change', (e) => renderProfile(e.target.value));

  /* ---------- Tabs ---------- */
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function selectTab(tab) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    }
    /* The results column follows the tab. */
    const view = { 'tab-find': 'find', 'tab-muni': 'muni' }[tab.id];
    if (view) showResults(view);
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t));
    t.addEventListener('keydown', (e) => {
      const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (k) { e.preventDefault(); const n = tabs[(i + k + tabs.length) % tabs.length]; selectTab(n); n.focus(); }
    });
  });

  /* ---------- Print ---------- */
  function printPage(summaryOnly) {
    document.body.classList.toggle('print-summary', !!summaryOnly);
    window.print();
  }
  window.addEventListener('beforeprint', () => map.invalidateSize());
  window.addEventListener('afterprint', () => { document.body.classList.remove('print-summary'); map.invalidateSize(); });

  /* ---------- Legend ----------
     Bottom left, over the scale bar: only what is drawn on the map and has something in the current view.
     Multi-class layers get their small swatch here; their full keys stay in the Layers window. */
  const LEGEND_KEY = 'ahse-legend-open';
  let legendOpen = (() => { try { const v = localStorage.getItem(LEGEND_KEY); if (v != null) return v === '1'; } catch { /* blocked */ }
    return !matchMedia('(max-width: 820px)').matches; })();
  const rectSw = (attrs) => `<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="13" rx="2" ${attrs}/></svg>`;
  const LEGEND_EXTRA = [
    [() => matchLayer, rectSw('fill="#fab223" fill-opacity="0.6" stroke="#03425c" stroke-width="1.6"'), 'Sites found'],
    [() => highlight, '<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="2" y="2" width="16" height="12" rx="2" fill="none" stroke="#fab223" stroke-width="3"/>'
      + '<rect x="2" y="2" width="16" height="12" rx="2" fill="#fab223" fill-opacity="0.15" stroke="#03425c" stroke-width="1.2"/></svg>', 'Selected site'],
    [() => shed, rectSw('fill="#a9dcd6" fill-opacity="0.5" stroke="#03425c" stroke-width="1.4" stroke-dasharray="3 2"'), '½-mile road shed'],
  ];
  function inView(lyr, b) {
    if (lyr instanceof L.LayerGroup) return lyr.getLayers().some((l) => inView(l, b));
    if (lyr.getLatLng) return b.contains(lyr.getLatLng());
    if (lyr.getBounds) return b.intersects(lyr.getBounds());
    return true;
  }
  const legendCtl = L.control({ position: 'bottomleft' });
  legendCtl.onAdd = () => {
    const el = L.DomUtil.create('div', 'map-legend');
    el.innerHTML = `<button type="button" class="legend-toggle" aria-expanded="${legendOpen}" aria-controls="legend-list">${icon('chevron-down')}Legend</button>`
      + `<ul id="legend-list" class="legend-list"${legendOpen ? '' : ' hidden'}></ul>`;
    L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el);
    const btn = el.querySelector('button'), list = el.querySelector('ul');
    btn.addEventListener('click', () => {
      legendOpen = !legendOpen;
      btn.setAttribute('aria-expanded', String(legendOpen)); list.hidden = !legendOpen;
      try { localStorage.setItem(LEGEND_KEY, legendOpen ? '1' : '0'); } catch { /* blocked */ }
    });
    return el;
  };
  legendCtl.addTo(map);
  function drawLegend() {
    const el = legendCtl.getContainer(), b = map.getBounds(), rows = [];
    for (const [get, sw, label] of LEGEND_EXTRA) {
      const g = get();
      if (map.hasLayer(g) && g.getLayers().length && inView(g, b)) rows.push([sw, label]);
    }
    for (const def of LAYERS) {
      const l = def.layer;
      if (!l || !map.hasLayer(l)) continue;
      if (def.kind === 'image' ? !l._img : !inView(l, b)) continue;
      if (def.legendRows) rows.push(...def.legendRows(l, b)); else rows.push([swatchSvg(def), def.label]);
    }
    el.hidden = !rows.length;
    el.querySelector('ul').innerHTML = rows.map(([sw, t]) => `<li><span class="swatch">${sw}</span>${esc(t)}</li>`).join('');
  }
  let legendT = 0;
  const queueLegend = () => { clearTimeout(legendT); legendT = setTimeout(drawLegend, 150); };   // adding a layer's features fires once per feature
  map.on('moveend layeradd layerremove', queueLegend);
  queueLegend();

  /* ---------- Start ---------- */
  buildLayerList();
  for (const cat of Object.keys(ZONING).filter((k) => k !== 'No Data')) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" value="${esc(cat)}"> ${esc(cat)}`;
    $('#f-zoning').append(l);
  }
  getData('munis').then((fc) => {
    const names = fc.features.map((f) => f.properties.Muni_Short_Name).filter(Boolean).sort((a, b) => a.localeCompare(b));
    for (const sel of [$('#f-muni'), $('#m-muni')]) for (const n of names) sel.append(new Option(n, n));
  }).catch(() => { status('Municipal boundaries did not load; the municipality lists are empty.'); });
  /* Warm the small point layers the site summary uses, so the first click is quick. */
  ['oz', 'qct', 'dda', 'lihtc', 'home', 'invested', 'brownfields', 'acs', 'luInfo', ...ACCESS.map((a) => a[0])].forEach((n) => getData(n).catch(() => {}));
})();
