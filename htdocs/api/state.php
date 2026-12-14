<?php
require_once __DIR__ . '/common.php';
handle_preflight();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    send_json(405, ['ok' => false, 'error' => 'Method Not Allowed']);
}

send_json(200, load_state());
