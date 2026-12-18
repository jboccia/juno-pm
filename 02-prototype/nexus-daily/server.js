#!/usr/bin/env node
// Nexus Daily: a small local server for the NXS daily review page.
//
// It serves the page and passes READ-ONLY searches to Jira with your Personal
// Access Token. The token stays in this process: it is never sent to the
// browser or written to disk. No dependencies beyond Node 18+.
//
//   JIRA_PAT=... node server.js        live mode (needs VPN / network access to Jira)
//   node server.js --demo              demo mode with sample data, no Jira needed

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 4321);
const HOST = '127.0.0.1'; // local only: never expose your token through a shared port

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const BASE = (process.env.JIRA_BASE_URL || config.jiraBaseUrl).replace(/\/+$/, '');
const PAT = process.env.JIRA_PAT || '';
const DEMO = process.argv.includes('--demo') || process.env.DEMO === '1' || !PAT;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function jira(pathAndQuery) {
  const r = await fetch(BASE + pathAndQuery, {
    method: 'GET',
    headers: { Authorization: `Bearer ${PAT}`, Accept: 'application/json' },
  });
  const text = await r.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { errorMessages: [text.slice(0, 300)] }; }
  return { status: r.status, json };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Read-only: GET only' });

  try {
    if (url.pathname === '/api/status') {
      const { jiraBaseUrl, ...rest } = config;
      return send(res, 200, { mode: DEMO ? 'demo' : 'live', jiraBaseUrl: BASE, config: rest });
    }

    if (url.pathname === '/api/me') {
      if (DEMO) return send(res, 400, { error: 'demo mode' });
      const r = await jira('/rest/api/2/myself');
      return send(res, r.status, r.json);
    }

    if (url.pathname === '/api/search') {
      if (DEMO) return send(res, 400, { error: 'demo mode' });
      // Only these query parameters are passed on; everything else is dropped.
      const q = new URLSearchParams();
      for (const k of ['jql', 'fields', 'startAt', 'maxResults', 'expand']) {
        if (url.searchParams.has(k)) q.set(k, url.searchParams.get(k));
      }
      const r = await jira('/rest/api/2/search?' + q.toString());
      return send(res, r.status, r.json);
    }

    // Static files
    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    file = path.normalize(path.join(PUBLIC, file));
    if (!file.startsWith(PUBLIC)) return send(res, 403, { error: 'forbidden' });
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, { error: 'not found' });
      send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream');
    });
  } catch (e) {
    send(res, 502, { errorMessages: [`Could not reach Jira at ${BASE}: ${e.message}. Are you on the VPN?`] });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Nexus Daily running at http://localhost:${PORT}`);
  console.log(DEMO
    ? '  Mode: DEMO (sample data). Set JIRA_PAT to use live Jira data.'
    : `  Mode: LIVE, reading from ${BASE} (read-only)`);
});
