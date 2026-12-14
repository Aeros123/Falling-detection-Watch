<?php
require_once __DIR__ . '/api/common.php';
$initialState = load_state();
?><!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Smart Fall Detection — Monitoring Dashboard</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <div class="brand-dot" id="streamDot"></div>
      <div>
        <h1>Smart Fall Detection &amp; Emergency Alert</h1>
        <p class="subtitle">PKM-KC Kelompok 8 • Wemos D1 Mini + MPU6050 + MAX30102 + GY-NEO6M V2</p>
      </div>
    </div>
    <div class="topbar-controls">
      <div class="wemos-connect">
        <input id="wemosIp" type="text" placeholder="IP Wemos (mis. 192.168.1.45)" />
        <button id="btnPollWemos" class="btn btn-primary">Poll Wemos</button>
      </div>
      <button id="btnAudio" class="btn btn-ghost" title="Aktifkan/Matikan suara alarm di browser">🔇 Audio Off</button>
      <span id="connBadge" class="pill pill-muted">Menghubungkan...</span>
    </div>
  </header>

  <main class="container">
    <!-- Banner Status Eskalasi 3 Tingkat -->
    <section id="alertBanner" class="alert-banner level-0">
      <div class="alert-info">
        <div class="alert-kicker" id="alertSource">Sumber data: Menunggu perangkat / simulasi</div>
        <h2 id="alertTitle">NORMAL — Pemantauan Aktif</h2>
        <p id="alertDesc">Tidak ada indikasi jatuh. Sistem memantau gerak 3-sumbu, denyut nadi, SpO₂, estimasi tensi, dan GPS secara berkala.</p>
      </div>
      <div class="alert-actions">
        <div id="countdownBox" class="countdown hidden">
          <span>Jeda Batal</span>
          <strong id="countdownVal">30s</strong>
        </div>
        <button id="btnCancelAlarm" class="btn btn-danger">Batalkan / Reset Alarm</button>
      </div>
    </section>

    <!-- 4 Kartu Metrik Sensor Utama -->
    <section class="metrics-grid">
      <article class="card metric-card">
        <div class="card-head">
          <span class="card-label">Denyut Nadi (MAX30102)</span>
          <span id="contactPill" class="pill pill-muted">Kontak: --</span>
        </div>
        <div class="metric-value" id="valBpm">-- <small>BPM</small></div>
        <div class="card-foot">
          <span>Normal: 50–110 BPM</span>
          <span id="bpmStatus" class="status-tag">--</span>
        </div>
      </article>

      <article class="card metric-card">
        <div class="card-head">
          <span class="card-label">Saturasi Oksigen (SpO₂)</span>
          <span id="validPill" class="pill pill-muted">Sinyal: --</span>
        </div>
        <div class="metric-value" id="valSpo2">-- <small>%</small></div>
        <div class="card-foot">
          <span>Rentang: 70%–100%</span>
          <span id="spo2Status" class="status-tag">--</span>
        </div>
      </article>

      <article class="card metric-card">
        <div class="card-head">
          <span class="card-label">Estimasi Tensi (PPG)*</span>
          <span class="pill pill-info">Non-Medis</span>
        </div>
        <div class="metric-value" id="valBp">--/-- <small>mmHg</small></div>
        <div class="card-foot">
          <span>Normal: 90–160 / 60–100</span>
          <span id="bpStatus" class="status-tag">--</span>
        </div>
      </article>

      <article class="card metric-card">
        <div class="card-head">
          <span class="card-label">Resultan Gerak (MPU6050)</span>
          <span id="uptimePill" class="pill pill-muted">Uptime: --</span>
        </div>
        <div class="metric-value" id="valSvm">-- <small>g</small></div>
        <div class="svm-bar-wrap">
          <div id="svmBar" class="svm-bar" style="width: 20%"></div>
        </div>
        <div class="card-foot">
          <span>Ambang impak: 2,40 g</span>
          <span id="lastUpdateText">--</span>
        </div>
      </article>
    </section>

    <!-- Grafik Live + Panel GPS GY-NEO6M V2 -->
    <section class="middle-grid">
      <div class="card chart-card">
        <div class="card-head">
          <h3>Tren Fisiologis &amp; Gerak (Real-Time)</h3>
          <div class="legend">
            <span class="dot-leg leg-bpm">Nadi (BPM)</span>
            <span class="dot-leg leg-sbp">Sistolik</span>
            <span class="dot-leg leg-dbp">Diastolik</span>
            <span class="dot-leg leg-svm">SVM (g)</span>
          </div>
        </div>
        <canvas id="vitalsChart" height="155"></canvas>
        <canvas id="svmChart" height="95"></canvas>
      </div>

      <div class="card gps-card">
        <div class="card-head">
          <h3>Lokasi GPS (GY-NEO6M NEO-6 V2)</h3>
          <span id="gpsStatusPill" class="pill pill-muted">Menunggu</span>
        </div>
        <div class="gps-meta">
          <div><span>Koordinat</span><strong id="gpsCoords">Belum terkunci</strong></div>
          <div><span>Satelit</span><strong id="gpsSats">0</strong></div>
          <div><span>HDOP</span><strong id="gpsHdop">--</strong></div>
        </div>
        <div class="map-box" id="mapBox">
          <div class="map-placeholder" id="mapPlaceholder">
            Peta akan tampil otomatis saat GPS GY-NEO6M V2 mendapatkan koordinat valid.
          </div>
          <iframe id="mapFrame" class="hidden" title="Lokasi GPS" loading="lazy"></iframe>
        </div>
        <div class="gps-actions">
          <a id="btnMapsLink" href="#" target="_blank" rel="noopener" class="btn btn-ghost disabled">Buka di Google Maps</a>
        </div>
      </div>
    </section>

    <!-- Panel Simulasi Demo & Riwayat Kejadian -->
    <section class="bottom-grid">
      <div class="card sim-card">
        <h3>Mode Simulasi &amp; Pengujian</h3>
        <p class="muted">Gunakan tombol ini untuk menguji tampilan eskalasi 3 tingkat atau demo PKM-KC tanpa menyalakan perangkat keras:</p>
        <div class="sim-buttons">
          <button class="btn btn-ok" onclick="sendSim(0)">Normal (Stabil)</button>
          <button class="btn btn-warn" onclick="sendSim(1)">Tingkat 1: Waspada (Jatuh)</button>
          <button class="btn btn-orange" onclick="sendSim(2)">Tingkat 2: Bahaya</button>
          <button class="btn btn-danger" onclick="sendSim(3)">Tingkat 3: Darurat (Nadi &amp; Tensi Abnormal)</button>
        </div>
        <p class="disclaimer">*Estimasi tekanan darah dari sensor PPG optik MAX30102 merupakan indikator pendukung non-medis yang memerlukan kalibrasi baseline terhadap tensimeter manset.</p>
      </div>

      <div class="card log-card">
        <div class="card-head">
          <h3>Riwayat Kejadian &amp; Peringatan</h3>
          <div class="log-actions">
            <a href="api/export_csv.php" class="btn btn-ghost">Export CSV</a>
            <button id="btnClearLog" class="btn btn-ghost">Bersihkan</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Status</th>
                <th>Nadi</th>
                <th>SpO₂</th>
                <th>Est. Tensi</th>
                <th>SVM</th>
                <th>Lokasi</th>
              </tr>
            </thead>
            <tbody id="alertTableBody">
              <tr><td colspan="7" class="empty-row">Belum ada kejadian tercatat.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </main>

  <script>
    window.__INITIAL_STATE__ = <?php echo json_encode($initialState, JSON_UNESCAPED_UNICODE); ?>;
  </script>
  <script src="app.js"></script>
</body>
</html>
