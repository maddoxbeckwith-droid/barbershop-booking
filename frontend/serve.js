#!/usr/bin/env node
/**
 * PLAN B — static server with no Caddy.
 *
 * Use this if Caddy keeps failing on Railway. It removes an entire
 * moving part: no Caddyfile, no Caddy binary in the image, no TLS
 * machinery to misfire. Node is already there because the build needs it.
 *
 * To switch, change the Railway start command to:
 *
 *     node serve.js
 *
 * and delete nixpacks.toml (or drop 'caddy' from nixPkgs).
 *
 * Zero dependencies — Node's own http and fs. Does the four things that
 * actually matter for a Vite SPA:
 *   1. binds 0.0.0.0 on $PORT              (the thing that was broken)
 *   2. serves /app/dist
 *   3. falls back to index.html for client-side routes
 *   4. caches hashed assets hard, never caches index.html
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.resolve(__dirname, 'dist');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

// Refuse to start silently against a missing build — that is how you end
// up staring at a 404 wondering whether the server or the build is wrong.
if (!fs.existsSync(ROOT)) {
  console.error(`FATAL: ${ROOT} does not exist. Did 'npm run build' run?`);
  process.exit(1);
}
if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error(`FATAL: ${ROOT} exists but has no index.html.`);
  process.exit(1);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain' });
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    return send(res, 400, 'Bad request', { 'Content-Type': 'text/plain' });
  }

  if (pathname === '/healthz') {
    return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });
  }

  // path.normalize + the prefix check below is what stops
  // GET /../../etc/passwd from escaping the dist folder.
  const target = path.normalize(path.join(ROOT, pathname));
  if (!target.startsWith(ROOT)) {
    return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' });
  }

  let file = target;
  let stat = null;
  try {
    stat = fs.statSync(file);
    if (stat.isDirectory()) {
      file = path.join(file, 'index.html');
      stat = fs.statSync(file);
    }
  } catch {
    stat = null;
  }

  // SPA fallback: any unknown path is a client-side route, so hand back
  // index.html and let React Router work it out. Without this, a hard
  // refresh on /owner/login is a 404.
  if (!stat) {
    file = path.join(ROOT, 'index.html');
    try { stat = fs.statSync(file); } catch {
      return send(res, 500, 'index.html missing', { 'Content-Type': 'text/plain' });
    }
  }

  const ext = path.extname(file).toLowerCase();
  const isHtml = ext === '.html';

  const headers = {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Vite fingerprints everything in /assets, so it can be cached
    // forever. index.html must not be, or a deploy strands people on
    // the previous bundle.
    'Cache-Control': isHtml
      ? 'no-cache, must-revalidate'
      : 'public, max-age=31536000, immutable',
  };

  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    return res.end();
  }

  res.writeHead(200, headers);
  pipeline(fs.createReadStream(file), res, (err) => {
    if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      console.error('stream error:', err.message);
    }
  });
});

// 0.0.0.0, not localhost. Binding to localhost inside a container means
// nothing outside the container can reach it — a 502 that looks
// identical to the wrong-port one.
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Serving ${ROOT} on 0.0.0.0:${PORT}`);
  console.log(`Files: ${fs.readdirSync(ROOT).join(', ')}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
