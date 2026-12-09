import React, { useState, useMemo, useEffect } from 'react';
import { Medicine, StockStore, PosTransaction, Prescription, LiveOpnameRecord } from '../types';
import {
  ClipboardCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShoppingCart,
  Clock,
  Lock,
  Unlock,
  Layers,
  ArrowRight,
  Download,
  History,
  UserCheck,
  Sparkles
} from 'lucide-react';

interface LiveStockOpnameViewProps {
  medicines: Medicine[];
  stocks: StockStore;
  posTransactions: PosTransaction[];
  prescriptions: Prescription[];
  userName: string;
  userUsername?: string;
  systemDate: string;
  onApplyStockAdjustment: (
    unitId: string,
    medicineId: string,
    newPhysicalQty: number,
    record: LiveOpnameRecord
  ) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'warning' | 'info', message: string) => void;
  onNavigateChange?: (view: string) => void;
}

interface ActiveSnapshotItem {
  snapshotTime: string; // ISO timestamp when physical counting started for this item
  systemStockAtSnapshot: number;
  physicalQtyInput: string;
  rackLocation: string;
  reason: string;
}

const RACK_OPTIONS = [
  'Semua Rak / Etalase',
  'Etalase Depan (Fast Moving / OTC)',
  'Rak Sirup & Sediaan Cair',
  'Rak Obat Keras / Resep (Ethical)',
  'Rak Generik',
  'Rak BMHP & Alkes',
  'Lemari Khusus / Narkotika-Psikotropika'
];

const OPNAME_VARIANCE_REASON_PRESETS = [
  'Barang Rusak / Pecah Kemasan',
  'Kadaluarsa (ED) / Mendekati ED',
  'Selisih Hitung / Lupa Input Kasir',
  'Hilang / Susut Persediaan',
  'Bonus / Lebih Kirim dari PBF',
  'Retur Belum Tercatat di Sistem',
  'Sampel / Pemakaian Internal'
];

const assignDefaultRack = (m: Medicine): string => {
  if (m.itemKind === 'bmhp') return 'Rak BMHP & Alkes';
  if (m.isNarkotikaPsikotropika || m.group !== 'biasa') return 'Lemari Khusus / Narkotika-Psikotropika';
  if (m.unit?.toLowerCase().includes('btl') || m.name.toLowerCase().includes('syr') || m.name.toLowerCase().includes('sirup')) {
    return 'Rak Sirup & Sediaan Cair';
  }
  if (m.type === 'paten') return 'Rak Obat Keras / Resep (Ethical)';
  return 'Etalase Depan (Fast Moving / OTC)';
};

