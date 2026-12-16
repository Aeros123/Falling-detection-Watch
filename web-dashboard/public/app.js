const state = {
  latest: null,
  series: [],
  alerts: [],
  pollingIp: localStorage.getItem('wemos_ip') || '',
  pollTimer: null,
  audioEnabled: false,
  countdownEnd: null,
  lastMapKey: ''
};

const el = (id) => document.getElementById(id);

el('wemosIp').value = state.pollingIp;

// --- Audio Alarm Ringan via Web Audio API ---
let audioCtx = null;
function playBeep(freq = 880, durationMs = 140) {
  if (!state.audioEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationMs / 1000);
  } catch {}
}

el('btnAudio').addEventListener('click', () => {
  state.audioEnabled = !state.audioEnabled;
  el('btnAudio').textContent = state.audioEnabled ? '🔊 Audio On' : '🔇 Audio Off';
  if (state.audioEnabled) playBeep(660, 100);
});

// --- Polling Real-Time ke /api/state (Kompatibel Vercel Serverless & Server Lokal) ---
async function fetchState() {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const msg = await res.json();
    if (msg.latest) state.latest = msg.latest;
    if (Array.isArray(msg.series)) state.series = msg.series;
    if (Array.isArray(msg.alerts)) state.alerts = msg.alerts;

    el('streamDot').classList.add('online');
    if (msg.storage_mode === 'supabase') {
      el('connBadge').textContent = 'Live • Supabase';
      el('connBadge').className = 'pill pill-ok';
    } else if (msg.storage_mode === 'upstash-redis') {
      el('connBadge').textContent = 'Live • Upstash Redis';
      el('connBadge').className = 'pill pill-ok';
    } else if (msg.storage_mode === 'local-file') {
      el('connBadge').textContent = 'Server Lokal Aktif';
      el('connBadge').className = 'pill pill-ok';
    } else {
      el('connBadge').textContent = 'Vercel • Memori Sementara';
      el('connBadge').className = 'pill pill-warn';
    }
    renderAll();
  } catch {
    el('streamDot').classList.remove('online');
    el('connBadge').textContent = 'Koneksi Putus...';
    el('connBadge').className = 'pill pill-danger';
  }
}

// --- Direct Polling ke IP Wemos ---
el('btnPollWemos').addEventListener('click', () => {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
    el('btnPollWemos').textContent = 'Poll Wemos';
    return;
  }
  const ip = el('wemosIp').value.trim();
  if (!ip) return alert('Masukkan IP Wemos D1 Mini terlebih dahulu (lihat Serial Monitor).');
  state.pollingIp = ip;
  localStorage.setItem('wemos_ip', ip);
  el('btnPollWemos').textContent = 'Stop Poll';

  const pollOnce = async () => {
    try {
      const r = await fetch(`/api/wemos/poll?ip=${encodeURIComponent(ip)}`);
      if (!r.ok) throw new Error('Gagal polling');
      await fetchState();
    } catch (e) {
      el('connBadge').textContent = `Wemos offline (${ip})`;
      el('connBadge').className = 'pill pill-warn';
    }
  };
  pollOnce();
  state.pollTimer = setInterval(pollOnce, 2000);
});

// --- Tombol Batalkan / Reset Alarm ---
el('btnCancelAlarm').addEventListener('click', async () => {
  const ip = el('wemosIp').value.trim();
  await fetch('/api/wemos/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ip: state.pollTimer ? ip : '' })
  });
  await fetchState();
});

el('btnClearLog').addEventListener('click', async () => {
  await fetch('/api/history/clear', { method: 'POST' });
  await fetchState();
});

