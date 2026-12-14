<?php
require_once __DIR__ . '/common.php';
handle_preflight();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    send_json(405, ['ok' => false, 'error' => 'Method Not Allowed']);
}

$body = read_json_input();
[$item] = ingest_telemetry($body, 'simulasi');
send_json(200, ['ok' => true, 'latest' => $item]);
