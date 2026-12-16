import { clearHistory, jsonResponse, optionsResponse } from '../lib/store.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function POST() {
  try {
    await clearHistory();
    return jsonResponse({ ok: true });
  } catch (err) {
    console.error('[history-clear] Error:', err);
    return jsonResponse({ ok: false, error: err.message }, 500);
  }
}