// --- Mode Simulasi ---
window.sendSim = async (level) => {
  const presets = {
    0: { event: 'telemetry', level: 0, svm: 1.01, bpm: 74, spo2: 98, sbp: 118, dbp: 78, contact_ok: true, vitals_valid: true, bpm_abnormal: false, bp_abnormal: false, lat: -6.200000, lon: 106.816666, gps_hdop: 1.1, gps_sats: 8, gps_alive: true, gps_fix: true, gps_live: true, uptime_sec: 185 },
    1: { event: 'alert', level: 1, svm: 3.15, bpm: 92, spo2: 97, sbp: 128, dbp: 82, contact_ok: true, vitals_valid: true, bpm_abnormal: false, bp_abnormal: false, lat: -6.200000, lon: 106.816666, gps_hdop: 1.2, gps_sats: 7, gps_alive: true, gps_fix: true, gps_live: true, uptime_sec: 210 },
    2: { event: 'alert', level: 2, svm: 2.88, bpm: 116, spo2: 96, sbp: 135, dbp: 85, contact_ok: true, vitals_valid: true, bpm_abnormal: true, bp_abnormal: false, lat: -6.200000, lon: 106.816666, gps_hdop: 1.3, gps_sats: 7, gps_alive: true, gps_fix: true, gps_live: true, uptime_sec: 245 },
    3: { event: 'alert', level: 3, svm: 3.42, bpm: 132, spo2: 92, sbp: 174, dbp: 106, contact_ok: true, vitals_valid: true, bpm_abnormal: true, bp_abnormal: true, lat: -6.200000, lon: 106.816666, gps_hdop: 1.1, gps_sats: 9, gps_alive: true, gps_fix: true, gps_live: true, uptime_sec: 280 }
  };
  await fetch('/api/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(presets[level])
  });
  await fetchState();
};

// --- Countdown Level 1 (30 detik) ---
setInterval(() => {
  if (state.latest && state.latest.level === 1 && state.countdownEnd) {
    const rem = Math.max(0, Math.ceil((state.countdownEnd - Date.now()) / 1000));
    el('countdownVal').textContent = `${rem}s`;
  }
}, 250);

