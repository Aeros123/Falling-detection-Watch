/**
 * Backend Web Dashboard - Smart Fall Detection & Emergency Alert
 * Zero-dependency Node.js server (http, fs, path) dengan SSE real-time stream,
 * penerima webhook Wemos (/api/telemetry), proxy polling Wemos, dan ekspor CSV.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.WEB_API_KEY || ''; // Opsional; kosongkan untuk terima semua saat dev
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'telemetry_history.json');

const MAX_SERIES = 120;
const MAX_ALERTS = 100;

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const state = {
  latest: {
    event: 'waiting',
    level: 0,
    level_name: 'NORMAL',
    svm: 1.0,
    bpm: 0,
    spo2: 0,
    sbp: 0,
    dbp: 0,
    contact_ok: false,
    vitals_valid: false,
    bpm_abnormal: false,
    bp_abnormal: false,
    lat: 0,
    lon: 0,
    gps_hdop: 0,
    gps_sats: 0,
    gps_alive: false,
    gps_fix: false,
    gps_live: false,
    uptime_sec: 0,
    received_at: null,
    source: 'none'
  },
  series: [],
  alerts: []
};

// Muat riwayat tersimpan jika ada
try {
  if (fs.existsSync(HISTORY_FILE)) {
    const saved = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    if (Array.isArray(saved.series)) state.series = saved.series.slice(-MAX_SERIES);
    if (Array.isArray(saved.alerts)) state.alerts = saved.alerts.slice(-MAX_ALERTS);
    if (saved.latest) state.latest = saved.latest;
  }
} catch (err) {
  console.warn('[WARN] Gagal memuat history JSON:', err.message);
}

const sseClients = new Set();

function saveHistory() {
  try {
    fs.writeFileSync(
      HISTORY_FILE,
      JSON.stringify({ latest: state.latest, series: state.series, alerts: state.alerts }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[WARN] Gagal menyimpan history:', err.message);
  }
}

function broadcastSse(payload) {
  const msg = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    res.write(msg);
  }
}

function normalizePayload(raw, source) {
  const level = Number(raw.level ?? 0);
  const levelNames = {
    0: 'NORMAL',
    1: 'TINGKAT 1 - WASPADA',
    2: 'TINGKAT 2 - BAHAYA',
    3: 'TINGKAT 3 - DARURAT'
  };
  return {
    event: String(raw.event || 'telemetry'),
    level,
    level_name: String(raw.level_name || levelNames[level] || 'NORMAL'),
    svm: Number(raw.svm ?? 1.0),
    bpm: Number(raw.bpm ?? 0),
    spo2: Number(raw.spo2 ?? 0),
    sbp: Number(raw.sbp ?? 0),
    dbp: Number(raw.dbp ?? 0),
    contact_ok: Boolean(raw.contact_ok),
    vitals_valid: Boolean(raw.vitals_valid),
    bpm_abnormal: Boolean(raw.bpm_abnormal),
    bp_abnormal: Boolean(raw.bp_abnormal),
    lat: Number(raw.lat ?? 0),
    lon: Number(raw.lon ?? 0),
    gps_hdop: Number(raw.gps_hdop ?? 0),
    gps_sats: Number(raw.gps_sats ?? 0),
    gps_alive: Boolean(raw.gps_alive),
    gps_fix: Boolean(raw.gps_fix),
    gps_live: Boolean(raw.gps_live),
    uptime_sec: Number(raw.uptime_sec ?? 0),
    received_at: new Date().toISOString(),
    source
  };
}

function ingestTelemetry(raw, source) {
  const prevLevel = state.latest.level;
  const item = normalizePayload(raw, source);
  state.latest = item;

  state.series.push({
    ts: item.received_at,
    level: item.level,
    svm: item.svm,
    bpm: item.vitals_valid ? item.bpm : null,
    spo2: item.vitals_valid ? item.spo2 : null,
    sbp: item.vitals_valid ? item.sbp : null,
    dbp: item.vitals_valid ? item.dbp : null
  });
  if (state.series.length > MAX_SERIES) state.series.shift();

  // Catat ke log kejadian bila ada alert atau perubahan tingkat peringatan
  if (item.event === 'alert' || item.level !== prevLevel || item.level >= 1) {
    const lastAlert = state.alerts[0];
    const isDuplicateSameLevel =
      lastAlert &&
      lastAlert.level === item.level &&
      Date.now() - new Date(lastAlert.ts).getTime() < 4000;
    if (!isDuplicateSameLevel && (item.level > 0 || prevLevel > 0 || item.event === 'alert')) {
      state.alerts.unshift({
        ts: item.received_at,
        event: item.event,
        level: item.level,
        level_name: item.level_name,
        bpm: item.bpm,
        spo2: item.spo2,
        sbp: item.sbp,
        dbp: item.dbp,
        svm: item.svm,
        lat: item.lat,
        lon: item.lon,
        gps_fix: item.gps_fix,
        source: item.source
      });
      if (state.alerts.length > MAX_ALERTS) state.alerts.pop();
    }
  }

  saveHistory();
  broadcastSse({ type: 'update', latest: state.latest, series: state.series, alerts: state.alerts });
  return item;
}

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
  const text = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-API-Key'
  });
  res.end(text);
}

function proxyWemosRequest(targetIp, reqPath, method) {
  return new Promise((resolve, reject) => {
    const cleanHost = String(targetIp || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
    if (!cleanHost) return reject(new Error('IP Wemos kosong'));
    const [host, portStr] = cleanHost.split(':');
    const options = {
      hostname: host,
      port: Number(portStr || 80),
      path: reqPath,
      method,
      timeout: 3500
    };
    const r = http.request(options, (resp) => {
      let data = '';
      resp.on('data', (c) => (data += c));
      resp.on('end', () => {
        try {
          resolve({ status: resp.statusCode, json: JSON.parse(data) });
        } catch {
          reject(new Error('Respon Wemos bukan JSON valid'));
        }
      });
    });
    r.on('timeout', () => {
      r.destroy();
      reject(new Error('Timeout menghubungi Wemos (' + cleanHost + ')'));
    });
    r.on('error', reject);
    r.end();
  });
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

  // 1. Endpoint penerima push JSON dari Wemos (ENABLE_WEB_WEBHOOK = 1)
  if (pathname === '/api/telemetry' && req.method === 'POST') {
    if (API_KEY && req.headers['x-api-key'] !== API_KEY) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized API Key' });
    }
    try {
      const body = await readJsonBody(req);
      const item = ingestTelemetry(body, 'wemos-webhook');
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 2. Endpoint status & riwayat untuk frontend
  if (pathname === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, state);
  }

  // 3. Server-Sent Events (SSE) live stream
  if (pathname === '/api/stream' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    res.write(`data: ${JSON.stringify({ type: 'init', ...state })}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  // 4. Proxy polling langsung ke IP Wemos di jaringan lokal (menghindari masalah CORS)
  if (pathname === '/api/wemos/poll' && req.method === 'GET') {
    const ip = urlObj.searchParams.get('ip');
    try {
      const result = await proxyWemosRequest(ip, '/api/status', 'GET');
      const item = ingestTelemetry(result.json, `wemos-direct (${ip})`);
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  // 5. Proxy pembatalan alarm ke Wemos (atau reset state lokal)
  if (pathname === '/api/wemos/cancel' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (body.ip) {
        await proxyWemosRequest(body.ip, '/api/cancel', 'POST');
      }
      const item = ingestTelemetry(
        { ...state.latest, event: 'cancel', level: 0, level_name: 'NORMAL' },
        body.ip ? `cancel-wemos (${body.ip})` : 'cancel-local'
      );
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  // 6. Simulasi data untuk demo / pengujian UI
  if (pathname === '/api/simulate' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const item = ingestTelemetry(body, 'simulasi');
      return sendJson(res, 200, { ok: true, latest: item });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 7. Reset riwayat log
  if (pathname === '/api/history/clear' && req.method === 'POST') {
    state.series = [];
    state.alerts = [];
    saveHistory();
    broadcastSse({ type: 'init', ...state });
    return sendJson(res, 200, { ok: true });
  }

  // 8. Ekspor riwayat ke CSV untuk lampiran laporan PKM-KC
  if (pathname === '/api/export.csv' && req.method === 'GET') {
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

  // 9. File statis frontend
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
  console.log(`=========================================================`);
  console.log(`Smart Fall Detection Web Dashboard berjalan!`);
  console.log(`Buka di browser : http://localhost:${PORT}`);
  console.log(`Webhook Wemos   : POST http://<IP_PC_ANDA>:${PORT}/api/telemetry`);
  console.log(`=========================================================`);
});
