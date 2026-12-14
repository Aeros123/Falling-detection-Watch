<?php
/**
 * Helper bersama untuk API PHP Smart Fall Detection (InfinityFree / Apache + PHP)
 */

const DATA_DIR = __DIR__ . '/../data';
const HISTORY_FILE = DATA_DIR . '/telemetry_history.json';
const MAX_SERIES = 120;
const MAX_ALERTS = 100;
const OPTIONAL_API_KEY = ''; // Isi jika ingin mewajibkan header X-API-Key saat POST

function send_json($status, $data) {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-API-Key');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function handle_preflight() {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, X-API-Key');
        http_response_code(204);
        exit;
    }
}

function default_state() {
    return [
        'latest' => [
            'event' => 'waiting',
            'level' => 0,
            'level_name' => 'NORMAL',
            'svm' => 1.0,
            'bpm' => 0,
            'spo2' => 0,
            'sbp' => 0,
            'dbp' => 0,
            'contact_ok' => false,
            'vitals_valid' => false,
            'bpm_abnormal' => false,
            'bp_abnormal' => false,
            'lat' => 0,
            'lon' => 0,
            'gps_hdop' => 0,
            'gps_sats' => 0,
            'gps_alive' => false,
            'gps_fix' => false,
            'gps_live' => false,
            'uptime_sec' => 0,
            'received_at' => null,
            'source' => 'none',
        ],
        'series' => [],
        'alerts' => [],
    ];
}

function load_state() {
    if (!is_dir(DATA_DIR)) {
        @mkdir(DATA_DIR, 0755, true);
    }
    if (!file_exists(HISTORY_FILE)) {
        return default_state();
    }
    $raw = @file_get_contents(HISTORY_FILE);
    $decoded = $raw ? json_decode($raw, true) : null;
    if (!is_array($decoded) || !isset($decoded['latest'])) {
        return default_state();
    }
    if (!isset($decoded['series']) || !is_array($decoded['series'])) {
        $decoded['series'] = [];
    }
    if (!isset($decoded['alerts']) || !is_array($decoded['alerts'])) {
        $decoded['alerts'] = [];
    }
    return $decoded;
}

function save_state($state) {
    if (!is_dir(DATA_DIR)) {
        @mkdir(DATA_DIR, 0755, true);
    }
    $fp = @fopen(HISTORY_FILE, 'c+');
    if (!$fp) return false;
    if (flock($fp, LOCK_EX)) {
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        fflush($fp);
        flock($fp, LOCK_UN);
    }
    fclose($fp);
    return true;
}

function normalize_payload($raw, $source) {
    $level = isset($raw['level']) ? (int)$raw['level'] : 0;
    $levelNames = [
        0 => 'NORMAL',
        1 => 'TINGKAT 1 - WASPADA',
        2 => 'TINGKAT 2 - BAHAYA',
        3 => 'TINGKAT 3 - DARURAT',
    ];
    return [
        'event' => (string)($raw['event'] ?? 'telemetry'),
        'level' => $level,
        'level_name' => (string)($raw['level_name'] ?? ($levelNames[$level] ?? 'NORMAL')),
        'svm' => (float)($raw['svm'] ?? 1.0),
        'bpm' => (float)($raw['bpm'] ?? 0),
        'spo2' => (float)($raw['spo2'] ?? 0),
        'sbp' => (float)($raw['sbp'] ?? 0),
        'dbp' => (float)($raw['dbp'] ?? 0),
        'contact_ok' => (bool)($raw['contact_ok'] ?? false),
        'vitals_valid' => (bool)($raw['vitals_valid'] ?? false),
        'bpm_abnormal' => (bool)($raw['bpm_abnormal'] ?? false),
        'bp_abnormal' => (bool)($raw['bp_abnormal'] ?? false),
        'lat' => (float)($raw['lat'] ?? 0),
        'lon' => (float)($raw['lon'] ?? 0),
        'gps_hdop' => (float)($raw['gps_hdop'] ?? 0),
        'gps_sats' => (int)($raw['gps_sats'] ?? 0),
        'gps_alive' => (bool)($raw['gps_alive'] ?? false),
        'gps_fix' => (bool)($raw['gps_fix'] ?? false),
        'gps_live' => (bool)($raw['gps_live'] ?? false),
        'uptime_sec' => (int)($raw['uptime_sec'] ?? 0),
        'received_at' => gmdate('Y-m-d\TH:i:s\Z'),
        'source' => $source,
    ];
}

