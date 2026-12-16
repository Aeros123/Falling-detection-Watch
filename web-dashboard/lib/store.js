import { Redis } from '@upstash/redis';

export const MAX_SERIES = 120;
export const MAX_ALERTS = 100;
const REDIS_STATE_KEY = 'smart_fall:state:v1';

export function createDefaultState() {
  return {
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
}

let _redisClient = null;
let _redisChecked = false;

function getRedisClient() {
  if (_redisChecked) return _redisClient;
  _redisChecked = true;

  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    _redisClient = Redis.fromEnv();
  } else if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    _redisClient = new Redis({
      url: process.env.KV_REST_API_URL,
      token: process.env.KV_REST_API_TOKEN
    });
  }
  return _redisClient;
}

function getMemoryStore() {
  if (!globalThis.__SMART_FALL_STATE__) {
    globalThis.__SMART_FALL_STATE__ = createDefaultState();
  }
  return globalThis.__SMART_FALL_STATE__;
}

export function getStorageMode(localFileEnabled = false) {
  if (getRedisClient()) return 'upstash-redis';
  if (localFileEnabled) return 'local-file';
  return 'memory-fallback';
}

export async function loadState(localPersistence = null) {
  const redis = getRedisClient();
  if (redis) {
    const stored = await redis.get(REDIS_STATE_KEY);
    if (stored && typeof stored === 'object' && stored.latest) {
      return {
        latest: stored.latest,
        series: Array.isArray(stored.series) ? stored.series : [],
        alerts: Array.isArray(stored.alerts) ? stored.alerts : []
      };
    }
    return createDefaultState();
  }

  if (localPersistence) {
    return localPersistence.load();
  }
  return getMemoryStore();
}

export async function saveState(state, localPersistence = null) {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(REDIS_STATE_KEY, state);
    return;
  }

  if (localPersistence) {
    localPersistence.save(state);
    return;
  }
  globalThis.__SMART_FALL_STATE__ = state;
}

export function normalizePayload(raw, source) {
  const level = Number(raw?.level ?? 0);
  const levelNames = {
    0: 'NORMAL',
    1: 'TINGKAT 1 - WASPADA',
    2: 'TINGKAT 2 - BAHAYA',
    3: 'TINGKAT 3 - DARURAT'
  };
  return {
    event: String(raw?.event || 'telemetry'),
    level,
    level_name: String(raw?.level_name || levelNames[level] || 'NORMAL'),
    svm: Number(raw?.svm ?? 1.0),
    bpm: Number(raw?.bpm ?? 0),
    spo2: Number(raw?.spo2 ?? 0),
    sbp: Number(raw?.sbp ?? 0),
    dbp: Number(raw?.dbp ?? 0),
    contact_ok: Boolean(raw?.contact_ok),
    vitals_valid: Boolean(raw?.vitals_valid),
    bpm_abnormal: Boolean(raw?.bpm_abnormal),
    bp_abnormal: Boolean(raw?.bp_abnormal),
    lat: Number(raw?.lat ?? 0),
    lon: Number(raw?.lon ?? 0),
    gps_hdop: Number(raw?.gps_hdop ?? 0),
    gps_sats: Number(raw?.gps_sats ?? 0),
    gps_alive: Boolean(raw?.gps_alive),
    gps_fix: Boolean(raw?.gps_fix),
    gps_live: Boolean(raw?.gps_live),
    uptime_sec: Number(raw?.uptime_sec ?? 0),
    received_at: new Date().toISOString(),
    source
  };
}

export async function ingestTelemetry(raw, source, localPersistence = null) {
  const state = await loadState(localPersistence);
  const prevLevel = Number(state.latest?.level ?? 0);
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
  if (state.series.length > MAX_SERIES) {
    state.series = state.series.slice(-MAX_SERIES);
  }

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
      if (state.alerts.length > MAX_ALERTS) {
        state.alerts.pop();
      }
    }
  }

  await saveState(state, localPersistence);
  return { item, state };
}

export async function clearHistory(localPersistence = null) {
  const state = await loadState(localPersistence);
  state.series = [];
  state.alerts = [];
  await saveState(state, localPersistence);
  return state;
}

export function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key'
  };
}

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders()
    }
  });
}

export function optionsResponse() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function fetchWemosJson(targetIp, path, method = 'GET') {
  const cleanHost = String(targetIp || '')
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .trim();
  if (!cleanHost) {
    throw new Error('IP Wemos kosong');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch(`http://${cleanHost}${path}`, {
      method,
      signal: controller.signal
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} dari Wemos`);
    }
    return await resp.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Timeout menghubungi Wemos (${cleanHost})`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
