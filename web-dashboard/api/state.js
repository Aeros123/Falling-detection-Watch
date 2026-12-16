import { getStorageMode, jsonResponse, loadState, optionsResponse } from '../lib/store.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function GET() {
  try {
    const state = await loadState();
    return jsonResponse({ ...state, storage_mode: getStorageMode(false) });
  } catch (err) {
    console.error('[state] Error:', err);
    return jsonResponse({ ok: false, error: err.message }, 500);
  }
}