export default function LiveStockOpnameView({
  medicines,
  stocks,
  posTransactions,
  prescriptions,
  userName,
  userUsername,
  systemDate,
  onApplyStockAdjustment,
  onNotify,
  onNavigateChange
}: LiveStockOpnameViewProps) {
  const [targetUnit, setTargetUnit] = useState<'ruang_farmasi' | 'gudang'>('ruang_farmasi');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRack, setSelectedRack] = useState<string>('Semua Rak / Etalase');
  const [filterMode, setFilterMode] = useState<'all' | 'active_snapshot' | 'has_variance'>('all');
  const [activeSnapshots, setActiveSnapshots] = useState<Record<string, ActiveSnapshotItem>>({});
  const [opnameHistory, setOpnameHistory] = useState<LiveOpnameRecord[]>(() => {
    try {
      const saved = localStorage.getItem('sifp_live_opname_history_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [isSubmittingId, setIsSubmittingId] = useState<string | null>(null);
  const [isBatchSubmitting, setIsBatchSubmitting] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('sifp_live_opname_history_v1', JSON.stringify(opnameHistory));
    } catch {
      // ignore
    }
  }, [opnameHistory]);

  const unitStockMap = useMemo(() => {
    return stocks[targetUnit] || {};
  }, [stocks, targetUnit]);

  // Calculate live sales that happened AFTER an item's snapshotTime while the store remains open
  const getSoldDuringOpnameQty = (medId: string, snapshotIso?: string): number => {
    if (!snapshotIso) return 0;
    const snapMs = new Date(snapshotIso).getTime();
    if (Number.isNaN(snapMs)) return 0;

    let soldQty = 0;

    // 1. Check POS transactions after snapshotTime
    posTransactions.forEach((tx) => {
      if (tx.status !== 'Lunas' || !tx.deductStock) return;
      const txUnit = tx.unitId || 'ruang_farmasi';
      if (txUnit !== targetUnit) return;
      const txMs = new Date(tx.timestamp || tx.date).getTime();
      if (txMs >= snapMs) {
        (tx.items || []).forEach((it) => {
          if (it.medicineId === medId) {
            soldQty += Number(it.qty || 0);
          }
        });
      }
    });

    // 2. Check prescriptions dispensed after snapshotTime (if targetUnit === 'ruang_farmasi')
    if (targetUnit === 'ruang_farmasi') {
      prescriptions.forEach((rx) => {
        const rxMs = new Date(rx.timestamp || rx.date).getTime();
        if (rxMs >= snapMs) {
          (rx.items || []).forEach((it) => {
            if (it.medicineId === medId) {
              soldQty += Number(it.qty || 0);
            }
          });
        }
      });
    }

    return soldQty;
  };

  // Start / lock snapshot for a single item so cashier can keep selling without skewing count
  const handleStartItemSnapshot = (med: Medicine, initialInput?: string, initialReason?: string) => {
    const currentSysQty = Number(unitStockMap[med.id]?.total || 0);
    setActiveSnapshots((prev) => {
      const existing = prev[med.id];
      return {
        ...prev,
        [med.id]: {
          snapshotTime: existing?.snapshotTime || new Date().toISOString(),
          systemStockAtSnapshot: existing ? existing.systemStockAtSnapshot : currentSysQty,
          physicalQtyInput: initialInput !== undefined ? initialInput : existing?.physicalQtyInput ?? String(currentSysQty),
          rackLocation: existing?.rackLocation || assignDefaultRack(med),
          reason: initialReason !== undefined ? initialReason : (existing?.reason ?? '')
        }
      };
    });
  };

  // Start snapshot for all currently visible items in the selected rack
  const handleLockRackSnapshot = () => {
    const nowIso = new Date().toISOString();
    const updates: Record<string, ActiveSnapshotItem> = { ...activeSnapshots };
    filteredItems.forEach((row) => {
      if (!updates[row.medicine.id]) {
        updates[row.medicine.id] = {
          snapshotTime: nowIso,
          systemStockAtSnapshot: row.currentSystemStock,
          physicalQtyInput: '',
          rackLocation: row.rackLocation,
          reason: ''
        };
      }
    });
    setActiveSnapshots(updates);
    onNotify?.(
      'info',
      `Snapshot stok ${filteredItems.length} item berhasil dikunci. Kasir tetap dapat bertransaksi normal selama Anda menghitung fisik di rak.`
    );
  };

  const handleClearSnapshot = (medId: string) => {
    setActiveSnapshots((prev) => {
      const next = { ...prev };
      delete next[medId];
      return next;
    });
  };

  const rowsData = useMemo(() => {
    const sortedMeds = [...medicines].sort((a, b) =>
      String(a?.name || '').localeCompare(String(b?.name || ''), 'id', { sensitivity: 'base' })
    );
    return sortedMeds.map((med) => {
      const currentSystemStock = Number(unitStockMap[med.id]?.total || 0);
      const snap = activeSnapshots[med.id];
      const rackLocation = snap?.rackLocation || assignDefaultRack(med);
      const soldDuringOpname = snap ? getSoldDuringOpnameQty(med.id, snap.snapshotTime) : 0;
      const expectedSystemNow = snap
        ? Math.max(0, snap.systemStockAtSnapshot - soldDuringOpname)
        : currentSystemStock;

      const hasPhysicalInput = snap !== undefined && snap.physicalQtyInput.trim() !== '';
      const physicalQty = hasPhysicalInput ? Math.max(0, Number(snap.physicalQtyInput) || 0) : null;
      const variance = physicalQty !== null ? physicalQty - expectedSystemNow : 0;

      return {
        medicine: med,
        rackLocation,
        currentSystemStock,
        snap,
        soldDuringOpname,
        expectedSystemNow,
        hasPhysicalInput,
        physicalQty,
        variance
      };
    });
  }, [medicines, unitStockMap, activeSnapshots, posTransactions, prescriptions, targetUnit]);

  const filteredItems = useMemo(() => {
    return rowsData.filter((row) => {
      const matchSearch =
        !searchQuery ||
        row.medicine.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        row.medicine.id.toLowerCase().includes(searchQuery.toLowerCase());
      const matchRack =
        selectedRack === 'Semua Rak / Etalase' || row.rackLocation === selectedRack;
      const matchMode =
        filterMode === 'all' ||
        (filterMode === 'active_snapshot' && row.snap !== undefined) ||
        (filterMode === 'has_variance' && row.hasPhysicalInput && row.variance !== 0);
      return matchSearch && matchRack && matchMode;
    });
  }, [rowsData, searchQuery, selectedRack, filterMode]);

  const handlePostSingleItem = async (row: (typeof rowsData)[number]) => {
    if (row.physicalQty === null) {
      onNotify?.('warning', `Masukkan jumlah fisik hasil hitung untuk ${row.medicine.name} terlebih dahulu.`);
      return;
    }
    const reasonText = (row.snap?.reason || '').trim();
    if (row.variance !== 0 && !reasonText) {
      onNotify?.(
        'warning',
        `Terdapat selisih stok (${row.variance > 0 ? `+${row.variance}` : row.variance} ${row.medicine.unit}) pada ${row.medicine.name}. Mohon isi kolom Keterangan (Penyebab Selisih) terlebih dahulu.`
      );
      return;
    }
    setIsSubmittingId(row.medicine.id);
    try {
      const record: LiveOpnameRecord = {
        id: `OPN-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        date: systemDate,
        timestamp: new Date().toISOString(),
        unitId: targetUnit,
        medicineId: row.medicine.id,
        medicineName: row.medicine.name,
        unit: row.medicine.unit,
        rackLocation: row.rackLocation,
        snapshotTime: row.snap?.snapshotTime || new Date().toISOString(),
        systemStockAtSnapshot: row.snap?.systemStockAtSnapshot ?? row.currentSystemStock,
        soldDuringOpnameQty: row.soldDuringOpname,
        expectedCurrentSystemStock: row.expectedSystemNow,
        physicalCountedQty: row.physicalQty,
        varianceQty: row.variance,
        officerName: userName,
        officerUsername: userUsername,
        reason: reasonText || (row.variance === 0 ? 'Stok Fisik Sesuai Sistem (Cocok)' : 'Penyesuaian Stok Opname')
      };

      await onApplyStockAdjustment(targetUnit, row.medicine.id, row.physicalQty, record);
      setOpnameHistory((prev) => [record, ...prev]);
      handleClearSnapshot(row.medicine.id);
      onNotify?.(
        'success',
        `Stok ${row.medicine.name} disesuaikan ke ${row.physicalQty} ${row.medicine.unit} (Selisih: ${row.variance > 0 ? `+${row.variance}` : row.variance})${reasonText ? ` • Ket: ${reasonText}` : ''} tanpa menghentikan kasir.`
      );
    } catch (e: any) {
      onNotify?.('error', e?.message || 'Gagal menyimpan penyesuaian stok opname.');
    } finally {
      setIsSubmittingId(null);
    }
  };

  const readyToPostRows = useMemo(() => {
    return rowsData.filter((r) => r.hasPhysicalInput && r.physicalQty !== null);
  }, [rowsData]);

  const handlePostAllCounted = async () => {
    if (readyToPostRows.length === 0) {
      onNotify?.('warning', 'Belum ada item yang diisi jumlah stok fisiknya.');
      return;
    }
    const missingReasonRow = readyToPostRows.find(
      (r) => r.variance !== 0 && !(r.snap?.reason || '').trim()
    );
    if (missingReasonRow) {
      onNotify?.(
        'warning',
        `Item "${missingReasonRow.medicine.name}" memiliki selisih (${missingReasonRow.variance > 0 ? `+${missingReasonRow.variance}` : missingReasonRow.variance}). Mohon isi kolom Keterangan (Penyebab Selisih) sebelum menyimpan.`
      );
      return;
    }
    setIsBatchSubmitting(true);
    try {
      const newRecords: LiveOpnameRecord[] = [];
      for (const row of readyToPostRows) {
        if (row.physicalQty === null) continue;
        const reasonText = (row.snap?.reason || '').trim();
        const record: LiveOpnameRecord = {
          id: `OPN-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
          date: systemDate,
          timestamp: new Date().toISOString(),
          unitId: targetUnit,
          medicineId: row.medicine.id,
          medicineName: row.medicine.name,
          unit: row.medicine.unit,
          rackLocation: row.rackLocation,
          snapshotTime: row.snap?.snapshotTime || new Date().toISOString(),
          systemStockAtSnapshot: row.snap?.systemStockAtSnapshot ?? row.currentSystemStock,
          soldDuringOpnameQty: row.soldDuringOpname,
          expectedCurrentSystemStock: row.expectedSystemNow,
          physicalCountedQty: row.physicalQty,
          varianceQty: row.variance,
          officerName: userName,
          officerUsername: userUsername,
          reason: reasonText || (row.variance === 0 ? 'Stok Fisik Sesuai Sistem (Cocok)' : 'Penyesuaian Stok Opname')
        };
        await onApplyStockAdjustment(targetUnit, row.medicine.id, row.physicalQty, record);
        newRecords.push(record);
      }
      setOpnameHistory((prev) => [...newRecords, ...prev]);
      setActiveSnapshots({});
      onNotify?.(
        'success',
        `${newRecords.length} item berhasil disesuaikan sekaligus melalui Stok Opname Live tanpa menutup toko.`
      );
    } catch (e: any) {
      onNotify?.('error', e?.message || 'Gagal memposting penyesuaian massal.');
    } finally {
      setIsBatchSubmitting(false);
    }
  };

  const handleExportOpnameCsv = () => {
    const headers = [
      'No. Berita Acara',
      'Tanggal',
      'Jam Posting',
      'Lokasi',
      'Rak / Etalase',
      'Nama Obat / Barang',
      'Satuan',
      'Stok Snapshot Awal',
      'Terjual di Kasir Saat Hitung',
      'Stok Sistem Seharusnya',
      'Stok Fisik Dihitung',
      'Selisih',
      'Keterangan / Penyebab Selisih',
      'Petugas Opname'
    ];
    const csvRows = [headers.join(',')];
    opnameHistory.forEach((rec) => {
      csvRows.push(
        [
          rec.id,
          rec.date,
          new Date(rec.timestamp).toLocaleTimeString('id-ID'),
          rec.unitId === 'ruang_farmasi' ? 'Etalase Apotek' : 'Gudang Cadangan',
          `"${(rec.rackLocation || '-').replace(/"/g, '""')}"`,
          `"${rec.medicineName.replace(/"/g, '""')}"`,
          rec.unit,
          rec.systemStockAtSnapshot,
          rec.soldDuringOpnameQty,
          rec.expectedCurrentSystemStock,
          rec.physicalCountedQty,
          rec.varianceQty,
          `"${(rec.reason || '-').replace(/"/g, '""')}"`,
          `"${rec.officerName.replace(/"/g, '""')}"`
        ].join(',')
      );
    });
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Berita_Acara_Stok_Opname_Live_${systemDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Top Status Banner: Store stays OPEN */}
      <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-emerald-950 text-white rounded-2xl p-5 shadow-md border border-indigo-800/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[11px] font-extrabold">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              STATUS TOKO: TETAP BUKA &bull; KASIR POS AKTIF BERTRANSAKSI
            </div>
            <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight flex items-center gap-2">
              <ClipboardCheck className="w-6 h-6 text-indigo-400" />
              Stok Opname Live (Rolling Opname Tanpa Menutup Toko)
            </h2>
            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              Hitung stok fisik per item atau cicil per rak/etalase kapan saja saat jam operasional. Sistem otomatis mengunci <b>Snapshot Stok Awal</b> saat Anda mulai menghitung item dan mengompensasi barang yang terjual di Kasir POS selama proses hitung berlangsung.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2 text-xs">
              <span className="text-[10px] text-indigo-200 block uppercase font-bold">Petugas Opname Aktif</span>
              <span className="font-bold text-white flex items-center gap-1.5 mt-0.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-300" />
                {userName} {userUsername ? `(@${userUsername})` : ''}
              </span>
            </div>
            {onNavigateChange && (
              <button
                type="button"
                onClick={() => onNavigateChange('kasir')}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
              >
                <ShoppingCart className="w-4 h-4" /> Buka Kasir POS <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* How it works 3-step visual strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4 pt-4 border-t border-white/10 text-xs">
          <div className="bg-white/5 rounded-xl p-3 border border-white/10 flex items-start gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-500/20 text-indigo-300 font-mono font-bold text-xs">1</div>
            <div>
              <p className="font-bold text-white">Kunci Snapshot Rak / Item</p>
              <p className="text-[11px] text-slate-300 mt-0.5">Catat saldo sistem pada detik Anda mulai menghitung fisik di rak.</p>
            </div>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/10 flex items-start gap-2.5">
            <div className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 font-mono font-bold text-xs">2</div>
            <div>
              <p className="font-bold text-white">Kompensasi Penjualan Kasir Otomatis</p>
              <p className="text-[11px] text-slate-300 mt-0.5">Jika barang terjual di kasir saat sedang dihitung, sistem otomatis menyesuaikan stok seharusnya.</p>
            </div>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/10 flex items-start gap-2.5">
            <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-300 font-mono font-bold text-xs">3</div>
            <div>
              <p className="font-bold text-white">Posting Cicil Per Item / Per Rak</p>
              <p className="text-[11px] text-slate-300 mt-0.5">Simpan hasil opname per item yang sudah selesai tanpa perlu menunggu seluruh toko dihitung.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Action Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-600">Lokasi Stok Opname:</span>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold shadow-xs">
              🏪 Stok Apotek (Etalase & Penyimpanan Apotek)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLockRackSnapshot}
              className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Lock className="w-3.5 h-3.5" /> Kunci Snapshot Rak Terpilih ({filteredItems.length} Item)
            </button>
            {readyToPostRows.length > 0 && (
              <button
                type="button"
                disabled={isBatchSubmitting}
                onClick={handlePostAllCounted}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isBatchSubmitting
                  ? 'Memposting...'
                  : `Posting Semua yang Sudah Dihitung (${readyToPostRows.length} Item)`}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama obat, kode item, atau scan barcode..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={selectedRack}
              onChange={(e) => setSelectedRack(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-indigo-500"
            >
              {RACK_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`flex-1 py-1 rounded-lg transition ${
                filterMode === 'all' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500'
              }`}
            >
              Semua ({rowsData.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('active_snapshot')}
              className={`flex-1 py-1 rounded-lg transition ${
                filterMode === 'active_snapshot' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500'
              }`}
            >
              Dihitung ({Object.keys(activeSnapshots).length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('has_variance')}
              className={`flex-1 py-1 rounded-lg transition ${
                filterMode === 'has_variance' ? 'bg-white text-amber-700 shadow-2xs' : 'text-slate-500'
              }`}
            >
              Selisih
            </button>
          </div>
        </div>
      </div>

      {/* Live Worksheet Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              Lembar Kerja Stok Opname Live ({filteredItems.length} Item Ditampilkan)
            </h3>
            <p className="text-[11px] text-slate-500">
              Ketik langsung angka di kolom <b>Stok Fisik Dihitung</b>; sistem otomatis mencatat waktu cutoff & kompensasi penjualan kasir.
            </p>
          </div>
        </div>

        <datalist id="opname-variance-reasons-list">
          {OPNAME_VARIANCE_REASON_PRESETS.map((reasonOpt) => (
            <option key={reasonOpt} value={reasonOpt} />
          ))}
        </datalist>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[1160px]">
            <thead>
              <tr className="bg-slate-100/80 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Nama Obat / Barang (A–Z) & Rak</th>
                <th className="p-3 text-center">Waktu Snapshot</th>
                <th className="p-3 text-center bg-slate-50">Stok Sistem Awal</th>
                <th className="p-3 text-center bg-sky-50/60 text-sky-800">Terjual Saat Opname</th>
                <th className="p-3 text-center bg-indigo-50/60 text-indigo-900">Stok Sistem Seharusnya</th>
                <th className="p-3 text-center bg-emerald-50/60 text-emerald-900 w-36">Stok Fisik Dihitung</th>
                <th className="p-3 text-center">Selisih Murni</th>
                <th className="p-3 bg-amber-50/60 text-amber-900 min-w-[230px]">Keterangan (Penyebab Selisih)</th>
                <th className="p-3 text-right">Aksi Posting (Cicil)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((row) => {
                const isLocked = Boolean(row.snap);
                const snapTimeStr = row.snap
                  ? new Date(row.snap.snapshotTime).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })
                  : null;

                return (
                  <tr
                    key={row.medicine.id}
                    className={`transition-colors ${
                      isLocked ? 'bg-indigo-50/20 hover:bg-indigo-50/40' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="p-3">
                      <div className="font-bold text-slate-800">{row.medicine.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="font-mono text-[10px] text-slate-400">{row.medicine.id}</span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {row.rackLocation}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
                          {row.medicine.unit}
                        </span>
                      </div>
                    </td>

                    <td className="p-3 text-center">
                      {isLocked ? (
                        <div className="inline-flex flex-col items-center">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-mono text-[10px] font-bold">
                            <Clock className="w-3 h-3" /> {snapTimeStr}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleClearSnapshot(row.medicine.id)}
                            className="text-[10px] text-slate-400 hover:text-rose-600 mt-1 underline"
                          >
                            Reset Snapshot
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStartItemSnapshot(row.medicine, '')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 bg-white text-slate-600 hover:text-indigo-700 text-[11px] font-semibold transition"
                        >
                          <Lock className="w-3 h-3" /> Mulai Hitung
                        </button>
                      )}
                    </td>

                    <td className="p-3 text-center font-mono font-bold text-slate-700 bg-slate-50/50">
                      {isLocked ? row.snap!.systemStockAtSnapshot : row.currentSystemStock}{' '}
                      <span className="text-[10px] font-normal text-slate-400">{row.medicine.unit}</span>
                    </td>

                    <td className="p-3 text-center bg-sky-50/30">
                      {row.soldDuringOpname > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-bold text-[11px]">
                          -{row.soldDuringOpname} terjual
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px]">0</span>
                      )}
                    </td>

                    <td className="p-3 text-center font-mono font-extrabold text-indigo-800 bg-indigo-50/30">
                      {row.expectedSystemNow}{' '}
                      <span className="text-[10px] font-normal text-slate-500">{row.medicine.unit}</span>
                    </td>

                    <td className="p-3 text-center bg-emerald-50/20">
                      <input
                        type="number"
                        min={0}
                        placeholder={`Fisik (${row.expectedSystemNow})`}
                        value={row.snap?.physicalQtyInput ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!row.snap) {
                            handleStartItemSnapshot(row.medicine, val);
                          } else {
                            setActiveSnapshots((prev) => ({
                              ...prev,
                              [row.medicine.id]: {
                                ...prev[row.medicine.id],
                                physicalQtyInput: val
                              }
                            }));
                          }
                        }}
                        className="w-28 px-3 py-1.5 rounded-xl border border-emerald-300 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 bg-white text-center font-mono font-extrabold text-slate-900 text-xs outline-none"
                      />
                    </td>

                    <td className="p-3 text-center">
                      {!row.hasPhysicalInput ? (
                        <span className="text-slate-300">—</span>
                      ) : row.variance === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                          <CheckCircle2 className="w-3 h-3" /> Cocok (0)
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono font-extrabold text-[11px] ${
                            row.variance > 0
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {row.variance > 0 ? `+${row.variance}` : row.variance} {row.medicine.unit}
                        </span>
                      )}
                    </td>

                    <td className="p-3 bg-amber-50/20">
                      <div className="space-y-1">
                        <input
                          type="text"
                          list="opname-variance-reasons-list"
                          placeholder={
                            row.hasPhysicalInput && row.variance !== 0
                              ? 'Wajib isi penyebab selisih...'
                              : 'Keterangan selisih (mis: Rusak, ED, Lupa input...)'
                          }
                          value={row.snap?.reason ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!row.snap) {
                              handleStartItemSnapshot(row.medicine, '', val);
                            } else {
                              setActiveSnapshots((prev) => ({
                                ...prev,
                                [row.medicine.id]: {
                                  ...prev[row.medicine.id],
                                  reason: val
                                }
                              }));
                            }
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none transition ${
                            row.hasPhysicalInput && row.variance !== 0 && !(row.snap?.reason || '').trim()
                              ? 'border-amber-400 bg-amber-50/70 text-amber-950 placeholder-amber-600 focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20'
                              : 'border-slate-200 bg-white text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
                          }`}
                        />
                        {row.hasPhysicalInput && row.variance !== 0 && !(row.snap?.reason || '').trim() && (
                          <span className="block text-[10px] font-semibold text-amber-700">
                            Pilih atau ketik alasan mengapa terjadi selisih
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="p-3 text-right">
                      <button
                        type="button"
                        disabled={!row.hasPhysicalInput || isSubmittingId === row.medicine.id}
                        onClick={() => handlePostSingleItem(row)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                          row.hasPhysicalInput
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isSubmittingId === row.medicine.id ? 'Menyimpan...' : 'Simpan Opname'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Opname Audit History */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-600" />
              Riwayat Berita Acara Stok Opname Live ({opnameHistory.length} Penyesuaian Tercatat)
            </h3>
            <p className="text-[11px] text-slate-500">
              Setiap penyesuaian stok opname tercatat beserta nama akun pegawai, waktu snapshot, kompensasi penjualan kasir, dan keterangan penyebab selisih.
            </p>
          </div>
          {opnameHistory.length > 0 && (
            <button
              type="button"
              onClick={handleExportOpnameCsv}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" /> Unduh Berita Acara (.CSV)
            </button>
          )}
        </div>

        {opnameHistory.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Belum ada riwayat stok opname live pada sesi ini. Ketik jumlah fisik pada tabel di atas lalu klik <b>Simpan Opname</b>.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse text-xs min-w-[1020px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase sticky top-0">
                <tr>
                  <th className="p-3">No. Opname & Waktu</th>
                  <th className="p-3">Obat / Barang</th>
                  <th className="p-3">Rak / Lokasi</th>
                  <th className="p-3 text-center">Snapshot Awal</th>
                  <th className="p-3 text-center">Terjual Saat Hitung</th>
                  <th className="p-3 text-center">Fisik Dihitung</th>
                  <th className="p-3 text-center">Selisih</th>
                  <th className="p-3">Keterangan (Penyebab Selisih)</th>
                  <th className="p-3">Pegawai Opname</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {opnameHistory.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <span className="font-mono font-bold text-indigo-700">{rec.id}</span>
                      <div className="text-[10px] text-slate-400">
                        {rec.date} • {new Date(rec.timestamp).toLocaleTimeString('id-ID')}
                      </div>
                    </td>
                    <td className="p-3 font-bold text-slate-800">{rec.medicineName}</td>
                    <td className="p-3 text-slate-600">{rec.rackLocation || '-'}</td>
                    <td className="p-3 text-center font-mono">{rec.systemStockAtSnapshot} {rec.unit}</td>
                    <td className="p-3 text-center font-mono text-sky-700">
                      {rec.soldDuringOpnameQty > 0 ? `-${rec.soldDuringOpnameQty}` : '0'}
                    </td>
                    <td className="p-3 text-center font-mono font-extrabold text-emerald-700">
                      {rec.physicalCountedQty} {rec.unit}
                    </td>
                    <td className="p-3 text-center font-mono font-bold">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] ${
                          rec.varianceQty === 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : rec.varianceQty > 0
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {rec.varianceQty > 0 ? `+${rec.varianceQty}` : rec.varianceQty}
                      </span>
                    </td>
                    <td className="p-3 text-slate-700">
                      <span className="inline-block px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200/70 text-amber-900 font-medium text-[11px]">
                        {rec.reason || '-'}
                      </span>
                    </td>
                    <td className="p-3 font-semibold text-slate-700">
                      {rec.officerName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
