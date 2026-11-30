#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <PZEM004Tv30.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <ArduinoJson.h>
#include <WiFiManager.h>
#include <esp_task_wdt.h>

// WDT Timeout: jika CPU stuck/hang lebih dari 30 detik, reboot otomatis
#define WDT_TIMEOUT_SECONDS 30

// =============================================================================
// KONFIGURASI MQTT
// =============================================================================
const char* mqtt_server = "broker.hivemq.com";
const int   mqtt_port   = 1883;

// =============================================================================
// IDENTITAS UNIT (Otomatis menggunakan MAC Address unik ESP32)
// Copy nilai "IoT Device ID (MAC)" dari Serial Monitor ke kolom
// "IoT Device ID / Serial Modul Fisik" di Portal Unit Passport.
// =============================================================================
String unit_id    = "";
String mqtt_topic = "";

// =============================================================================
// DATA KALIBRASI UNIT (isi setelah unit berjalan penuh)
// =============================================================================
struct UnitCalibration {
    float compressor_normal_ampere  = 4.2;   // Ampere normal kompressor
    float fan_evap_normal_ampere    = 0.8;   // Ampere normal fan evaporator
    float kondensor_normal_ampere   = 1.2;   // Ampere normal fan kondensor
    float cabinet_temp_min          = -2.0;  // Suhu kabinet minimum (°C)
    float cabinet_temp_max          = 10.0;  // Suhu kabinet maksimum (°C)
    float cabinet_temp_critical     = 15.0;  // Suhu kabinet critical (°C)
    int   normal_cooldown_minutes   = 15;    // Waktu normal cooldown (menit)
    int   defrost_cycle_minutes     = 20;    // Durasi normal defrost (menit)
    int   compressor_max_off_minutes= 30;    // Max kompressor boleh off (menit)
    float ampere_tolerance          = 0.3;   // Toleransi ampere (±)
} calibration;

// =============================================================================
// PIN DEFINITION
// D25 & D26 mendukung INPUT_PULLUP internal ESP32 (tidak butuh resistor tambahan!)
// PZEM → Serial2, RX=18, TX=19
// DS18B20 → D13
// =============================================================================
const int DOOR1_PIN   = 25;   // Pintu 1 -> support INPUT_PULLUP
const int DOOR2_PIN   = 26;   // Pintu 2 -> support INPUT_PULLUP
const int DOOR3_PIN   = 27;   // Pintu 3 -> support INPUT_PULLUP
const int DOOR4_PIN   = 14;   // Pintu 4 -> support INPUT_PULLUP
const int DS18B20_PIN = 13;   // Sensor suhu DS18B20

// =============================================================================
// INISIALISASI OBJEK
// =============================================================================
WiFiClient    espClient;
PubSubClient  client(espClient);
PZEM004Tv30   pzem(Serial2, 18, 19);   // Serial2: RX=18, TX=19
OneWire       oneWire(DS18B20_PIN);
DallasTemperature sensors(&oneWire);

unsigned long lastMsg       = 0;
unsigned long lastTempReq   = 0;    // Waktu terakhir requestTemperatures() dipanggil
bool          tempRequested  = false; // Flag: apakah konversi sedang berjalan?
const unsigned long SEND_INTERVAL    = 2000;  // Kirim setiap 2 detik
const unsigned long TEMP_CONV_TIME   = 750;   // DS18B20 butuh ~750ms konversi 12-bit

// =============================================================================
// ANOMALY DURATION TRACKING
// =============================================================================
unsigned long compressor_off_start = 0;
unsigned long led_anomaly_start    = 0;
unsigned long overheat_start       = 0;
bool compressor_was_off  = false;
bool led_was_anomaly     = false;
bool was_overheating     = false;

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

int getDurationMinutes(unsigned long start_time) {
    if (start_time == 0) return 0;
    return (millis() - start_time) / 60000;
}

bool isCompressorOn(float current_ampere) {
    float lower = calibration.compressor_normal_ampere - calibration.ampere_tolerance;
    float upper = calibration.compressor_normal_ampere + calibration.ampere_tolerance;
    return (current_ampere >= lower && current_ampere <= upper);
}

bool isMainPowerOn(float voltage) {
    return voltage > 180.0;
}

// =============================================================================
// HEALTH STATUS
// =============================================================================
struct HealthStatus {
    String status;
    String alert_message;
    bool   technician_dispatch;
};

