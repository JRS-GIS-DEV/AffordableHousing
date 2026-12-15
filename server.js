'use strict';

/* Zero-dependency static server for the Affordable Housing Site Explorer.

   It exists for one reason: browsers will not fetch() over file://. There is
   no API and no outbound request from here: every map layer is a public,
   keyless, CORS-enabled ArcGIS service read straight from the browser.

   Port 5181. Other local viewers hold 5173-5177. */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 5181;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.geojson': 'application/geo+json; charset=utf-8',
};

/* Only these are reachable: an allowlist, because the repo root also holds
   .env (the Census key), scripts/ and the docs. */
const STATIC_FILES = new Set([
  '/index.html',
  '/styles.css',
  '/app.js',
  '/assets/montco-logo.svg',
  '/assets/icons.svg',
  '/assets/dataset-icons.svg',
  '/assets/landscape.svg',
  '/data/acs-tracts.geojson',
]);

function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); res.end('Method not allowed'); return;
  }
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    res.writeHead(400); res.end('Bad request'); return;
  }
  if (urlPath === '/') urlPath = '/index.html';
  if (!STATIC_FILES.has(urlPath)) { res.writeHead(404); res.end('Not found'); return; }

  const filePath = path.join(ROOT, urlPath);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

if (require.main === module) {
  http.createServer(handle).listen(PORT, () => {
    console.log('Affordable Housing Site Explorer on http://localhost:' + PORT + '/');
  });
}

module.exports = { handle, PORT, STATIC_FILES };
