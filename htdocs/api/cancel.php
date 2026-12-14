<?php
require_once __DIR__ . '/common.php';
handle_preflight();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    send_json(405, ['ok' => false, 'error' => 'Method Not Allowed']);
}

$body = read_json_input();
$ip = trim((string)($body['ip'] ?? ''));
if ($ip !== '') {
    [$ok, $res] = http_request_wemos($ip, '/api/cancel', 'POST');
    if (!$ok) {
        send_json(502, ['ok' => false, 'error' => $res]);
    }
}

$state = load_state();
$resetPayload = $state['latest'];
$resetPayload['event'] = 'cancel';
$resetPayload['level'] = 0;
$resetPayload['level_name'] = 'NORMAL';
[$item] = ingest_telemetry($resetPayload, $ip !== '' ? "cancel-wemos ($ip)" : 'cancel-local');
send_json(200, ['ok' => true, 'latest' => $item]);
