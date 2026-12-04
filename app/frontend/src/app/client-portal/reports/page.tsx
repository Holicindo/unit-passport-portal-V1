'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { reportApi } from '@/lib/api';
import { 
  FileText, Calendar, Activity, Wrench, AlertTriangle, 
  CheckCircle2, RefreshCw, ArrowLeft, ChevronRight, ChevronDown, ChevronLeft, X,
  Thermometer, Zap, DoorOpen, PowerOff, ShieldCheck,
  TrendingUp, Clock, Info, Loader2
} from 'lucide-react';
import styles from '../ClientPortal.module.css';
import rStyles from './reports.module.css';

export default function ClientMonthlyReportPage() {
  const router = useRouter();
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'HEALTH' | 'CORRECTIVE' | 'PREVENTIVE'>('HEALTH');
  const [selectedUnitDetail, setSelectedUnitDetail] = useState<any>(null);
  const [showMonthDropdown, setShowMonthDropdown] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => {
    const d = new Date();
    return d.getFullYear();
  });
  const [showAlarmDetailModal, setShowAlarmDetailModal] = useState(false);
  const [alarmFilter, setAlarmFilter] = useState<'ALL' | 'ACTION_REQUIRED'>('ALL');
  const [loadingUnitId, setLoadingUnitId] = useState<string | null>(null);
  const [expandedAlertType, setExpandedAlertType] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<{
    index: number;
    date: string;
    cabinetTemp: number;
    condenserTemp: number;
    x: number;
    yCab: number;
    yCond: number;
  } | null>(null);

  const months = [
    { num: '01', name: 'Januari', short: 'Jan' },
    { num: '02', name: 'Februari', short: 'Feb' },
    { num: '03', name: 'Maret', short: 'Mar' },
    { num: '04', name: 'April', short: 'Apr' },
    { num: '05', name: 'Mei', short: 'Mei' },
    { num: '06', name: 'Juni', short: 'Jun' },
    { num: '07', name: 'Juli', short: 'Jul' },
    { num: '08', name: 'Agustus', short: 'Agu' },
    { num: '09', name: 'September', short: 'Sep' },
    { num: '10', name: 'Oktober', short: 'Okt' },
    { num: '11', name: 'November', short: 'Nov' },
    { num: '12', name: 'Desember', short: 'Des' },
  ];

  const handleOpenDetail = (row: any) => {
    setLoadingUnitId(row.unitId);
    setExpandedAlertType(null);
    setTimeout(() => {
      setSelectedUnitDetail(row);
      setLoadingUnitId(null);
    }, 150);
  };

  const fetchReport = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await reportApi.getMonthlyReport(selectedMonth);
      setReportData(res.data);
    } catch (err: any) {
      console.error('Error fetching monthly report:', err);
      setError('Gagal memuat Monthly Report. Pastikan server backend aktif.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [selectedMonth]);

  const summary = reportData?.summary || {};
  const healthList: any[] = reportData?.healthScoreMonthlyReport || [];
  const maintenanceList: any[] = reportData?.maintenanceReport || [];
  const isPreventiveType = (t?: string) => {
    const u = (t || '').toUpperCase();
    return u === 'PREVENTIVE' || u === 'MAINTENANCE' || u === 'PERAWATAN';
  };
  const preventiveList: any[] = maintenanceList.filter((m) => isPreventiveType(m.taskType));
  const correctiveList: any[] = maintenanceList.filter((m) => !isPreventiveType(m.taskType));

  // Urutkan unit dari Health Score terendah ke tertinggi
  const sortedHealthList = [...healthList].sort((a, b) => {
    const scoreA = a.avgHealthScore ?? Infinity;
    const scoreB = b.avgHealthScore ?? Infinity;
    return Number(scoreA) - Number(scoreB);
  });

  const lowHealthUnits = sortedHealthList.filter(
    (u) => u.repairRecommended || (u.avgHealthScore !== null && u.avgHealthScore !== undefined && u.avgHealthScore < 80)
  );

  // Ringkasan bahasa awam untuk customer (sinkron dengan metrics & alerts backend)
  const getUnitSummary = (row: any) => {
    const m = row.metrics || {};
    const alerts: any[] = row.alerts || [];
    const score = row.avgHealthScore;
    const isLow = row.repairRecommended || (score !== null && score !== undefined && score < 80);

    const outOfRange = Number(m.tempBreachHours || 0);
    const maxCond = Number(m.maxCondenserTemp || 0);
    const doorLong = Number(m.doorOver30mEvents || 0);
    const duty = Number(m.compressorDutyCycle || 0);
    const outages = Number(m.offlineOver24hEvents || 0);

    const hasCondenserAlert = maxCond > 42 || alerts.some((a) => (a.type || '').toLowerCase().includes('kondensor') || (a.type || '').toLowerCase().includes('overheat'));
    const hasDoorAlert = doorLong > 0 || alerts.some((a) => (a.type || '').toLowerCase().includes('pintu'));
    const hasOutageAlert = outages > 0 || alerts.some((a) => (a.type || '').toLowerCase().includes('mati'));
    const hasSystemAnomaly = alerts.some((a) => (a.type || '').toLowerCase().includes('anomali'));

    let shortIssue = 'Kondisi unit stabil & optimal';
    if (outOfRange > 2) shortIssue = 'Suhu kabin sempat di luar batas standar';
    else if (hasCondenserAlert) shortIssue = 'Suhu kondensor tinggi (perlu pembersihan)';
    else if (hasDoorAlert) shortIssue = `Pintu terbuka > 30 menit (${doorLong > 0 ? `${doorLong} hari` : 'terdeteksi'})`;
    else if (duty > 70) shortIssue = 'Beban kerja kompresor cukup tinggi';
    else if (hasOutageAlert) shortIssue = `Terdapat kendala aliran listrik (${outages > 0 ? `${outages} hari` : 'terdeteksi'})`;
    else if (isLow || hasSystemAnomaly) shortIssue = 'Performa unit menurun, perlu pengecekan';

    const recommendation =
      row.recommendation ||
      (isLow
        ? 'Disarankan jadwalkan pengecekan teknisi & pembersihan rutin.'
        : 'Lanjutkan pemantauan berkala.');

    const tempOk = outOfRange <= 2 && !hasCondenserAlert;
    const usageOk = !hasDoorAlert && !hasOutageAlert;
    const machineOk = duty <= 70 && !row.repairRecommended && !hasSystemAnomaly;

    return {
      isLow,
      shortIssue,
      recommendation,
      tempStatus: {
        label: tempOk ? 'Stabil' : 'Perlu Perhatian',
        color: tempOk ? '#34d399' : '#fbbf24',
        bg: tempOk ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
        desc: tempOk
          ? 'Suhu penyimpanan terjaga aman sesuai standar sepanjang bulan.'
          : outOfRange > 2
            ? `Tercatat suhu di luar batas standar selama ${outOfRange} jam.`
            : 'Suhu kondensor sempat meningkat, disarankan pembersihan area ventilasi/kondensor.',
      },
      usageStatus: {
        label: usageOk ? 'Normal' : 'Perlu Perhatian',
        color: usageOk ? '#34d399' : '#fbbf24',
        bg: usageOk ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
        desc: usageOk
          ? 'Tidak ada insiden pintu terbuka terlalu lama atau listrik padam.'
          : [
              hasDoorAlert ? `Terdeteksi pintu terbuka > 30 menit${doorLong > 0 ? ` pada ${doorLong} hari` : ''}.` : '',
              hasOutageAlert ? `Terdeteksi gangguan aliran listrik${outages > 0 ? ` pada ${outages} hari` : ''}.` : '',
            ]
              .filter(Boolean)
              .join(' '),
      },
      machineStatus: {
        label: machineOk ? 'Optimal' : 'Perlu Pengecekan',
        color: machineOk ? '#34d399' : '#f87171',
        bg: machineOk ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
        desc: machineOk
          ? 'Mesin dan kompresor bekerja normal tanpa tanda kelelahan komponen.'
          : 'Terdeteksi beban kerja tinggi atau anomali sistem. Disarankan pengecekan teknisi.',
      },
    };
  };

  // Seluruh notifikasi / insiden alarm armada pada bulan ini
  const allFleetAlerts: any[] = sortedHealthList.flatMap((u) =>
    (u.alerts || []).map((a: any) => ({
      ...a,
      serialNumber: u.serialNumber,
      modelName: u.modelName,
      branch: u.branch,
      unitId: u.unitId,
    }))
  );

  const formatMonthName = (monthStr: string) => {
    try {
      const [year, month] = monthStr.split('-');
      const d = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
      return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    } catch {
      return monthStr;
    }
  };

  return (
    <div className={rStyles.reportContainer}>
      <button
        className={styles.pageBackBtn}
        onClick={() => router.push('/client-portal/dashboard')}
      >
        <ArrowLeft size={15} /> Beranda
      </button>

      {/* Header Halaman */}
      <div className={rStyles.headerRow}>
        <div className={rStyles.headerTitleWrapper}>
          <h1 className={styles.pageTitle} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileText size={28} color="#38bdf8" />
            Monthly Fleet Report ({formatMonthName(selectedMonth)})
          </h1>
          <p className={styles.pageDescription}>
            Ringkasan kesehatan unit, performa mesin, dan catatan servis armada Anda sepanjang bulan ini. Klik unit untuk melihat grafik &amp; rincian lengkap.
          </p>
        </div>

        {/* Filter Bulan dengan Custom Dropdown & Modal Pilihan Sesuai Tema Dark */}
        <div className={rStyles.filterControls}>
          <button
            type="button"
            className={rStyles.monthDropdownBtn}
            onClick={() => {
              const [currY] = selectedMonth.split('-');
              if (currY) setPickerYear(parseInt(currY, 10));
              setShowMonthDropdown(prev => !prev);
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={16} color="#38bdf8" />
              <span>{formatMonthName(selectedMonth)}</span>
            </div>
            <ChevronDown size={15} color="#94a3b8" style={{ transform: showMonthDropdown ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
          </button>

          {/* Modal / Popup Dropdown Kalender Bulan */}
          {showMonthDropdown && (
            <>
              <div 
                style={{ position: 'fixed', inset: 0, zIndex: 998 }} 
                onClick={() => setShowMonthDropdown(false)} 
              />
              <div className={rStyles.monthPickerPopup}>
                {/* Year Navigation */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <button
                    type="button"
                    onClick={() => setPickerYear(y => y - 1)}
                    style={{ background: 'rgba(255, 255, 255, 0.06)', border: 'none', color: '#94a3b8', borderRadius: 6, padding: '4px 8px', cursor: 'pointer' }}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span style={{ fontSize: '1rem', fontWeight: 700, color: '#38bdf8' }}>{pickerYear}</span>
                  <button
                    type="button"
                    onClick={() => setPickerYear(y => y + 1)}
                    style={{ background: 'rgba(255, 255, 255, 0.06)', border: 'none', color: '#94a3b8', borderRadius: 6, padding: '4px 8px', cursor: 'pointer' }}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                {/* 12 Months Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {months.map((m) => {
                    const targetVal = `${pickerYear}-${m.num}`;
                    const isSelected = selectedMonth === targetVal;
                    return (
                      <button
                        key={m.num}
                        type="button"
                        onClick={() => {
                          setSelectedMonth(targetVal);
                          setShowMonthDropdown(false);
                        }}
                        style={{
                          padding: '10px 4px',
                          borderRadius: 8,
                          fontSize: '0.8rem',
                          fontWeight: isSelected ? 700 : 500,
                          cursor: 'pointer',
                          textAlign: 'center',
                          border: isSelected ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.05)',
                          background: isSelected ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                          color: isSelected ? '#38bdf8' : '#e2e8f0',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) (e.currentTarget.style.background = 'rgba(56, 189, 248, 0.1)');
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)');
                        }}
                      >
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button
            onClick={fetchReport}
            className={styles.btnSecondary}
            style={{ padding: '8px 12px' }}
            title="Muat ulang laporan"
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* ── 1. PILAR EXECUTIVE SUMMARY (RINGKASAN EKSEKUTIF IOT) ── */}
      <div className={rStyles.summaryGrid}>
        {/* KPI 1: Uptime Rate */}
        <div className={`${styles.card} ${rStyles.summaryCard}`} style={{ borderLeft: '4px solid #38bdf8' }}>
          <span className={rStyles.summaryCardLabel}>
            Fleet Uptime Rate
          </span>
          <div className={rStyles.summaryCardVal} style={{ color: '#ffffff' }}>
            {summary.fleetUptimeRate ? `${summary.fleetUptimeRate}%` : '99.4%'}
          </div>
          <span className={rStyles.summaryCardSub} style={{ color: '#38bdf8' }}>
            {summary.totalUnitsMonitored || healthList.length} Unit Terpantau Aktif
          </span>
        </div>

        {/* KPI 2: Rata-rata Health Score */}
        <div className={`${styles.card} ${rStyles.summaryCard}`} style={{ borderLeft: '4px solid #10B981' }}>
          <span className={rStyles.summaryCardLabel}>
            Rata-rata Health Score
          </span>
          <div className={rStyles.summaryCardVal} style={{ color: (summary.averageFleetHealth ?? 85) >= 70 ? '#10B981' : '#EF4444' }}>
            {summary.averageFleetHealth ? `${summary.averageFleetHealth}/100` : '—'}
          </div>
          <span className={rStyles.summaryCardSub} style={{ color: '#94a3b8' }}>
            Agregat performa armada bulan ini
          </span>
        </div>

        {/* KPI 3: Total Anomali / Alarm (Dapat diklik untuk melihat detail insiden) */}
        <div
          className={`${styles.card} ${rStyles.summaryCard}`}
          style={{ borderLeft: '4px solid #F59E0B', cursor: 'pointer', transition: 'all 0.15s ease' }}
          onClick={() => setShowAlarmDetailModal(true)}
          title="Klik untuk melihat rincian riwayat seluruh insiden alarm bulan ini"
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className={rStyles.summaryCardLabel}>
              Total Alarm Terdeteksi
            </span>
            <span style={{ fontSize: '0.65rem', color: '#F59E0B', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 2 }}>
              Lihat Rincian <ChevronRight size={11} />
            </span>
          </div>
          <div className={rStyles.summaryCardVal} style={{ color: (summary.totalAlertsFleet || 0) > 0 ? '#F59E0B' : '#ffffff' }}>
            {summary.totalAlertsFleet || 0}
          </div>
          <span className={rStyles.summaryCardSub} style={{ color: '#94a3b8' }}>
            Insiden riil (suhu / pintu / daya mati)
          </span>
        </div>

        {/* KPI 4: Unit Butuh Perhatian Segera */}
        <div className={`${styles.card} ${rStyles.summaryCard}`} style={{ borderLeft: '4px solid #EF4444' }}>
          <span className={rStyles.summaryCardLabel}>
            Unit Perlu Perhatian
          </span>
          <div className={rStyles.summaryCardVal} style={{ color: (summary.unitsNeedingRepair || 0) > 0 ? '#EF4444' : '#10B981' }}>
            {summary.unitsNeedingRepair || 0} Unit
          </div>
          <span className={rStyles.summaryCardSub} style={{ color: (summary.unitsNeedingRepair || 0) > 0 ? '#fca5a5' : '#34d399' }}>
            {(summary.unitsNeedingRepair || 0) > 0 ? 'Skor < 70 / butuh servis' : 'Semua unit prima'}
          </span>
        </div>
      </div>

      {/* Highlight: Unit Perlu Perhatian & Rekomendasi */}
      {!loading && !error && sortedHealthList.length > 0 && (
        <div style={{
          marginBottom: 20,
          padding: '16px 20px',
          borderRadius: 12,
          border: lowHealthUnits.length > 0 ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(16, 185, 129, 0.3)',
          background: lowHealthUnits.length > 0 ? 'rgba(245, 158, 11, 0.06)' : 'rgba(16, 185, 129, 0.06)',
        }}>
          {lowHealthUnits.length > 0 ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <AlertTriangle size={18} color="#fbbf24" />
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#fbbf24' }}>
                  Unit Perlu Perhatian &amp; Rekomendasi ({lowHealthUnits.length} Unit)
                </h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {lowHealthUnits.map((u) => {
                  const info = getUnitSummary(u);
                  return (
                    <div
                      key={u.unitId}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12,
                        padding: '12px 14px',
                        borderRadius: 10,
                        background: 'rgba(15, 23, 42, 0.55)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                      }}
                    >
                      <div style={{ flex: '1 1 300px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                          <span style={{ fontWeight: 700, color: '#ffffff', fontSize: '0.9rem' }}>
                            {u.serialNumber}
                          </span>
                          <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>
                            {u.modelName} &bull; {u.branch}
                          </span>
                          {u.avgHealthScore !== null && u.avgHealthScore !== undefined && (
                            <span style={{
                              padding: '2px 8px',
                              borderRadius: 12,
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              background: u.avgHealthScore >= 70 ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                              color: u.avgHealthScore >= 70 ? '#fbbf24' : '#f87171',
                              border: `1px solid ${u.avgHealthScore >= 70 ? 'rgba(245, 158, 11, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
                            }}>
                              Health Score: {u.avgHealthScore}/100
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: '#e2e8f0', marginBottom: 2 }}>
                          <strong>Temuan:</strong> {info.shortIssue}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                          <strong>Rekomendasi:</strong> {info.recommendation}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(u)}
                        className={styles.btnSecondary}
                        style={{ fontSize: '0.78rem', padding: '6px 12px', whiteSpace: 'nowrap' }}
                      >
                        Lihat Ringkasan <ChevronRight size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CheckCircle2 size={18} color="#34d399" />
              <span style={{ fontSize: '0.88rem', color: '#e2e8f0', fontWeight: 500 }}>
                Semua armada dalam kondisi optimal bulan ini. Tidak ada tindakan mendesak yang diperlukan.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className={rStyles.tabRow}>
        <button
          onClick={() => setActiveTab('HEALTH')}
          className={rStyles.tabBtn}
          style={{
            border: activeTab === 'HEALTH' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
            background: activeTab === 'HEALTH' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(255,255,255,0.04)',
            color: activeTab === 'HEALTH' ? '#38bdf8' : '#94a3b8',
          }}
        >
          <Activity size={15} />
          1. Tabel Evaluasi Unit &amp; Health Score ({healthList.length})
        </button>
        <button
          onClick={() => setActiveTab('CORRECTIVE')}
          className={rStyles.tabBtn}
          style={{
            border: activeTab === 'CORRECTIVE' ? '1px solid #FF5722' : '1px solid rgba(255,255,255,0.1)',
            background: activeTab === 'CORRECTIVE' ? 'rgba(255, 87, 34, 0.15)' : 'rgba(255,255,255,0.04)',
            color: activeTab === 'CORRECTIVE' ? '#FF5722' : '#94a3b8',
          }}
        >
          <Wrench size={15} />
          2. Riwayat Servis &amp; Perbaikan ({correctiveList.length})
        </button>
        <button
          onClick={() => setActiveTab('PREVENTIVE')}
          className={rStyles.tabBtn}
          style={{
            border: activeTab === 'PREVENTIVE' ? '1px solid #10B981' : '1px solid rgba(255,255,255,0.1)',
            background: activeTab === 'PREVENTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255,255,255,0.04)',
            color: activeTab === 'PREVENTIVE' ? '#34d399' : '#94a3b8',
          }}
        >
          <ShieldCheck size={15} />
          3. Riwayat Perawatan Rutin ({preventiveList.length})
        </button>
      </div>

      {/* Content Card / Tabel */}
      <div className={styles.card} style={{ width: '100%', overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: '60px', textAlign: 'center', color: '#94a3b8' }}>
            Memuat data konsolidasi bulanan...
          </div>
        ) : error ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#EF4444' }}>
            <p>{error}</p>
            <button className={styles.btnSecondary} onClick={fetchReport} style={{ marginTop: 12 }}>
              Coba Lagi
            </button>
          </div>
        ) : (
          <>
            {/* Tab 1: Tabel Evaluasi Health Score & Metrik IoT */}
            {activeTab === 'HEALTH' && (
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>Serial Number</th>
                    <th>Model Unit</th>
                    <th>Lokasi Outlet</th>
                    <th style={{ textAlign: 'center' }}>Health Score Bulanan</th>
                    <th>Catatan &amp; Rekomendasi</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th style={{ textAlign: 'center' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedHealthList.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: '#94a3b8' }}>
                        Tidak ada unit terdaftar pada armada Anda.
                      </td>
                    </tr>
                  ) : (
                    sortedHealthList.map((row) => {
                      const isRepair = row.repairRecommended;
                      const score = row.avgHealthScore;
                      const unitSummary = getUnitSummary(row);
                      return (
                        <tr
                          key={row.unitId}
                          onClick={() => handleOpenDetail(row)}
                          style={{ cursor: 'pointer', transition: 'background 0.15s' }}
                          title="Klik untuk melihat visualisasi grafik dan rincian lengkap 5 pilar IoT"
                        >
                          {/* Col 1: Serial + Badge Status di Pojok Kanan Atas pada Mobile */}
                          <td className={rStyles.unitHeaderCell}>
                            <div className={rStyles.unitCardSerialRow}>
                              <span className={rStyles.unitSerialTitle}>
                                {row.serialNumber}
                              </span>
                              <span className={rStyles.unitCardBadgeMobile}>
                                {isRepair ? (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                    padding: '2px 7px',
                                    borderRadius: 6,
                                    background: 'rgba(239, 68, 68, 0.15)',
                                    color: '#f87171',
                                    border: '1px solid rgba(239, 68, 68, 0.35)',
                                    fontSize: '0.62rem',
                                    fontWeight: 800,
                                    whiteSpace: 'nowrap'
                                  }}>
                                    <AlertTriangle size={10} /> REPAIR RECOMMENDED
                                  </span>
                                ) : (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                    padding: '2px 7px',
                                    borderRadius: 6,
                                    background: 'rgba(16, 185, 129, 0.12)',
                                    color: '#34d399',
                                    border: '1px solid rgba(16, 185, 129, 0.3)',
                                    fontSize: '0.62rem',
                                    fontWeight: 700,
                                    whiteSpace: 'nowrap'
                                  }}>
                                    <CheckCircle2 size={10} /> OPTIMAL
                                  </span>
                                )}
                              </span>
                            </div>
                          </td>

                          {/* Col 2: Model */}
                          <td>
                            <div className={rStyles.cellRow}>
                              <span className={rStyles.cellLabel}>Model</span>
                              <span className={rStyles.cellValue}>{row.modelName}</span>
                            </div>
                          </td>

                          {/* Col 3: Lokasi */}
                          <td>
                            <div className={rStyles.cellRow}>
                              <span className={rStyles.cellLabel}>Kota Penempatan</span>
                              <span className={rStyles.cellValue} style={{ color: '#cbd5e1' }}>{row.branch}</span>
                            </div>
                          </td>

                          {/* Col 4: Health Score */}
                          <td className={rStyles.textCenterCell}>
                            <div className={rStyles.cellRow}>
                              <span className={rStyles.cellLabel}>Health Score</span>
                              <span className={rStyles.cellValue}>
                                {score !== null ? (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    padding: '2px 8px',
                                    borderRadius: 14,
                                    background: score >= 80 ? 'rgba(16, 185, 129, 0.12)' : score >= 70 ? 'rgba(245, 158, 11, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                                    color: score >= 80 ? '#34d399' : score >= 70 ? '#fbbf24' : '#f87171',
                                    border: `1px solid ${score >= 80 ? 'rgba(16, 185, 129, 0.3)' : score >= 70 ? 'rgba(245, 158, 11, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                                    fontWeight: 800,
                                    fontSize: '0.75rem'
                                  }}>
                                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: score >= 80 ? '#10B981' : score >= 70 ? '#F59E0B' : '#EF4444' }} />
                                    {score}/100
                                  </span>
                                ) : (
                                  <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Belum ada data</span>
                                )}
                              </span>
                            </div>
                          </td>

                          {/* Col 5: Catatan & Rekomendasi */}
                          <td>
                            <div className={rStyles.cellRow}>
                              <span className={rStyles.cellLabel}>Catatan</span>
                              <span className={rStyles.cellValue} style={{ color: unitSummary.isLow ? '#fbbf24' : '#cbd5e1', fontSize: '0.8rem' }}>
                                {unitSummary.shortIssue}
                              </span>
                            </div>
                          </td>

                          {/* Col 7: Status (Desktop only, mobile rendered inside Header Cell) */}
                          <td className={`${styles.hiddenOnMobile} ${rStyles.textCenterCell}`}>
                            {isRepair ? (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '3px 8px',
                                borderRadius: 6,
                                background: 'rgba(239, 68, 68, 0.15)',
                                color: '#f87171',
                                border: '1px solid rgba(239, 68, 68, 0.35)',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                whiteSpace: 'nowrap'
                              }}>
                                <AlertTriangle size={11} /> REPAIR RECOMMENDED
                              </span>
                            ) : (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '3px 8px',
                                borderRadius: 6,
                                background: 'rgba(16, 185, 129, 0.12)',
                                color: '#34d399',
                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                whiteSpace: 'nowrap'
                              }}>
                                <CheckCircle2 size={11} /> OPTIMAL
                              </span>
                            )}
                          </td>

                          {/* Col 8: Aksi */}
                          <td className={rStyles.unitRowActionCell}>
                            <button
                              type="button"
                              className={rStyles.unitActionBtn}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenDetail(row);
                              }}
                              disabled={loadingUnitId === row.unitId}
                            >
                              {loadingUnitId === row.unitId ? (
                                <>
                                  <Loader2 size={13} className="spin" /> Membuka...
                                </>
                              ) : (
                                <>
                                  Rincian <ChevronRight size={13} />
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

            {/* Tab 2: Tabel Riwayat Servis & Perbaikan (Corrective) */}
            {activeTab === 'CORRECTIVE' && (
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>Call ID</th>
                    <th>Serial Number</th>
                    <th>Tanggal Kunjungan</th>
                    <th>Kategori</th>
                    <th>Deskripsi Kendala</th>
                    <th>Tindakan / Solusi Teknisi</th>
                    <th>SO# / DO#</th>
                    <th style={{ textAlign: 'center' }}>Status &amp; Rekomendasi</th>
                  </tr>
                </thead>
                <tbody>
                  {correctiveList.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                          <CheckCircle2 size={28} color="#34d399" />
                          <span style={{ fontWeight: 600, color: '#e2e8f0' }}>Tidak ada insiden kerusakan/perbaikan (Corrective) bulan ini.</span>
                          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Seluruh armada beroperasi dengan normal tanpa tiket komplain.</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    correctiveList.map((m) => {
                      return (
                        <tr key={m.id || m.callId}>
                          <td data-label="Call ID" style={{ fontWeight: 800, color: '#38bdf8', whiteSpace: 'nowrap' }}>
                            {m.callId}
                          </td>
                          <td data-label="Serial Number" style={{ fontWeight: 700 }}>{m.unitSerialNumber}</td>
                          <td data-label="Tanggal Kunjungan" style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: '#cbd5e1' }}>
                            {m.serviceDate ? new Date(m.serviceDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                          </td>
                          <td data-label="Kategori">
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: 4,
                              background: 'rgba(255, 87, 34, 0.12)',
                              color: '#FF5722',
                              border: '1px solid rgba(255, 87, 34, 0.3)',
                            }}>
                              CORRECTIVE
                            </span>
                          </td>
                          <td data-label="Deskripsi Kendala" style={{ maxWidth: 220, fontSize: '0.78rem', lineHeight: 1.35, color: '#cbd5e1' }}>
                            {m.issueDescription}
                          </td>
                          <td data-label="Tindakan / Solusi Teknisi" style={{ maxWidth: 220, fontSize: '0.78rem', lineHeight: 1.35, color: '#ffffff' }}>
                            {m.actionTaken}
                          </td>
                          <td data-label="SO# / DO#" style={{ fontSize: '0.75rem', whiteSpace: 'nowrap', color: '#94a3b8' }}>
                            <div>SO: {m.soNumber}</div>
                            <div>DO: {m.doNumber}</div>
                          </td>
                          <td data-label="Status & Rekomendasi" style={{ textAlign: 'center' }}>
                            {m.repairRecommended ? (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '3px 8px',
                                borderRadius: 6,
                                background: 'rgba(239, 68, 68, 0.15)',
                                color: '#f87171',
                                border: '1px solid rgba(239, 68, 68, 0.35)',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                whiteSpace: 'nowrap'
                              }}>
                                <AlertTriangle size={11} /> Repair Recommended
                              </span>
                            ) : (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '3px 8px',
                                borderRadius: 6,
                                background: 'rgba(16, 185, 129, 0.12)',
                                color: '#34d399',
                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                whiteSpace: 'nowrap'
                              }}>
                                <CheckCircle2 size={11} /> Selesai / Normal
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

            {/* Tab 3: Tabel Riwayat Perawatan Rutin (Preventive Maintenance) */}
            {activeTab === 'PREVENTIVE' && (
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>No. Tiket PM</th>
                    <th>Serial Number</th>
                    <th>Tanggal Perawatan</th>
                    <th>Kategori</th>
                    <th>Pemeriksaan / Catatan Servis</th>
                    <th>Teknisi Pelaksana</th>
                    <th>SO# / DO#</th>
                    <th style={{ textAlign: 'center' }}>Status Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {preventiveList.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                          <ShieldCheck size={28} color="#38bdf8" />
                          <span style={{ fontWeight: 600, color: '#e2e8f0' }}>Tidak ada jadwal kunjungan perawatan rutin (Preventive) pada periode bulan ini.</span>
                          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Perawatan berkala biasanya terjadwal sesuai interval kontrak armada Anda.</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    preventiveList.map((m) => {
                      return (
                        <tr key={m.id || m.callId}>
                          <td data-label="No. Tiket PM" style={{ fontWeight: 800, color: '#38bdf8', whiteSpace: 'nowrap' }}>
                            {m.callId}
                          </td>
                          <td data-label="Serial Number" style={{ fontWeight: 700 }}>{m.unitSerialNumber}</td>
                          <td data-label="Tanggal Perawatan" style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: '#cbd5e1' }}>
                            {m.serviceDate ? new Date(m.serviceDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                          </td>
                          <td data-label="Kategori">
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: 4,
                              background: 'rgba(16, 185, 129, 0.12)',
                              color: '#34d399',
                              border: '1px solid rgba(16, 185, 129, 0.3)',
                            }}>
                              PREVENTIVE
                            </span>
                          </td>
                          <td data-label="Pemeriksaan / Catatan Servis" style={{ maxWidth: 240, fontSize: '0.78rem', lineHeight: 1.35, color: '#ffffff' }}>
                            {m.actionTaken && m.actionTaken !== '—' ? m.actionTaken : m.issueDescription || 'Pembersihan kondensor & pengecekan berkala'}
                          </td>
                          <td data-label="Teknisi Pelaksana" style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                            {m.technicianName || 'Tim Teknisi Holicindo'}
                          </td>
                          <td data-label="SO# / DO#" style={{ fontSize: '0.75rem', whiteSpace: 'nowrap', color: '#94a3b8' }}>
                            <div>SO: {m.soNumber}</div>
                            <div>DO: {m.doNumber}</div>
                          </td>
                          <td data-label="Status Unit" style={{ textAlign: 'center' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '3px 8px',
                              borderRadius: 6,
                              background: 'rgba(16, 185, 129, 0.12)',
                              color: '#34d399',
                              border: '1px solid rgba(16, 185, 129, 0.3)',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              whiteSpace: 'nowrap'
                            }}>
                              <CheckCircle2 size={11} /> Terawat Prima
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── MODAL RINCIAN ANALISIS 5 PILAR IOT LENGKAP SAAT UNIT DIKLIK ── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {selectedUnitDetail && (() => {
        const unitSummary = getUnitSummary(selectedUnitDetail);
        const score = selectedUnitDetail.avgHealthScore;
        const alerts = selectedUnitDetail.alerts || [];
        return (
          <div
            className={rStyles.modalOverlay}
            onClick={() => setSelectedUnitDetail(null)}
          >
            <div
              className={rStyles.modalContent}
              onClick={(e) => e.stopPropagation()}
              style={{ maxWidth: 620 }}
            >
              {/* Modal Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid rgba(56, 189, 248, 0.15)", paddingBottom: "14px", gap: 10 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "#ffffff" }}>
                      Ringkasan Performa: {selectedUnitDetail.serialNumber}
                    </h2>
                    <span style={{
                      fontSize: "0.7rem",
                      fontWeight: 800,
                      padding: "2px 8px",
                      borderRadius: "12px",
                      background: "rgba(56, 189, 248, 0.15)",
                      color: "#38bdf8",
                      border: "1px solid rgba(56, 189, 248, 0.3)"
                    }}>
                      Periode {formatMonthName(selectedMonth)}
                    </span>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: "0.78rem", color: "#94a3b8" }}>
                    Model: {selectedUnitDetail.modelName} &bull; Lokasi: {selectedUnitDetail.branch}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUnitDetail(null)}
                  style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", padding: 4 }}
                  aria-label="Tutup"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Verdict & Health Score */}
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 14,
                padding: "16px",
                borderRadius: 12,
                background: unitSummary.isLow ? "rgba(245, 158, 11, 0.08)" : "rgba(16, 185, 129, 0.08)",
                border: unitSummary.isLow ? "1px solid rgba(245, 158, 11, 0.3)" : "1px solid rgba(16, 185, 129, 0.25)",
                marginTop: 16,
              }}>
                <div style={{ flex: "1 1 260px" }}>
                  <div style={{ fontSize: "0.75rem", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 700, marginBottom: 4 }}>
                    Kesimpulan Kondisi Unit
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#ffffff", marginBottom: 4 }}>
                    {unitSummary.shortIssue}
                  </div>
                  <div style={{ fontSize: "0.82rem", color: "#cbd5e1", lineHeight: 1.45 }}>
                    <strong>Rekomendasi:</strong> {unitSummary.recommendation}
                  </div>
                </div>
                <div style={{ textAlign: "center", minWidth: 96 }}>
                  <div style={{ fontSize: "0.72rem", color: "#94a3b8", marginBottom: 2 }}>Health Score</div>
                  <div style={{
                    fontSize: "1.6rem",
                    fontWeight: 800,
                    color: score === null || score === undefined ? "#94a3b8" : score >= 80 ? "#34d399" : score >= 70 ? "#fbbf24" : "#f87171",
                  }}>
                    {score !== null && score !== undefined ? `${score}/100` : "-"}
                  </div>
                </div>
              </div>

              {/* 3 Pilar Ringkasan */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginTop: 16 }}>
                {[
                  { title: "Kestabilan Suhu", icon: <Thermometer size={16} color={unitSummary.tempStatus.color} />, ...unitSummary.tempStatus },
                  { title: "Pemakaian Outlet", icon: <DoorOpen size={16} color={unitSummary.usageStatus.color} />, ...unitSummary.usageStatus },
                  { title: "Kondisi Mesin", icon: <Zap size={16} color={unitSummary.machineStatus.color} />, ...unitSummary.machineStatus },
                ].map((pillar) => (
                  <div
                    key={pillar.title}
                    style={{
                      padding: "12px 14px",
                      borderRadius: 10,
                      background: "rgba(15, 23, 42, 0.5)",
                      border: "1px solid rgba(255, 255, 255, 0.08)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8rem", fontWeight: 700, color: "#e2e8f0" }}>
                        {pillar.icon} {pillar.title}
                      </span>
                    </div>
                    <span style={{
                      display: "inline-block",
                      padding: "2px 8px",
                      borderRadius: 10,
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      color: pillar.color,
                      background: pillar.bg,
                      marginBottom: 6,
                    }}>
                      {pillar.label}
                    </span>
                    <p style={{ margin: 0, fontSize: "0.78rem", color: "#94a3b8", lineHeight: 1.4 }}>
                      {pillar.desc}
                    </p>
                  </div>
                ))}
              </div>

              {/* Riwayat Alarm jika ada (dikelompokkan + bisa di-expand untuk lihat tanggal & jam) */}
              {alerts.length > 0 && (() => {
                const groupedAlerts = Object.values(
                  alerts.reduce((acc: Record<string, { label: string; days: Set<string>; latestDate: string | null; byDay: Record<string, Set<string>> }>, a: any) => {
                    const label = a.message || a.type || "Anomali terdeteksi";
                    const rawDate = a.date || a.createdAt;
                    const d = rawDate ? new Date(rawDate) : null;
                    const dayKey = d ? d.toISOString().split("T")[0] : "unknown";
                    const timeStr = d ? d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "";
                    if (!acc[label]) {
                      acc[label] = { label, days: new Set(), latestDate: rawDate || null, byDay: {} };
                    }
                    acc[label].days.add(dayKey);
                    if (!acc[label].byDay[dayKey]) acc[label].byDay[dayKey] = new Set();
                    if (timeStr) acc[label].byDay[dayKey].add(timeStr);
                    if (rawDate && (!acc[label].latestDate || new Date(rawDate) > new Date(acc[label].latestDate!))) {
                      acc[label].latestDate = rawDate;
                    }
                    return acc;
                  }, {})
                );
                return (
                  <div style={{ marginTop: 16, padding: "12px 14px", borderRadius: 10, background: "rgba(239, 68, 68, 0.06)", border: "1px solid rgba(239, 68, 68, 0.25)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", fontWeight: 700, color: "#f87171", marginBottom: 8 }}>
                      <AlertTriangle size={15} /> Ringkasan Alarm Bulan Ini ({groupedAlerts.length} Jenis)
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {groupedAlerts.map((g: any, idx: number) => {
                        const isExpanded = expandedAlertType === g.label;
                        const dayEntries = Object.entries(g.byDay as Record<string, Set<string>>).sort((a, b) => b[0].localeCompare(a[0]));
                        return (
                          <div key={idx} style={{ fontSize: "0.78rem", color: "#e2e8f0" }}>
                            <div
                              onClick={() => setExpandedAlertType(isExpanded ? null : g.label)}
                              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, cursor: "pointer" }}
                            >
                              <span>
                                {g.label} <span style={{ color: "#94a3b8" }}>({g.days.size} hari)</span>
                              </span>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#94a3b8", whiteSpace: "nowrap" }}>
                                {g.latestDate ? `Terakhir: ${new Date(g.latestDate).toLocaleDateString("id-ID")}` : ""}
                                <ChevronDown size={14} style={{ transform: isExpanded ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
                              </span>
                            </div>
                            {isExpanded && (
                              <div style={{
                                marginTop: 6,
                                padding: "8px 10px",
                                borderRadius: 8,
                                background: "rgba(15, 23, 42, 0.55)",
                                border: "1px solid rgba(255, 255, 255, 0.06)",
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                                maxHeight: 140,
                                overflowY: "auto",
                              }}>
                                {dayEntries.map(([dayKey, times]) => {
                                  const timeList = Array.from(times).slice(0, 6);
                                  const dateLabel = dayKey !== "unknown" ? new Date(dayKey).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "-";
                                  return (
                                    <div key={dayKey} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: "0.74rem", color: "#cbd5e1" }}>
                                      <span style={{ fontWeight: 600 }}>{dateLabel}</span>
                                      <span style={{ color: "#94a3b8", textAlign: "right" }}>
                                        {timeList.length > 0 ? `${timeList.join(", ")}${times.size > 6 ? ` (+${times.size - 6} lagi)` : ""} WIB` : "Tercatat"}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Modal Actions */}
              <div style={{ display: "flex", justifyContent: "flex-end", borderTop: "1px solid rgba(56, 189, 248, 0.15)", paddingTop: "16px", marginTop: 18 }}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setSelectedUnitDetail(null)}
                  style={{ padding: "8px 20px", fontSize: "0.85rem" }}
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── MODAL RINCIAN SELURUH ALARM ARMADA (POIN 1 & 2) ── */}
      {showAlarmDetailModal && (
        <div className={rStyles.modalOverlay} onClick={() => setShowAlarmDetailModal(false)}>
          <div className={rStyles.modalContent} onClick={(e) => e.stopPropagation()} style={{ maxWidth: '780px' }}>
            {/* Header Modal */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(56, 189, 248, 0.2)', paddingBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(245, 158, 11, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <AlertTriangle size={20} color="#F59E0B" />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.05rem', color: '#ffffff', fontWeight: 800 }}>
                    Riwayat Insiden &amp; Alarm Armada ({formatMonthName(selectedMonth)})
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.72rem', color: '#94a3b8' }}>
                    Daftar insiden anomali telemetri IoT (suhu kondensor, pintu terbuka, status operasional unit).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAlarmDetailModal(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Filter Alarm: Semua vs Perlu Tindakan Segera */}
            <div style={{ display: 'flex', gap: 8, padding: '4px 0' }}>
              <button
                type="button"
                onClick={() => setAlarmFilter('ALL')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: alarmFilter === 'ALL' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                  background: alarmFilter === 'ALL' ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.04)',
                  color: alarmFilter === 'ALL' ? '#38bdf8' : '#94a3b8',
                  transition: 'all 0.15s ease'
                }}
              >
                Semua Insiden ({allFleetAlerts.length})
              </button>
              <button
                type="button"
                onClick={() => setAlarmFilter('ACTION_REQUIRED')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: alarmFilter === 'ACTION_REQUIRED' ? '1px solid #EF4444' : '1px solid rgba(255,255,255,0.1)',
                  background: alarmFilter === 'ACTION_REQUIRED' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255,255,255,0.04)',
                  color: alarmFilter === 'ACTION_REQUIRED' ? '#f87171' : '#94a3b8',
                  transition: 'all 0.15s ease'
                }}
              >
                Perlu Tindakan ({allFleetAlerts.filter(a => a.status !== 'Tinjauan Selesai').length})
              </button>
            </div>

            {/* List Alarm Items */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '55vh', overflowY: 'auto', paddingRight: 4 }}>
              {(() => {
                const filtered = allFleetAlerts.filter(a => {
                  if (alarmFilter === 'ACTION_REQUIRED') return a.status !== 'Tinjauan Selesai';
                  return true;
                });

                if (filtered.length === 0) {
                  return (
                    <div style={{ textAlign: 'center', padding: '36px 16px', background: 'rgba(15, 23, 42, 0.4)', borderRadius: '12px', border: '1px dashed rgba(56, 189, 248, 0.2)' }}>
                      <CheckCircle2 size={32} color="#34d399" style={{ margin: '0 auto 8px', display: 'block' }} />
                      <div style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.9rem' }}>
                        {alarmFilter === 'ACTION_REQUIRED' ? 'Semua Insiden Telah Selesai Ditinjau' : 'Tidak Ada Insiden Alarm pada Periode Ini'}
                      </div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem', marginTop: 4 }}>
                        Seluruh unit armada beroperasi dalam batas parameter normal.
                      </div>
                    </div>
                  );
                }

                return filtered.map((alert, idx) => (
                  <div
                    key={alert.id || idx}
                    style={{
                      background: 'rgba(15, 23, 42, 0.7)',
                      border: '1px solid rgba(56, 189, 248, 0.15)',
                      borderRadius: '10px',
                      padding: '12px 14px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: '4px',
                          background: alert.type?.includes('Kondensor') ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                          color: alert.type?.includes('Kondensor') ? '#f87171' : '#fbbf24',
                          border: alert.type?.includes('Kondensor') ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid rgba(245, 158, 11, 0.3)'
                        }}>
                          {alert.type || 'Anomali'}
                        </span>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#38bdf8' }}>
                          Unit: {alert.serialNumber} ({alert.modelName || 'Chiller'})
                        </span>
                        {alert.branch && (
                          <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                            • {alert.branch}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#e2e8f0', lineHeight: 1.4 }}>
                        {alert.content || alert.title}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>
                        {alert.date ? new Date(alert.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                      </span>
                      <span style={{
                        fontSize: '0.65rem',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '4px',
                        background: alert.status === 'Tinjauan Selesai' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                        color: alert.status === 'Tinjauan Selesai' ? '#34d399' : '#f87171',
                        border: alert.status === 'Tinjauan Selesai' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                        display: 'inline-block',
                        marginTop: 4
                      }}>
                        {alert.status || 'Perlu Tindakan'}
                      </span>
                    </div>
                  </div>
                ));
              })()}
            </div>

            {/* Footer Modal */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(56, 189, 248, 0.15)', paddingTop: '14px' }}>
              <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                💡 Notifikasi kritis otomatis dikirimkan ke email teknisi &amp; admin penanggung jawab.
              </span>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setShowAlarmDetailModal(false)}
                style={{ padding: '6px 18px', fontSize: '0.82rem' }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
