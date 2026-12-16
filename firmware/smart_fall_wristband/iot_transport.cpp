#include "config.h"
#include "iot_transport.h"
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecureBearSSL.h>

#if ENABLE_LOCAL_WEBSERVER
#include <ESP8266WebServer.h>
static ESP8266WebServer webServer(80);
#endif

#if ENABLE_BLYNK
// Pastikan library "Blynk" (by Volodymyr Shymanskyy) terinstal di Arduino IDE
#define BLYNK_PRINT Serial
#include <BlynkSimpleEsp8266.h>
static CancelCallback s_blynkCancelCb = nullptr;

BLYNK_CONNECTED() {
  Blynk.virtualWrite(V7, 0);
}

BLYNK_WRITE(V7) {
  if (param.asInt() == 1 && s_blynkCancelCb) {
    s_blynkCancelCb();
    Blynk.virtualWrite(V7, 0);
  }
}
#endif

namespace {
const char* levelLabel(AlertLevel lvl) {
  switch (lvl) {
    case ALERT_NORMAL:         return "NORMAL";
    case ALERT_LEVEL1_WASPADA: return "TINGKAT 1 - WASPADA";
    case ALERT_LEVEL2_BAHAYA:  return "TINGKAT 2 - BAHAYA";
    case ALERT_LEVEL3_DARURAT: return "TINGKAT 3 - DARURAT";
    default:                   return "UNKNOWN";
  }
}

const char* DASHBOARD_HTML = R"rawliteral(
<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Smart Fall Wristband</title>
<style>
body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:16px}
.card{background:#1e293b;border-radius:12px;padding:16px;max-width:460px;margin:auto}
.lvl{padding:8px 12px;border-radius:8px;font-weight:700;text-align:center;margin-bottom:12px}
.l0{background:#14532d}.l1{background:#854d0e}.l2{background:#9a3412}.l3{background:#991b1b}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.box{background:#0f172a;padding:10px;border-radius:8px}
.k{font-size:12px;color:#94a3b8}.v{font-size:20px;font-weight:700;margin-top:4px}
button{width:100%;margin-top:12px;padding:10px;border:0;border-radius:8px;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer}
a{color:#38bdf8}
</style></head><body><div class="card">
<h2 style="margin-top:0">Smart Fall Detection</h2>
<div id="lvl" class="lvl l0">NORMAL</div>
<div class="grid">
  <div class="box"><div class="k">Denyut Nadi</div><div id="bpm" class="v">--</div></div>
  <div class="box"><div class="k">SpO2</div><div id="spo2" class="v">--</div></div>
  <div class="box"><div class="k">Estimasi Tensi*</div><div id="bp" class="v">--</div></div>
  <div class="box"><div class="k">Gerak (SVM)</div><div id="svm" class="v">--</div></div>
</div>
<p id="gps" style="font-size:13px;margin-top:12px">GPS: Menunggu fix...</p>
<button onclick="fetch('/api/cancel',{method:'POST'}).then(r=>load())">Batalkan / Reset Alarm</button>
<p style="font-size:11px;color:#94a3b8">*Estimasi tensi PPG adalah indikator awal non-medis.</p>
</div><script>
async function load(){
  try{
    const d=await (await fetch('/api/status')).json();
    const el=document.getElementById('lvl');
    el.textContent=d.level_name; el.className='lvl l'+d.level;
    document.getElementById('bpm').textContent=d.vitals_valid?d.bpm.toFixed(0)+' BPM':'--';
    document.getElementById('spo2').textContent=d.vitals_valid?d.spo2.toFixed(0)+' %':'--';
    document.getElementById('bp').textContent=d.vitals_valid?(d.sbp.toFixed(0)+'/'+d.dbp.toFixed(0)):'--';
    document.getElementById('svm').textContent=d.svm.toFixed(2)+' g';
    document.getElementById('gps').innerHTML=d.gps_fix?
      `GPS (${d.gps_live?'Live':'Cache'} | ${d.gps_sats} sat | HDOP ${d.gps_hdop.toFixed(1)}): <a target="_blank" href="https://maps.google.com/?q=${d.lat},${d.lon}">${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}</a>`:
      (d.gps_alive?`GPS GY-NEO6M V2: Mencari satelit (${d.gps_sats} sat)...`:'GPS: Menunggu sinyal UART GY-NEO6M V2...');
  }catch(e){}
}
load(); setInterval(load, 2000);
</script></body></html>
)rawliteral";
} // namespace

void IotTransport::begin(CancelCallback onCancel) {
  _onCancel = onCancel;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print(F("[WiFi] Menghubungkan ke "));
  Serial.println(WIFI_SSID);

  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - start) < WIFI_CONNECT_TIMEOUT_MS) {
    delay(250);
    Serial.print('.');
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print(F("[WiFi] Terhubung. IP: "));
    Serial.println(WiFi.localIP());
  } else {
    Serial.println(F("[WiFi] Timeout awal, akan mencoba ulang di latar belakang."));
  }

#if ENABLE_LOCAL_WEBSERVER
  webServer.on("/", HTTP_GET, [this]() {
    webServer.send(200, "text/html", DASHBOARD_HTML);
  });
  webServer.on("/api/status", HTTP_GET, [this]() {
    webServer.sendHeader("Access-Control-Allow-Origin", "*");
    webServer.send(200, "application/json", buildJson(_latest, "poll"));
  });
  webServer.on("/api/cancel", HTTP_POST, [this]() {
    if (_onCancel) _onCancel();
    webServer.sendHeader("Access-Control-Allow-Origin", "*");
    webServer.send(200, "application/json", "{\"ok\":true,\"action\":\"cancelled\"}");
  });
  webServer.begin();
  Serial.println(F("[Web] Local WebServer aktif pada port 80 (/ dan /api/status)"));
#endif

#if ENABLE_BLYNK
  s_blynkCancelCb = _onCancel;
  Blynk.config(BLYNK_AUTH_TOKEN);
  if (isWifiConnected()) {
    Blynk.connect(3000);
  }
  Serial.println(F("[Blynk] Konfigurasi Blynk 2.0 aktif."));
#endif
}