HealthStatus calculateHealthStatus(
    float cabinet_temp, float evap_temp, float condenser_temp,
    float voltage, float current,
    bool door_closed
) {
    HealthStatus health;
    health.technician_dispatch = false;

    bool main_power   = isMainPowerOn(voltage);
    bool compressor_on = isCompressorOn(current);

    // CRITICAL: Kompressor mati padahal power ON dan suhu kabinet tinggi
    if (main_power && !compressor_on && cabinet_temp > calibration.cabinet_temp_max) {
        if (!compressor_was_off) {
            compressor_off_start = millis();
            compressor_was_off   = true;
        }
        int duration = getDurationMinutes(compressor_off_start);
        if (duration > calibration.compressor_max_off_minutes) {
            health.status               = "CRITICAL";
            health.alert_message        = "Compressor Not Starting - " + String(duration) + " mins";
            health.technician_dispatch  = true;
            return health;
        }
    } else {
        compressor_was_off   = false;
        compressor_off_start = 0;
    }

    // CRITICAL: Suhu kabinet melebihi batas critical
    if (cabinet_temp > calibration.cabinet_temp_critical && compressor_on) {
        if (!was_overheating) {
            overheat_start   = millis();
            was_overheating  = true;
        }
        int duration = getDurationMinutes(overheat_start);
        if (duration > calibration.normal_cooldown_minutes) {
            health.status               = "CRITICAL";
            health.alert_message        = "Cooling Failure - Temp: " + String(cabinet_temp, 1) + "°C";
            health.technician_dispatch  = true;
            return health;
        }
    } else {
        was_overheating = false;
        overheat_start  = 0;
    }

    // CRITICAL: Listrik mati
    if (!main_power) {
        health.status               = "CRITICAL";
        health.alert_message        = "Power Outage";
        health.technician_dispatch  = true;
        return health;
    }

    // DEFROST cycle
    if (cabinet_temp > calibration.cabinet_temp_min &&
        cabinet_temp < calibration.cabinet_temp_critical &&
        evap_temp > 0 && compressor_on) {
        health.status        = "DEFROST";
        health.alert_message = "Normal Defrost Cycle";
        return health;
    }

    // NORMAL
    health.status        = "NORMAL";
    health.alert_message = "All Systems Operational";
    return health;
}

// =============================================================================
// WiFi SETUP (WiFiManager)
//
// LOGIKA KONEKSI:
//   - Pertama kali (belum ada config) → buka captive portal "Setup Unit Holicindo"
//     untuk teknisi input SSID & password WiFi di lokasi klien.
//   - Sudah ada config tersimpan → langsung connect TANPA buka portal.
//   - WiFi mati/putus sementara → tunggu 3 menit (portal timeout), lalu reboot & coba lagi.
//     TIDAK spam portal, TIDAK minta konfigurasi ulang.
// =============================================================================
void setup_wifi() {
    Serial.println("\nMemulai WiFi...");

    // Aktifkan native auto-reconnect & simpan kredensial di flash NVS
    WiFi.setAutoReconnect(true);
    WiFi.persistent(true);

    WiFiManager wm;

    const char* custom_css =
        "<style>"
        "body{background:#F4F7FB;font-family:'Segoe UI',sans-serif;color:#1e293b;margin:0;padding:10px}"
        ".wrap{background:#fff;padding:28px 24px;border-radius:20px;box-shadow:0 10px 40px rgba(0,31,63,.08);max-width:480px;margin:16px auto}"
        "button{background:#2E5BFF!important;color:#fff;border:none;border-radius:12px;padding:14px;font-size:16px;font-weight:700;width:100%;cursor:pointer}"
        "input[type=text],input[type=password]{border-radius:8px!important;border:1.5px solid #cbd5e1!important;padding:12px!important;font-size:15px!important;width:100%;box-sizing:border-box}"
        "</style>";

    wm.setCustomHeadElement(custom_css);

    // ── ANTI-SPAM PORTAL ────────────────────────────────────────────────────
    // Coba connect ke WiFi tersimpan selama 30 detik sebelum menyerah
    wm.setConnectTimeout(30);

    // Portal konfigurasi dibuka MAKSIMAL 3 menit (hanya jika belum ada config,
    // atau jika diminta manual). Setelah 3 menit tanpa ada yang konfigurasi,
    // unit reboot dan coba connect lagi — TIDAK hang di portal selamanya.
    wm.setConfigPortalTimeout(180);

    // Auto-reconnect aktif di layer WiFiManager
    wm.setWiFiAutoReconnect(true);

    Serial.println("\n>>> MENGHUBUNGKAN KE WIFI TERSIMPAN... <<<");
    bool res = wm.autoConnect("Setup Unit Holicindo");

    if (!res) {
        // WiFi tidak tersedia saat booting (timeout) → reboot & coba lagi
        // Ini BUKAN karena perlu konfigurasi ulang — hanya WiFi sedang tidak ada
        Serial.println("WiFi tidak tersedia saat booting. Reboot & coba lagi dalam 3 detik...");
        delay(3000);
        ESP.restart();
    }

    // Pastikan auto-reconnect aktif setelah tersambung
    WiFi.setAutoReconnect(true);

    Serial.println("WiFi berhasil terkoneksi!");
    Serial.print("IP: ");
    Serial.println(WiFi.localIP());
}

