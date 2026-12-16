import { metric } from '@vercel/functions';
import { ingestTelemetry, jsonResponse, optionsResponse } from '../lib/store.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function POST(request) {
  const startedAt = performance.now();
  const expectedKey = process.env.WEB_API_KEY || '';

  if (expectedKey && request.headers.get('x-api-key') !== expectedKey) {
    metric('telemetry.ingested', 1, { outcome: 'unauthorized' });
    return jsonResponse({ ok: false, error: 'Unauthorized API Key' }, 401);
  }

  try {
    const body = await request.json().catch(() => {
      throw new Error('JSON tidak valid');
    });
    const { item } = await ingestTelemetry(body, 'wemos-webhook');
    metric('telemetry.ingested', 1, { outcome: 'success', level: String(item.level) });
    if (item.level >= 1) {
      metric('fall.alert_triggered', 1, { level: String(item.level) });
    }
    return jsonResponse({ ok: true, latest: item });
  } catch (err) {
    console.error('[telemetry] Error:', err);
    metric('telemetry.ingested', 1, { outcome: 'error' });
    return jsonResponse({ ok: false, error: err.message }, 400);
  } finally {
    metric('telemetry.duration_ms', performance.now() - startedAt);
  }
}
