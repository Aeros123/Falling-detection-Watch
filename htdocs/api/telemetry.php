<?php
require_once __DIR__ . '/common.php';
handle_preflight();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    send_json(405, ['ok' => false, 'error' => 'Method Not Allowed']);
}

if (OPTIONAL_API_KEY !== '') {
    $key = $_SERVER['HTTP_X_API_KEY'] ?? '';
    if (!hash_equals(OPTIONAL_API_KEY, $key)) {
        send_json(401, ['ok' => false, 'error' => 'Unauthorized API Key']);
    }
}

$body = read_json_input();
[$item] = ingest_telemetry($body, 'wemos-webhook');
send_json(200, ['ok' => true, 'latest' => $item]);