// =============================================================================
// MQTT RECONNECT (Non-blocking / Anti-Freeze)
// Jika WiFi putus: tunggu sabar, reconnect otomatis tanpa restart agresif.
// Jika MQTT gagal: retry terus setiap 5 detik tanpa restart.
// =============================================================================
int mqtt_retry_count = 0;
unsigned long last_mqtt_retry = 0;
bool wifi_was_lost = false;

void reconnect() {
    // ── LAPIS 1: DETEKSI & AUTO-HEALING KONEKSI WIFI ──
    if (WiFi.status() != WL_CONNECTED) {
        if (!wifi_was_lost) {
            wifi_was_lost = true;
            Serial.println("⚠️  WiFi terputus. Menunggu auto-reconnect native ESP32...");
            WiFi.reconnect(); // Trigger reconnect aktif
        }
        // Tidak ada restart paksa di sini.
        // - Jika WiFi router maintenance lama (30 menit+), unit sabar menunggu.
        // - Jika ESP32 beneran hang/freeze, WDT 30 detik yang akan reboot otomatis.
        // - Native WiFi.setAutoReconnect(true) akan reconnect sendiri begitu WiFi kembali.
        return;
    }

    // WiFi tersambung kembali dengan sukses -> reset flag & mqtt retry
    if (wifi_was_lost) {
        Serial.println("✅ WiFi tersambung kembali! Reconnect MQTT...");
        wifi_was_lost    = false;
        mqtt_retry_count = 0; // Reset agar MQTT langsung connect fresh
    }

    // ── LAPIS 2: REKONEKSI MQTT BROKER ──
    unsigned long currentMillis = millis();
    // Hanya coba reconnect tiap 5 detik (tidak membekukan loop)
    if (currentMillis - last_mqtt_retry >= 5000) {
        last_mqtt_retry = currentMillis;
        Serial.print("Menghubungkan MQTT (broker.hivemq.com)...");
        String clientId = "ESP32-";
        clientId += unit_id;
        clientId += "-";
        clientId += String(random(0xffff), HEX);

        if (client.connect(clientId.c_str())) {
            Serial.println(" OK!");
            mqtt_retry_count = 0;
        } else {
            mqtt_retry_count++;
            Serial.print(" Gagal, rc=");
            Serial.print(client.state());
            Serial.print(" (Percobaan ");
            Serial.print(mqtt_retry_count);
            Serial.println(")");
            // Terus retry tanpa restart — WDT yang jaga jika beneran hang.
        }
    }
}