void IotTransport::loop(const TelemetryPayload& latest) {
  _latest = latest;

  // Reconnect Wi-Fi non-blocking setiap 15 detik bila terputus
  if (WiFi.status() != WL_CONNECTED) {
    uint32_t now = millis();
    if ((now - _lastWifiAttemptMs) > 15000UL) {
      _lastWifiAttemptMs = now;
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
  }

#if ENABLE_LOCAL_WEBSERVER
  webServer.handleClient();
#endif

#if ENABLE_BLYNK
  if (WiFi.status() == WL_CONNECTED) {
    Blynk.run();
  }
#endif
}

bool IotTransport::isWifiConnected() const {
  return WiFi.status() == WL_CONNECTED;
}

String IotTransport::localIp() const {
  return isWifiConnected() ? WiFi.localIP().toString() : String("0.0.0.0");
}

String IotTransport::urlEncode(const String& s) const {
  String out;
  out.reserve(s.length() * 2);
  const char* hex = "0123456789ABCDEF";
  for (size_t i = 0; i < s.length(); i++) {
    uint8_t c = (uint8_t)s[i];
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
      out += (char)c;
    } else if (c == ' ') {
      out += '+';
    } else {
      out += '%';
      out += hex[(c >> 4) & 0x0F];
      out += hex[c & 0x0F];
    }
  }
  return out;
}

String IotTransport::buildJson(const TelemetryPayload& p, const char* eventType) const {
  String j = "{";
  j += "\"event\":\"";        j += eventType; j += "\",";
  j += "\"level\":";          j += (int)p.level; j += ",";
  j += "\"level_name\":\"";   j += levelLabel(p.level); j += "\",";
  j += "\"svm\":";            j += String(p.svm, 2); j += ",";
  j += "\"bpm\":";            j += String(p.bpm, 1); j += ",";
  j += "\"spo2\":";           j += String(p.spo2, 1); j += ",";
  j += "\"sbp\":";            j += String(p.sbp, 0); j += ",";
  j += "\"dbp\":";            j += String(p.dbp, 0); j += ",";
  j += "\"contact_ok\":";     j += (p.contactOk ? "true" : "false"); j += ",";
  j += "\"vitals_valid\":";   j += (p.vitalsValid ? "true" : "false"); j += ",";
  j += "\"bpm_abnormal\":";   j += (p.bpmAbnormal ? "true" : "false"); j += ",";
  j += "\"bp_abnormal\":";    j += (p.bpAbnormal ? "true" : "false"); j += ",";
  j += "\"lat\":";            j += String(p.lat, 6); j += ",";
  j += "\"lon\":";            j += String(p.lon, 6); j += ",";
  j += "\"gps_hdop\":";       j += String(p.gpsHdop, 1); j += ",";
  j += "\"gps_sats\":";       j += p.gpsSatellites; j += ",";
  j += "\"gps_alive\":";      j += (p.gpsModuleAlive ? "true" : "false"); j += ",";
  j += "\"gps_fix\":";        j += (p.gpsFix ? "true" : "false"); j += ",";
  j += "\"gps_live\":";       j += (p.gpsLive ? "true" : "false"); j += ",";
  j += "\"uptime_sec\":";     j += p.uptimeSec;
  j += "}";
  return j;
}