function ingest_telemetry($raw, $source) {
    $state = load_state();
    $prevLevel = (int)($state['latest']['level'] ?? 0);
    $item = normalize_payload($raw, $source);
    $state['latest'] = $item;

    $state['series'][] = [
        'ts' => $item['received_at'],
        'level' => $item['level'],
        'svm' => $item['svm'],
        'bpm' => $item['vitals_valid'] ? $item['bpm'] : null,
        'spo2' => $item['vitals_valid'] ? $item['spo2'] : null,
        'sbp' => $item['vitals_valid'] ? $item['sbp'] : null,
        'dbp' => $item['vitals_valid'] ? $item['dbp'] : null,
    ];
    if (count($state['series']) > MAX_SERIES) {
        $state['series'] = array_slice($state['series'], -MAX_SERIES);
    }

    if ($item['event'] === 'alert' || $item['level'] !== $prevLevel || $item['level'] >= 1) {
        $lastAlert = $state['alerts'][0] ?? null;
        $isDup = $lastAlert
            && ((int)$lastAlert['level'] === $item['level'])
            && ((time() - strtotime($lastAlert['ts'])) < 4);
        if (!$isDup && ($item['level'] > 0 || $prevLevel > 0 || $item['event'] === 'alert')) {
            array_unshift($state['alerts'], [
                'ts' => $item['received_at'],
                'event' => $item['event'],
                'level' => $item['level'],
                'level_name' => $item['level_name'],
                'bpm' => $item['bpm'],
                'spo2' => $item['spo2'],
                'sbp' => $item['sbp'],
                'dbp' => $item['dbp'],
                'svm' => $item['svm'],
                'lat' => $item['lat'],
                'lon' => $item['lon'],
                'gps_fix' => $item['gps_fix'],
                'source' => $item['source'],
            ]);
            if (count($state['alerts']) > MAX_ALERTS) {
                $state['alerts'] = array_slice($state['alerts'], 0, MAX_ALERTS);
            }
        }
    }

    save_state($state);
    return [$item, $state];
}

function read_json_input() {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        send_json(400, ['ok' => false, 'error' => 'JSON tidak valid']);
    }
    return $decoded;
}

function http_request_wemos($ip, $path, $method = 'GET') {
    $clean = preg_replace('#^https?://#i', '', trim((string)$ip));
    $clean = preg_replace('#/.*$#', '', $clean);
    if ($clean === '') {
        return [false, 'IP Wemos kosong'];
    }
    $url = 'http://' . $clean . $path;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_TIMEOUT => 4,
        ]);
        $resp = curl_exec($ch);
        $err = curl_error($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($resp === false || $code < 200 || $code >= 300) {
            return [false, $err ?: ('HTTP ' . $code)];
        }
        $json = json_decode($resp, true);
        return is_array($json) ? [true, $json] : [false, 'Respon Wemos bukan JSON valid'];
    }

    $ctx = stream_context_create(['http' => ['method' => $method, 'timeout' => 4]]);
    $resp = @file_get_contents($url, false, $ctx);
    if ($resp === false) {
        return [false, 'Gagal menghubungi Wemos (' . $clean . ')'];
    }
    $json = json_decode($resp, true);
    return is_array($json) ? [true, $json] : [false, 'Respon Wemos bukan JSON valid'];
}