// =============================================================================
// SETUP
// =============================================================================
void setup() {
    Serial.begin(115200);
    delay(500);

    Serial.println("=================================");
    Serial.println("  HOLICINDO IoT Firmware v2.0   ");
    Serial.println("=================================");

    // Generate IoT Device ID unik dari MAC Address ESP32 (contoh: "A4CF12B3E5F7")
    WiFi.mode(WIFI_STA);
    unit_id = WiFi.macAddress();
    unit_id.replace(":", "");
    mqtt_topic = "holicindo/units/" + unit_id + "/telemetry";

    Serial.print("IoT Device ID (MAC): ");
    Serial.println(unit_id);
    Serial.print("MQTT Topic         : ");
    Serial.println(mqtt_topic);

    // Inisialisasi sensor suhu
    sensors.begin();
    sensors.setWaitForConversion(false); // Non-blocking: jangan block loop 750ms
    int deviceCount = sensors.getDeviceCount();
    Serial.print("DS18B20 sensor ditemukan: ");
    Serial.println(deviceCount);

    // Scan & print ROM address setiap sensor agar urutan fisik jelas
    DeviceAddress tempAddress;
    for (int i = 0; i < deviceCount; i++) {
        if (sensors.getAddress(tempAddress, i)) {
            Serial.print("  [Index ");
            Serial.print(i);
            Serial.print("] ROM ID: ");
            for (uint8_t b = 0; b < 8; b++) {
                if (tempAddress[b] < 16) Serial.print("0");
                Serial.print(tempAddress[b], HEX);
                if (b < 7) Serial.print(":");
            }
            Serial.println();
        }
    }

    // Setup pin pintu — D25/D26/D27/D14 menggunakan INPUT_PULLUP internal ESP32
    pinMode(DOOR1_PIN, INPUT_PULLUP);
    pinMode(DOOR2_PIN, INPUT_PULLUP);
    pinMode(DOOR3_PIN, INPUT_PULLUP);
    pinMode(DOOR4_PIN, INPUT_PULLUP);
    Serial.println("Door pins configured: D25 (Pintu1), D26 (Pintu2), D27 (Pintu3), D14 (Pintu4) with INPUT_PULLUP");

    // Tes baca awal
    Serial.print("Door 1 init read: ");
    Serial.println(digitalRead(DOOR1_PIN) == LOW ? "CLOSED" : "OPEN");
    Serial.print("Door 2 init read: ");
    Serial.println(digitalRead(DOOR2_PIN) == LOW ? "CLOSED" : "OPEN");
    Serial.print("Door 3 init read: ");
    Serial.println(digitalRead(DOOR3_PIN) == LOW ? "CLOSED" : "OPEN");
    Serial.print("Door 4 init read: ");
    Serial.println(digitalRead(DOOR4_PIN) == LOW ? "CLOSED" : "OPEN");

    // Koneksi WiFi & MQTT
    setup_wifi();
    client.setServer(mqtt_server, mqtt_port);
    client.setBufferSize(512); // PENTING: default PubSubClient hanya 128/256 bytes, JSON kita butuh 512 bytes

    // =========================================================================
    // INISIALISASI HARDWARE WATCHDOG TIMER (WDT)
    // Jika ESP32 mengalami crash, freeze, atau tersendat > 30 detik,
    // hardware watchdog akan memaksa reboot otomatis!
    // =========================================================================
    Serial.println("Mengaktifkan Hardware Watchdog Timer (30 detik)...");
    esp_task_wdt_init(WDT_TIMEOUT_SECONDS, true); // true = panic & restart jika timeout
    esp_task_wdt_add(NULL);                       // daftarkan task loop saat ini ke watchdog

    Serial.println("Setup selesai. Mulai kirim data tiap 2 detik (real-time mode)...\n");
}

