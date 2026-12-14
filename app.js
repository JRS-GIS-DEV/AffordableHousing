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
    bus: DVRPC + '/septa_transitroutes/FeatureServer/0',
    busStops: DVRPC + '/septa_transitstops/FeatureServer/0',   // one row per stop, route and direction
    schools: COUNTY + '/Montgomery_County_Schools/FeatureServer/0',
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
  /* Pages past maxRecordCount. resultOffset is only sent after the first page: the parcel
     service returns nothing for some paged spatial queries (see the services memo). */
  async function queryAll(url, params) {
    const feats = [];
    let offset = 0;
    for (let i = 0; i < 25; i++) {
      const p = offset ? { ...params, resultOffset: String(offset) } : params;
      const j = await query(url, p);
      const got = j.features || [];
      feats.push(...got);
      const more = j.exceededTransferLimit || (j.properties && j.properties.exceededTransferLimit);
      if (!more || !got.length) break;
      offset += got.length;
    }
    return { type: 'FeatureCollection', features: feats.filter((f) => f.geometry) };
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
  async function asOfDate(src) {
    const r = await fetch(src === 'childcare' ? SRC.childcareMeta : SRC[src] + '?f=json');
    const j = await r.json();
    const ms = src === 'childcare' ? Date.parse(j.dataUpdatedAt) : j.editingInfo && (j.editingInfo.dataLastEditDate || j.editingInfo.lastEditDate);
    return Number.isFinite(ms) ? new Date(ms).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : null;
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
  const LOADERS = {
    munis: () => queryAll(SRC.munis, { outFields: 'Name', maxAllowableOffset: '0.00005', geometryPrecision: '6' }),
    oz: () => queryAll(SRC.oz, { where: "STATE='42' AND COUNTY='091'", outFields: 'GEOID10,TRACT' }),
    qct: () => queryAll(SRC.qct, { where: "STATE='42' AND COUNTY='091'", outFields: 'GEOID,NAME' }),
    dda: async () => clipPolys(await queryAll(SRC.dda, { ...ENV, outFields: 'ZCTA5,DDA_NAME,DDA_TYPE' })),
    lihtc: () => queryAll(SRC.lihtc, { where: "STATE2KX='42' AND CNTY2KX='91'",
      outFields: 'PROJECT,PROJ_ADD,PROJ_CTY,N_UNITS,LI_UNITS,YR_PIS,YR_ALLOC,NON_PROF,TRGT_ELD,TRGT_FAM' }),
    home: async () => clipPoints(await queryAll(SRC.home, { ...ENV, where: "STATE='PA'",
      outFields: 'NAME,ADDRESS,CITY,GRANTEE,TOTAL_HOME_FUND,TOTAL_UNITS,TOTAL_HOME_UNITS,COMPLETED_DT' })),
    invested: () => queryAll(SRC.invested, { outFields: 'Project_Name,Address,Number_of_Units,Senior__Multi_family' }),
    brownfields: () => queryAll(SRC.brownfields, { where: "state_code='PA' AND county_name='MONTGOMERY'",
      outFields: 'primary_name,location_address,city_name,pgm_sys_id,facility_url' }),
    /* Amenities that a border site might reach across the county line load for the whole ENV box; the map
       clips what it draws to the county (def.clip), but distances use everything. */
    rail: () => queryAll(SRC.rail, { ...ENV, where: "operator='SEPTA'", outFields: 'station,line,type' }),
    bus: () => queryAll(SRC.bus, { ...ENV, outFields: 'lineabbr,linename', maxAllowableOffset: '0.0004', geometryPrecision: '5' }),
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
  map.fitBounds(COUNTY_BOUNDS, { padding: [12, 12] });
  L.control.zoom({ position: 'topleft', zoomInText: icon('plus'), zoomOutText: icon('minus') }).addTo(map);
  L.control.scale({ position: 'bottomleft', metric: false }).addTo(map);
  [['context', 405], ['zones', 410], ['flood', 415], ['elig', 420], ['sites', 430], ['matches', 435], ['parcels', 440], ['bounds', 445], ['highlight', 450], ['dots', 455]]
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
  map.attributionControl.addAttribution('HUD, EPA, FEMA, USDA FNS, PA DHS, DVRPC, U.S. Census Bureau, Montgomery County');

  /* Point symbols: shape plus colour, so no layer depends on colour alone. */
  function shapeSvg(shape, fill, stroke, s = 14) {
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
    return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true" focusable="false"><g fill="${fill}" stroke="${stroke}" stroke-width="1.5">${el}</g></svg>`;
  }
  function swatchSvg(def) {
    if (def.shape) return shapeSvg(def.shape, def.fill, def.stroke || '#fff', 14);
    if (def.kind === 'dots') return `<svg viewBox="0 0 20 16" aria-hidden="true"><circle cx="10" cy="8" r="4" fill="${def.fill}" stroke="#ffffff" stroke-width="1.2"/></svg>`;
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

  /* Popups: every value from a service is escaped. */
  const POPUPS = {
    lihtc: (p) => `<h4>${esc(p.PROJECT || 'LIHTC property')}</h4><p>${esc(p.PROJ_ADD)}, ${esc(p.PROJ_CTY)}</p>`
      + `<p>${num(p.LI_UNITS)} low-income of ${num(p.N_UNITS)} units</p><p>Placed in service ${esc(p.YR_PIS || '—')}</p>`,
    home: (p) => `<h4>${esc(p.NAME || 'HOME-funded activity')}</h4><p>${esc(p.ADDRESS)}, ${esc(p.CITY)}</p>`
      + `<p>${num(p.TOTAL_HOME_UNITS)} HOME units of ${num(p.TOTAL_UNITS)} · ${usd(p.TOTAL_HOME_FUND)} HOME</p><p>Grantee: ${esc(p.GRANTEE)}</p>`,
    invested: (p) => `<h4>${esc(p.Project_Name || 'County-invested project')}</h4><p>${esc(p.Address)}</p>`
      + `<p>${num(p.Number_of_Units)} units · ${esc(p.Senior__Multi_family || '')}</p>`,
    brownfields: (p) => {
      const link = /^https:\/\//i.test(p.facility_url || '') ? `<p><a href="${esc(p.facility_url)}" target="_blank" rel="noopener noreferrer">EPA record</a></p>` : '';
      return `<h4>${esc(p.primary_name || 'Brownfield')}</h4><p>${esc(p.location_address)}, ${esc(p.city_name)}</p><p>EPA ACRES ${esc(p.pgm_sys_id)}</p>${link}`;
    },
    rail: (p) => `<h4>${esc(p.station)}</h4><p>SEPTA ${esc(p.line)} · ${esc(p.type)}</p>`,
    busStops: (p) => `<h4>${esc(p.name)}</h4><p>SEPTA stop · routes ${esc(p.routes)}</p>`,
    schools: (p) => `<h4>${esc(p.Name)}</h4><p>${esc(p.Type)} ${esc(p.School_Level)}</p><p>${esc(p.District)}</p>`,
    grocery: (p) => `<h4>${esc(p.Store_Name)}</h4><p>${esc(p.Store_Street_Address)}, ${esc(p.City)}</p><p>${esc(p.Store_Type)} · accepts SNAP</p>`,
    snap: (p) => `<h4>${esc(p.Store_Name)}</h4><p>${esc(p.Store_Street_Address)}, ${esc(p.City)}</p><p>${esc(p.Store_Type)} · accepts SNAP</p>`,
    wic: (p) => `<h4>${esc(p.Store_Name)}</h4><p>${esc(p.FullAdress)}</p><p>Accepts WIC</p>`,
    /* Family and group child care homes are private houses: no address in their popups. */
    childcare: (p) => {
      const home = /home/i.test(p.provider_type || '');
      const stars = p.star_level && p.star_level !== 'N/A' ? ' · Keystone ' + esc(p.star_level) : '';
      const cap = p.capacity && p.capacity !== 'N/A' ? `<p>Licensed for ${num(p.capacity)} children</p>` : '';
      return `<h4>${esc(p.facility_name)}</h4>${home ? '' : `<p>${esc(p.facility_address)}, ${esc(p.facility_city)}</p>`}<p>${esc(p.provider_type)}${stars}</p>${cap}`;
    },
    hospitals: (p) => `<h4>${esc(p.Name)}</h4><p>${esc(p.Address)}, ${esc(p.City)}</p><p>${esc(p.Type || 'Hospital')}</p>`,
    clinics: (p) => `<h4>${esc(p.CONAME)}</h4><p>${esc(p.ADDR)}, ${esc(p.CITY)}</p><p>Doctor's office or clinic</p>`,
  };
  const TITLE = { lihtc: 'PROJECT', home: 'NAME', invested: 'Project_Name', brownfields: 'primary_name', rail: 'station', schools: 'Name',
    grocery: 'Store_Name', snap: 'Store_Name', wic: 'Store_Name', childcare: 'facility_name', hospitals: 'Name', clinics: 'CONAME' };

  /* ---------- Layers ---------- */
  const LAYERS = [
    { id: 'vacant', group: 'Site screening', label: 'Vacant land (2025 land use)', data: 'vacant', pane: 'sites', on: true,
      style: { color: C.evergreen, weight: 1, fillColor: C.evergreen, fillOpacity: 0.32 },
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
    { id: 'home', group: 'Funding & eligibility', label: 'HOME-funded activities', data: 'home', shape: 'diamond', fill: C.marigold, stroke: C.cobalt, on: true,
      count: (fc) => `${fc.features.length} activities · ${num(fc.features.reduce((a, f) => a + (+f.properties.TOTAL_HOME_UNITS || 0), 0))} HOME units` },
    { id: 'invested', group: 'Funding & eligibility', label: 'County-invested affordable housing', data: 'invested', shape: 'square', fill: C.evergreen, on: true,
      count: (fc) => `${fc.features.length} projects · ${num(fc.features.reduce((a, f) => a + (+f.properties.Number_of_Units || 0), 0))} units` },

    /* Amenities. clip: draw only what is in the county. asOf: the source whose last-edit date is shown. */
    { id: 'rail', group: 'Amenities', label: 'SEPTA rail and Metro stations', data: 'rail', clip: true, shape: 'square', fill: '#ffffff', stroke: C.cobalt,
      count: (fc) => `${fc.features.length} stations` },
    { id: 'bus', group: 'Amenities', label: 'SEPTA routes', data: 'bus', clip: true, kind: 'line', pane: 'zones', style: { color: '#4f7f93', weight: 2, opacity: 0.75 },
      count: (fc) => `${fc.features.length} routes` },
    { id: 'busStops', group: 'Amenities', label: 'SEPTA bus and trolley stops', data: 'busStops', clip: true, kind: 'dots', minZoom: 14, fill: '#4f7f93',
      count: (fc) => `${num(fc.features.length)} stops` },
    { id: 'schools', group: 'Amenities', label: 'Schools', data: 'schools', asOf: 'schools', shape: 'circle', fill: '#ffffff', stroke: C.evergreen,
      count: (fc) => `${fc.features.length} schools` },
    { id: 'grocery', group: 'Amenities', label: 'Supermarkets and grocery stores', data: 'grocery', clip: true, asOf: 'snap', shape: 'triangle', fill: C.frost, stroke: C.evergreen,
      count: (fc) => `${fc.features.length} stores` },
    { id: 'snap', group: 'Amenities', label: 'Stores accepting SNAP', data: 'snap', clip: true, asOf: 'snap', shape: 'pentagon', fill: '#8fa199', stroke: C.evergreen,
      count: (fc) => `${fc.features.length} stores` },
    { id: 'wic', group: 'Amenities', label: 'Stores accepting WIC', data: 'wic', asOf: 'wic', shape: 'star', fill: C.marigold, stroke: C.evergreen,
      count: (fc) => `${fc.features.length} stores` },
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
      style: { color: '#4d4d4d', weight: 0.7, opacity: 0.8, fill: false } },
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
      const icon = L.divIcon({ className: 'pt-icon', html: shapeSvg(def.shape, def.fill, def.stroke || '#ffffff', 14), iconSize: [14, 14], iconAnchor: [7, 7] });
      return L.geoJSON(fc, {
        pointToLayer: (f, ll) => L.marker(ll, { icon, title: String(f.properties[TITLE[def.id]] || def.label), alt: def.label, riseOnHover: true }),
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
  async function setVisible(def) {
    if (def.legend) def.legend.hidden = !def.box.checked;
    if (def.extraCtl) def.extraCtl.hidden = !def.box.checked;
    try {
      const lyr = await ensureLayer(def);
      if (def.box.checked && !zoomedOut(def)) lyr.addTo(map); else map.removeLayer(lyr);
    } catch (e) {
      console.warn(def.id, e);
      def.box.checked = false;
    }
    updateZoomNotes();
  }
  /* Point layers with a minZoom are loaded whole but drawn only from that zoom in. */
  const zoomedOut = (def) => def.kind === 'dots' && map.getZoom() < def.minZoom;
  function updateZoomNotes() {
    for (const def of LAYERS) {
      if (!def.minZoom || !def.box) continue;
      if (def.kind === 'dots' && def.layer) {
        const show = def.box.checked && !zoomedOut(def);
        if (show !== map.hasLayer(def.layer)) { if (show) def.layer.addTo(map); else map.removeLayer(def.layer); }
      }
      if (def.box.checked && map.getZoom() < def.minZoom) setMeta(def, 'Zoom in closer to see this layer');
      else if (!def.meta.classList.contains('warn')) setMeta(def, '');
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
    def.legend.innerHTML = legendList(items).innerHTML;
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
      def.box.addEventListener('change', () => setVisible(def));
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

  /* Locate: the browser's own geolocation (asks permission; works on localhost or HTTPS). Nothing leaves the page. */
  const mapMsg = $('#map-msg'), here = L.layerGroup().addTo(map);
  let msgTimer = 0;
  function mapMessage(text) {
    clearTimeout(msgTimer);
    mapMsg.textContent = text; mapMsg.hidden = !text;
    if (text) msgTimer = setTimeout(() => { mapMsg.hidden = true; }, 6000);
  }
  $('#locate-btn').addEventListener('click', () => { mapMessage('Finding your location…'); map.locate({ setView: true, maxZoom: 16 }); });
  map.on('locationfound', (e) => {
    here.clearLayers();
    L.circle(e.latlng, { radius: e.accuracy, color: C.cobalt, weight: 1, fillOpacity: 0.08, interactive: false }).addTo(here);
    L.circleMarker(e.latlng, { radius: 7, color: '#ffffff', weight: 2, fillColor: C.cobalt, fillOpacity: 1, interactive: false }).addTo(here);
    mapMessage('');
  });
  map.on('locationerror', () => mapMessage('Your location is not available. Check the browser\'s location permission.'));

  /* ---------- Site summary ---------- */
  const highlight = L.layerGroup().addTo(map);
  let summarySeq = 0;
  function showHighlight(geom) {
    highlight.clearLayers();
    if (!geom) return;
    L.geoJSON(geom, { pane: 'highlight', interactive: false, style: { color: C.marigold, weight: 7, opacity: 0.9, fill: false } }).addTo(highlight);
    L.geoJSON(geom, { pane: 'highlight', interactive: false, style: { color: C.cobalt, weight: 2.5, fill: true, fillColor: C.marigold, fillOpacity: 0.15 } }).addTo(highlight);
  }
  function flag(on, yes, no, warn) {
    return `<li class="flag ${on ? (warn ? 'warn' : 'yes') : 'no'}">${on && warn ? icon('warning') : ''}${esc(on ? yes : no)}</li>`;
  }
  const settled = (r) => (r.status === 'fulfilled' ? r.value : null);
  /* The summary's Access section: data source, label, how to name the nearest one. */
  const ACCESS = [
    ['rail', 'Nearest rail station', (p) => `${esc(p.station)} <span class="hint-inline">(${esc(p.line)})</span>`],
    ['busStops', 'Nearest bus stop', (p) => `${esc(p.name)} <span class="hint-inline">(routes ${esc(p.routes)})</span>`],
    ['schools', 'Nearest school', (p) => esc(p.Name)],
    ['grocery', 'Nearest grocery', (p) => esc(p.Store_Name)],
    ['snap', 'Nearest SNAP store', (p) => esc(p.Store_Name)],
    ['wic', 'Nearest WIC store', (p) => esc(p.Store_Name)],
    ['childcare', 'Nearest child care', (p) => esc(p.facility_name)],
    ['medical', 'Nearest hospital or doctor', (p) => esc(p.Name || p.CONAME)],
  ];

  /* The pager steps through the Sites Found list while a summary came from it; a map click or search ends it. */
  let pager = null;   // { list, i }
  function drawPager() {
    $('#pager').hidden = !pager;
    if (!pager) return;
    $('#pg-pos').textContent = `${num(pager.i + 1)} of ${num(pager.list.length)}`;
    $('#pg-prev').disabled = pager.i === 0;
    $('#pg-next').disabled = pager.i === pager.list.length - 1;
  }
  function openSite(list, i) {
    pager = { list, i };
    const s = list[i];
    /* Where the summary floats over the map (mid widths), keep the site clear of it */
    const floating = matchMedia('(min-width: 821px) and (max-width: 1500px)').matches;
    map.fitBounds(L.geoJSON(s.f).getBounds().pad(0.4), { maxZoom: 18, paddingBottomRight: [floating ? 360 : 0, 0] });
    siteSummary(L.latLng(s.xy[1], s.xy[0]), true);
  }
  $('#pg-prev').addEventListener('click', () => { if (pager && pager.i > 0) openSite(pager.list, pager.i - 1); });
  $('#pg-next').addEventListener('click', () => { if (pager && pager.i < pager.list.length - 1) openSite(pager.list, pager.i + 1); });
  const SUMMARY_EMPTY = $('#summary-body').innerHTML;

  async function siteSummary(latlng, keepPager) {
    const my = ++summarySeq;
    const card = $('#summary'), body = $('#summary-body');
    if (!keepPager) pager = null;
    drawPager();
    card.classList.remove('is-empty');
    body.innerHTML = '<p class="loading">Looking up this site…</p>';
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
    const names = ['munis', 'oz', 'qct', 'dda', 'lihtc', 'home', 'invested', 'brownfields', 'acs', 'luInfo', ...ACCESS.map((a) => a[0])];
    const got = await Promise.allSettled(names.map(getData));
    const D = Object.fromEntries(names.map((n, i) => [n, settled(got[i])]));
    if (my !== summarySeq) return;

    showHighlight(parcel && parcel.geometry);
    const centre = parcel && parcel.geometry ? turf.pointOnFeature(parcel).geometry.coordinates : xy;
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
    const near = (k) => within(D[k], centre, NEARBY_MI);
    const nLihtc = near('lihtc'), nHome = near('home'), nInv = near('invested'), nBf = near('brownfields');
    const acres = parcel ? (parcel.properties.CALCACREAGE || acresOf(parcel)) : null;

    const rows = [
      ['Site address', esc(address || (parcel ? 'No address point on this parcel' : 'Map location'))],
      ['Parcel ID', parcel ? `${esc(pin || '—')}${parcel.properties.ALTERNATEID ? ' · map ' + esc(parcel.properties.ALTERNATEID) : ''}` : 'No parcel here (street, rail or water)'],
      ['Municipality', esc(muni ? muni.properties.Name : '—')],
      ['Total area', acres != null ? `${num(acres, 2)} acres <span class="hint-inline">(${num(acres * 43560)} sq ft)</span>` : '—'],
      ['Owner type', owner === undefined ? '—' : owner ? `Public: ${esc(owner)}` : 'Not government-owned'],
      ['Land use (2025)', luR.status === 'fulfilled' ? esc(luLabel || '—') : 'Unavailable'],
      ['Zoning', zonR.status === 'fulfilled' ? (zon ? `${esc(zon.properties.Code)} — ${esc(zon.properties.Name)} <span class="hint-inline">(${esc(zon.properties.Category)})</span>` : 'No zoning mapped') : 'Unavailable'],
      ['Flood zone', floodR.status === 'fulfilled' ? (fz ? `Zone ${esc(fz.properties.FLD_ZONE)}${inSfha ? ' — in the 100-year floodplain' : ''}` : 'No mapped flood hazard') : 'FEMA did not respond'],
    ];
    const flags = [
      flag(oz, 'Opportunity Zone', 'Not in an OZ'),
      flag(qct, 'Qualified Census Tract', 'Not in a QCT'),
      flag(dda, 'Difficult Development Area', 'Not in a DDA'),
      sewer ? flag(sewer.features.length > 0, 'Public sewer', 'No public sewer') : '',
      water ? flag(water.features.length > 0, 'Public water', 'No public water') : '',
      flag(inSfha, '100-year floodplain', 'Outside floodplain', true),
      flag(nBf.length > 0, `Brownfield within ½ mi (${nBf.length})`, 'No brownfield within ½ mi', true),
    ].join('');
    const list = (fs, fmt) => fs.map((f) => `<li>${fmt(f.properties)} <span class="hint-inline">${num(mi(centre, f.geometry.coordinates), 2)} mi</span></li>`).join('');
    const nearHtml = [
      list(nLihtc, (p) => `LIHTC: ${esc(p.PROJECT)} (${num(p.LI_UNITS)} low-income units)`),
      list(nHome, (p) => `HOME: ${esc(p.NAME || p.ADDRESS)} (${num(p.TOTAL_HOME_UNITS)} units)`),
      list(nInv, (p) => `County-invested: ${esc(p.Project_Name)} (${num(p.Number_of_Units)} units)`),
      list(nBf, (p) => `Brownfield: ${esc(p.primary_name)}`),
    ].join('') || '<li>None of the mapped affordable housing or brownfields</li>';
    const access = ACCESS.map(([k, label, fmt]) => {
      const n = nearest(D[k], centre);
      return [label, n ? `${fmt(n.f.properties)} — ${num(n.d, n.d < 1 ? 2 : 1)} mi` : (D[k] ? '—' : 'Unavailable')];
    });
    const t = tract && tract.properties;
    const acsRows = t ? [['Median household income', usd(t.medIncome)], ['Median gross rent', usd(t.medRent)],
      ['Renter households', `${num(t.renterHH)} (${t.renterPct == null ? '—' : t.renterPct + '%'} of homes)`],
      ['Renters paying 30%+', t.rentBurdenPct == null ? '—' : t.rentBurdenPct + '%'], ['Renters paying 50%+', t.severeBurdenPct == null ? '—' : t.severeBurdenPct + '%']] : [];
    const dl = (rs) => `<dl>${rs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;

    body.innerHTML = dl(rows) + `<ul class="flags" aria-label="Site flags">${flags}</ul>`
      + `<h3>${icon('pin')} Within ½ Mile</h3><ul class="nearby">${nearHtml}</ul>`
      + `<h3>${icon('car')} Access</h3>${dl(access)}`
      + (t ? `<h3>${icon('bars')} Census Tract ${esc(t.tract)} <span class="hint-inline">(ACS 5-year)</span></h3>${dl(acsRows)}` : '')
      + '<p class="note-card">' + icon('info') + '<span>Flags are tested at a point inside the parcel. Distances are straight-line. Confirm zoning and flood status with the municipality and FEMA before any decision.</span></p>'
      + `<div class="result-tools"><button type="button" id="summary-print">${icon('print')} Print Summary</button></div>`;
    $('#summary-print').addEventListener('click', () => printPage(true));
  }
  map.on('click', (e) => siteSummary(e.latlng));
  $('#summary-close').addEventListener('click', () => {
    summarySeq++; pager = null; drawPager();
    $('#summary').classList.add('is-empty'); $('#summary-body').innerHTML = SUMMARY_EMPTY; highlight.clearLayers();
  });

  /* ---------- Search: county address points (UPI = parcel TAXPIN) or a 12-digit parcel ID ---------- */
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
        const safe = raw.toUpperCase().replace(/[^A-Z0-9 .#-]/g, '').replace(/\s+/g, ' ');   // no quotes reach the WHERE clause
        if (safe.length < 3) { sList.hidden = true; return; }
        const fc = await query(SRC.address, { where: `UPPER(Full_Address) LIKE '${safe}%'`, outFields: 'Full_Address', resultRecordCount: '8', orderByFields: 'Full_Address' });
        items = fc.features.filter((f) => f.geometry).map((f) => ({ text: f.properties.Full_Address, ll: f.geometry.coordinates }));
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
      b.addEventListener('click', () => { sList.hidden = true; sInput.value = it.text; goTo(L.latLng(it.ll[1], it.ll[0])); });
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
  }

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
        muni: m ? m.properties.Name : 'Outside county boundary',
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

  function readFilter() {
    const zc = [...document.querySelectorAll('#f-zoning input:checked')].map((i) => i.value);
    return {
      muni: $('#f-muni').value, minAcres: Math.max(0, +$('#f-acres').value || 0), zoning: zc,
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
    showResults('find');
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
  $('#find-reset').addEventListener('click', () => {
    $('#find-form').reset();
    matchLayer.clearLayers(); lastMatches = []; $('#find-results').innerHTML = ''; status('');
  });

  function renderResults(out, q) {
    const host = $('#find-results');
    const total = out.reduce((a, s) => a + s.acres, 0);
    const homes = out.reduce((a, s) => a + (s.homes || 0), 0);
    const byMuni = new Map();
    for (const s of out) {
      const m = byMuni.get(s.muni) || { n: 0, ac: 0, homes: 0 };
      m.n++; m.ac += s.acres; m.homes += s.homes || 0; byMuni.set(s.muni, m);
    }
    const muniRows = [...byMuni.entries()].sort((a, b) => b[1].ac - a[1].ac);
    const sortBtn = (k, label) => `<button type="button" data-sort="${k}" aria-pressed="${resultSort === k}">${label}</button>`;
    pager = null; drawPager();   // a new search ends stepping through the old list
    host.innerHTML = `<div class="kpis"><div class="kpi"><b>${num(out.length)}</b><span>Vacant Sites</span></div>`
      + `<div class="kpi"><b>${num(total, 1)}</b><span>Total Acres</span></div>`
      + `<div class="kpi"><b>${num(homes)}</b><span>Est. Homes</span></div>`
      + `<div class="kpi"><b>${num(byMuni.size)}</b><span>Municipalities</span></div></div>`
      + `<p class="status"><strong>${num(out.length)} sites</strong> match: ${esc(describeFilter(q))}</p>`
      + `<div class="result-tools"><button type="button" class="primary" id="r-csv">${icon('download')} Export CSV</button><button type="button" id="r-print">${icon('print')} Print Results</button></div>`
      + (out.length ? `<table class="stats"><caption>${icon('home')} Site Details</caption><thead><tr><th scope="col">Municipality</th><th scope="col" class="n">Sites</th><th scope="col" class="n">Acres</th><th scope="col" class="n">Est. homes</th></tr></thead><tbody>`
        + muniRows.map(([m, v]) => `<tr><td>${esc(m)}</td><td class="n">${num(v.n)}</td><td class="n">${num(v.ac, 1)}</td><td class="n">${num(v.homes)}</td></tr>`).join('')
        + '</tbody></table>'
        + `<div class="list-head"><h3 class="sub" id="r-list-title"></h3><div class="sort" role="group" aria-label="Sort sites">${sortBtn('score', 'Best fit')}${sortBtn('acres', 'Largest')}</div></div>`
        + '<ul class="site-list" id="r-list" aria-labelledby="r-list-title"></ul>'
        + `<p class="note-card">${icon('info')}<span>${esc(scoreNote())}${out.some((s) => s.owner) ? ' Owner type is from the county assessment land-use code; a site counts as public when its interior point is on a public parcel.' : ''}</span></p>`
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
    showResults('muni');
    const names = ['munis', 'vacant', 'lihtc', 'home', 'invested', 'brownfields', 'oz', 'qct', 'dda', 'acs', 'sewer', ...PROFILE_ACCESS.map((a) => a[0])];
    const got = await Promise.allSettled(names.map(getData));
    const D = Object.fromEntries(names.map((n, i) => [n, settled(got[i])]));
    if ($('#m-muni').value !== name) return;
    const m = D.munis && D.munis.features.find((f) => f.properties.Name === name);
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
    const c = (v) => (v == null ? '—' : num(v));
    const pct = (v) => (v == null ? '—' : num(v, 1) + '%');

    const rows = {
      land: [['Land area', num(area) + ' acres'], ['Vacant land (2025)', vac ? `${num(vac.length)} parcels · ${num(vacAc, 1)} acres` : '—'],
        ['Vacant acres with public sewer', vacSewer == null ? '—' : num(vacSewer, 1)], ['Brownfields (EPA)', c(pts('brownfields') && pts('brownfields').length)]],
      housing: [['LIHTC properties', lihtc ? `${lihtc.length} · ${num(sum(lihtc, 'LI_UNITS'))} low-income units` : '—'],
        ['HOME activities', home ? `${home.length} · ${num(sum(home, 'TOTAL_HOME_UNITS'))} units · ${usd(sum(home, 'TOTAL_HOME_FUND'))}` : '—'],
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
      + `<p class="note-card">${icon('info')}<span>Tract figures use tracts whose interior point is in the municipality; the cost-burden share is weighted by renter households.</span></p>`;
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

  /* ---------- Start ---------- */
  buildLayerList();
  for (const cat of Object.keys(ZONING).filter((k) => k !== 'No Data')) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" value="${esc(cat)}"> ${esc(cat)}`;
    $('#f-zoning').append(l);
  }
  getData('munis').then((fc) => {
    const names = fc.features.map((f) => f.properties.Name).filter(Boolean).sort((a, b) => a.localeCompare(b));
    for (const sel of [$('#f-muni'), $('#m-muni')]) for (const n of names) sel.append(new Option(n, n));
  }).catch(() => { status('Municipal boundaries did not load; the municipality lists are empty.'); });
  /* Warm the small point layers the site summary uses, so the first click is quick. */
  ['oz', 'qct', 'dda', 'lihtc', 'home', 'invested', 'brownfields', 'acs', 'luInfo', ...ACCESS.map((a) => a[0])].forEach((n) => getData(n).catch(() => {}));
})();
