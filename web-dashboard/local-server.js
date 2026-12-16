/**
 * Server Lokal Web Dashboard (ESM) - Smart Fall Detection & Emergency Alert
 * Untuk dijalankan secara lokal via `npm start` atau di Render/Railway.
 * Pada deploy Vercel, Vercel langsung menjalankan `public/` + `api/*.js`.
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  clearHistory,
  createDefaultState,
  fetchWemosJson,
  getStorageMode,
  ingestTelemetry,
  loadState
} from './lib/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envLocalPath = path.join(__dirname, '.env.local');
if (typeof process.loadEnvFile === 'function' && fs.existsSync(envLocalPath)) {
  process.loadEnvFile(envLocalPath);
}

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.WEB_API_KEY || '';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'telemetry_history.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const localPersistence = {
  load() {
    try {
      if (fs.existsSync(HISTORY_FILE)) {
        const saved = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
        if (saved && saved.latest) {
          return {
            latest: saved.latest,
            series: Array.isArray(saved.series) ? saved.series : [],
            alerts: Array.isArray(saved.alerts) ? saved.alerts : []
          };
        }
      }
    } catch (err) {
      console.warn('[WARN] Gagal memuat history JSON:', err.message);
    }
    return createDefaultState();
  },
  save(state) {
    try {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(state, null, 2), 'utf8');
    } catch (err) {
      console.warn('[WARN] Gagal menyimpan history:', err.message);
    }
  }
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 64) {
        reject(new Error('Payload terlalu besar'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-API-Key'
  });
  res.end(JSON.stringify(data));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-API-Key'
    });
    return res.end();
  }

  if (pathname === '/api/telemetry' && req.method === 'POST') {
    if (API_KEY && req.headers['x-api-key'] !== API_KEY) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized API Key' });
    }
    try {
      const body = await readJsonBody(req);
      const { item } = await ingestTelemetry(body, 'wemos-webhook', localPersistence);
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    const state = await loadState(localPersistence);
    return sendJson(res, 200, { ...state, storage_mode: getStorageMode(true) });
  }

  if (pathname === '/api/wemos/poll' && req.method === 'GET') {
    const ip = urlObj.searchParams.get('ip');
    try {
      const raw = await fetchWemosJson(ip, '/api/status', 'GET');
      const { item } = await ingestTelemetry(raw, `wemos-direct (${ip})`, localPersistence);
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/wemos/cancel' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (body.ip) {
        await fetchWemosJson(body.ip, '/api/cancel', 'POST');
      }
      const current = await loadState(localPersistence);
      const { item } = await ingestTelemetry(
        { ...current.latest, event: 'cancel', level: 0, level_name: 'NORMAL' },
        body.ip ? `cancel-wemos (${body.ip})` : 'cancel-local',
        localPersistence
      );
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/simulate' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { item } = await ingestTelemetry(body, 'simulasi', localPersistence);
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/history/clear' && req.method === 'POST') {
    await clearHistory(localPersistence);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/export.csv' && req.method === 'GET') {
    const state = await loadState(localPersistence);
    const header = 'timestamp,level,level_name,svm_g,bpm,spo2_pct,sbp_mmhg,dbp_mmhg\n';
    const rows = state.series
      .map((r) => [r.ts, r.level, `"${r.level === 0 ? 'NORMAL' : 'ALERT_' + r.level}"`, r.svm, r.bpm ?? '', r.spo2 ?? '', r.sbp ?? '', r.dbp ?? ''].join(','))
      .join('\n');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="smart_fall_telemetry.csv"'
    });
    return res.end(header + rows);
  }

  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('=========================================================');
  console.log('Smart Fall Detection Web Dashboard berjalan!');
  console.log(`Buka di browser : http://localhost:${PORT}`);
  console.log(`Webhook Wemos   : POST http://<IP_PC_ANDA>:${PORT}/api/telemetry`);
  console.log('=========================================================');
});