function formatUptime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function renderAll() {
  const d = state.latest;
  if (!d) return;

  // 1. Banner Status
  const banner = el('alertBanner');
  banner.className = `alert-banner level-${d.level}`;
  el('alertSource').textContent = `Sumber: ${d.source} • Diperbarui: ${d.received_at ? new Date(d.received_at).toLocaleTimeString('id-ID') : '--'}`;

  const titles = {
    0: 'NORMAL — Pemantauan Aktif',
    1: 'TINGKAT 1: WASPADA — Dugaan Jatuh Terdeteksi',
    2: 'TINGKAT 2: BAHAYA — Notifikasi Keluarga Terkirim',
    3: 'TINGKAT 3: DARURAT — Nadi & Tensi Sama-Sama Abnormal!'
  };
  const descs = {
    0: 'Tidak ada indikasi jatuh. Gerak, denyut nadi, SpO₂, estimasi tensi, dan GPS dipantau kontinu.',
    1: 'Buzzer berbunyi. Pengguna punya 30 detik menekan tombol pembatalan jika ini alarm palsu.',
    2: 'Tidak ada pembatalan setelah 30 detik. Koordinat GPS GY-NEO6M V2 dan kondisi fisiologis telah dikirim.',
    3: 'Kondisi kritis! Nadi dan estimasi tensi melewati ambang batas. Peringatan berulang aktif — segera hubungi 112.'
  };
  el('alertTitle').textContent = titles[d.level] || d.level_name;
  el('alertDesc').textContent = descs[d.level] || '';

  if (d.level === 1) {
    if (!state.countdownEnd) state.countdownEnd = Date.now() + 30000;
    el('countdownBox').classList.remove('hidden');
    playBeep(780, 120);
  } else {
    state.countdownEnd = null;
    el('countdownBox').classList.add('hidden');
    if (d.level === 2) playBeep(920, 180);
    if (d.level === 3) playBeep(1180, 260);
  }

  // 2. Kartu Metrik
  el('contactPill').textContent = d.contact_ok ? 'Kontak: OK' : 'Kontak: Lepas';
  el('contactPill').className = `pill ${d.contact_ok ? 'pill-ok' : 'pill-warn'}`;

  el('validPill').textContent = d.vitals_valid ? 'Sinyal: Stabil' : 'Sinyal: Kalibrasi';
  el('validPill').className = `pill ${d.vitals_valid ? 'pill-ok' : 'pill-muted'}`;

  el('valBpm').innerHTML = `${d.vitals_valid ? d.bpm.toFixed(0) : '--'} <small>BPM</small>`;
  el('bpmStatus').textContent = d.vitals_valid ? (d.bpm_abnormal ? 'ABNORMAL' : 'Normal') : 'Menunggu';
  el('bpmStatus').className = `status-tag ${d.vitals_valid ? (d.bpm_abnormal ? 'abnormal' : 'normal') : ''}`;

  el('valSpo2').innerHTML = `${d.vitals_valid ? d.spo2.toFixed(0) : '--'} <small>%</small>`;
  el('spo2Status').textContent = d.vitals_valid ? (d.spo2 < 94 ? 'Rendah' : 'Normal') : 'Menunggu';
  el('spo2Status').className = `status-tag ${d.vitals_valid ? (d.spo2 < 94 ? 'abnormal' : 'normal') : ''}`;

  el('valBp').innerHTML = `${d.vitals_valid ? `${d.sbp.toFixed(0)}/${d.dbp.toFixed(0)}` : '--/--'} <small>mmHg</small>`;
  el('bpStatus').textContent = d.vitals_valid ? (d.bp_abnormal ? 'ABNORMAL' : 'Normal') : 'Menunggu';
  el('bpStatus').className = `status-tag ${d.vitals_valid ? (d.bp_abnormal ? 'abnormal' : 'normal') : ''}`;

  el('valSvm').innerHTML = `${d.svm.toFixed(2)} <small>g</small>`;
  el('uptimePill').textContent = `Uptime: ${formatUptime(d.uptime_sec || 0)}`;
  el('lastUpdateText').textContent = d.received_at ? new Date(d.received_at).toLocaleTimeString('id-ID') : '--';
  const pct = Math.min(100, Math.max(5, (d.svm / 4.0) * 100));
  el('svmBar').style.width = `${pct}%`;
  el('svmBar').style.background = d.svm >= 2.4 ? 'var(--danger)' : d.svm >= 1.6 ? 'var(--warn)' : 'var(--accent)';

  // 3. GPS GY-NEO6M V2
  el('gpsSats').textContent = d.gps_sats ?? 0;
  el('gpsHdop').textContent = d.gps_fix ? d.gps_hdop.toFixed(1) : '--';
  if (d.gps_fix) {
    el('gpsStatusPill').textContent = d.gps_live ? 'Live Fix' : 'Cache (Indoor)';
    el('gpsStatusPill').className = `pill ${d.gps_live ? 'pill-ok' : 'pill-warn'}`;
    el('gpsCoords').textContent = `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`;
    const mapsUrl = `https://maps.google.com/?q=${d.lat},${d.lon}`;
    el('btnMapsLink').href = mapsUrl;
    el('btnMapsLink').classList.remove('disabled');

    const mapKey = `${d.lat.toFixed(4)},${d.lon.toFixed(4)}`;
    if (mapKey !== state.lastMapKey) {
      state.lastMapKey = mapKey;
      const delta = 0.0035;
      el('mapFrame').src = `https://www.openstreetmap.org/export/embed.html?bbox=${d.lon - delta}%2C${d.lat - delta}%2C${d.lon + delta}%2C${d.lat + delta}&layer=mapnik&marker=${d.lat}%2C${d.lon}`;
      el('mapFrame').classList.remove('hidden');
      el('mapPlaceholder').classList.add('hidden');
    }
  } else {
    el('gpsStatusPill').textContent = d.gps_alive ? 'Mencari Satelit' : 'No UART';
    el('gpsStatusPill').className = `pill ${d.gps_alive ? 'pill-warn' : 'pill-muted'}`;
    el('gpsCoords').textContent = 'Belum terkunci';
    el('btnMapsLink').classList.add('disabled');
  }

  // 4. Grafik & Log
  drawCharts();
  renderAlertsTable();
}