bool IotTransport::sendTelegramMessage(const String& text) {
#if ENABLE_TELEGRAM
  if (!isWifiConnected()) return false;

  BearSSL::WiFiClientSecure client;
  client.setInsecure(); // Untuk produksi disarankan setFingerprint / Root CA Telegram

  HTTPClient http;
  String url = String("https://api.telegram.org/bot") + TELEGRAM_BOT_TOKEN +
               "/sendMessage?chat_id=" + TELEGRAM_CHAT_ID +
               "&text=" + urlEncode(text);

  if (!http.begin(client, url)) return false;
  int code = http.GET();
  http.end();

  Serial.printf("[Telegram] HTTP code: %d\n", code);
  return (code >= 200 && code < 300);
#else
  (void)text;
  return false;
#endif
}

bool IotTransport::postWebWebhook(const TelemetryPayload& p, const char* eventType) {
#if ENABLE_WEB_WEBHOOK
  if (!isWifiConnected()) return false;

  HTTPClient http;
  String url = String(WEB_API_URL);
  bool begun = false;
  BearSSL::WiFiClientSecure tlsClient;
  WiFiClient plainClient;

  if (url.startsWith("https://")) {
    tlsClient.setInsecure();
    begun = http.begin(tlsClient, url);
  } else {
    begun = http.begin(plainClient, url);
  }
  if (!begun) return false;

  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-API-Key", WEB_API_KEY);

  int code = http.POST(buildJson(p, eventType));
  http.end();
  return (code >= 200 && code < 300);
#else
  (void)p;
  (void)eventType;
  return false;
#endif
}

bool IotTransport::sendAlertNotification(const TelemetryPayload& p, const char* reasonNote) {
  String msg = "PERINGATAN JATUH - ";
  msg += levelLabel(p.level);
  msg += "\n";

  if (p.vitalsValid) {
    msg += "Nadi: " + String(p.bpm, 0) + " BPM" + (p.bpmAbnormal ? " [ABNORMAL]" : "") + "\n";
    msg += "SpO2: " + String(p.spo2, 0) + " %\n";
    msg += "Est. Tensi: " + String(p.sbp, 0) + "/" + String(p.dbp, 0) + " mmHg" +
           (p.bpAbnormal ? " [ABNORMAL]" : "") + "\n";
  } else {
    msg += "Data fisiologis: belum valid / kontak gelang longgar\n";
  }

  if (p.gpsFix) {
    msg += String("Lokasi GPS (") + (p.gpsLive ? "Live" : "Terakhir") + ", " +
           String(p.gpsSatellites) + " sat): https://maps.google.com/?q=" +
           String(p.lat, 6) + "," + String(p.lon, 6) + "\n";
  } else {
    msg += "Lokasi GPS: Belum terkunci (" + String(p.gpsSatellites) + " satelit terdeteksi)\n";
  }

  if (reasonNote && reasonNote[0] != '\0') {
    msg += "Catatan: ";
    msg += reasonNote;
  }

  bool okTg    = sendTelegramMessage(msg);
  bool okWeb   = postWebWebhook(p, "alert");
  bool okBlynk = false;

#if ENABLE_BLYNK
  if (isWifiConnected() && Blynk.connected()) {
    sendTelemetry(p);
    const char* evCode = (p.level == ALERT_LEVEL3_DARURAT) ? "darurat"
                       : (p.level == ALERT_LEVEL2_BAHAYA)  ? "bahaya"
                                                           : "waspada";
    Blynk.logEvent(evCode, msg);
    okBlynk = true;
  }
#endif

  return okTg || okWeb || okBlynk;
}

void IotTransport::sendTelemetry(const TelemetryPayload& p) {
#if ENABLE_WEB_WEBHOOK
  postWebWebhook(p, "telemetry");
#endif

#if ENABLE_BLYNK
  if (isWifiConnected() && Blynk.connected()) {
    Blynk.virtualWrite(V0, (int)p.level);
    Blynk.virtualWrite(V8, p.svm);
    if (p.vitalsValid) {
      Blynk.virtualWrite(V1, p.bpm);
      Blynk.virtualWrite(V2, p.spo2);
      Blynk.virtualWrite(V3, p.sbp);
      Blynk.virtualWrite(V4, p.dbp);
    }
    if (p.gpsFix) {
      Blynk.virtualWrite(V5, p.lat);
      Blynk.virtualWrite(V6, p.lon);
      // Blynk 2.0 Location Datastream (Map widget): urutan parameter (longitude, latitude)
      Blynk.virtualWrite(V10, p.lon, p.lat);
    }
    String summary = String(levelLabel(p.level)) + " | " +
                     (p.contactOk ? "Kontak OK" : "Kontak Lepas") + " | " +
                     (p.gpsFix ? (String(p.gpsLive ? "GPS Live " : "GPS Cache ") + String(p.gpsSatellites) + " sat")
                               : (String("GPS Cari ") + String(p.gpsSatellites) + " sat"));
    Blynk.virtualWrite(V9, summary);
  }
#endif
}
