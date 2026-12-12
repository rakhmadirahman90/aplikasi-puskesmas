/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { Medicine, StockStore, Ampra, Prescription, DailyUsage, Receipt, PosTransaction, FacilityMode, getDrugDefaultPrice } from '../types';
import { AlertTriangle, Package, FileText, ClipboardList, TrendingUp, Calendar, Zap, Bell, CheckCircle, ArrowRightLeft, Truck, Database, Activity, ArrowDownLeft, ShoppingCart, Tag, CalendarClock, Building2, Wallet } from 'lucide-react';
import DateInputDdMmYyyy from './DateInputDdMmYyyy';
import { formatDateDdMmYyyy } from '../utils/dateFormat';

interface DashboardViewProps {
  medicines: Medicine[];
  stocks: StockStore;
  receipts: Receipt[];
  ampras: Ampra[];
  prescriptions: Prescription[];
  usages: DailyUsage[];
  posTransactions?: PosTransaction[];
  facilityMode?: FacilityMode;
  onSwitchFacilityMode?: (mode: FacilityMode) => void;
  systemDate: string;
  onSetSystemDate: (date: string) => void;
  onNavigateChange: (view: string) => void;
}

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatMonthYearId(ym: string): string {
  const [yearStr, monthStr] = String(ym || '').split('-');
  const idx = Number(monthStr) - 1;
  if (!yearStr || Number.isNaN(idx) || idx < 0 || idx > 11) return ym;
  return `${INDONESIAN_MONTHS[idx]} ${yearStr}`;
}

