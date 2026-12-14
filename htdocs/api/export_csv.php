<?php
require_once __DIR__ . '/common.php';

$state = load_state();
header('Content-Type: text/csv; charset=utf-8');
header('Content-Disposition: attachment; filename="smart_fall_telemetry.csv"');

echo "timestamp,level,level_name,svm_g,bpm,spo2_pct,sbp_mmhg,dbp_mmhg\n";
foreach ($state['series'] as $r) {
    $lvl = (int)($r['level'] ?? 0);
    $lvlName = $lvl === 0 ? 'NORMAL' : ('ALERT_' . $lvl);
    echo implode(',', [
        $r['ts'] ?? '',
        $lvl,
        '"' . $lvlName . '"',
        $r['svm'] ?? '',
        $r['bpm'] ?? '',
        $r['spo2'] ?? '',
        $r['sbp'] ?? '',
        $r['dbp'] ?? '',
    ]) . "\n";
}
