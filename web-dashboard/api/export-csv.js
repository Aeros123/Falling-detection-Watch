import { loadState, optionsResponse } from '../lib/store.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function GET() {
  try {
    const state = await loadState();
    const header = 'timestamp,level,level_name,svm_g,bpm,spo2_pct,sbp_mmhg,dbp_mmhg\n';
    const rows = state.series
      .map((r) =>
        [
          r.ts,
          r.level,
          `"${r.level === 0 ? 'NORMAL' : 'ALERT_' + r.level}"`,
          r.svm,
          r.bpm ?? '',
          r.spo2 ?? '',
          r.sbp ?? '',
          r.dbp ?? ''
        ].join(',')
      )
      .join('\n');

    return new Response(header + rows, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="smart_fall_telemetry.csv"',
        'Cache-Control': 'no-store'
      }
    });
  } catch (err) {
    console.error('[export-csv] Error:', err);
    return new Response(`Error: ${err.message}`, { status: 500 });
  }
}