// =============================================================================
// LOOP
// =============================================================================
void loop() {
    // Beri makan watchdog (Reset timer) agar chip tahu sistem berjalan normal
    esp_task_wdt_reset();

    if (!client.connected()) {
        reconnect();
    }
    client.loop();

    unsigned long now = millis();

    // ── Kick off async DS18B20 conversion tiap SEND_INTERVAL ────────────────
    if (!tempRequested && (now - lastMsg >= SEND_INTERVAL)) {
        sensors.requestTemperatures(); // Mulai konversi (non-blocking)
        lastTempReq    = now;
        tempRequested  = true;
    }

    // ── Baca & kirim setelah konversi selesai (≥750ms) ──────────────────────
    if (tempRequested && (now - lastTempReq >= TEMP_CONV_TIME)) {
        tempRequested = false;
        lastMsg = now;

        // ── 1. BACA SENSOR SUHU DS18B20 ─────────────────────────────────
        // (requestTemperatures() sudah dipanggil async di atas, tinggal baca)

        auto readSanitizedTemp = [&](int idx) -> float {
            float t = sensors.getTempCByIndex(idx);
            return (t == 85.0 || t == -127.0) ? -127.0 : t;
        };

        // Koreksi Index: Pada unit dengan 3 sensor tertancap,
        // ROM ID Kondensor terurut di Index 1 dan Evaporator di Index 2.
        float tempCabinet     = readSanitizedTemp(0);
        float tempCondenser   = readSanitizedTemp(1); // Index 1 = Kondensor 1
        float tempEvaporator  = readSanitizedTemp(2); // Index 2 = Evaporator 1
        // Sensor tambahan Model A (5 sensor) & Model B (8 sensor)
        float tempCabinet2    = readSanitizedTemp(3);
        float tempCabinet3    = readSanitizedTemp(4);
        float tempEvaporator2 = readSanitizedTemp(5);
        float tempEvaporator3 = readSanitizedTemp(6);
        float tempCondenser2  = readSanitizedTemp(7);

        Serial.println("--- SENSOR SUHU ---");
        Serial.print("Kabinet 1   : "); Serial.print(tempCabinet);    Serial.println("°C");
        if (tempCabinet2    != -127.0) { Serial.print("Kabinet 2   : "); Serial.print(tempCabinet2);    Serial.println("°C"); }
        if (tempCabinet3    != -127.0) { Serial.print("Kabinet 3   : "); Serial.print(tempCabinet3);    Serial.println("°C"); }
        Serial.print("Evaporator 1: "); Serial.print(tempEvaporator); Serial.println("°C");
        if (tempEvaporator2 != -127.0) { Serial.print("Evaporator 2: "); Serial.print(tempEvaporator2); Serial.println("°C"); }
        if (tempEvaporator3 != -127.0) { Serial.print("Evaporator 3: "); Serial.print(tempEvaporator3); Serial.println("°C"); }
        Serial.print("Kondensor 1 : "); Serial.print(tempCondenser);  Serial.println("°C");
        if (tempCondenser2  != -127.0) { Serial.print("Kondensor 2 : "); Serial.print(tempCondenser2);  Serial.println("°C"); }

        // ── 2. BACA PZEM (Kelistrikan) ───────────────────────────────────
        float voltage = pzem.voltage();
        float current = pzem.current();
        float power   = pzem.power();

        if (isnan(voltage) || voltage == 0) {
            Serial.println("⚠️  PZEM tidak terbaca — cek kabel TX/RX dan power AC");
            voltage = 0.0;
            current = 0.0;
            power   = 0.0;
        } else {
            Serial.println("--- KELISTRIKAN (PZEM REAL-TIME) ---");
            Serial.print("Tegangan Total : "); Serial.print(voltage); Serial.println(" V");
            Serial.print("Arus Total     : "); Serial.print(current); Serial.println(" A");
            Serial.print("Daya Total     : "); Serial.print(power);   Serial.println(" W");

            Serial.println("\n--- TARGET KALIBRASI BEBAN ARUS (BENCHMARK) ---");
            Serial.print("  [1] Kompresor Normal       : "); Serial.print(calibration.compressor_normal_ampere); Serial.println(" A (±0.3A)");
            Serial.print("  [2] Fan Kondensor Normal    : "); Serial.print(calibration.kondensor_normal_ampere); Serial.println(" A");
            Serial.print("  [3] Fan Evaporator Normal   : "); Serial.print(calibration.fan_evap_normal_ampere); Serial.println(" A");
            float total_estimated = calibration.compressor_normal_ampere + calibration.kondensor_normal_ampere + calibration.fan_evap_normal_ampere;
            Serial.print("  [*] Estimasi Total Peak ON  : ~"); Serial.print(total_estimated); Serial.println(" A");

            Serial.println("--- DIAGNOSA STATUS KOMPONEN ---");
            if (current < 0.2) {
                Serial.println("  Status: IDLE / STANDBY (Kompresor & Fan Mati / Defrost)");
            } else if (current >= (calibration.compressor_normal_ampere - calibration.ampere_tolerance)) {
                Serial.print("  Status: KOMPRESOR AKTIF (ON) - Arus Terdeteksi ");
                Serial.print(current);
                Serial.println(" A (Normal Range)");
            } else if (current > 0.5 && current < (calibration.compressor_normal_ampere - calibration.ampere_tolerance)) {
                Serial.print("  Status: HANYA FAN AKTIF (Kompresor OFF) - Arus Terdeteksi ");
                Serial.print(current);
                Serial.println(" A");
            } else {
                Serial.print("  Status: BEBAN TIDAK DIKENAL / ANOMALI (");
                Serial.print(current);
                Serial.println(" A)");
            }
        }

        // ── 3. BACA SENSOR PINTU (D25, D26, D27, D14) ────────────────────
        int rawD25 = digitalRead(DOOR1_PIN);
        int rawD26 = digitalRead(DOOR2_PIN);
        int rawD27 = digitalRead(DOOR3_PIN);
        int rawD14 = digitalRead(DOOR4_PIN);

        // Dengan INPUT_PULLUP internal:
        //   Kabel nyambung / magnet dekat (closed) -> Pin terhubung ke GND -> LOW (0) -> isDoorOpen = false
        //   Kabel lepas / magnet jauh (open)     -> Ditarik pull-up ke 3.3V -> HIGH (1) -> isDoorOpen = true
        bool isDoor1Open = (rawD25 == HIGH);
        bool isDoor2Open = (rawD26 == HIGH);
        bool isDoor3Open = (rawD27 == HIGH);
        bool isDoor4Open = (rawD14 == HIGH);

        Serial.println("--- STATUS PINTU ---");
        Serial.print("Pintu 1 (D25): "); Serial.print(isDoor1Open ? "BUKA (OPEN)" : "TUTUP (CLOSED)");
        Serial.print("  [Raw Pin: "); Serial.print(rawD25); Serial.println("]");
        Serial.print("Pintu 2 (D26): "); Serial.print(isDoor2Open ? "BUKA (OPEN)" : "TUTUP (CLOSED)");
        Serial.print("  [Raw Pin: "); Serial.print(rawD26); Serial.println("]");
        Serial.print("Pintu 3 (D27): "); Serial.print(isDoor3Open ? "BUKA (OPEN)" : "TUTUP (CLOSED)");
        Serial.print("  [Raw Pin: "); Serial.print(rawD27); Serial.println("]");
        Serial.print("Pintu 4 (D14): "); Serial.print(isDoor4Open ? "BUKA (OPEN)" : "TUTUP (CLOSED)");
        Serial.print("  [Raw Pin: "); Serial.print(rawD14); Serial.println("]");

        // Semua pintu harus tertutup agar dihitung door_closed
        bool allDoorsClosed = (!isDoor1Open && !isDoor2Open && !isDoor3Open && !isDoor4Open);

        // ── 4. HITUNG HEALTH STATUS ──────────────────────────────────────
        HealthStatus health = calculateHealthStatus(
            tempCabinet, tempEvaporator, tempCondenser,
            voltage, current,
            allDoorsClosed
        );

        Serial.println("--- HEALTH STATUS ---");
        Serial.print("Status : "); Serial.println(health.status);
        Serial.print("Pesan  : "); Serial.println(health.alert_message);
        Serial.print("Teknisi: "); Serial.println(health.technician_dispatch ? "DIPERLUKAN" : "TIDAK");

        // ── 5. BUAT PAYLOAD JSON (8 Sensor + 4 Pintu + Uptime) ───────────
        StaticJsonDocument<768> doc;

        unsigned long uptimeSec = millis() / 1000;

        doc["unitId"]         = unit_id;
        doc["uptimeSec"]      = uptimeSec;
        doc["tempCabinet"]    = tempCabinet;
        doc["tempEvaporator"] = tempEvaporator;
        doc["tempCondenser"]  = tempCondenser;
        if (tempCabinet2    != -127.0) doc["tempCabinet2"]    = tempCabinet2;
        if (tempCabinet3    != -127.0) doc["tempCabinet3"]    = tempCabinet3;
        if (tempEvaporator2 != -127.0) doc["tempEvaporator2"] = tempEvaporator2;
        if (tempEvaporator3 != -127.0) doc["tempEvaporator3"] = tempEvaporator3;
        if (tempCondenser2  != -127.0) doc["tempCondenser2"]  = tempCondenser2;
        doc["voltage"]        = voltage;
        doc["current"]        = current;
        doc["power"]          = power;
        doc["isDoor1Open"]    = isDoor1Open;
        doc["isDoor2Open"]    = isDoor2Open;
        doc["isDoor3Open"]    = isDoor3Open;
        doc["isDoor4Open"]    = isDoor4Open;

        // Data tambahan health (referensi)
        doc["healthStatus"]   = health.status;
        doc["healthMsg"]      = health.alert_message;
        doc["techDispatch"]   = health.technician_dispatch;

        char jsonBuffer[768];
        serializeJson(doc, jsonBuffer);

        // ── 6. KIRIM KE MQTT ─────────────────────────────────────────────
        Serial.println("--- MQTT PUBLISH ---");
        Serial.println(jsonBuffer);

        bool ok = client.publish(mqtt_topic.c_str(), jsonBuffer);
        Serial.println(ok ? "✅ Terkirim!" : "❌ Gagal kirim MQTT");
        Serial.println();
    }
}
