/**
 * Entrypoint Web Dashboard (ESM) - Smart Fall Detection & Emergency Alert
 * Kompatibel untuk:
 * 1. Vercel (Framework Preset: Node.js, entrypoint `server.js`, export default handler)
 * 2. Lokal / Render / Railway (`npm start` -> `node server.js`)
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { metric } from '@vercel/functions';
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
const IS_VERCEL = Boolean(process.env.VERCEL);

if (!IS_VERCEL) {
  const envLocalPath = path.join(__dirname, '.env.local');
  try {
    if (typeof process.loadEnvFile === 'function' && fs.existsSync(envLocalPath)) {
      process.loadEnvFile(envLocalPath);
    }
  } catch (err) {
    console.warn('[WARN] Gagal memuat .env.local:', err.message);
  }
}

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = fs.existsSync(path.join(process.cwd(), 'public'))
  ? path.join(process.cwd(), 'public')
  : path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'telemetry_history.json');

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
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(state, null, 2), 'utf8');
    } catch (err) {
      console.warn('[WARN] Gagal menyimpan history:', err.message);
    }
  }
};

const activePersistence = IS_VERCEL ? null : localPersistence;

function readJsonBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return Promise.resolve(req.body.trim() ? JSON.parse(req.body) : {});
    }
    if (Buffer.isBuffer(req.body)) {
      const txt = req.body.toString('utf8');
      return Promise.resolve(txt.trim() ? JSON.parse(txt) : {});
    }
    return Promise.resolve(req.body && typeof req.body === 'object' ? req.body : {});
  }
  if (req.readableEnded) {
    return Promise.resolve({});
  }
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

export default async function handler(req, res) {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,X-API-Key'
      });
      return res.end();
    }

    if (pathname === '/api/telemetry' && method === 'POST') {
      const startedAt = performance.now();
      const expectedKey = (process.env.WEB_API_KEY || '').trim();
      if (expectedKey && req.headers['x-api-key'] !== expectedKey) {
        metric('telemetry.ingested', 1, { outcome: 'unauthorized' });
        return sendJson(res, 401, { ok: false, error: 'Unauthorized API Key' });
      }
      try {
        const body = await readJsonBody(req);
        const { item } = await ingestTelemetry(body, 'wemos-webhook', activePersistence);
        metric('telemetry.ingested', 1, { outcome: 'success', level: String(item.level) });
        if (item.level >= 1) {
          metric('fall.alert_triggered', 1, { level: String(item.level) });
        }
        return sendJson(res, 200, { ok: true, latest: item });
      } catch (err) {
        console.error('[telemetry] Error:', err);
        metric('telemetry.ingested', 1, { outcome: 'error' });
        return sendJson(res, 400, { ok: false, error: err.message });
      } finally {
        metric('telemetry.duration_ms', performance.now() - startedAt);
      }
    }

    if (pathname === '/api/state' && method === 'GET') {
      const state = await loadState(activePersistence);
      return sendJson(res, 200, { ...state, storage_mode: getStorageMode(!IS_VERCEL) });
    }

    if ((pathname === '/api/wemos/poll' || pathname === '/api/wemos-poll') && method === 'GET') {
      const ip = urlObj.searchParams.get('ip');
      try {
        const raw = await fetchWemosJson(ip, '/api/status', 'GET');
        const { item } = await ingestTelemetry(raw, `wemos-direct (${ip})`, activePersistence);
        return sendJson(res, 200, { ok: true, latest: item });
      } catch (err) {
        return sendJson(res, 502, { ok: false, error: err.message });
      }
    }

    if ((pathname === '/api/wemos/cancel' || pathname === '/api/wemos-cancel') && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        if (body.ip) {
          await fetchWemosJson(body.ip, '/api/cancel', 'POST');
        }
        const current = await loadState(activePersistence);
        const { item } = await ingestTelemetry(
          { ...current.latest, event: 'cancel', level: 0, level_name: 'NORMAL' },
          body.ip ? `cancel-wemos (${body.ip})` : 'cancel-local',
          activePersistence
        );
        return sendJson(res, 200, { ok: true, latest: item });
      } catch (err) {
        return sendJson(res, 502, { ok: false, error: err.message });
      }
    }

    if (pathname === '/api/simulate' && method === 'POST') {
      const startedAt = performance.now();
      try {
        const body = await readJsonBody(req);
        const { item } = await ingestTelemetry(body, 'simulasi', activePersistence);
        metric('telemetry.ingested', 1, { outcome: 'simulated', level: String(item.level) });
        return sendJson(res, 200, { ok: true, latest: item });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      } finally {
        metric('telemetry.duration_ms', performance.now() - startedAt);
      }
    }

    if ((pathname === '/api/history/clear' || pathname === '/api/history-clear') && method === 'POST') {
      await clearHistory(activePersistence);
      return sendJson(res, 200, { ok: true });
    }

    if ((pathname === '/api/export.csv' || pathname === '/api/export-csv') && method === 'GET') {
      const state = await loadState(activePersistence);
      const header = 'timestamp,level,level_name,svm_g,bpm,spo2_pct,sbp_mmhg,dbp_mmhg\n';
      const rows = state.series
        .map((r) => [r.ts, r.level, `"${r.level === 0 ? 'NORMAL' : 'ALERT_' + r.level}"`, r.svm, r.bpm ?? '', r.spo2 ?? '', r.sbp ?? '', r.dbp ?? ''].join(','))
        .join('\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="smart_fall_telemetry.csv"',
        'Cache-Control': 'no-store'
      });
      return res.end(header + rows);
    }

    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    try {
      const content = fs.readFileSync(filePath);
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      return res.end(content);
    } catch {
      res.writeHead(404);
      return res.end('Not Found');
    }
  } catch (err) {
    console.error('[server] Unhandled error:', err);
    if (!res.headersSent) {
      return sendJson(res, 500, { ok: false, error: err.message || 'Internal Server Error' });
    }
    res.end();
  }
}

if (!IS_VERCEL) {
  const localServer = http.createServer(handler);
  localServer.listen(PORT, '0.0.0.0', () => {
    console.log('=========================================================');
    console.log('Smart Fall Detection Web Dashboard berjalan!');
    console.log(`Buka di browser : http://localhost:${PORT}`);
    console.log(`Webhook Wemos   : POST http://<IP_PC_ANDA>:${PORT}/api/telemetry`);
    console.log('=========================================================');
  });
}