function drawCharts() {
  drawLineChart('vitalsChart', [
    { key: 'bpm', color: '#38bdf8', min: 40, max: 180 },
    { key: 'sbp', color: '#f97316', min: 60, max: 200 },
    { key: 'dbp', color: '#eab308', min: 40, max: 140 }
  ], 'Belum ada data fisiologis');

  drawLineChart('svmChart', [
    { key: 'svm', color: '#a855f7', min: 0, max: 4.0, threshold: 2.4 }
  ], 'Belum ada data akselerometer');
}

function drawLineChart(canvasId, seriesDefs, emptyText) {
  const canvas = el(canvasId);
  const ctx = canvas.getContext('2d');
  const w = canvas.clientWidth || 600;
  const h = Number(canvas.getAttribute('height'));
  const dpr = window.devicePixelRatio || 1;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, w, h);
  const data = state.series.slice(-60);
  if (data.length < 2) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(emptyText, w / 2, h / 2);
    return;
  }

  const pad = { l: 34, r: 10, t: 10, b: 16 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  // Grid horizontal
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const y = pad.t + (ph * i) / 3;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
  }

  const baseDef = seriesDefs[0];
  ctx.fillStyle = '#64748b';
  ctx.font = '10px system-ui';
  ctx.textAlign = 'right';
  ctx.fillText(baseDef.max, pad.l - 5, pad.t + 8);
  ctx.fillText(baseDef.min, pad.l - 5, h - pad.b);

  // Garis ambang jika ada (misal SVM 2.4g)
  if (baseDef.threshold !== undefined) {
    const ty = pad.t + ph * (1 - (baseDef.threshold - baseDef.min) / (baseDef.max - baseDef.min));
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(pad.l, ty);
    ctx.lineTo(w - pad.r, ty);
    ctx.stroke();
    ctx.restore();
  }

  // Gambar tiap seri
  for (const def of seriesDefs) {
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let started = false;
    data.forEach((pt, idx) => {
      const val = pt[def.key];
      if (val === null || val === undefined) return;
      const x = pad.l + (pw * idx) / (data.length - 1);
      const norm = Math.max(0, Math.min(1, (val - def.min) / (def.max - def.min)));
      const y = pad.t + ph * (1 - norm);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
  }
}

function renderAlertsTable() {
  const tbody = el('alertTableBody');
  if (!state.alerts.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-row">Belum ada kejadian tercatat.</td></tr>';
    return;
  }
  const pillMap = { 0: 'pill-ok', 1: 'pill-warn', 2: 'pill-danger', 3: 'pill-danger' };
  tbody.innerHTML = state.alerts
    .slice(0, 25)
    .map((a) => {
      const time = new Date(a.ts).toLocaleTimeString('id-ID');
      const gpsCell = a.gps_fix
        ? `<a target="_blank" href="https://maps.google.com/?q=${a.lat},${a.lon}">Peta</a>`
        : '--';
      return `<tr>
        <td>${time}</td>
        <td><span class="pill ${pillMap[a.level] || 'pill-muted'}">${a.level_name}</span></td>
        <td>${a.bpm ? a.bpm.toFixed(0) : '--'}</td>
        <td>${a.spo2 ? a.spo2.toFixed(0) + '%' : '--'}</td>
        <td>${a.sbp ? `${a.sbp.toFixed(0)}/${a.dbp.toFixed(0)}` : '--'}</td>
        <td>${a.svm.toFixed(2)}g</td>
        <td>${gpsCell}</td>
      </tr>`;
    })
    .join('');
}

window.addEventListener('resize', drawCharts);
fetchState();
setInterval(fetchState, 2000);
