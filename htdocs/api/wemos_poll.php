<?php
require_once __DIR__ . '/common.php';
handle_preflight();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    send_json(405, ['ok' => false, 'error' => 'Method Not Allowed']);
}

$ip = trim((string)($_GET['ip'] ?? ''));
[$ok, $res] = http_request_wemos($ip, '/api/status', 'GET');
if (!$ok) {
    send_json(502, ['ok' => false, 'error' => $res]);
}

[$item] = ingest_telemetry($res, "wemos-direct ($ip)");
send_json(200, ['ok' => true, 'latest' => $item]);
