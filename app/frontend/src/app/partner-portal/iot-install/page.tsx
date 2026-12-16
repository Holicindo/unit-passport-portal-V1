'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { unitApi, iotApi, serviceLogApi } from '@/lib/api';
import {
  ArrowLeft, Wifi, WifiOff, QrCode, Search, CheckCircle2, AlertTriangle,
  Thermometer, Zap, DoorOpen, DoorClosed, Camera, RefreshCw, ChevronDown,
  ChevronUp, Wrench, Clock, Activity, Upload, Loader2
} from 'lucide-react';

const QrScannerModal = dynamic(() => import('@/components/layout/QrScannerModal'), { ssr: false });

export default function PartnerIotInstallPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Unit Selection & WiFi Guide
  const [searchSn, setSearchSn] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [unit, setUnit] = useState<any>(null);
  const [showWifiGuide, setShowWifiGuide] = useState(false);

  // Step 2: Live Telemetry Test
  const [telemetry, setTelemetry] = useState<any>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);

  // Step 3: Calibration & Limits
  const [tempOffsets, setTempOffsets] = useState<Record<string, string>>({
    cabinet1: '0', cabinet2: '0', cabinet3: '0',
    evap1: '0', evap2: '0', evap3: '0',
    cond1: '0', cond2: '0',
  });
  const [limits, setLimits] = useState<Record<string, string>>({
    cabinetMin: '0', cabinetMax: '15',
    evapMin: '-25', evapMax: '10',
    condMin: '25', condMax: '65',
    voltMin: '190', voltMax: '240',
  });
  const [avoAmpere, setAvoAmpere] = useState<string>('');
  const [voltageOffset, setVoltageOffset] = useState<string>('0');
  const [powerMultiplier, setPowerMultiplier] = useState<string>('1');
  const [compressorVerified, setCompressorVerified] = useState<'ON' | 'OFF' | ''>('');
  const [clockAccurate, setClockAccurate] = useState<boolean>(false);

  // Step 4: Photo & Submit
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    const raw = localStorage.getItem('user');
    if (!raw) {
      router.push('/login');
      return;
    }
    setUser(JSON.parse(raw));
  }, [router]);

  const handleFindUnit = async (snInput?: string) => {
    const query = (snInput ?? searchSn).trim();
    if (!query) return;
    setSearching(true);
    setSearchError('');
    try {
      const res = await unitApi.findByQrToken(query);
      if (res?.data) {
        setUnit(res.data);
        if (res.data.specs?.iot_limits) {
          const l = res.data.specs.iot_limits;
          setLimits(prev => ({
            ...prev,
            cabinetMin: l.cabinet?.min ?? prev.cabinetMin,
            cabinetMax: l.cabinet?.max ?? prev.cabinetMax,
            evapMin: l.evaporator?.min ?? prev.evapMin,
            evapMax: l.evaporator?.max ?? prev.evapMax,
            condMin: l.condenser?.min ?? prev.condMin,
            condMax: l.condenser?.max ?? prev.condMax,
          }));
        }
      } else {
        setSearchError('Unit tidak ditemukan.');
      }
    } catch {
      setSearchError('Unit tidak ditemukan. Periksa kembali Serial Number / QR.');
    } finally {
      setSearching(false);
    }
  };

  const fetchTelemetry = useCallback(async () => {
    if (!unit?.id) return;
    setLoadingTelemetry(true);
    try {
      const res = await iotApi.getLatest(unit.id);
      setTelemetry(res.data);
    } catch {
      // ignore polling error
    } finally {
      setLoadingTelemetry(false);
    }
  }, [unit?.id]);

  useEffect(() => {
    if (!unit?.id || (step !== 2 && step !== 3)) return;
    fetchTelemetry();
    const timer = setInterval(fetchTelemetry, 4000);
    return () => clearInterval(timer);
  }, [unit?.id, step, fetchTelemetry]);

  const isModelB = unit?.iot_model_type === 'MODEL_B';
  const isOnline = telemetry?.recorded_at
    ? (Date.now() - new Date(telemetry.recorded_at).getTime()) / 1000 <= 120
    : false;

  // Ampere comparison & anomaly check (±0.05 A max)
  const iotAmpere = typeof telemetry?.current === 'number' ? telemetry.current : 0;
  const avoNum = avoAmpere !== '' ? parseFloat(avoAmpere) : null;
  const ampereDiff = avoNum !== null && !isNaN(avoNum) ? parseFloat((avoNum - iotAmpere).toFixed(2)) : null;
  const isAmpereAnomaly = ampereDiff !== null && Math.abs(ampereDiff) > 0.05;

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setPhotos(prev => [...prev, ...files]);
    files.forEach(f => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotoPreviews(prev => [...prev, reader.result as string]);
        }
      };
      reader.readAsDataURL(f);
    });
  };

  const handleFinishInstallation = async () => {
    if (!unit?.id || photos.length === 0) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      // 1. Upload foto instalasi
      let uploadedUrls: string[] = [];
      try {
        const upRes = await unitApi.uploadMedia(photos);
        uploadedUrls = upRes.data?.urls || [];
      } catch {
        // lanjutkan meski upload media mengembalikan format berbeda
      }

      // 2. Simpan kalibrasi IoT & batas suhu unit
      await iotApi.createCalibration(unit.id, {
        cabinet_offset: parseFloat(tempOffsets.cabinet1 || '0') || 0,
        evaporator_offset: parseFloat(tempOffsets.evap1 || '0') || 0,
        condenser_offset: parseFloat(tempOffsets.cond1 || '0') || 0,
        voltage_offset: parseFloat(voltageOffset || '0'),
        power_multiplier: parseFloat(powerMultiplier || '1'),
        current_offset: ampereDiff ?? 0,
      });

      const techName = user?.full_name || user?.name || user?.email || 'Teknisi';
      const summary = [
        `Instalasi IoT (${isModelB ? 'Model B - 8 Sensor' : 'Model A - 5 Sensor'}) oleh ${techName}.`,
        `Device ID: ${unit.iot_unit_id || unit.serial_number}.`,
        `Status Kompresor: ${compressorVerified || '-'}, Jam & Voltage Akurat: ${clockAccurate ? 'Ya' : 'Belum'}.`,
        ampereDiff !== null
          ? `Ampere IoT: ${iotAmpere.toFixed(2)} A | Avometer: ${avoNum?.toFixed(2)} A | Selisih: ${ampereDiff > 0 ? '+' : ''}${ampereDiff.toFixed(2)} A ${isAmpereAnomaly ? '(ANOMALI > ±0.05 A)' : '(Normal)'}.`
          : '',
        notes ? `Catatan: ${notes}` : '',
      ].filter(Boolean).join(' ');

      const newInstallEntry = {
        installed_at: new Date().toISOString(),
        technician_name: techName,
        summary,
        photos: uploadedUrls,
      };
      const prevHistory = Array.isArray(unit.specs?.iot_installation_history)
        ? unit.specs.iot_installation_history
        : unit.specs?.iot_installation
          ? [unit.specs.iot_installation]
          : [];

      await unitApi.update(unit.id, {
        specs: {
          ...(unit.specs || {}),
          iot_limits: {
            cabinet: { min: parseFloat(limits.cabinetMin || '0') || 0, max: parseFloat(limits.cabinetMax || '15') || 15 },
            evaporator: { min: parseFloat(limits.evapMin || '-25') || -25, max: parseFloat(limits.evapMax || '10') || 10 },
            condenser: { min: parseFloat(limits.condMin || '25') || 25, max: parseFloat(limits.condMax || '65') || 65 },
          },
          iot_installation: newInstallEntry,
          iot_installation_history: [newInstallEntry, ...prevHistory],
        },
      });

      setSubmitSuccess(true);
    } catch (err: any) {
      setSubmitError(err?.response?.data?.message || 'Gagal menyimpan instalasi. Coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    background: '#0f172a',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '14px',
    padding: '16px',
    marginBottom: '14px',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.15)',
    background: '#1e293b',
    color: '#f8fafc',
    fontSize: '0.9rem',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ minHeight: '100vh', background: '#020617', color: '#f8fafc', padding: '16px', maxWidth: '720px', margin: '0 auto', fontFamily: 'inherit' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
        <button
          onClick={() => router.push('/partner-portal')}
          style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', color: '#f8fafc', borderRadius: '10px', padding: '8px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <ArrowLeft size={16} /> Kembali
        </button>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Instalasi & Kalibrasi IoT</h1>
          <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8' }}>Teknisi Portal · Step {step} dari 4</p>
        </div>
      </div>

      {/* Stepper */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '16px' }}>
        {['1. Unit & WiFi', '2. Live Test', '3. Kalibrasi', '4. Foto & Selesai'].map((label, idx) => {
          const s = (idx + 1) as 1 | 2 | 3 | 4;
          const active = step === s;
          const done = step > s || submitSuccess;
          return (
            <button
              key={label}
              onClick={() => unit && !submitSuccess && setStep(s)}
              disabled={!unit && s > 1}
              style={{
                padding: '8px 4px',
                borderRadius: '8px',
                border: active ? '1px solid #3b82f6' : '1px solid rgba(255,255,255,0.08)',
                background: done ? 'rgba(16,185,129,0.15)' : active ? 'rgba(59,130,246,0.2)' : '#0f172a',
                color: done ? '#34d399' : active ? '#60a5fa' : '#94a3b8',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: unit ? 'pointer' : 'not-allowed',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {submitSuccess ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '32px 16px' }}>
          <CheckCircle2 size={48} color="#10b981" style={{ margin: '0 auto 12px' }} />
          <h2 style={{ margin: '0 0 8px', fontSize: '1.2rem' }}>Instalasi IoT Selesai!</h2>
          <p style={{ color: '#94a3b8', fontSize: '0.88rem', marginBottom: '20px' }}>
            Kalibrasi tersimpan dan aktivitas <strong>Instalasi IoT</strong> telah otomatis dicatat ke riwayat unit <strong>{unit?.serial_number}</strong>.
          </p>
          <button
            onClick={() => router.push('/partner-portal')}
            style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontWeight: 700, cursor: 'pointer' }}
          >
            Kembali ke Teknisi Portal
          </button>
        </div>
      ) : (
        <>
          {/* STEP 1 */}
          {step === 1 && (
            <div style={cardStyle}>
              <h2 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700 }}>Pilih / Scan Unit</h2>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                <input
                  type="text"
                  placeholder="Masukkan Serial Number (misal: A26021654)"
                  value={searchSn}
                  onChange={(e) => setSearchSn(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleFindUnit()}
                  style={inputStyle}
                />
                <button
                  onClick={() => handleFindUnit()}
                  disabled={searching}
                  style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: '8px', padding: '0 14px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}
                >
                  {searching ? <Loader2 size={16} /> : <Search size={16} />} Cari
                </button>
                <button
                  onClick={() => setShowScanner(true)}
                  style={{ background: '#1e293b', color: '#60a5fa', border: '1px solid rgba(96,165,250,0.3)', borderRadius: '8px', padding: '0 12px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                  title="Scan QR Unit"
                >
                  <QrCode size={18} />
                </button>
              </div>
              {searchError && <p style={{ color: '#f87171', fontSize: '0.82rem', margin: '0 0 10px' }}>{searchError}</p>}

              {unit && (
                <div style={{ background: '#1e293b', borderRadius: '10px', padding: '12px', marginBottom: '14px', border: '1px solid rgba(59,130,246,0.3)' }}>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Data Unit Terdaftar (dari Admin)</div>
                  <div style={{ fontWeight: 800, fontSize: '1rem', marginTop: '4px' }}>{unit.serial_number} · {unit.model_name}</div>
                  <div style={{ display: 'flex', gap: '12px', marginTop: '8px', fontSize: '0.82rem', flexWrap: 'wrap' }}>
                    <span>Model PCB: <strong style={{ color: '#60a5fa' }}>{isModelB ? 'Model B (8 Sensor · 2 Kompresor)' : 'Model A (5 Sensor · 1 Kompresor)'}</strong></span>
                    <span>IoT Device ID (MAC): <strong style={{ color: '#34d399' }}>{unit.iot_unit_id || 'Belum diisi'}</strong></span>
                  </div>
                </div>
              )}

              {/* Panduan WiFi */}
              <div style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', overflow: 'hidden', marginBottom: '14px' }}>
                <button
                  onClick={() => setShowWifiGuide(!showWifiGuide)}
                  style={{ width: '100%', padding: '12px', background: '#1e293b', color: '#f8fafc', border: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem' }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Wifi size={16} color="#60a5fa" /> Panduan Singkat Setup WiFi</span>
                  {showWifiGuide ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {showWifiGuide && (
                  <div style={{ padding: '12px', fontSize: '0.82rem', color: '#cbd5e1', lineHeight: 1.6, background: '#0f172a' }}>
                    1. Nyalakan modul ESP32 di lokasi.<br />
                    2. Buka pengaturan WiFi HP, sambungkan ke hotspot bernama <strong>Setup Unit Holicindo</strong>.<br />
                    3. Halaman akan otomatik membuka browser HP ke alamat <strong>192.168.4.1</strong> → pilih <strong>Configure WiFi</strong>.<br />
                    4. Pilih WiFi toko/lokasi, masukkan password, lalu klik <strong>Save</strong>.<br />
                    5. Tunggu ~15 detik hingga ESP32 terhubung ke internet, lalu lanjut ke <strong>Step 2 (Live Test)</strong>.
                  </div>
                )}
              </div>

              <button
                onClick={() => setStep(2)}
                disabled={!unit}
                style={{ width: '100%', padding: '12px', borderRadius: '10px', border: 'none', background: unit ? '#2563eb' : '#334155', color: '#fff', fontWeight: 700, cursor: unit ? 'pointer' : 'not-allowed' }}
              >
                Lanjut ke Live Test →
              </button>
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Live Test Koneksi & Sensor</h2>
                <button
                  onClick={fetchTelemetry}
                  style={{ background: '#1e293b', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', padding: '6px 10px', fontSize: '0.75rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <RefreshCw size={12} /> {loadingTelemetry ? 'Memuat...' : 'Refresh'}
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '10px', background: isOnline ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)', border: `1px solid ${isOnline ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`, marginBottom: '12px' }}>
                {isOnline ? <Wifi size={18} color="#10b981" /> : <WifiOff size={18} color="#ef4444" />}
                <span style={{ fontWeight: 700, fontSize: '0.88rem', color: isOnline ? '#34d399' : '#f87171' }}>
                  {isOnline ? 'ESP32 ONLINE — Data Sensor Masuk' : 'ESP32 OFFLINE — Menunggu Data...'}
                </span>
              </div>

              {telemetry && (
                <>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94a3b8', marginBottom: '6px' }}>Suhu Terbaca ({isModelB ? '8 Sensor' : '5 Sensor'})</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '12px', fontSize: '0.82rem' }}>
                    <div>Kabinet 1: <strong>{telemetry.temp_cabinet ?? '-'} °C</strong></div>
                    <div>Kabinet 2: <strong>{telemetry.temp_cabinet2 ?? '-'} °C</strong></div>
                    {isModelB && <div>Kabinet 3: <strong>{telemetry.temp_cabinet3 ?? '-'} °C</strong></div>}
                    <div>Evap 1: <strong>{telemetry.temp_evaporator ?? '-'} °C</strong></div>
                    <div>Evap 2: <strong>{telemetry.temp_evaporator2 ?? '-'} °C</strong></div>
                    {isModelB && <div>Evap 3: <strong>{telemetry.temp_evaporator3 ?? '-'} °C</strong></div>}
                    <div>Kondensor 1: <strong>{telemetry.temp_condenser ?? '-'} °C</strong></div>
                    {isModelB && <div>Kondensor 2: <strong>{telemetry.temp_condenser2 ?? '-'} °C</strong></div>}
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94a3b8', marginBottom: '8px' }}>Kelistrikan PZEM</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '8px', marginBottom: '12px', fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '8px', background: '#1e293b' }}>
                      <span style={{ color: '#94a3b8' }}>Tegangan:</span>
                      <strong style={{ color: '#f8fafc' }}>{telemetry.voltage ?? 0} V</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '8px', background: '#1e293b' }}>
                      <span style={{ color: '#94a3b8' }}>Arus:</span>
                      <strong style={{ color: '#f8fafc' }}>{telemetry.current ?? 0} A</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '8px', background: '#1e293b' }}>
                      <span style={{ color: '#94a3b8' }}>Daya:</span>
                      <strong style={{ color: '#f8fafc' }}>{telemetry.power ?? 0} W</strong>
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94a3b8', marginBottom: '6px' }}>Tes 4 Sensor Pintu (Buka/Tutup)</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '14px', fontSize: '0.82rem' }}>
                    {[1, 2, 3, 4].map(n => {
                      const open = telemetry[`is_door${n}_open`];
                      return (
                        <div key={n} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px', borderRadius: '8px', background: '#1e293b' }}>
                          {open ? <DoorOpen size={15} color="#f59e0b" /> : <DoorClosed size={15} color="#10b981" />}
                          <span>Pintu {n}: <strong style={{ color: open ? '#fbbf24' : '#34d399' }}>{open ? 'BUKA' : 'TUTUP'}</strong></span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => setStep(1)} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: '#f8fafc', fontWeight: 700, cursor: 'pointer' }}>← Kembali</button>
                <button onClick={() => setStep(3)} style={{ flex: 2, padding: '12px', borderRadius: '10px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Lanjut ke Kalibrasi →</button>
              </div>
            </div>
          )}

          {/* STEP 3 */}
          {step === 3 && (
            <div style={cardStyle}>
              <h2 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700 }}>Kalibrasi & Verifikasi Lapangan</h2>

              {/* Offset Suhu */}
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#94a3b8', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Thermometer size={15} color="#60a5fa" /> Offset Suhu per Sensor (°C)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '14px' }}>
                {[
                  { key: 'cabinet1', label: 'Kabinet 1' },
                  { key: 'cabinet2', label: 'Kabinet 2' },
                  ...(isModelB ? [{ key: 'cabinet3', label: 'Kabinet 3' }] : []),
                  { key: 'evap1', label: 'Evaporator 1' },
                  { key: 'evap2', label: 'Evaporator 2' },
                  ...(isModelB ? [{ key: 'evap3', label: 'Evaporator 3' }] : []),
                  { key: 'cond1', label: 'Kondensor 1' },
                  ...(isModelB ? [{ key: 'cond2', label: 'Kondensor 2' }] : []),
                ].map(item => (
                  <div key={item.key}>
                    <label style={{ fontSize: '0.72rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>{item.label}</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={tempOffsets[item.key] ?? '0'}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (/^-?\d*\.?\d*$/.test(v)) {
                          setTempOffsets(prev => ({ ...prev, [item.key]: v }));
                        }
                      }}
                      style={inputStyle}
                    />
                  </div>
                ))}
              </div>

              {/* Batas Suhu Min/Max */}
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#94a3b8', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Thermometer size={15} color="#34d399" /> Batas Suhu Normal (Min / Max °C)
              </div>
              <div style={{ background: '#1e293b', padding: '12px', borderRadius: '10px', marginBottom: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[
                  { label: 'Kabinet (°C)', minKey: 'cabinetMin' as const, maxKey: 'cabinetMax' as const },
                  { label: 'Evaporator (°C)', minKey: 'evapMin' as const, maxKey: 'evapMax' as const },
                  { label: 'Kondensor (°C)', minKey: 'condMin' as const, maxKey: 'condMax' as const },
                ].map(row => (
                  <div key={row.label} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1' }}>{row.label}</span>
                    <div>
                      <label style={{ fontSize: '0.65rem', color: '#94a3b8', display: 'block' }}>Min</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={limits[row.minKey]}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (/^-?\d*\.?\d*$/.test(v)) {
                            setLimits(prev => ({ ...prev, [row.minKey]: v }));
                          }
                        }}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.65rem', color: '#94a3b8', display: 'block' }}>Max</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={limits[row.maxKey]}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (/^-?\d*\.?\d*$/.test(v)) {
                            setLimits(prev => ({ ...prev, [row.maxKey]: v }));
                          }
                        }}
                        style={inputStyle}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Kelistrikan & Aturan ±0.05 A */}
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#94a3b8', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Zap size={15} color="#fbbf24" /> Kalibrasi Listrik & Cek Ampere (Ketelitian 0.01)
              </div>
              <div style={{ background: '#1e293b', padding: '12px', borderRadius: '10px', marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '8px' }}>
                  <span>Ampere Terbaca di IoT:</span>
                  <strong>{iotAmpere.toFixed(2)} A</strong>
                </div>
                <label style={{ fontSize: '0.75rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>
                  Ampere Ukur Avometer / Tang Ampere (A) — Step 0.01
                </label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Contoh: 4.25"
                  value={avoAmpere}
                  onChange={(e) => setAvoAmpere(e.target.value)}
                  style={inputStyle}
                />
                {ampereDiff !== null && (
                  <div style={{
                    marginTop: '8px',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    background: isAmpereAnomaly ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)',
                    color: isAmpereAnomaly ? '#f87171' : '#34d399',
                    border: `1px solid ${isAmpereAnomaly ? 'rgba(239,68,68,0.4)' : 'rgba(16,185,129,0.4)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}>
                    {isAmpereAnomaly ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                    {isAmpereAnomaly
                      ? `ANOMALI TERDETEKSI! Selisih ${ampereDiff > 0 ? '+' : ''}${ampereDiff.toFixed(2)} A melebihi batas ±0.05 A.`
                      : `Normal (Selisih ${ampereDiff > 0 ? '+' : ''}${ampereDiff.toFixed(2)} A dalam batas ±0.05 A).`}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '10px' }}>
                  <div>
                    <label style={{ fontSize: '0.72rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>Offset Tegangan (V)</label>
                    <input type="number" step="0.1" value={voltageOffset} onChange={(e) => setVoltageOffset(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>Faktor Koreksi Daya</label>
                    <input type="number" step="0.01" value={powerMultiplier} onChange={(e) => setPowerMultiplier(e.target.value)} style={inputStyle} placeholder="1.0" />
                  </div>
                </div>
              </div>

              {/* Verifikasi Kompresor + Jam & Voltage */}
              <div style={{ background: '#1e293b', padding: '12px', borderRadius: '10px', marginBottom: '14px' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Activity size={15} color="#34d399" /> Deteksi Kompresor & Akurasi Jam / Voltage
                </div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                  {(['ON', 'OFF'] as const).map(st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setCompressorVerified(st)}
                      style={{
                        flex: 1,
                        padding: '8px',
                        borderRadius: '8px',
                        border: compressorVerified === st ? '1px solid #3b82f6' : '1px solid rgba(255,255,255,0.1)',
                        background: compressorVerified === st ? 'rgba(59,130,246,0.25)' : '#0f172a',
                        color: '#f8fafc',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Kompresor {st}
                    </button>
                  ))}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={clockAccurate} onChange={(e) => setClockAccurate(e.target.checked)} />
                  <span><Clock size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> Jam & Voltage ({telemetry?.voltage ?? 0} V) sudah sesuai dengan kondisi lapangan</span>
                </label>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => setStep(2)} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: '#f8fafc', fontWeight: 700, cursor: 'pointer' }}>← Kembali</button>
                <button onClick={() => setStep(4)} style={{ flex: 2, padding: '12px', borderRadius: '10px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Lanjut ke Foto Pemasangan →</button>
              </div>
            </div>
          )}

          {/* STEP 4 */}
          {step === 4 && (
            <div style={cardStyle}>
              <h2 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700 }}>Foto Hasil Pemasangan & Selesai</h2>
              <label style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '24px',
                border: '1.5px dashed rgba(96,165,250,0.4)',
                borderRadius: '12px',
                background: '#1e293b',
                cursor: 'pointer',
                marginBottom: '12px',
              }}>
                <Camera size={28} color="#60a5fa" style={{ marginBottom: '8px' }} />
                <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>Upload Foto Pemasangan (Wajib)</span>
                <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Panel PCB, Sensor Suhu, dan PZEM</span>
                <input type="file" accept="image/*" multiple onChange={handlePhotoSelect} style={{ display: 'none' }} />
              </label>

              {photoPreviews.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '12px' }}>
                  {photoPreviews.map((src, i) => (
                    <img key={i} src={src} alt={`Preview ${i + 1}`} style={{ width: '100%', height: '80px', objectFit: 'cover', borderRadius: '8px' }} />
                  ))}
                </div>
              )}

              <label style={{ fontSize: '0.78rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>Catatan Teknisi (Opsional)</label>
              <textarea
                rows={3}
                placeholder="Contoh: Semua sensor terpasang rapi, kabel PZEM aman..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                style={{ ...inputStyle, marginBottom: '14px', resize: 'vertical' }}
              />

              {submitError && <p style={{ color: '#f87171', fontSize: '0.82rem', margin: '0 0 10px' }}>{submitError}</p>}

              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => setStep(3)} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: '#f8fafc', fontWeight: 700, cursor: 'pointer' }}>← Kembali</button>
                <button
                  onClick={handleFinishInstallation}
                  disabled={submitting || photos.length === 0}
                  style={{
                    flex: 2,
                    padding: '12px',
                    borderRadius: '10px',
                    border: 'none',
                    background: photos.length === 0 ? '#334155' : '#10b981',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: photos.length === 0 || submitting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                  }}
                >
                  {submitting ? <Loader2 size={16} /> : <Upload size={16} />}
                  {submitting ? 'Menyimpan...' : 'Simpan & Selesaikan Instalasi'}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <QrScannerModal
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
      />
    </div>
  );
}
