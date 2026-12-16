import { metric } from '@vercel/functions';
import { ingestTelemetry, jsonResponse, optionsResponse } from '../lib/store.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function POST(request) {
  const startedAt = performance.now();
  try {
    const body = await request.json();
    const { item } = await ingestTelemetry(body, 'simulasi');
    metric('telemetry.ingested', 1, { outcome: 'simulated', level: String(item.level) });
    return jsonResponse({ ok: true, latest: item });
  } catch (err) {
    console.error('[simulate] Error:', err);
    return jsonResponse({ ok: false, error: err.message }, 400);
  } finally {
    metric('telemetry.duration_ms', performance.now() - startedAt);
  }
}
