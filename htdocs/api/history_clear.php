<?php
require_once __DIR__ . '/common.php';
handle_preflight();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    send_json(405, ['ok' => false, 'error' => 'Method Not Allowed']);
}

$state = load_state();
$state['series'] = [];
$state['alerts'] = [];
save_state($state);
send_json(200, ['ok' => true]);
