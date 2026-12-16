import { fetchWemosJson, ingestTelemetry, jsonResponse, optionsResponse } from '../lib/store.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function GET(request) {
  const url = new URL(request.url);
  const ip = url.searchParams.get('ip');
  try {
    const raw = await fetchWemosJson(ip, '/api/status', 'GET');
    const { item } = await ingestTelemetry(raw, `wemos-direct (${ip})`);
    return jsonResponse({ ok: true, latest: item });
  } catch (err) {
    console.error('[wemos-poll] Error:', err);
    return jsonResponse({ ok: false, error: err.message }, 502);
  }
}