export default function DashboardView({
  medicines,
  stocks,
  receipts,
  ampras,
  prescriptions,
  usages,
  posTransactions = [],
  facilityMode = 'puskesmas',
  onSwitchFacilityMode,
  systemDate,
  onSetSystemDate,
  onNavigateChange,
}: DashboardViewProps) {
  const [selectedChartPeriod, setSelectedChartPeriod] = useState<'all' | 'today' | 'month'>('month');
  const isCommercial = facilityMode === 'apotek_komersil';
  const activeMonthKey = (systemDate || new Date().toISOString().slice(0, 10)).slice(0, 7);
  const activeMonthLabel = formatMonthYearId(activeMonthKey);

  // Helper to calculate months difference
  const getMonthsDiff = (targetDate: string, baseDate: string) => {
    const t = new Date(targetDate);
    const b = new Date(baseDate);
    if (isNaN(t.getTime()) || isNaN(b.getTime())) return 999;
    return (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth());
  };

  // Helper to calculate days difference (dueDate - baseDate)
  const getDaysDiff = (targetDate: string, baseDate: string) => {
    const t = new Date(`${targetDate}T00:00:00`);
    const b = new Date(`${baseDate}T00:00:00`);
    if (isNaN(t.getTime()) || isNaN(b.getTime())) return 999;
    return Math.round((t.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
  };

  // Expiration scanning in primary stock (Stok Apotek in commercial mode, Gudang in Puskesmas mode)
  const expiryAlerts = useMemo(() => {
    const red: { medicine: Medicine; batchNo: string; expDate: string; qty: number; monthsLeft: number }[] = [];
    const yellow: { medicine: Medicine; batchNo: string; expDate: string; qty: number; monthsLeft: number }[] = [];

    const primaryStocks = stocks[isCommercial ? 'ruang_farmasi' : 'gudang'] || {};
    Object.entries(primaryStocks).forEach(([medId, stockData]) => {
      const med = medicines.find(m => m.id === medId);
      if (!med || !stockData?.batches) return;

      stockData.batches.forEach(batch => {
        const diff = getMonthsDiff(batch.expDate, systemDate);
        if (diff <= 6) {
          red.push({ medicine: med, batchNo: batch.batchNo, expDate: batch.expDate, qty: batch.quantity, monthsLeft: diff });
        } else if (diff >= 7 && diff <= 12) {
          yellow.push({ medicine: med, batchNo: batch.batchNo, expDate: batch.expDate, qty: batch.quantity, monthsLeft: diff });
        }
      });
    });

    // Sort by near expiration
    red.sort((a, b) => a.monthsLeft - b.monthsLeft);
    yellow.sort((a, b) => a.monthsLeft - b.monthsLeft);

    return { red, yellow };
  }, [medicines, stocks, systemDate, isCommercial]);

  // Pengingat Faktur PBF yang Akan Jatuh Tempo (unpaid / cicilan invoices)
  const invoiceDueAlerts = useMemo(() => {
    const urgent: {
      receipt: Receipt;
      pbfName: string;
      dueDate: string;
      invoiceAmount: number;
      daysLeft: number;
      paymentStatus: 'Belum Lunas' | 'Cicilan';
    }[] = [];
    const upcoming: {
      receipt: Receipt;
      pbfName: string;
      dueDate: string;
      invoiceAmount: number;
      daysLeft: number;
      paymentStatus: 'Belum Lunas' | 'Cicilan';
    }[] = [];

    let totalUnpaidCount = 0;
    let totalUnpaidAmount = 0;

    receipts.forEach(rcp => {
      const status = rcp.paymentStatus || 'Belum Lunas';
      if (status === 'Lunas') return;

      const itemsList = Array.isArray(rcp.items) ? rcp.items : [];
      const fallbackAmount = itemsList.reduce(
        (acc, item) => acc + item.quantity * (item.price || getDrugDefaultPrice(item.medicineId)),
        0
      );
      const invoiceAmount = Number(rcp.invoiceTotalAmount || fallbackAmount || 0);

      let effectiveDueDate = rcp.dueDate;
      if (!effectiveDueDate && rcp.date) {
        const d = new Date(`${rcp.date}T00:00:00`);
        if (!isNaN(d.getTime())) {
          d.setDate(d.getDate() + 30);
          effectiveDueDate = d.toISOString().split('T')[0];
        }
      }
      effectiveDueDate = effectiveDueDate || systemDate;

      const daysLeft = getDaysDiff(effectiveDueDate, systemDate);
      const pbfName = rcp.pbfName || rcp.sourceType || 'PBF / Distributor';

      totalUnpaidCount += 1;
      totalUnpaidAmount += invoiceAmount;

      const entry = {
        receipt: rcp,
        pbfName,
        dueDate: effectiveDueDate,
        invoiceAmount,
        daysLeft,
        paymentStatus: status as 'Belum Lunas' | 'Cicilan',
      };

      if (daysLeft <= 7) {
        urgent.push(entry);
      } else if (daysLeft <= 30) {
        upcoming.push(entry);
      }
    });

    urgent.sort((a, b) => a.daysLeft - b.daysLeft);
    upcoming.sort((a, b) => a.daysLeft - b.daysLeft);

    return {
      urgent,
      upcoming,
      totalUnpaidCount,
      totalUnpaidAmount,
    };
  }, [receipts, systemDate]);

  // Overall statistics
  const metrics = useMemo(() => {
    let totalItemsInGudang = 0;
    let totalItemsInApotek = 0;
    let totalItemsInUnits = 0;

    Object.entries(stocks).forEach(([unitId, unitStock]) => {
      Object.values(unitStock).forEach(stock => {
        if (unitId === 'gudang') {
          totalItemsInGudang += stock.total;
        } else if (unitId === 'ruang_farmasi') {
          totalItemsInApotek += stock.total;
        } else {
          totalItemsInUnits += stock.total;
        }
      });
    });

    const activeApotekSkusCount = Object.values(stocks['ruang_farmasi'] || {}).filter(
      s => Number(s?.total || 0) > 0
    ).length;
    const pendingAmpra = ampras.filter(a => a.status === 'Diajukan' || a.status === 'Disiapkan').length;
    const todayPrescriptions = prescriptions.filter(p => p.date === systemDate).length;
    const monthlyPrescriptionsCount = prescriptions.filter(
      p => String(p.date || '').slice(0, 7) === activeMonthKey
    ).length;
    const monthlyReceiptsCount = receipts.filter(
      r => String(r.date || '').slice(0, 7) === activeMonthKey
    ).length;

    const validPosSalesAll = posTransactions.filter(tx => tx.status === 'Lunas');
    const monthlyPosSales = validPosSalesAll.filter(
      tx => String(tx.date || '').slice(0, 7) === activeMonthKey
    );
    const todayPosSales = validPosSalesAll.filter(tx => tx.date === systemDate);

    const monthlyPosRevenue = monthlyPosSales.reduce((sum, tx) => sum + Number(tx.grandTotal || 0), 0);
    const todayPosRevenue = todayPosSales.reduce((sum, tx) => sum + Number(tx.grandTotal || 0), 0);
    const totalPosRevenue = validPosSalesAll.reduce((sum, tx) => sum + Number(tx.grandTotal || 0), 0);

    return {
      totalItemsInGudang,
      totalItemsInApotek,
      totalItemsInUnits,
      activeApotekSkusCount,
      pendingAmpra,
      todayPrescriptions,
      monthlyPrescriptionsCount,
      monthlyReceiptsCount,
      todayPosSalesCount: todayPosSales.length,
      todayPosRevenue,
      monthlyPosSalesCount: monthlyPosSales.length,
      monthlyPosRevenue,
      totalPosSalesCount: validPosSalesAll.length,
      totalPosRevenue
    };
  }, [stocks, ampras, prescriptions, receipts, posTransactions, systemDate, activeMonthKey]);

  // Top Medicines Usage calculation
  const topMedicines = useMemo(() => {
    const usageCounts: { [medId: string]: number } = {};

    // From official usages inputted (Puskesmas mode only)
    if (!isCommercial) {
      usages.forEach(u => {
        const isMatch = selectedChartPeriod === 'all' || 
                        (selectedChartPeriod === 'today' && u.date === systemDate) ||
                        (selectedChartPeriod === 'month' && u.date.substring(0, 7) === systemDate.substring(0, 7));

        if (isMatch) {
          (Array.isArray(u.items) ? u.items : []).forEach(item => {
            usageCounts[item.medicineId] = (usageCounts[item.medicineId] || 0) + item.qtyUsed;
          });
        }
      });
    }

    // Also count patient prescriptions (for apotek)
    prescriptions.forEach(p => {
      const isMatch = selectedChartPeriod === 'all' || 
                      (selectedChartPeriod === 'today' && p.date === systemDate) ||
                      (selectedChartPeriod === 'month' && p.date.substring(0, 7) === systemDate.substring(0, 7));

      if (isMatch) {
        (Array.isArray(p.items) ? p.items : []).forEach(item => {
          usageCounts[item.medicineId] = (usageCounts[item.medicineId] || 0) + item.qty;
        });
      }
    });

    // Also count direct POS OTC sales that deducted stock (only in Apotek Komersil mode)
    if (isCommercial) {
      posTransactions.filter(tx => tx.status === 'Lunas' && tx.deductStock).forEach(tx => {
        const isMatch = selectedChartPeriod === 'all' ||
                        (selectedChartPeriod === 'today' && tx.date === systemDate) ||
                        (selectedChartPeriod === 'month' && tx.date.substring(0, 7) === systemDate.substring(0, 7));

        if (isMatch) {
          (Array.isArray(tx.items) ? tx.items : []).forEach(item => {
            usageCounts[item.medicineId] = (usageCounts[item.medicineId] || 0) + Number(item.qty || 0);
          });
        }
      });
    }

    return Object.entries(usageCounts)
      .map(([medId, qty]) => {
        const med = medicines.find(m => m.id === medId);
        return {
          id: medId,
          name: med ? med.name : 'Unknown Medicine',
          qty,
          type: med ? med.type : 'generik',
          isNarkotikaPsikotropika: med ? med.isNarkotikaPsikotropika : false,
        };
      })
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5); // top 5
  }, [usages, prescriptions, posTransactions, medicines, selectedChartPeriod, systemDate]);

  // Max value for simple CSS bar chart
  const maxUsageQty = useMemo(() => {
    if (topMedicines.length === 0) return 1;
    return Math.max(...topMedicines.map(m => m.qty));
  }, [topMedicines]);

  return (
    <div className="space-y-6" id="dashboard-container">
      {/* Simulation/Date Customization Header */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex flex-wrap items-center justify-between gap-4" id="sim-header">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-medium text-slate-800 text-sm">Tanggal Aktif Sistem (Simulasi)</h3>
            <p className="text-xs text-slate-500">Mempengaruhi periode bulan aktif ({activeMonthLabel}), omzet bulanan, evaluasi kadaluarsa &amp; pencatatan harian</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DateInputDdMmYyyy
            value={systemDate}
            onChange={(val) => onSetSystemDate(val)}
            className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm font-medium bg-slate-50 text-slate-700 min-w-[185px] min-h-[42px]"
            id="system-date-picker"
          />
          <span className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg ${isCommercial ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'}`}>
            Hari Ini ({formatDateDdMmYyyy(systemDate)})
          </span>
        </div>
      </div>

      {/* SIFP Interconnected Ecosystem Flow Map */}
      <div className={`bg-gradient-to-br ${isCommercial ? 'from-[#1e1b4b] via-[#2e297a] to-[#17153b] border-indigo-900/60' : 'from-slate-900 to-emerald-950 border-slate-800'} text-white rounded-2xl p-5 shadow-md border space-y-4`} id="sifp-ecosystem-pipeline">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/10 pb-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${isCommercial ? 'bg-sky-400' : 'bg-emerald-500'}`} />
              <h3 className="font-display font-bold text-sm tracking-wide text-white uppercase">
                {isCommercial ? 'Alur Operasional Apotek Komersil (Tanpa Ampra Unit)' : 'Visual Alur Ekosistem SIFP Puskesmas Terintegrasi'}
              </h3>
            </div>
            <p className="text-[11px] text-slate-200">
              {isCommercial
                ? 'Penerimaan PBF + Atur Margin Per Item (Fast/Slow Moving, Generik/Paten) \u2192 Penjualan (Kasir & Resep) \u2192 Laporan'
                : 'Peta interaktif aliran obat: Penerimaan \u2192 Penyimpanan \u2192 Distribusi (Ampra Unit) \u2192 Pelayanan \u2192 Audit'}
            </p>
          </div>
          <span className={`text-[10px] ${isCommercial ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'} border px-2.5 py-1 rounded-lg font-mono uppercase font-bold self-start`}>
            {isCommercial ? 'SIM-APOTEK POS • Aktif' : 'SIFP Puskesmas • Aktif'}
          </span>
        </div>

        {/* Horizontal Scrollable/Grid Pipeline */}
        {isCommercial ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 relative" id="ecosystem-nodes-grid-commercial">
            {/* Commercial Node 1: Penerimaan & Margin Harga Per Item */}
            <div
              onClick={() => onNavigateChange('receipts')}
              className="bg-white/5 hover:bg-white/10 border border-white/10 hover:border-indigo-400/60 p-4 rounded-xl transition-all cursor-pointer group space-y-2 relative"
              id="node-receipts-commercial"
            >
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-mono text-indigo-300 font-bold uppercase tracking-wider block">1. PENERIMAAN & MARGIN</span>
                <div className="p-1.5 bg-sky-500/20 text-sky-300 rounded-lg group-hover:scale-110 transition-transform">
                  <Tag className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-100 text-xs">Penerimaan & Margin Item</p>
                <p className="text-[10px] text-slate-300 mt-1">Atur harga jual sesuai margin per item (Fast/Slow, Generik/Paten)</p>
              </div>
              <div className="bg-sky-500/15 text-sky-300 font-bold text-[10px] px-2.5 py-0.5 rounded-full w-fit">
                {metrics.monthlyReceiptsCount} Faktur ({activeMonthLabel})
              </div>
            </div>

            {/* Commercial Node 2: Penjualan Kasir & POS */}
            <div
              onClick={() => onNavigateChange('kasir')}
              className="bg-white/5 hover:bg-white/10 border border-white/10 hover:border-indigo-400/60 p-4 rounded-xl transition-all cursor-pointer group space-y-2 relative"
              id="node-kasir-commercial"
            >
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider block">2. PENJUALAN KASIR</span>
                <div className="p-1.5 bg-emerald-500/20 text-emerald-300 rounded-lg group-hover:scale-110 transition-transform">
                  <ShoppingCart className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-100 text-xs">Aplikasi Kasir Penjualan</p>
                <p className="text-[10px] text-slate-300 mt-1">Harga jual otomatis mengikuti margin item & cetak struk</p>
              </div>
              <div className="bg-emerald-500/15 text-emerald-300 font-bold text-[10px] px-2.5 py-0.5 rounded-full w-fit">
                {metrics.monthlyPosSalesCount} Nota ({activeMonthLabel})
              </div>
            </div>

            {/* Commercial Node 3: Stok Opname Live (Tanpa Tutup Toko) */}
            <div
              onClick={() => onNavigateChange('live-opname')}
              className="bg-white/5 hover:bg-white/10 border border-white/10 hover:border-indigo-400/60 p-4 rounded-xl transition-all cursor-pointer group space-y-2 relative"
              id="node-opname-commercial"
            >
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-mono text-cyan-300 font-bold uppercase tracking-wider block">3. STOK OPNAME LIVE</span>
                <div className="p-1.5 bg-cyan-500/20 text-cyan-300 rounded-lg group-hover:scale-110 transition-transform">
                  <ClipboardList className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-100 text-xs">Opname Tanpa Tutup Toko</p>
                <p className="text-[10px] text-slate-300 mt-1">Hitung fisik per rak sementara kasir tetap melayani transaksi</p>
              </div>
              <div className="bg-cyan-500/15 text-cyan-300 font-bold text-[10px] px-2.5 py-0.5 rounded-full w-fit">
                Rolling Snapshot
              </div>
            </div>

            {/* Commercial Node 4: Pelayanan Resep */}
            <div
              onClick={() => onNavigateChange('apotek')}
              className="bg-white/5 hover:bg-white/10 border border-white/10 hover:border-indigo-400/60 p-4 rounded-xl transition-all cursor-pointer group space-y-2 relative"
              id="node-apotek-commercial"
            >
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-mono text-amber-300 font-bold uppercase tracking-wider block">4. PELAYANAN RESEP</span>
                <div className="p-1.5 bg-amber-500/20 text-amber-300 rounded-lg group-hover:scale-110 transition-transform">
                  <Zap className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-100 text-xs">Tebus Resep & Racikan</p>
                <p className="text-[10px] text-slate-300 mt-1">Potong stok FEFO langsung dan teruskan tagihan ke Kasir</p>
              </div>
              <div className="bg-amber-500/15 text-amber-300 font-bold text-[10px] px-2.5 py-0.5 rounded-full w-fit">
                {metrics.monthlyPrescriptionsCount} Resep ({activeMonthLabel})
              </div>
            </div>

            {/* Commercial Node 5: Laporan Penjualan & Omzet Bulanan */}
            <div
              onClick={() => onNavigateChange('reports')}
              className="bg-white/5 hover:bg-white/10 border border-white/10 hover:border-indigo-400/60 p-4 rounded-xl transition-all cursor-pointer group space-y-2 relative"
              id="node-reports-commercial"
            >
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-mono text-fuchsia-300 font-bold uppercase tracking-wider block">5. OMZET BULANAN</span>
                <div className="p-1.5 bg-fuchsia-500/20 text-fuchsia-300 rounded-lg group-hover:scale-110 transition-transform">
                  <FileText className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-100 text-xs">Laporan Penjualan & Omzet</p>
                <p className="text-[10px] text-slate-300 mt-1">Omzet {activeMonthLabel}, HPP, laba kotor & kinerja kasir</p>
              </div>
              <div className="bg-fuchsia-500/15 text-fuchsia-300 font-bold text-[10px] px-2.5 py-0.5 rounded-full w-fit font-mono tabular-nums">
                Rp {metrics.monthlyPosRevenue.toLocaleString('id-ID')}
              </div>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 relative" id="ecosystem-nodes-grid">
          
          {/* Node 1: Penerimaan */}
          <div 
            onClick={() => onNavigateChange('receipts')}
            className="bg-white/5 hover:bg-white/10 border border-white/5 hover:border-emerald-500/50 p-3.5 rounded-xl transition-all cursor-pointer group space-y-2 relative shadow-xs" 
            title="Klik untuk membuka Penerimaan Gudang"
            id="node-receipts"
          >
            <div className="flex justify-between items-start">
              <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider block">1. TERIMA</span>
              <div className="p-1.5 bg-sky-500/20 text-sky-400 rounded-lg group-hover:scale-110 transition-transform">
                <Truck className="w-4 h-4" />
              </div>
            </div>
            <div>
              <p className="font-bold text-slate-100 text-xs truncate">Penerimaan PBF/IFK</p>
              <p className="text-[10px] text-slate-300 mt-1">Daftar Nota Masuk</p>
            </div>
            <div className="bg-sky-500/10 text-sky-300 font-bold text-[10px] px-2 py-0.5 rounded-full w-fit">
              {receipts.length} Dokumen
            </div>
            <div className="absolute right-2 bottom-2 text-white/70 text-[10px] font-bold group-hover:text-white transition-colors">&rarr;</div>
          </div>

          {/* Node 2: Penyimpanan */}
          <div 
            onClick={() => onNavigateChange('dashboard')}
            className="bg-white/5 hover:bg-white/10 border border-white/5 hover:border-emerald-500/50 p-3.5 rounded-xl transition-all cursor-pointer group space-y-2 relative shadow-xs" 
            title="Sistem stok gudang utama SIFP"
            id="node-storage"
          >
            <div className="flex justify-between items-start">
              <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider block">2. SIMPAN</span>
              <div className="p-1.5 bg-blue-500/20 text-blue-400 rounded-lg group-hover:scale-110 transition-transform">
                <Database className="w-4 h-4" />
              </div>
            </div>
            <div>
              <p className="font-bold text-slate-100 text-xs truncate">Gudang Utama</p>
              <p className="text-[10px] text-slate-300 mt-1">Sisa Persediaan FEFO</p>
            </div>
            <div className="bg-blue-500/10 text-blue-300 font-bold text-[10px] px-2 py-0.5 rounded-full w-fit whitespace-nowrap">
              {Object.keys(stocks['gudang'] || {}).length} Obat Aktif
            </div>
            <span className="absolute right-2 bottom-2 text-white/60 text-[10px] font-bold group-hover:text-white/90 transition-colors">&bull;</span>
          </div>

          {/* Node 3: Distribusi Ampra */}
          <div 
            onClick={() => onNavigateChange('ampra')}
            className="bg-white/5 hover:bg-white/10 border border-white/5 hover:border-emerald-500/50 p-3.5 rounded-xl transition-all cursor-pointer group space-y-2 relative shadow-xs animate-pulse-slow" 
            title="Klik untuk melihat Permintaan & Ganti SIFP Ampra"
            id="node-ampra"
          >
            <div className="flex justify-between items-start">
              <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider block">3. DISTRIBUSI</span>
              <div className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg group-hover:scale-110 transition-transform">
                <ArrowRightLeft className="w-4 h-4" />
              </div>
            </div>
            <div>
              <p className="font-bold text-slate-100 text-xs truncate">Ampra & Mutasi</p>
              <p className="text-[10px] text-slate-300 mt-1">Aliran internal & Satelit</p>
            </div>
            <div className="bg-amber-500/10 text-amber-300 font-bold text-[10px] px-2 py-0.5 rounded-full w-fit">
              {ampras.length} Permintaan
            </div>
            <div className="absolute right-2 bottom-2 text-white/70 text-[10px] font-bold group-hover:text-white transition-colors">&rarr;</div>
          </div>

          {/* Node 4: Pelayanan Resep & Akumulasi e-Puskesmas */}
          <div 
            onClick={() => onNavigateChange('apotek')}
            className="bg-white/5 hover:bg-white/10 border border-white/5 hover:border-emerald-500/50 p-3.5 rounded-xl transition-all cursor-pointer group space-y-2 relative shadow-xs" 
            title="Klik untuk melayani Resep & Akumulasi Inputan e-Puskesmas"
            id="node-prescriptions"
          >
            <div className="flex justify-between items-start">
              <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider block">4. e-PUSKESMAS</span>
              <div className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg group-hover:scale-110 transition-transform">
                <Zap className="w-4 h-4" />
              </div>
            </div>
            <div>
              <p className="font-bold text-slate-100 text-xs truncate">Ruang Farmasi & e-Puskesmas</p>
              <p className="text-[10px] text-slate-300 mt-1">Akumulasi pengeluaran e-Puskesmas</p>
            </div>
            <div className="bg-emerald-500/10 text-emerald-300 font-bold text-[10px] px-2 py-0.5 rounded-full w-fit">
              {prescriptions.length} Dokumen Keluar
            </div>
            <div className="absolute right-2 bottom-2 text-white/70 text-[10px] font-bold group-hover:text-white transition-colors">&rarr;</div>
          </div>

          {/* Node 5: Terminal Unit */}
          <div 
            onClick={() => onNavigateChange('satellites')}
            className="bg-white/5 hover:bg-white/10 border border-white/5 hover:border-emerald-500/50 p-3.5 rounded-xl transition-all cursor-pointer group space-y-2 relative shadow-xs" 
            title="Klik untuk melihat Terminal Pustu & IGD"
            id="node-satellites"
          >
            <div className="flex justify-between items-start">
              <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider block">5. PAKAI</span>
              <div className="p-1.5 bg-violet-500/20 text-violet-400 rounded-lg group-hover:scale-110 transition-transform">
                <Activity className="w-4 h-4" />
              </div>
            </div>
            <div>
              <p className="font-bold text-slate-100 text-xs truncate">Terminal Unit</p>
              <p className="text-[10px] text-slate-300 mt-1">Harian sub-unit & pustu</p>
            </div>
            <div className="bg-violet-500/10 text-violet-300 font-bold text-[10px] px-2 py-0.5 rounded-full w-fit">
              {usages.length} Log Terdata
            </div>
            <div className="absolute right-2 bottom-2 text-white/70 text-[10px] font-bold group-hover:text-white transition-colors">&rarr;</div>
          </div>

          {/* Node 6: Audit & LPLPO */}
          <div 
            onClick={() => onNavigateChange('reports')}
            className="bg-white/5 hover:bg-white/10 border border-white/5 hover:border-emerald-500/50 p-3.5 rounded-xl transition-all cursor-pointer group space-y-2 relative shadow-xs" 
            title="Ulas Audit Terbuka & Rekap LPLPO Kesehatan"
            id="node-audit"
          >
            <div className="flex justify-between items-start">
              <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider block">6. AUDIT & LPLPO</span>
              <div className="p-1.5 bg-fuchsia-500/20 text-fuchsia-400 rounded-lg group-hover:scale-110 transition-transform">
                <FileText className="w-4 h-4" />
              </div>
            </div>
            <div>
              <p className="font-bold text-slate-100 text-xs truncate">Laporan & Audit</p>
              <p className="text-[10px] text-slate-300 mt-1">LPLPO, Keuangan & Opname</p>
            </div>
            <div className="bg-fuchsia-500/10 text-fuchsia-300 font-bold text-[10px] px-2 py-0.5 rounded-full w-fit uppercase">
              7 Modul Laporan
            </div>
            <div className="absolute right-2 bottom-2 text-white/70 text-[10px] font-bold group-hover:text-white transition-colors">&rarr;</div>
          </div>

        </div>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" id="stats-grid">
        {isCommercial ? (
          <>
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between gap-3" id="stat-apotek">
              <div className="space-y-1 min-w-0">
                <span className="text-xs text-slate-500 font-medium block">Total Qty Fisik Stok Siap Jual</span>
                <h2 className="text-2xl font-bold text-slate-800 font-display tabular-nums flex items-baseline gap-1.5 flex-wrap">
                  <span>{metrics.totalItemsInApotek.toLocaleString('id-ID')}</span>
                  <span className="text-xs font-semibold text-slate-500">Pcs / Satuan</span>
                </h2>
                <p className="text-[11px] text-slate-400">Akumulasi jumlah fisik seluruh barang (FEFO)</p>
              </div>
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
                <Package className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between gap-3" id="stat-apotek-skus">
              <div className="space-y-1 min-w-0">
                <span className="text-xs text-slate-500 font-medium block">Jumlah Jenis Item Tersedia</span>
                <h2 className="text-2xl font-bold text-slate-800 font-display tabular-nums flex items-baseline gap-1.5 flex-wrap">
                  <span>{metrics.activeApotekSkusCount.toLocaleString('id-ID')}</span>
                  <span className="text-xs font-semibold text-slate-500">Jenis Obat / BMHP</span>
                </h2>
                <p className="text-[11px] text-slate-400">Dari {medicines.length} master • siap jual di Kasir</p>
              </div>
              <div className="p-3 bg-blue-50 text-blue-600 rounded-xl shrink-0">
                <Zap className="w-6 h-6" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between" id="stat-gudang">
              <div className="space-y-1">
                <span className="text-xs text-slate-500 font-medium">Stok Gudang Utama</span>
                <h2 className="text-2xl font-bold text-slate-800 font-display tabular-nums">
                  {metrics.totalItemsInGudang.toLocaleString('id-ID')}
                </h2>
                <p className="text-xs text-slate-300">Pcs sediaan farmasi</p>
              </div>
              <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                <Package className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between" id="stat-apotek">
              <div className="space-y-1">
                <span className="text-xs text-slate-500 font-medium">Stok Ruang Farmasi</span>
                <h2 className="text-2xl font-bold text-slate-800 font-display tabular-nums">
                  {metrics.totalItemsInApotek.toLocaleString('id-ID')}
                </h2>
                <p className="text-xs text-slate-300">Sedia dilayani ke pasien</p>
              </div>
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                <Zap className="w-6 h-6" />
              </div>
            </div>
          </>
        )}

        {isCommercial ? (
          <>
            <div onClick={() => onNavigateChange('kasir')} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between gap-3 cursor-pointer hover:border-indigo-200 transition-colors" id="stat-pos-count">
              <div className="space-y-1 min-w-0">
                <span className="text-xs text-slate-500 font-medium block">Transaksi Kasir ({activeMonthLabel})</span>
                <h2 className="text-2xl font-bold text-indigo-700 font-display tabular-nums flex items-baseline gap-1.5 flex-wrap">
                  <span>{metrics.monthlyPosSalesCount.toLocaleString('id-ID')}</span>
                  <span className="text-xs font-semibold text-indigo-400">Nota</span>
                </h2>
                <p className="text-[11px] text-slate-400">
                  Hari ini: {metrics.todayPosSalesCount} nota • reset otomatis awal bulan
                </p>
              </div>
              <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl shrink-0">
                <ShoppingCart className="w-6 h-6" />
              </div>
            </div>

            <div onClick={() => onNavigateChange('reports')} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between gap-3 cursor-pointer hover:border-emerald-200 transition-colors" id="stat-pos-revenue">
              <div className="space-y-1 min-w-0">
                <span className="text-xs text-slate-500 font-medium block">Omzet Bulan Ini ({activeMonthLabel})</span>
                <h2 className="text-xl font-bold text-emerald-700 font-display tabular-nums">
                  Rp {metrics.monthlyPosRevenue.toLocaleString('id-ID')}
                </h2>
                <p className="text-[11px] text-slate-400">
                  Otomatis Rp 0 tiap ganti bulan • Hari ini: Rp {metrics.todayPosRevenue.toLocaleString('id-ID')}
                </p>
              </div>
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
                <TrendingUp className="w-6 h-6" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between" id="stat-unit">
              <div className="space-y-1">
                <span className="text-xs text-slate-500 font-medium">Stok di Unit & Pustu</span>
                <h2 className="text-2xl font-bold text-slate-800 font-display">
                  {metrics.totalItemsInUnits.toLocaleString('id-ID')}
                </h2>
                <p className="text-xs text-slate-300">Cadangan di 9 sub-unit</p>
              </div>
              <div className="p-3 bg-violet-50 text-violet-600 rounded-xl">
                <ClipboardList className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between" id="stat-pending">
              <div className="space-y-1">
                <span className="text-xs text-slate-500 font-medium">Menunggu Verifikasi APJ</span>
                <h2 className="text-2xl font-bold text-amber-600 font-display">
                  {metrics.pendingAmpra}
                </h2>
                <p className="text-xs text-slate-300">Pengajuan Ampra Aktif</p>
              </div>
              <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
                <Bell className="w-6 h-6 animate-pulse" />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="dashboard-detail-grid">
        {/* Left Side: Alerts list & Date Control */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Expiration warning section */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden" id="exp-alerts-container">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <h3 className="font-semibold text-slate-800 font-display">Peringatan Masa Kadaluarsa</h3>
              </div>
              <span className="text-xs text-slate-500">{isCommercial ? 'Stok Apotek' : 'Gudang Utama'}</span>
            </div>

            <div className="p-5 space-y-5">
              
              {/* RED alerts (<= 6 Months) */}
              <div className="space-y-3" id="red-alerts-block">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-red-500 block animate-ping"></span>
                  <p className="text-sm font-bold text-red-600">Alaram Merah (Kadaluarsa &le; 6 Bulan)</p>
                </div>

                {expiryAlerts.red.length === 0 ? (
                  <div className="p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-300">
                    Tidak ada obat dalam kategori kritis (&le; 6 bulan)
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto pr-1">
                    {expiryAlerts.red.map((item, idx) => (
                      <div key={idx} className="bg-red-50/70 border border-red-100 p-3 rounded-xl flex items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-slate-800">{item.medicine.name}</p>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                            <span>Batch: <span className="font-mono text-slate-700 font-medium">{item.batchNo}</span></span>
                            <span>Exp: <span className="text-red-600 font-medium">{formatDateDdMmYyyy(item.expDate)}</span></span>
                            <span>Sumber: <span className="bg-slate-200/80 px-1.5 py-0.5 rounded text-[10px] font-bold text-slate-700">{item.medicine.unit}</span></span>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-semibold px-2 py-0.5 bg-red-100 text-red-800 rounded">
                            {item.qty} pcs
                          </span>
                          <p className="text-[10px] text-red-700 font-bold mt-1">
                            {item.monthsLeft <= 0 ? 'Sudah Expired' : `${item.monthsLeft} bln lagi`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* YELLOW alerts (7 - 12 Months) */}
              <div className="space-y-3" id="yellow-alerts-block">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-500 block"></span>
                  <p className="text-sm font-bold text-amber-600">Alaram Kuning (Kadaluarsa 7 Bulan - 1 Tahun)</p>
                </div>

                {expiryAlerts.yellow.length === 0 ? (
                  <div className="p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-300">
                    Tidak ada obat dalam kategori peringatan (7bln - 1th)
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto pr-1">
                    {expiryAlerts.yellow.map((item, idx) => (
                      <div key={idx} className="bg-amber-50/50 border border-amber-100 p-3 rounded-xl flex items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-slate-800">{item.medicine.name}</p>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                            <span>Batch: <span className="font-mono text-slate-700 font-medium">{item.batchNo}</span></span>
                            <span>Exp: <span className="text-amber-800 font-medium">{formatDateDdMmYyyy(item.expDate)}</span></span>
                            <span>Unit: <span className="bg-slate-200/80 px-1.5 py-0.5 rounded text-[10px] text-slate-700">{item.medicine.unit}</span></span>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-semibold px-2 py-0.5 bg-amber-100 text-amber-800 rounded">
                            {item.qty} pcs
                          </span>
                          <p className="text-[10px] text-amber-700 font-medium mt-1">
                            {item.monthsLeft} bln lagi
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>
          </div>

          {/* Pengingat Faktur PBF yang Akan Jatuh Tempo */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden" id="invoice-due-alerts-container">
            <div className="p-5 border-b border-slate-100 flex flex-wrap justify-between items-center gap-2 bg-slate-50">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-rose-600" />
                <div>
                  <h3 className="font-semibold text-slate-800 font-display">Pengingat Faktur yang Akan Jatuh Tempo</h3>
                  <p className="text-[11px] text-slate-500">Pemantauan jatuh tempo pembayaran faktur PBF (Status: Belum Lunas &amp; Cicilan)</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5" />
                  {invoiceDueAlerts.totalUnpaidCount} Faktur (Rp {invoiceDueAlerts.totalUnpaidAmount.toLocaleString('id-ID')})
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateChange('receipts')}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
                  id="btn-manage-due-invoices"
                >
                  Kelola Faktur &rarr;
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {/* Urgent / Overdue / <= 7 Days */}
              <div className="space-y-3" id="invoice-urgent-alerts-block">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-rose-500 block animate-ping"></span>
                    <p className="text-sm font-bold text-rose-600">Segera Jatuh Tempo / Lewat Tempo (&le; 7 Hari)</p>
                  </div>
                  <span className="text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md">
                    {invoiceDueAlerts.urgent.length} Faktur
                  </span>
                </div>

                {invoiceDueAlerts.urgent.length === 0 ? (
                  <div className="p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                    Tidak ada faktur PBF yang jatuh tempo dalam 7 hari ke depan.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 max-h-60 overflow-y-auto pr-1">
                    {invoiceDueAlerts.urgent.map((item) => (
                      <div
                        key={item.receipt.id}
                        onClick={() => onNavigateChange('receipts')}
                        className="bg-rose-50/70 hover:bg-rose-50 border border-rose-200 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-rose-200">
                              <Building2 className="w-3.5 h-3.5 text-rose-600" />
                              {item.pbfName}
                            </span>
                            <span className="font-mono text-xs font-bold text-rose-700">
                              No. Faktur: {item.receipt.documentNo}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              item.paymentStatus === 'Cicilan'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-rose-100 text-rose-800 border border-rose-300'
                            }`}>
                              {item.paymentStatus}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span>Tgl Terima: <strong className="text-slate-800">{formatDateDdMmYyyy(item.receipt.date)}</strong></span>
                            <span>Jatuh Tempo: <strong className="text-rose-700">{formatDateDdMmYyyy(item.dueDate)}</strong></span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900 font-mono">
                            Rp {item.invoiceAmount.toLocaleString('id-ID')}
                          </p>
                          <p className="text-[11px] font-bold text-rose-700 mt-0.5">
                            {item.daysLeft < 0
                              ? `Lewat ${Math.abs(item.daysLeft)} hari`
                              : item.daysLeft === 0
                                ? 'Jatuh Tempo Hari Ini!'
                                : `${item.daysLeft} hari lagi`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Upcoming 8 - 30 Days */}
              <div className="space-y-3" id="invoice-upcoming-alerts-block">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-amber-500 block"></span>
                    <p className="text-sm font-bold text-amber-600">Akan Jatuh Tempo (8 - 30 Hari ke Depan)</p>
                  </div>
                  <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md">
                    {invoiceDueAlerts.upcoming.length} Faktur
                  </span>
                </div>

                {invoiceDueAlerts.upcoming.length === 0 ? (
                  <div className="p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                    Tidak ada faktur PBF dalam rentang 8 - 30 hari ke depan.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 max-h-60 overflow-y-auto pr-1">
                    {invoiceDueAlerts.upcoming.map((item) => (
                      <div
                        key={item.receipt.id}
                        onClick={() => onNavigateChange('receipts')}
                        className="bg-amber-50/50 hover:bg-amber-50 border border-amber-200 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-amber-200">
                              <Building2 className="w-3.5 h-3.5 text-amber-600" />
                              {item.pbfName}
                            </span>
                            <span className="font-mono text-xs font-bold text-slate-700">
                              No. Faktur: {item.receipt.documentNo}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              item.paymentStatus === 'Cicilan'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-rose-100 text-rose-800 border border-rose-300'
                            }`}>
                              {item.paymentStatus}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span>Tgl Terima: <strong className="text-slate-800">{formatDateDdMmYyyy(item.receipt.date)}</strong></span>
                            <span>Jatuh Tempo: <strong className="text-amber-800">{formatDateDdMmYyyy(item.dueDate)}</strong></span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900 font-mono">
                            Rp {item.invoiceAmount.toLocaleString('id-ID')}
                          </p>
                          <p className="text-[11px] font-semibold text-amber-700 mt-0.5">
                            {item.daysLeft} hari lagi
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quick Guides for Roles workflow */}
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 space-y-4" id="guides-card">
            <h3 className="font-semibold text-slate-800 font-display flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-500" /> {isCommercial ? 'Alur Operasional Apotek Komersil' : 'Alur Verifikasi Sesuai Jobdesk'}
            </h3>
            {isCommercial ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
                <div className="p-3 bg-slate-50 rounded-xl">
                  <p className="font-bold text-slate-700 mb-1">Penerimaan PBF &amp; Margin Per Item</p>
                  <p className="leading-relaxed">Saat faktur PBF disimpan, stok barang beserta harga jual (margin atau harga jual bulat per item) langsung masuk ke Stok Apotek dan tersinkron ke Kasir POS tanpa perlu proses Ampra.</p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl">
                  <p className="font-bold text-slate-700 mb-1">Kasir POS &amp; Opname Tanpa Tutup Toko</p>
                  <p className="leading-relaxed">Transaksi Kasir POS dan Resep Dokter memotong Stok Apotek secara FEFO, sedangkan Stok Opname Live dapat dilakukan kapan saja saat jam buka toko.</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
                <div className="p-3 bg-slate-50 rounded-xl">
                  <p className="font-bold text-slate-700 mb-1">Gudang &rarr; Unit (Ampra)</p>
                  <p className="leading-relaxed">Ketika Unit melakukan Ampra, petugas gudang menyiapkan, kartu stok terpotong, dan saat diverifikasi Apoteker (APJ), stok langsung masuk di Unit secara otomatis.</p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl">
                  <p className="font-bold text-slate-700 mb-1">Pelayanan Resep Real-Time</p>
                  <p className="leading-relaxed">Pembuatan resep mengurangi stok Ruang Farmasi langsung saat itu juga, mencatat data pasien sebagai backup resep untuk transparansi pencarian dokter.</p>
                </div>
              </div>
            )}
          </div>

        </div>

        {/* Right Side: Charts and Trends */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Top Medicines Chart */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 space-y-4" id="top-meds-card">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-500" />
                <h3 className="font-semibold text-slate-800 font-display">{isCommercial ? 'Obat Terlaris & Terbanyak Keluar' : 'Obat Terbanyak Digunakan'}</h3>
              </div>
              
              {/* Period selector */}
              <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs" id="period-tabs">
                <button
                  onClick={() => setSelectedChartPeriod('month')}
                  className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${selectedChartPeriod === 'month' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Bulan Ini
                </button>
                <button
                  onClick={() => setSelectedChartPeriod('today')}
                  className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${selectedChartPeriod === 'today' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Hari Ini
                </button>
                <button
                  onClick={() => setSelectedChartPeriod('all')}
                  className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${selectedChartPeriod === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Semua
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-400">{isCommercial ? 'Total volume penjualan Kasir POS & resep dokter di Apotek' : 'Total volume pemakaian resep apotek ditambah log unit'}</p>

            {topMedicines.length === 0 ? (
              <div className="p-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-center text-sm text-slate-300 flex flex-col items-center justify-center gap-2">
                <Package className="w-10 h-10 text-slate-200" />
                <p>Belum ada data pemakaian dalam periode terpilih.</p>
              </div>
            ) : (
              <div className="space-y-4 pt-2" id="chart-bars-list">
                {topMedicines.map((med, index) => {
                  const pct = Math.max(8, Math.round((med.qty / maxUsageQty) * 100));
                  return (
                    <div key={med.id} className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs font-medium">
                        <div className="flex items-center gap-1.5 text-slate-700 truncate max-w-[70%]">
                          <span className="w-5 h-5 flex items-center justify-center bg-slate-100 text-slate-600 rounded-full text-[10px] font-bold">
                            #{index + 1}
                          </span>
                          <span className="truncate">{med.name}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="font-bold text-slate-800">{med.qty}</span>
                          <span className="text-slate-300 text-[10px]">pcs</span>
                        </div>
                      </div>
                      
                      <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            med.isNarkotikaPsikotropika 
                              ? 'bg-amber-500' 
                              : med.type === 'paten' 
                                ? 'bg-blue-600' 
                                : 'bg-emerald-600'
                          }`}
                          style={{ width: `${pct}%` }}
                        ></div>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-300">
                        <span>{med.type === 'generik' ? 'Generik' : 'Paten'} {med.isNarkotikaPsikotropika && '• Napza'}</span>
                        <span>{pct}% Vol</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1 justify-center text-[11px] text-slate-500 font-medium bg-slate-50 -mx-5 -mb-5 p-3 rounded-b-2xl">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-600 block"></span> Generik Biasa</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-blue-600 block"></span> Paten Biasa</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-500 block"></span> Narkotika/Psikotropika</span>
            </div>
          </div>

          {/* Quick Stats overview of Active Patient Care */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 space-y-4" id="recent-prescription-stats">
            <h3 className="font-semibold text-slate-800 font-display text-sm flex items-center gap-2">
              <FileText className="w-4.5 h-4.5 text-blue-500" /> Pelayanan Resep Farmasi ({formatDateDdMmYyyy(systemDate)})
            </h3>
            
            <div className="grid grid-cols-2 gap-4 text-center">
              <div className="p-3 bg-slate-50 rounded-xl">
                <span className="text-2xl font-bold text-slate-800 font-display">
                  {prescriptions.filter(p => p.date === systemDate).length}
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">Resep Hari Ini</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl">
                <span className="text-2xl font-bold text-slate-800 font-display">
                  {prescriptions.filter(p => p.date === systemDate && p.type === 'Rawat Jalan').length}
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">Rawat Jalan</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button 
                onClick={() => onNavigateChange('apotek')}
                className="w-full py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-all block text-center"
              >
                {isCommercial ? 'Layanan Resep \u2192' : 'Resep & e-Puskesmas \u2192'}
              </button>
              {isCommercial ? (
                <button 
                  onClick={() => onNavigateChange('kasir')}
                  className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-1.5"
                >
                  <ShoppingCart className="w-3.5 h-3.5" /> Kasir &amp; POS ({metrics.monthlyPosSalesCount})
                </button>
              ) : (
                <button 
                  onClick={() => onNavigateChange('satellites')}
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-1.5"
                >
                  <Activity className="w-3.5 h-3.5" /> Pemakaian Unit ({usages.length})
                </button>
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
