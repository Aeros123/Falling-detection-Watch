import { fetchWemosJson, ingestTelemetry, jsonResponse, loadState, optionsResponse } from '../lib/store.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const ip = String(body?.ip || '').trim();
    if (ip) {
      await fetchWemosJson(ip, '/api/cancel', 'POST');
    }
    const current = await loadState();
    const { item } = await ingestTelemetry(
      { ...current.latest, event: 'cancel', level: 0, level_name: 'NORMAL' },
      ip ? `cancel-wemos (${ip})` : 'cancel-local'
    );
    return jsonResponse({ ok: true, latest: item });
  } catch (err) {
    console.error('[wemos-cancel] Error:', err);
    return jsonResponse({ ok: false, error: err.message }, 502);
  }
}
