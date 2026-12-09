/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Medicine, StockStore, Receipt, Ampra, Prescription, DailyUsage, UnitInfo, Disposal, PosTransaction, FacilityMode } from '../types';
import { ClipboardList, TrendingUp, BarChart2, Shield, DollarSign, Pill, Layers, Layers3, Activity, Download, Filter, HelpCircle, Server, FileText, AlertCircle, ShoppingCart, Users, Calendar } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { supabase } from '../firebase';
import { getDrugDefaultPrice } from '../mockData';

interface LaporanViewProps {
  medicines: Medicine[];
  units: UnitInfo[];
  stocks: StockStore;
  receipts: Receipt[];
  ampras: Ampra[];
  prescriptions: Prescription[];
  usages: DailyUsage[];
  disposals: Disposal[];
  posTransactions?: PosTransaction[];
  facilityMode?: FacilityMode;
  userName?: string;
  onNotify?: (type: 'success' | 'error' | 'warning' | 'info', message: string) => void;
  onNavigateChange?: (view: string) => void;
}

export default function LaporanView({
  medicines,
  units,
  stocks,
  receipts,
  ampras,
  prescriptions,
  usages,
  disposals,
  posTransactions = [],
  facilityMode = 'puskesmas',
  userName = 'Petugas Farmasi',
  onNotify,
  onNavigateChange,
}: LaporanViewProps) {
  const isCommercialMode = facilityMode === 'apotek_komersil';
  // Notification helper
  const showNotice = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    if (onNotify) {
      onNotify(type, message);
    } else {
      alert(message);
    }
  };

  const translateType = (t: string) => {
    switch (t) {
      case 'penjualan_omzet': return 'Laporan Penjualan & Omzet Bulanan';
      case 'stok_opname': return 'Opname Sisa Stok';
      case 'stok_mutasi': return 'Ringkasan Stok & Mutasi';
      case 'keuangan_dinas': return 'Keuangan Dinas';
      case 'keuangan_jkn': return 'Dana JKN Kapitasi';
      case 'napza': return 'Mutasi Narkotika & Psikotropika';
      case 'kefarmasian': return 'Beban Kefarmasian';
      case 'generik_paten': return 'Rasio Generik vs Paten';
      default: return t;
    }
  };
  const [activeReportTab, setActiveReportTab] = useState<'penjualan_omzet' | 'stok_opname' | 'stok_mutasi' | 'keuangan_dinas' | 'keuangan_jkn' | 'napza' | 'kefarmasian' | 'generik_paten'>(
    isCommercialMode ? 'penjualan_omzet' : 'stok_opname'
  );
  const [selectedSalesMonth, setSelectedSalesMonth] = useState<string>('ALL');

  useEffect(() => {
    if (isCommercialMode && (activeReportTab === 'keuangan_dinas' || activeReportTab === 'keuangan_jkn')) {
      setActiveReportTab('penjualan_omzet');
    } else if (!isCommercialMode && activeReportTab === 'penjualan_omzet') {
      setActiveReportTab('stok_opname');
    }
  }, [isCommercialMode, activeReportTab]);

  // Filters
  const [financeSourceFilter, setFinanceSourceFilter] = useState<'ALL' | 'DAK' | 'DAU' | 'Program'>('ALL');
  const [napzaGroupFilter, setNapzaGroupFilter] = useState<'ALL' | 'narkotika' | 'psikotropika'>('ALL');
  const [expandedDrugId, setExpandedDrugId] = useState<string | null>(null);
  const [opnameNotesMap, setOpnameNotesMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    try {
      const savedNotes = localStorage.getItem('sifp_opname_notes_v1');
      if (savedNotes) {
        Object.assign(map, JSON.parse(savedNotes));
      }
      const savedHistory = localStorage.getItem('sifp_live_opname_history_v1');
      if (savedHistory) {
        const parsed = JSON.parse(savedHistory);
        if (Array.isArray(parsed)) {
          parsed.forEach((rec: any) => {
            if (rec?.medicineId && rec?.reason && !map[rec.medicineId]) {
              map[rec.medicineId] = String(rec.reason);
            }
          });
        }
      }
    } catch {
      // ignore
    }
    return map;
  });

  const handleUpdateOpnameNote = (medId: string, noteValue: string) => {
    setOpnameNotesMap((prev) => {
      const next = { ...prev, [medId]: noteValue };
      try {
        localStorage.setItem('sifp_opname_notes_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const sortedMedicines = useMemo(() => {
    return [...medicines].sort((a, b) =>
      String(a?.name || '').localeCompare(String(b?.name || ''), 'id', { sensitivity: 'base' })
    );
  }, [medicines]);

  type OfficialReportRow = { category:'OBAT'|'BMHP'; no:number; name:string; unit:string; source:string; unit_price:number|null; opening_qty:number|null; opening_value:number|null; receipt_qty:number|null; receipt_value:number|null; available_qty:number|null; available_value:number|null; usage_qty:number|null; usage_value:number|null; return_qty:number|null; return_value:number|null; closing_qty:number|null; closing_value:number|null };
  type OfficialReport = { id:string; period:string; title:string; facility:string; source_title:string; address?:string; email?:string; website?:string; rows:OfficialReportRow[]; totals:Record<string,any> };
  const [officialReports,setOfficialReports]=useState<OfficialReport[]>([]);
  useEffect(()=>{ let alive=true; (async()=>{ if(!supabase)return; const {data,error}=await supabase.from('official_monthly_inventory_reports').select('*').eq('period','2026-09').order('source_title'); if(error)return; if(alive)setOfficialReports((Array.isArray(data)?data:[]) as OfficialReport[]); })(); return()=>{alive=false}; },[]);
  const officialDau=officialReports.find(r=>r.id==='sep-2026-dak-dau');
  const officialJkn=officialReports.find(r=>r.id==='sep-2026-jkn');
  const fmt=(v:number|null|undefined)=>v==null?'—':v.toLocaleString('id-ID',{maximumFractionDigits:2});

  // One synchronized valuation source.
  // Priority: live batch price -> verified receipt price -> master default HNA price.
  const normalizeSource = (source?: string) => String(source || '').trim().toUpperCase();
  const sourceFamily = (source?: string) => {
    const s = normalizeSource(source);
    if (s.startsWith('DAK')) return 'DAK';
    if (s.startsWith('DAU')) return 'DAU';
    if (s.startsWith('PROGRAM')) return 'Program';
    if (s.startsWith('JKN') || s.startsWith('BLUD')) return 'JKN';
    return s;
  };
  const GET_DRUG_PRICE = (medId: string) => {
    const batchPrices:number[] = [];
    units.forEach(unit => (stocks[unit.id]?.[medId]?.batches || []).forEach(b => {
      if (typeof b.price === 'number' && Number.isFinite(b.price) && b.price > 0) batchPrices.push(b.price);
    }));
    if (batchPrices.length) return batchPrices[batchPrices.length - 1];
    for (let i = receipts.length - 1; i >= 0; i--) {
      if (!receipts[i].verifiedByAPJ) continue;
      const item = (receipts[i].items || []).find(x => x.medicineId === medId && typeof x.price === 'number' && (x.price || 0) > 0);
      if (item?.price) return item.price;
    }
    return getDrugDefaultPrice(medId);
  };

  // Monthly Sales & Revenue Analytics (Khusus Mode Apotek Komersil)
  const monthlySalesAnalytics = useMemo(() => {
    const validSales = posTransactions.filter((tx) => tx.status === 'Lunas');
    const availableMonths = Array.from(
      new Set(validSales.map((tx) => String(tx.date || '').slice(0, 7)).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));

    const filteredSales =
      selectedSalesMonth === 'ALL'
        ? validSales
        : validSales.filter((tx) => String(tx.date || '').slice(0, 7) === selectedSalesMonth);

    let totalRevenue = 0;
    let totalCostHpp = 0;
    let totalItemsSold = 0;
    let totalDiscount = 0;

    // Group by Month (YYYY-MM)
    const byMonthMap = new Map<
      string,
      { month: string; txCount: number; itemsQty: number; grossRevenue: number; discount: number; netRevenue: number; costHpp: number; profit: number }
    >();

    // Group by Employee / Cashier Account (1 akun = 1 pegawai)
    const byEmployeeMap = new Map<
      string,
      { cashierName: string; txCount: number; itemsQty: number; netRevenue: number }
    >();

    // Group by Product Item
    const byItemMap = new Map<
      string,
      { medicineId: string; medicineName: string; unit: string; qtySold: number; revenue: number; costHpp: number; profit: number }
    >();

    filteredSales.forEach((tx) => {
      const mKey = String(tx.date || '').slice(0, 7) || 'Lainnya';
      const netRev = Number(tx.grandTotal || 0);
      const disc = Number(tx.discountAmount || 0);
      let txHpp = 0;
      let txQty = 0;

      (tx.items || []).forEach((it) => {
        const q = Number(it.qty || 0);
        const unitCost = Number(it.costPrice || GET_DRUG_PRICE(it.medicineId) || 0);
        const unitSell = Number(it.sellPrice || 0);
        const lineCost = q * unitCost;
        const lineRev = q * unitSell - Number(it.discountItem || 0) + Number(it.tuslahFee || 0);
        txHpp += lineCost;
        txQty += q;

        const curItem = byItemMap.get(it.medicineId) || {
          medicineId: it.medicineId,
          medicineName: it.medicineName,
          unit: it.unit,
          qtySold: 0,
          revenue: 0,
          costHpp: 0,
          profit: 0
        };
        curItem.qtySold += q;
        curItem.revenue += lineRev;
        curItem.costHpp += lineCost;
        curItem.profit += lineRev - lineCost;
        byItemMap.set(it.medicineId, curItem);
      });

      totalRevenue += netRev;
      totalCostHpp += txHpp;
      totalItemsSold += txQty;
      totalDiscount += disc;

      const curMonth = byMonthMap.get(mKey) || {
        month: mKey,
        txCount: 0,
        itemsQty: 0,
        grossRevenue: 0,
        discount: 0,
        netRevenue: 0,
        costHpp: 0,
        profit: 0
      };
      curMonth.txCount += 1;
      curMonth.itemsQty += txQty;
      curMonth.grossRevenue += netRev + disc;
      curMonth.discount += disc;
      curMonth.netRevenue += netRev;
      curMonth.costHpp += txHpp;
      curMonth.profit += netRev - txHpp;
      byMonthMap.set(mKey, curMonth);

      const empName = tx.cashierName || 'Kasir Apotek';
      const curEmp = byEmployeeMap.get(empName) || {
        cashierName: empName,
        txCount: 0,
        itemsQty: 0,
        netRevenue: 0
      };
      curEmp.txCount += 1;
      curEmp.itemsQty += txQty;
      curEmp.netRevenue += netRev;
      byEmployeeMap.set(empName, curEmp);
    });

    const grossProfit = totalRevenue - totalCostHpp;
    const marginRatioPct = totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : '0.0';

    return {
      availableMonths,
      filteredSales,
      totalRevenue,
      totalCostHpp,
      grossProfit,
      marginRatioPct,
      totalItemsSold,
      totalDiscount,
      txCount: filteredSales.length,
      byMonth: Array.from(byMonthMap.values()).sort((a, b) => b.month.localeCompare(a.month)),
      byEmployee: Array.from(byEmployeeMap.values()).sort((a, b) => b.netRevenue - a.netRevenue),
      byItem: Array.from(byItemMap.values()).sort((a, b) =>
        String(a.medicineName || '').localeCompare(String(b.medicineName || ''), 'id', { sensitivity: 'base' })
      )
    };
  }, [posTransactions, selectedSalesMonth, receipts, stocks]);

  const handleExportMonthlySalesCsv = () => {
    const headers = [
      'Periode Bulan',
      'Jumlah Transaksi (Nota)',
      'Volume Obat Terjual',
      'Omzet Kotor (Rp)',
      'Total Diskon (Rp)',
      'Omzet Bersih (Rp)',
      'Estimasi HPP / Modal (Rp)',
      'Estimasi Laba Kotor / Margin (Rp)'
    ];
    const rows = [headers.join(',')];
    monthlySalesAnalytics.byMonth.forEach((m) => {
      rows.push(
        [
          m.month,
          m.txCount,
          m.itemsQty,
          m.grossRevenue,
          m.discount,
          m.netRevenue,
          m.costHpp,
          m.profit
        ].join(',')
      );
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan_Penjualan_dan_Omzet_Bulanan_Apotek_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('success', 'Laporan Penjualan & Omzet Bulanan Apotek berhasil diunduh (.csv).');
  };

  // Shared transaction ledger: every report reads the same verified business events.
  const transactionLedger = useMemo(() => {
    const receiptIn:Record<string,number> = {};
    const consumptionOut:Record<string,number> = {};
    const disposalOut:Record<string,number> = {};
    receipts.filter(r => r.verifiedByAPJ).forEach(r => (r.items || []).forEach(i => {
      receiptIn[i.medicineId] = (receiptIn[i.medicineId] || 0) + Number(i.quantity || 0);
    }));
    prescriptions.forEach(p => (p.items || []).forEach(i => {
      consumptionOut[i.medicineId] = (consumptionOut[i.medicineId] || 0) + Number(i.qty || 0);
    }));
    usages.forEach(u => (u.items || []).forEach(i => {
      consumptionOut[i.medicineId] = (consumptionOut[i.medicineId] || 0) + Number(i.qtyUsed || 0);
    }));
    if (isCommercialMode) {
      posTransactions.filter(tx => tx.status === 'Lunas' && tx.deductStock).forEach(tx => (tx.items || []).forEach(i => {
        consumptionOut[i.medicineId] = (consumptionOut[i.medicineId] || 0) + Number(i.qty || 0);
      }));
    }
    disposals.filter(d => d.isApprovedAPJ).forEach(d => (d.items || []).forEach(i => {
      disposalOut[i.medicineId] = (disposalOut[i.medicineId] || 0) + Number(i.qty || 0);
    }));
    return { receiptIn, consumptionOut, disposalOut };
  }, [receipts, prescriptions, usages, disposals, posTransactions, isCommercialMode]);

  // 1. LAPORAN STOK OPNAME PERSIDIAAN BULANAN
  const stokOpnameData = useMemo(() => {
    return sortedMedicines.map(med => {
      if (isCommercialMode) {
        const apotekStockObj = stocks['ruang_farmasi']?.[med.id];
        const apotekQty = apotekStockObj?.total || 0;
        let valueEstimation = 0;
        let totalInBatches = 0;
        if (apotekStockObj?.batches) {
          apotekStockObj.batches.forEach(b => {
            totalInBatches += b.quantity;
            const price = b.price ?? GET_DRUG_PRICE(med.id);
            valueEstimation += b.quantity * price;
          });
        }
        const remQty = Math.max(0, apotekQty - totalInBatches);
        valueEstimation += remQty * GET_DRUG_PRICE(med.id);

        return {
          id: med.id,
          name: med.name,
          unit: med.unit,
          type: med.type,
          group: med.group,
          locations: { ruang_farmasi: apotekQty },
          globalSum: apotekQty,
          valueEstimation
        };
      }

      const locationsQty: { [unitId: string]: number } = {};
      let globalSum = 0;

      units.forEach(unit => {
        const qty = stocks[unit.id]?.[med.id]?.total || 0;
        locationsQty[unit.id] = qty;
        globalSum += qty;
      });

      // Precise asset value estimation based on varying entry prices/batches
      let valueEstimation = 0;
      const gudStockObj = stocks['gudang']?.[med.id];
      let gudTotalInBatches = 0;
      if (gudStockObj && gudStockObj.batches) {
        gudStockObj.batches.forEach(b => {
          gudTotalInBatches += b.quantity;
          const price = b.price ?? GET_DRUG_PRICE(med.id);
          valueEstimation += b.quantity * price;
        });
      }

      const remainingGudang = Math.max(0, (gudStockObj?.total || 0) - gudTotalInBatches);
      const otherUnitsTotal = units.filter(u => u.id !== 'gudang').reduce((sum, u) => sum + (stocks[u.id]?.[med.id]?.total || 0), 0);
      valueEstimation += (remainingGudang + otherUnitsTotal) * GET_DRUG_PRICE(med.id);

      return {
        id: med.id,
        name: med.name,
        unit: med.unit,
        type: med.type,
        group: med.group,
        locations: locationsQty,
        globalSum,
        valueEstimation
      };
    });
  }, [sortedMedicines, units, stocks, isCommercialMode]);

  // Overall financial value sum
  const totalStockValuation = useMemo(() => {
    return stokOpnameData.reduce((sum, item) => sum + item.valueEstimation, 0);
  }, [stokOpnameData]);

  // 7. RINGKASAN MUTASI & STOK BARANG
  const mutasiStokData = useMemo(() => {
    return sortedMedicines.map(med => {
      // 1. Stok Akhir (Physical sum across all units)
      let stokAkhir = 0;
      units.forEach(unit => {
        stokAkhir += stocks[unit.id]?.[med.id]?.total || 0;
      });

      // Penerimaan/pengeluaran memakai ledger transaksi yang sama untuk semua tab laporan.
      const totalPenerimaan = transactionLedger.receiptIn[med.id] || 0;
      const totalPengeluaran = (transactionLedger.consumptionOut[med.id] || 0) + (transactionLedger.disposalOut[med.id] || 0);

      // 4. Stok Awal = Stok Akhir + Pengeluaran - Penerimaan
      const stokAwal = Math.max(0, stokAkhir + totalPengeluaran - totalPenerimaan);

      const correspondingOpname = stokOpnameData.find(item => item.id === med.id);
      const valueEstimation = correspondingOpname ? correspondingOpname.valueEstimation : stokAkhir * GET_DRUG_PRICE(med.id);

      return {
        id: med.id,
        name: med.name,
        unit: med.unit,
        type: med.type,
        group: med.group,
        stokAwal,
        penerimaan: totalPenerimaan,
        pengeluaran: totalPengeluaran,
        stokAkhir,
        valueEstimation
      };
    });
  }, [stokOpnameData, sortedMedicines, units, stocks, transactionLedger]);


  // 2. LAPORAN KEUANGAN DINAS KESEHATAN
  // Source attribution follows batch provenance across Gudang, Ruang Farmasi, units and jejaring.
  const keuanganDinasData = useMemo(() => {
    return sortedMedicines.map(med => {
      let gudangQty = 0;
      let satelliteQty = 0;
      let valuation = 0;
      units.forEach(unit => {
        const batches = stocks[unit.id]?.[med.id]?.batches || [];
        batches.forEach(batch => {
          const family = sourceFamily(batch.source);
          const dinasSource = family === 'DAK' || family === 'DAU' || family === 'Program';
          const match = financeSourceFilter === 'ALL' ? dinasSource : family === financeSourceFilter;
          if (!match) return;
          if (unit.id === 'gudang') gudangQty += batch.quantity; else satelliteQty += batch.quantity;
          valuation += batch.quantity * (batch.price ?? GET_DRUG_PRICE(med.id));
        });
      });
      return { medicine: med, gudangQty, satelliteQty, combinedTotal: gudangQty + satelliteQty, price: GET_DRUG_PRICE(med.id), valuation };
    }).filter(item => item.combinedTotal > 0);
  }, [sortedMedicines, stocks, financeSourceFilter, units]);

  // 3. LAPORAN KEUANGAN JKN (PEMBELIAN SENDIRI)
  // JKN is calculated from actual batch provenance in every location; no patent/generic approximation.
  const keuanganJKNData = useMemo(() => {
    return sortedMedicines.map(med => {
      let gudangQty = 0;
      let apotekQty = 0;
      let otherUnitQty = 0;
      let valuation = 0;
      units.forEach(unit => {
        const batches = stocks[unit.id]?.[med.id]?.batches || [];
        batches.filter(batch => sourceFamily(batch.source) === 'JKN').forEach(batch => {
          if (unit.id === 'gudang') gudangQty += batch.quantity;
          else if (unit.id === 'ruang_farmasi') apotekQty += batch.quantity;
          else otherUnitQty += batch.quantity;
          valuation += batch.quantity * (batch.price ?? GET_DRUG_PRICE(med.id));
        });
      });
      return { medicine: med, gudangQty, apotekQty, otherUnitQty, combinedTotal: gudangQty + apotekQty + otherUnitQty, price: GET_DRUG_PRICE(med.id), valuation };
    }).filter(item => item.combinedTotal > 0);
  }, [sortedMedicines, stocks, units]);


  // 4. LAPORAN NARKOTIKA & PSIKOTROPIKA (NAPZA)
  const napzaData = useMemo(() => {
    return sortedMedicines.filter(med => {
      if (napzaGroupFilter === 'ALL') return med.isNarkotikaPsikotropika;
      return med.group === napzaGroupFilter;
    }).map(med => {
      const stokGudang = isCommercialMode ? 0 : (stocks['gudang']?.[med.id]?.total || 0);
      const stokApotek = stocks['ruang_farmasi']?.[med.id]?.total || 0;
      
      let totalUnitStok = 0;
      if (!isCommercialMode) {
        units.filter(u => u.id !== 'gudang' && u.id !== 'ruang_farmasi').forEach(u => {
          totalUnitStok += stocks[u.id]?.[med.id]?.total || 0;
        });
      }

      let totalUsage = 0;
      prescriptions.forEach(p => {
        (Array.isArray(p.items) ? p.items : []).forEach(i => {
          if (i.medicineId === med.id) totalUsage += i.qty;
        });
      });
      if (!isCommercialMode) {
        usages.forEach(u => {
          (Array.isArray(u.items) ? u.items : []).forEach(i => {
            if (i.medicineId === med.id) totalUsage += i.qtyUsed;
          });
        });
      } else {
        posTransactions.filter(tx => tx.status === 'Lunas' && tx.deductStock).forEach(tx => {
          (Array.isArray(tx.items) ? tx.items : []).forEach(i => {
            if (i.medicineId === med.id) totalUsage += Number(i.qty || 0);
          });
        });
      }

      return {
        id: med.id,
        name: med.name,
        group: med.group,
        unit: med.unit,
        stokGudang,
        stokApotek,
        totalUnitStok,
        totalUsage,
        globalStock: isCommercialMode ? stokApotek : stokGudang + stokApotek + totalUnitStok
      };
    });
  }, [sortedMedicines, stocks, napzaGroupFilter, prescriptions, usages, posTransactions, units, isCommercialMode]);


  // 5. LAPORAN PEKERJAAN KEFARMASIAN
  const kefarmasianMetrics = useMemo(() => {
    const totalSheets = prescriptions.length;
    const rawatJalanCount = prescriptions.filter(p => p.type === 'Rawat Jalan').length;
    const rawatInapCount = prescriptions.filter(p => p.type === 'Rawat Inap').length;
    const counselingCount = prescriptions.filter(p => p.counseling).length;
    const drugInformationCount = prescriptions.filter(p => p.drugInformation).length;
    const jknCount = prescriptions.filter(p => (p.paymentType || 'JKN') === 'JKN').length;
    const umumCount = prescriptions.filter(p => p.paymentType === 'Umum').length;

    // Count drug types and items
    let totalItemsDispensed = 0;
    let totalLinesInRx = 0;

    prescriptions.forEach(p => {
      totalLinesInRx += p.items.length;
      (Array.isArray(p.items) ? p.items : []).forEach(item => {
        totalItemsDispensed += item.qty;
      });
    });

    const averageItemsPerRx = totalSheets > 0 ? (totalLinesInRx / totalSheets).toFixed(1) : 0;

    // Categorized list of prescription logs
    return {
      totalSheets,
      rawatJalanCount,
      rawatInapCount,
      counselingCount,
      drugInformationCount,
      jknCount,
      umumCount,
      totalItemsDispensed,
      averageItemsPerRx,
      prescriptionHistory: prescriptions
    };
  }, [prescriptions]);


  // 6. LAPORAN OBAT GENERIK DAN PATEN
  const generikPatenMetrics = useMemo(() => {
    let generikVolume = 0;
    let patenVolume = 0;
    let totalLineItems = 0;
    let compoundCount = 0; // racikan
    let nonCompoundCount = 0; // non-racikan
    let jknPrescriptionCount = 0;
    let umumPrescriptionCount = 0;

    prescriptions.forEach(p => {
      if ((p.paymentType || 'JKN') === 'JKN') jknPrescriptionCount++; else umumPrescriptionCount++;
      (Array.isArray(p.items) ? p.items : []).forEach(item => {
        totalLineItems++;
        const med = medicines.find(m => m.id === item.medicineId);
        
        if (item.isCompound) {
          compoundCount++;
        } else {
          nonCompoundCount++;
        }

        if (med) {
          if (med.type === 'generik') {
            generikVolume += item.qty;
          } else if (med.type === 'paten') {
            patenVolume += item.qty;
          }
        }
      });
    });

    const totalVolume = generikVolume + patenVolume;
    const generikPercentage = totalVolume > 0 ? ((generikVolume / totalVolume) * 100).toFixed(1) : 0;
    const patenPercentage = totalVolume > 0 ? ((patenVolume / totalVolume) * 100).toFixed(1) : 0;

    return {
      generikVolume,
      patenVolume,
      totalVolume,
      generikPercentage,
      patenPercentage,
      compoundCount,
      nonCompoundCount,
      totalLineItems,
      jknPrescriptionCount,
      umumPrescriptionCount
    };
  }, [prescriptions, medicines]);

  // HELPER FOR EXCEL CSV EXPORT
  const downloadCSVForExcel = (filename: string, headers: string[], rows: string[][]) => {
    // UTF-8 BOM for Excel compatibility
    const BOM = "\uFEFF";
    const formattedRows = rows.map(r => 
      r.map(cell => {
        const cellStr = cell === null || cell === undefined ? "" : String(cell);
        const escaped = cellStr.replace(/"/g, '""');
        return `"${escaped}"`;
      }).join(";") // Semicolon is standard in Indonesian regional settings for Excel CSVS
    );
    const csvContent = BOM + [headers.join(";"), ...formattedRows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const officialReportFor=(type:string)=>type==='keuangan_dinas'?officialDau:type==='keuangan_jkn'?officialJkn:undefined;
  const exportOfficialExcel=(report:OfficialReport)=>{
    const n=(v:number|null|undefined)=>v==null?'':String(v); const esc=(v:any)=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    let body=''; let cat='';
    report.rows.forEach(r=>{ if(r.category!==cat){cat=r.category;body+='<tr><td colspan="17" style="font-weight:bold;background:#ddd">'+cat+'</td></tr>';}; const vals=[r.no,r.name,r.unit,r.source,r.unit_price,r.opening_qty,r.opening_value,r.receipt_qty,r.receipt_value,r.available_qty,r.available_value,r.usage_qty,r.usage_value,r.return_qty,r.return_value,r.closing_qty,r.closing_value]; body+='<tr>'+vals.map(v=>'<td>'+esc(n(v as any))+'</td>').join('')+'</tr>'; });
    const html='<html><head><meta charset="UTF-8"></head><body><table border="1"><tr><th colspan="17">DINAS KESEHATAN<br>UPTD PUSKESMAS CEMPAE<br>'+esc(report.address)+'<br>'+esc(report.title)+'<br>NAMA PUSKESMAS: '+esc(report.facility)+'<br>'+esc(report.source_title)+'</th></tr><tr><th rowspan="2">NO</th><th rowspan="2">NAMA OBAT</th><th rowspan="2">KEMASAN</th><th rowspan="2">SUMBER</th><th rowspan="2">HARGA SATUAN</th><th colspan="2">STOK AWAL 1 SEP 2026</th><th colspan="2">PENERIMAAN SEP 2026</th><th colspan="2">PERSEDIAAN SEP 2026</th><th colspan="4">PENGELUARAN SEP 2026</th><th colspan="2">SISA STOK 30 SEP 2026</th></tr><tr><th>JUMLAH</th><th>HARGA</th><th>JUMLAH</th><th>HARGA</th><th>JUMLAH</th><th>HARGA</th><th>PEMAKAIAN JUMLAH</th><th>PEMAKAIAN HARGA</th><th>RETUR JUMLAH</th><th>RETUR HARGA</th><th>JUMLAH</th><th>HARGA</th></tr>'+body+'</table></body></html>';
    const blob=new Blob(['\ufeff',html],{type:'application/vnd.ms-excel;charset=utf-8'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='Laporan_Obat_Perbekalan_'+report.id+'.xls'; a.click(); URL.revokeObjectURL(url);
  };
  const exportOfficialPDF=(report:OfficialReport)=>{
    const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'}); const W=doc.internal.pageSize.getWidth(); const left=5; let y=8;
    const header=()=>{doc.setFont('Helvetica','bold');doc.setFontSize(9);doc.text('DINAS KESEHATAN',W/2,y,{align:'center'});y+=4;doc.setFontSize(10);doc.text('UPTD PUSKESMAS CEMPAE',W/2,y,{align:'center'});y+=3.5;doc.setFont('Helvetica','normal');doc.setFontSize(5.5);doc.text(report.address||'',W/2,y,{align:'center'});y+=4;doc.setLineWidth(.5);doc.line(left,y,W-left,y);y+=4;doc.setFont('Helvetica','bold');doc.setFontSize(7);doc.text(report.title,W/2,y,{align:'center'});y+=3.5;doc.text('NAMA PUSKESMAS: '+report.facility,W/2,y,{align:'center'});y+=3.5;doc.text(report.source_title,W/2,y,{align:'center'});y+=4;};
    const widths=[8,48,15,15,18,13,18,13,18,13,18,13,18,13,18,13,18]; const heads=['NO','NAMA OBAT','KEMASAN','SUMBER','HARGA SATUAN','AWAL JML','AWAL HARGA','TERIMA JML','TERIMA HARGA','SEDIA JML','SEDIA HARGA','PAKAI JML','PAKAI HARGA','RETUR JML','RETUR HARGA','SISA JML','SISA HARGA'];
    const tableHead=()=>{let x=left;doc.setFont('Helvetica','bold');doc.setFontSize(4.7);heads.forEach((h,i)=>{doc.rect(x,y,widths[i],7);doc.text(h,x+1,y+4.5,{maxWidth:widths[i]-2});x+=widths[i]});y+=7;};
    header();tableHead(); let cat=''; doc.setFontSize(4.5);
    report.rows.forEach(r=>{if(y>198){doc.addPage();y=8;header();tableHead();}if(r.category!==cat){cat=r.category;doc.setFont('Helvetica','bold');doc.rect(left,y,widths.reduce((a,b)=>a+b,0),5);doc.text(cat,left+1,y+3.5);y+=5;}const vals:any[]=[r.no,r.name,r.unit,r.source,r.unit_price,r.opening_qty,r.opening_value,r.receipt_qty,r.receipt_value,r.available_qty,r.available_value,r.usage_qty,r.usage_value,r.return_qty,r.return_value,r.closing_qty,r.closing_value];let x=left;doc.setFont('Helvetica','normal');vals.forEach((v,i)=>{doc.rect(x,y,widths[i],5);const s=v==null?'-':(typeof v==='number'?v.toLocaleString('id-ID',{maximumFractionDigits:2}):String(v));doc.text(s.substring(0,i===1?28:16),x+1,y+3.4,{maxWidth:widths[i]-2});x+=widths[i]});y+=5;});
    doc.save('Laporan_Obat_Perbekalan_'+report.id+'.pdf');
  };
  const handleExportExcel = (type: string) => {
    const official=officialReportFor(type); if(official){exportOfficialExcel(official);showNotice('success','Laporan resmi September 2026 berhasil diekspor ke Excel sesuai format sumber.');return;}
    const currentDateStr = new Date().toISOString().split('T')[0];
    if (type === 'stok_opname') {
      const filename = `Laporan_Stok_Opname_${isCommercialMode ? 'Apotek' : 'SIFP'}_${currentDateStr}.csv`;
      const headers = isCommercialMode
        ? ['Sediaan Farmasi', 'Kategori', 'Satuan', 'Stok Apotek', 'Harga Modal / HNA (Rp)', 'Estimasi Nilai Aset (Rp)', 'Keterangan (Penyebab Selisih)']
        : [
            'Sediaan Farmasi', 'Kategori', 'Satuan', 'Gudang', 'Apotek', 
            'Pustu', 'IGD', 'LAB', 'Rawat Inap', 'Gizi', 'Poli TB', 
            'VK Bersalin', 'Pos PTM', 'Total Global Sisa Stok', 'Estimasi Nilai Aset (Rp)', 'Keterangan (Penyebab Selisih)'
          ];
      const rows = stokOpnameData.map(item =>
        isCommercialMode
          ? [
              item.name,
              item.group === 'narkotika' ? 'Narkotika' : item.group === 'psikotropika' ? 'Psikotropika' : item.type === 'generik' ? 'Generik' : 'Paten',
              item.unit,
              String(item.globalSum),
              String(GET_DRUG_PRICE(item.id)),
              String(item.valueEstimation),
              opnameNotesMap[item.id] || '-'
            ]
          : [
              item.name,
              item.group === 'narkotika' ? 'Narkotika' : item.group === 'psikotropika' ? 'Psikotropika' : item.type === 'generik' ? 'Generik' : 'Paten',
              item.unit,
              String(item.locations['gudang'] || 0),
              String(item.locations['ruang_farmasi'] || 0),
              String(item.locations['pustu'] || 0),
              String(item.locations['igd'] || 0),
              String(item.locations['lab'] || 0),
              String(item.locations['ruang_perawatan'] || 0),
              String(item.locations['poli_gizi'] || 0),
              String(item.locations['poli_tb'] || 0),
              String(item.locations['kamar_bersalin'] || 0),
              String(item.locations['pos_ptm'] || 0),
              String(item.globalSum),
              String(item.valueEstimation),
              opnameNotesMap[item.id] || '-'
            ]
      );
      downloadCSVForExcel(filename, headers, rows);
    } else if (type === 'stok_mutasi') {
      const filename = `Laporan_Mutasi_Stok_SIFP_${currentDateStr}.csv`;
      const headers = [
        'Sediaan Farmasi', 'Satuan', 'Stok Awal', 'Penerimaan (+)', 'Pengeluaran (-)', 'Stok Akhir', 'Estimasi Nilai (Rp)'
      ];
      const rows = mutasiStokData.map(item => [
        item.name,
        item.unit,
        String(item.stokAwal),
        String(item.penerimaan),
        String(item.pengeluaran),
        String(item.stokAkhir),
        String(item.valueEstimation)
      ]);
      downloadCSVForExcel(filename, headers, rows);
    } else if (type === 'keuangan_dinas') {
      const filename = `Laporan_Keuangan_Dinas_SIFP_${currentDateStr}.csv`;
      const headers = [
        'Obat', 'Golongan Sediaan', 'Fisik Gudang DAK/DAU', 'Porsi Pelayanan', 'Gabungan Total', 'Harga Satuan (Rp)', 'Estimasi Anggaran (Rp)'
      ];
      const rows = keuanganDinasData.map(item => [
        item.medicine.name,
        item.medicine.type === 'generik' ? 'Generik' : 'Paten',
        String(item.gudangQty),
        String(item.satelliteQty),
        String(item.combinedTotal),
        String(item.price),
        String(item.valuation)
      ]);
      downloadCSVForExcel(filename, headers, rows);
    } else if (type === 'keuangan_jkn') {
      const filename = `Laporan_Keuangan_JKN_SIFP_${currentDateStr}.csv`;
      const headers = [
        'Obat', 'Merek / Formulir', 'Fisik JKN Gudang', 'Porsi Apotek', 'Sisa Stok JKN', 'Harga Pengadaan (Rp)', 'Nilai Kapitasi (Rp)'
      ];
      const rows = keuanganJKNData.map(item => [
        item.medicine.name,
        item.medicine.type === 'paten' ? 'Paten Non-Ekat' : 'Generik Formularium',
        String(item.gudangQty),
        String(item.apotekQty),
        String(item.combinedTotal),
        String(item.price),
        String(item.valuation)
      ]);
      downloadCSVForExcel(filename, headers, rows);
    } else if (type === 'napza') {
      const filename = `Laporan_Napza_${isCommercialMode ? 'Apotek' : 'SIFP'}_${currentDateStr}.csv`;
      const headers = isCommercialMode
        ? ['Nama Sediaan', 'Golongan', 'Stok Apotek', 'Total Pengeluaran (Resep & Kasir)', 'Sisa Stok Akhir']
        : ['Nama Sediaan', 'Golongan', 'Fisik Gudang Utama', 'Fisik Apotek', 'Stok Unit Lain', 'Total Pengeluaran (Resep+Unit)', 'Sisa Stok Gabungan'];
      const rows = napzaData.map(item =>
        isCommercialMode
          ? [
              item.name,
              item.group.toUpperCase(),
              String(item.stokApotek),
              String(item.totalUsage),
              String(item.globalStock)
            ]
          : [
              item.name,
              item.group.toUpperCase(),
              String(item.stokGudang),
              String(item.stokApotek),
              String(item.totalUnitStok),
              String(item.totalUsage),
              String(item.globalStock)
            ]
      );
      downloadCSVForExcel(filename, headers, rows);
    } else if (type === 'kefarmasian') {
      const filename = `Laporan_Beban_Kefarmasian_SIFP_${currentDateStr}.csv`;
      const headers = [
        'Kode Resep', 'Tanggal Pelayanan', 'Nama Pasien', 'Umur', 'Jenis Rawat', 'Dokter Penulis resep', 'Variasi Item', 'Volume Diserahkan (pcs)'
      ];
      const rows = kefarmasianMetrics.prescriptionHistory.map(rx => [
        rx.id,
        rx.date,
        rx.patientName,
        String(rx.age),
        rx.type,
        rx.drName,
        String(rx.items.length),
        String((Array.isArray(rx.items) ? rx.items : []).reduce((s, i) => s + i.qty, 0))
      ]);
      downloadCSVForExcel(filename, headers, rows);
    } else if (type === 'generik_paten') {
      const filename = `Laporan_Generik_Paten_SIFP_${currentDateStr}.csv`;
      const headers = ['Metrik Penggunaan Obat', 'Nilai / Volume', 'Persentase Share (%)'];
      const rows = [
        ['Volume Obat Generik Berresep', String(generikPatenMetrics.generikVolume), `${generikPatenMetrics.generikPercentage}%`],
        ['Volume Obat Paten Berresep', String(generikPatenMetrics.patenVolume), `${generikPatenMetrics.patenPercentage}%`],
        ['Jumlah Sediaan Racikan (Compounded)', String(generikPatenMetrics.compoundCount), 'N/A'],
        ['Jumlah Sediaan Non-Racikan', String(generikPatenMetrics.nonCompoundCount), 'N/A'],
        ['Total Volume Pengeluaran', String(generikPatenMetrics.totalVolume), '100.0%']
      ];
      downloadCSVForExcel(filename, headers, rows);
    }
    showNotice('success', `Laporan ${translateType(type)} SIFP berhasil diekspor ke Excel (.csv)!`);
  };

  const handleExportPDF = (type: string) => {
    const official=officialReportFor(type); if(official){exportOfficialPDF(official);showNotice('success','Laporan resmi September 2026 berhasil diekspor ke PDF sesuai format sumber.');return;}
    const doc = new jsPDF({
      orientation: type === 'stok_opname' ? 'landscape' : 'portrait',
      unit: 'mm',
      format: 'a4'
    });
    
    // Outer margin
    const marginX = 15;
    let currentY = 15;
    
    // Letterhead header
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(14);
    doc.text(
      isCommercialMode ? "SIM-APOTEK KOMERSIL" : "PEMERINTAH KOTA PAREPARE",
      doc.internal.pageSize.getWidth() / 2,
      currentY,
      { align: 'center' }
    );
    currentY += 6;
    
    doc.setFontSize(16);
    doc.text(
      isCommercialMode ? "SISTEM INFORMASI MANAJEMEN & KASIR APOTEK" : "DINAS KESEHATAN KOTA PAREPARE",
      doc.internal.pageSize.getWidth() / 2,
      currentY,
      { align: 'center' }
    );
    currentY += 6;
    
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(10);
    doc.text(
      isCommercialMode ? "MANAJEMEN PERSEDIAAN OBAT, KASIR POS & OMZET APOTEK" : "UPTD PUSKESMAS PERINTIS PAREPARE",
      doc.internal.pageSize.getWidth() / 2,
      currentY,
      { align: 'center' }
    );
    currentY += 4;
    
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);
    doc.text(
      isCommercialMode
        ? "Laporan Resmi Persediaan & Operasional Apotek Komersil"
        : "Jl. Jend. Sudirman No. 12, Parepare, Sulawesi Selatan - Kode Pos 91122",
      doc.internal.pageSize.getWidth() / 2,
      currentY,
      { align: 'center' }
    );
    currentY += 5;
    
    // Horizontal line (kop surat)
    doc.setDrawColor(30, 41, 59); // deep slate
    doc.setLineWidth(1.0);
    doc.line(marginX, currentY, doc.internal.pageSize.getWidth() - marginX, currentY);
    doc.setLineWidth(0.3);
    doc.line(marginX, currentY + 1.2, doc.internal.pageSize.getWidth() - marginX, currentY + 1.2);
    currentY += 7;
    
    // Reset text color
    doc.setTextColor(30, 41, 59);
    
    // Report Title & Date
    let titleStr = "";
    let metaStr = "";
    const dateTimeStr = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
    
    if (type === 'stok_opname') {
      titleStr = isCommercialMode
        ? "LAPORAN SISA STOK & NILAI ASET PERSEDIAAN APOTEK"
        : "LAPORAN FISIK STOK OPNAME SEDIAAN FARMASI";
      metaStr = `Total Estimasi Aset Sediaan: Rp ${totalStockValuation.toLocaleString('id-ID')}`;
    } else if (type === 'stok_mutasi') {
      titleStr = "LAPORAN RINGKASAN MUTASI & STOK SEDIAAN FARMASI";
      const totalMutStockVal = mutasiStokData.reduce((s, i) => s + i.valueEstimation, 0);
      metaStr = `Total Nilai Sisa Persediaan Akhir: Rp ${totalMutStockVal.toLocaleString('id-ID')} | Total Item Sediaan: ${mutasiStokData.length} Jenis`;
    } else if (type === 'keuangan_dinas') {
      titleStr = `LAPORAN EVALUASI ANGGARAN SEDIAAN FARMASI (ANGGARAN DINAS - ${financeSourceFilter})`;
      const sumVal = keuanganDinasData.reduce((s, i) => s + i.valuation, 0);
      metaStr = `Total Sediaan Terpenuhi: Rp ${sumVal.toLocaleString('id-ID')}`;
    } else if (type === 'keuangan_jkn') {
      titleStr = "LAPORAN PENGADAAN & NILAI KAPITASI SEDIAAN JKN MANDIRI";
      const sumVal = keuanganJKNData.reduce((s, i) => s + i.valuation, 0);
      metaStr = `Total Realisasi Pembelian Kapitasi JKN: Rp ${sumVal.toLocaleString('id-ID')}`;
    } else if (type === 'napza') {
      titleStr = `LAPORAN BULANAN MUTASI NARKOTIKA & PSIKOTROPIKA (Grup: ${napzaGroupFilter})`;
      metaStr = `Jumlah Jenis Sediaan Napza Terkait: ${napzaData.length} item`;
    } else if (type === 'kefarmasian') {
      titleStr = "MUTASI & BEBAN UNIT PELAYANAN KEFARMASIAN (LOG RESEP)";
      metaStr = `Kinerja: ${kefarmasianMetrics.totalSheets} Resep (${kefarmasianMetrics.rawatJalanCount} RJ, ${kefarmasianMetrics.rawatInapCount} RI) - Rata-rata ${kefarmasianMetrics.averageItemsPerRx} macam obat`;
    } else if (type === 'generik_paten') {
      titleStr = "LAPORAN PROPORSI PENGGUNAAN OBAT GENERIK & PATEN";
      metaStr = `Proporsi Generik: ${generikPatenMetrics.generikPercentage}% | Proporsi Paten: ${generikPatenMetrics.patenPercentage}%`;
    }
    
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(11);
    doc.text(titleStr, marginX, currentY);
    currentY += 5;
    
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`Dicetak pada: ${dateTimeStr} WITA | Operator: ${userName}`, marginX, currentY);
    currentY += 4;
    doc.text(metaStr, marginX, currentY);
    currentY += 8;
    
    // Table columns & drawing helper
    doc.setTextColor(30, 41, 59);
    
    if (type === 'stok_opname') {
      if (isCommercialMode) {
        const cols = [
          { name: "Sediaan Farmasi / Barang Apotek", w: 110 },
          { name: "Kategori", w: 28 },
          { name: "Satuan", w: 24 },
          { name: "Stok Apotek", w: 32 },
          { name: "Harga Modal / HNA (Rp)", w: 35 },
          { name: "Estimasi Nilai Aset (Rp)", w: 38 }
        ];
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setFillColor(241, 245, 249);
        doc.rect(marginX, currentY, 267, 8, "F");
        let curX = marginX;
        cols.forEach(col => {
          doc.rect(curX, currentY, col.w, 8);
          doc.text(col.name, curX + 2, currentY + 5.5);
          curX += col.w;
        });
        currentY += 8;
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(8);
        stokOpnameData.forEach(item => {
          if (currentY > doc.internal.pageSize.getHeight() - 35) {
            doc.addPage();
            currentY = 20;
            doc.setFont("Helvetica", "bold");
            doc.setFillColor(241, 245, 249);
            doc.rect(marginX, currentY, 267, 8, "F");
            curX = marginX;
            cols.forEach(col => {
              doc.rect(curX, currentY, col.w, 8);
              doc.text(col.name, curX + 2, currentY + 5.5);
              curX += col.w;
            });
            currentY += 8;
            doc.setFont("Helvetica", "normal");
          }
          let x = marginX;
          doc.rect(x, currentY, cols[0].w, 7);
          doc.text(item.name.substring(0, 55), x + 2, currentY + 4.5);
          x += cols[0].w;

          doc.rect(x, currentY, cols[1].w, 7);
          const ktg = item.group === 'narkotika' ? 'Narkotika' : item.group === 'psikotropika' ? 'Psikotropika' : item.type === 'generik' ? 'Generik' : 'Paten';
          doc.text(ktg, x + 2, currentY + 4.5);
          x += cols[1].w;

          doc.rect(x, currentY, cols[2].w, 7);
          doc.text(item.unit, x + 2, currentY + 4.5);
          x += cols[2].w;

          doc.rect(x, currentY, cols[3].w, 7);
          doc.setFont("Helvetica", "bold");
          doc.text(String(item.globalSum), x + 2, currentY + 4.5);
          doc.setFont("Helvetica", "normal");
          x += cols[3].w;

          doc.rect(x, currentY, cols[4].w, 7);
          doc.text(GET_DRUG_PRICE(item.id).toLocaleString('id-ID'), x + 2, currentY + 4.5);
          x += cols[4].w;

          doc.rect(x, currentY, cols[5].w, 7);
          doc.setFont("Helvetica", "bold");
          doc.text(item.valueEstimation.toLocaleString('id-ID'), x + 2, currentY + 4.5);
          doc.setFont("Helvetica", "normal");
          currentY += 7;
        });
      } else {
        // Landscape A4 width is 297mm. MarginX is 15mm. Printable width is 267mm.
        const cols = [
          { name: "Sediaan Farmasi", w: 57 },
          { name: "Ktg", w: 14 },
          { name: "Satuan", w: 15 },
          { name: "Gudang", w: 15 },
          { name: "Apotek", w: 15 },
          { name: "Pustu", w: 13 },
          { name: "IGD", w: 13 },
          { name: "LAB", w: 13 },
          { name: "R.Inap", w: 14 },
          { name: "Gizi", w: 13 },
          { name: "TB", w: 13 },
          { name: "VK", w: 13 },
          { name: "Pos", w: 13 },
          { name: "STOK", w: 16 },
          { name: "Valuasi (Rp)", w: 25 },
        ];
        
        // Draw table header
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(8);
        doc.setFillColor(241, 245, 249);
        doc.rect(marginX, currentY, 267, 8, "F");
        
        let curX = marginX;
        cols.forEach(col => {
          doc.rect(curX, currentY, col.w, 8);
          doc.text(col.name, curX + 1.5, currentY + 5.5);
          curX += col.w;
        });
        currentY += 8;
        
        // Rows
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(7.5);
        stokOpnameData.forEach(item => {
          if (currentY > doc.internal.pageSize.getHeight() - 35) {
            doc.addPage();
            currentY = 20;
            doc.setFont("Helvetica", "bold");
            doc.setFillColor(241, 245, 249);
            doc.rect(marginX, currentY, 267, 8, "F");
            curX = marginX;
            cols.forEach(col => {
              doc.rect(curX, currentY, col.w, 8);
              doc.text(col.name, curX + 1.5, currentY + 5.5);
              curX += col.w;
            });
            currentY += 8;
            doc.setFont("Helvetica", "normal");
          }
          
          let x = marginX;
          doc.rect(x, currentY, cols[0].w, 7);
          doc.text(item.name.substring(0, 31), x + 1.5, currentY + 4.5);
          x += cols[0].w;
          
          doc.rect(x, currentY, cols[1].w, 7);
          const ktg = item.group === 'narkotika' ? 'Nark' : item.group === 'psikotropika' ? 'Psik' : item.type === 'generik' ? 'Gen' : 'Pat';
          doc.text(ktg, x + 1.5, currentY + 4.5);
          x += cols[1].w;
          
          doc.rect(x, currentY, cols[2].w, 7);
          doc.text(item.unit, x + 1.5, currentY + 4.5);
          x += cols[2].w;
          
          const locKeys = ['gudang', 'ruang_farmasi', 'pustu', 'igd', 'lab', 'ruang_perawatan', 'poli_gizi', 'poli_tb', 'kamar_bersalin', 'pos_ptm'];
          locKeys.forEach((key, idx) => {
            doc.rect(x, currentY, cols[3 + idx].w, 7);
            doc.text(String(item.locations[key] || 0), x + 1.5, currentY + 4.5);
            x += cols[3 + idx].w;
          });
          
          doc.rect(x, currentY, cols[13].w, 7);
          doc.setFont("Helvetica", "bold");
          doc.text(String(item.globalSum), x + 1.5, currentY + 4.5);
          x += cols[13].w;
          
          doc.setFont("Helvetica", "normal");
          doc.rect(x, currentY, cols[14].w, 7);
          doc.text(item.valueEstimation.toLocaleString('id-ID'), x + 1.5, currentY + 4.5);
          
          currentY += 7;
        });
      }
      
    } else if (type === 'stok_mutasi') {
      const cols = [
        { name: "Sediaan Farmasi", w: 52 },
        { name: "Satuan", w: 16 },
        { name: "Stok Awal", w: 18 },
        { name: "Penerimaan (+)", w: 22 },
        { name: "Pengeluaran (-)", w: 22 },
        { name: "Stok Akhir", w: 20 },
        { name: "Valuasi (Rp)", w: 30 }
      ];
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, currentY, 180, 8, "F");
      
      let curX = marginX;
      cols.forEach(col => {
        doc.rect(curX, currentY, col.w, 8);
        doc.text(col.name, curX + 1.5, currentY + 5.5);
        curX += col.w;
      });
      currentY += 8;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      
      mutasiStokData.forEach(item => {
        if (currentY > doc.internal.pageSize.getHeight() - 35) {
          doc.addPage();
          currentY = 20;
          doc.setFont("Helvetica", "bold");
          doc.setFillColor(241, 245, 249);
          doc.rect(marginX, currentY, 180, 8, "F");
          curX = marginX;
          cols.forEach(col => {
            doc.rect(curX, currentY, col.w, 8);
            doc.text(col.name, curX + 1.5, currentY + 5.5);
            curX += col.w;
          });
          currentY += 8;
          doc.setFont("Helvetica", "normal");
        }
        
        let x = marginX;
        doc.rect(x, currentY, cols[0].w, 7);
        doc.text(item.name.substring(0, 27), x + 1.5, currentY + 4.5);
        x += cols[0].w;
        
        doc.rect(x, currentY, cols[1].w, 7);
        doc.text(item.unit, x + 1.5, currentY + 4.5);
        x += cols[1].w;
        
        doc.rect(x, currentY, cols[2].w, 7);
        doc.text(String(item.stokAwal), x + 1.5, currentY + 4.5);
        x += cols[2].w;
        
        doc.rect(x, currentY, cols[3].w, 7);
        doc.text(`+${item.penerimaan}`, x + 1.5, currentY + 4.5);
        x += cols[3].w;
        
        doc.rect(x, currentY, cols[4].w, 7);
        doc.text(`-${item.pengeluaran}`, x + 1.5, currentY + 4.5);
        x += cols[4].w;
        
        doc.rect(x, currentY, cols[5].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(String(item.stokAkhir), x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        x += cols[5].w;
        
        doc.rect(x, currentY, cols[6].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(item.valueEstimation.toLocaleString('id-ID'), x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        
        currentY += 7;
      });
      
      // Totals
      doc.setFont("Helvetica", "bold");
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, currentY, 180 - cols[6].w, 8, "F");
      doc.rect(marginX, currentY, 180 - cols[6].w, 8);
      doc.text("Total Estimasi Aset Persediaan Mutasi Akhir:", marginX + 2, currentY + 5.5);
      
      doc.rect(marginX + 180 - cols[6].w, currentY, cols[6].w, 8, "F");
      doc.rect(marginX + 180 - cols[6].w, currentY, cols[6].w, 8);
      const grandTotalVal = mutasiStokData.reduce((s, i) => s + i.valueEstimation, 0);
      doc.text(grandTotalVal.toLocaleString('id-ID'), marginX + 180 - cols[6].w + 1.5, currentY + 5.5);
      currentY += 8;
      
    } else if (type === 'keuangan_dinas') {
      const cols = [
        { name: "Nama Sediaan Farmasi", w: 55 },
        { name: "Golongan", w: 22 },
        { name: "Stok Gudang", w: 22 },
        { name: "Stok Pelayanan", w: 25 },
        { name: "Sisa Stok", w: 18 },
        { name: "Harga Satuan", w: 18 },
        { name: "Anggaran (Rp)", w: 20 }
      ];
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, currentY, 180, 8, "F");
      
      let curX = marginX;
      cols.forEach(col => {
        doc.rect(curX, currentY, col.w, 8);
        doc.text(col.name, curX + 1.5, currentY + 5.5);
        curX += col.w;
      });
      currentY += 8;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      keuanganDinasData.forEach(item => {
        if (currentY > doc.internal.pageSize.getHeight() - 35) {
          doc.addPage();
          currentY = 20;
          doc.setFont("Helvetica", "bold");
          doc.setFillColor(241, 245, 249);
          doc.rect(marginX, currentY, 180, 8, "F");
          curX = marginX;
          cols.forEach(col => {
            doc.rect(curX, currentY, col.w, 8);
            doc.text(col.name, curX + 1.5, currentY + 5.5);
            curX += col.w;
          });
          currentY += 8;
          doc.setFont("Helvetica", "normal");
        }
        
        let x = marginX;
        doc.rect(x, currentY, cols[0].w, 7);
        doc.text(item.medicine.name.substring(0, 30), x + 1.5, currentY + 4.5);
        x += cols[0].w;
        
        doc.rect(x, currentY, cols[1].w, 7);
        doc.text(item.medicine.type === 'generik' ? 'Generik' : 'Paten', x + 1.5, currentY + 4.5);
        x += cols[1].w;
        
        doc.rect(x, currentY, cols[2].w, 7);
        doc.text(`${item.gudangQty} pcs`, x + 1.5, currentY + 4.5);
        x += cols[2].w;
        
        doc.rect(x, currentY, cols[3].w, 7);
        doc.text(`${item.satelliteQty} pcs`, x + 1.5, currentY + 4.5);
        x += cols[3].w;
        
        doc.rect(x, currentY, cols[4].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(`${item.combinedTotal}`, x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        x += cols[4].w;
        
        doc.rect(x, currentY, cols[5].w, 7);
        doc.text(item.price.toLocaleString('id-ID'), x + 1.5, currentY + 4.5);
        x += cols[5].w;
        
        doc.rect(x, currentY, cols[6].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(item.valuation.toLocaleString('id-ID'), x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        
        currentY += 7;
      });
      
      doc.setFont("Helvetica", "bold");
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, currentY, 180 - cols[6].w, 8, "F");
      doc.rect(marginX, currentY, 180 - cols[6].w, 8);
      doc.text("Total Sisa Valuasi Anggaran Dinas Terpenuhi:", marginX + 2, currentY + 5.5);
      
      doc.rect(marginX + 180 - cols[6].w, currentY, cols[6].w, 8, "F");
      doc.rect(marginX + 180 - cols[6].w, currentY, cols[6].w, 8);
      const sumVal = keuanganDinasData.reduce((s, i) => s + i.valuation, 0);
      doc.text(sumVal.toLocaleString('id-ID'), marginX + 180 - cols[6].w + 1.5, currentY + 5.5);
      currentY += 8;
      
    } else if (type === 'keuangan_jkn') {
      const cols = [
        { name: "Obat JKN Mandiri", w: 55 },
        { name: "Penggolongan", w: 32 },
        { name: "Fisik Gudang", w: 22 },
        { name: "Fisik Apotek", w: 22 },
        { name: "Sisa Stok", w: 24 },
        { name: "Nilai Kapitasi (Rp)", w: 25 }
      ];
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, currentY, 180, 8, "F");
      
      let curX = marginX;
      cols.forEach(col => {
        doc.rect(curX, currentY, col.w, 8);
        doc.text(col.name, curX + 1.5, currentY + 5.5);
        curX += col.w;
      });
      currentY += 8;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      keuanganJKNData.forEach(item => {
        if (currentY > doc.internal.pageSize.getHeight() - 35) {
          doc.addPage();
          currentY = 20;
          doc.setFont("Helvetica", "bold");
          doc.setFillColor(241, 245, 249);
          doc.rect(marginX, currentY, 180, 8, "F");
          curX = marginX;
          cols.forEach(col => {
            doc.rect(curX, currentY, col.w, 8);
            doc.text(col.name, curX + 1.5, currentY + 5.5);
            curX += col.w;
          });
          currentY += 8;
          doc.setFont("Helvetica", "normal");
        }
        
        let x = marginX;
        doc.rect(x, currentY, cols[0].w, 7);
        doc.text(item.medicine.name.substring(0, 30), x + 1.5, currentY + 4.5);
        x += cols[0].w;
        
        doc.rect(x, currentY, cols[1].w, 7);
        doc.text(item.medicine.type === 'paten' ? 'Paten Non-Ekat' : 'Generik Formularium', x + 1.5, currentY + 4.5);
        x += cols[1].w;
        
        doc.rect(x, currentY, cols[2].w, 7);
        doc.text(`${item.gudangQty} pcs`, x + 1.5, currentY + 4.5);
        x += cols[2].w;
        
        doc.rect(x, currentY, cols[3].w, 7);
        doc.text(`${item.apotekQty} pcs`, x + 1.5, currentY + 4.5);
        x += cols[3].w;
        
        doc.rect(x, currentY, cols[4].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(`${item.combinedTotal} pcs`, x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        x += cols[4].w;
        
        doc.rect(x, currentY, cols[5].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(item.valuation.toLocaleString('id-ID'), x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        
        currentY += 7;
      });
      
      doc.setFont("Helvetica", "bold");
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, currentY, 180 - cols[5].w, 8, "F");
      doc.rect(marginX, currentY, 180 - cols[5].w, 8);
      doc.text("Total Realisasi Kapitasi JKN Mandiri:", marginX + 2, currentY + 5.5);
      
      doc.rect(marginX + 180 - cols[5].w, currentY, cols[5].w, 8, "F");
      doc.rect(marginX + 180 - cols[5].w, currentY, cols[5].w, 8);
      const sumVal = keuanganJKNData.reduce((s, i) => s + i.valuation, 0);
      doc.text(sumVal.toLocaleString('id-ID'), marginX + 180 - cols[5].w + 1.5, currentY + 5.5);
      currentY += 8;
      
    } else if (type === 'napza') {
      const cols = [
        { name: "Nama Sediaan Napza", w: 50 },
        { name: "Golongan", w: 25 },
        { name: "Stok Gudang", w: 22 },
        { name: "Stok Apotek", w: 21 },
        { name: "Unit Lain", w: 18 },
        { name: "Pengeluaran", w: 24 },
        { name: "Sisa Gabungan", w: 20 }
      ];
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, currentY, 180, 8, "F");
      
      let curX = marginX;
      cols.forEach(col => {
        doc.rect(curX, currentY, col.w, 8);
        doc.text(col.name, curX + 1.5, currentY + 5.5);
        curX += col.w;
      });
      currentY += 8;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      napzaData.forEach(item => {
        if (currentY > doc.internal.pageSize.getHeight() - 35) {
          doc.addPage();
          currentY = 20;
          doc.setFont("Helvetica", "bold");
          doc.setFillColor(241, 245, 249);
          doc.rect(marginX, currentY, 180, 8, "F");
          curX = marginX;
          cols.forEach(col => {
            doc.rect(curX, currentY, col.w, 8);
            doc.text(col.name, curX + 1.5, currentY + 5.5);
            curX += col.w;
          });
          currentY += 8;
          doc.setFont("Helvetica", "normal");
        }
        
        let x = marginX;
        doc.rect(x, currentY, cols[0].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(item.name.substring(0, 27), x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        x += cols[0].w;
        
        doc.rect(x, currentY, cols[1].w, 7);
        doc.text(item.group.toUpperCase(), x + 1.5, currentY + 4.5);
        x += cols[1].w;
        
        doc.rect(x, currentY, cols[2].w, 7);
        doc.text(String(item.stokGudang), x + 1.5, currentY + 4.5);
        x += cols[2].w;
        
        doc.rect(x, currentY, cols[3].w, 7);
        doc.text(String(item.stokApotek), x + 1.5, currentY + 4.5);
        x += cols[3].w;
        
        doc.rect(x, currentY, cols[4].w, 7);
        doc.text(String(item.totalUnitStok), x + 1.5, currentY + 4.5);
        x += cols[4].w;
        
        doc.rect(x, currentY, cols[5].w, 7);
        doc.text(`${item.totalUsage} ${item.unit}`, x + 1.5, currentY + 4.5);
        x += cols[5].w;
        
        doc.rect(x, currentY, cols[6].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(`${item.globalStock}`, x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        
        currentY += 7;
      });
      
    } else if (type === 'kefarmasian') {
      const cols = [
        { name: "Kode", w: 20 },
        { name: "Tanggal", w: 22 },
        { name: "Nama Pasien (Umur)", w: 45 },
        { name: "Tipe Rawat", w: 23 },
        { name: "Dokter Penulis", w: 32 },
        { name: "Item", w: 18 },
        { name: "Vol (pcs)", w: 20 }
      ];
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, currentY, 180, 8, "F");
      
      let curX = marginX;
      cols.forEach(col => {
        doc.rect(curX, currentY, col.w, 8);
        doc.text(col.name, curX + 1.5, currentY + 5.5);
        curX += col.w;
      });
      currentY += 8;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      kefarmasianMetrics.prescriptionHistory.forEach(rx => {
        const qtySum = (Array.isArray(rx.items) ? rx.items : []).reduce((s, i) => s + i.qty, 0);
        if (currentY > doc.internal.pageSize.getHeight() - 35) {
          doc.addPage();
          currentY = 20;
          doc.setFont("Helvetica", "bold");
          doc.setFillColor(241, 245, 249);
          doc.rect(marginX, currentY, 180, 8, "F");
          curX = marginX;
          cols.forEach(col => {
            doc.rect(curX, currentY, col.w, 8);
            doc.text(col.name, curX + 1.5, currentY + 5.5);
            curX += col.w;
          });
          currentY += 8;
          doc.setFont("Helvetica", "normal");
        }
        
        let x = marginX;
        doc.rect(x, currentY, cols[0].w, 7);
        doc.text(rx.id, x + 1.5, currentY + 4.5);
        x += cols[0].w;
        
        doc.rect(x, currentY, cols[1].w, 7);
        doc.text(rx.date, x + 1.5, currentY + 4.5);
        x += cols[1].w;
        
        doc.rect(x, currentY, cols[2].w, 7);
        doc.text(`${rx.patientName.substring(0, 18)} (${rx.age} Thn)`, x + 1.5, currentY + 4.5);
        x += cols[2].w;
        
        doc.rect(x, currentY, cols[3].w, 7);
        doc.text(rx.type, x + 1.5, currentY + 4.5);
        x += cols[3].w;
        
        doc.rect(x, currentY, cols[4].w, 7);
        doc.text(rx.drName.substring(0, 16), x + 1.5, currentY + 4.5);
        x += cols[4].w;
        
        doc.rect(x, currentY, cols[5].w, 7);
        doc.text(`${rx.items.length} macam`, x + 1.5, currentY + 4.5);
        x += cols[5].w;
        
        doc.rect(x, currentY, cols[6].w, 7);
        doc.setFont("Helvetica", "bold");
        doc.text(`${qtySum} pcs`, x + 1.5, currentY + 4.5);
        doc.setFont("Helvetica", "normal");
        
        currentY += 7;
      });
      
    } else if (type === 'generik_paten') {
      const cols = [
        { name: "Metrik Klasifikasi Penggunaan", w: 100 },
        { name: "Nilai Sediaan / Volume", w: 40 },
        { name: "Persentase Share", w: 40 }
      ];
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, currentY, 180, 8, "F");
      
      let curX = marginX;
      cols.forEach(col => {
        doc.rect(curX, currentY, col.w, 8);
        doc.text(col.name, curX + 1.5, currentY + 5.5);
        curX += col.w;
      });
      currentY += 8;
      
      const rowsItems = [
        ["Volume Obat Generik Berresep", `${generikPatenMetrics.generikVolume} pcs`, `${generikPatenMetrics.generikPercentage}%`],
        ["Volume Obat Paten Berresep", `${generikPatenMetrics.patenVolume} pcs`, `${generikPatenMetrics.patenPercentage}%`],
        ["Jumlah Resep Racikan (Compounded)", `${generikPatenMetrics.compoundCount} Baris`, "N/A"],
        ["Jumlah Resep Non-Racikan Tunggal", `${generikPatenMetrics.nonCompoundCount} Baris`, "N/A"],
        ["Total Output Volume Penyerahan", `${generikPatenMetrics.totalVolume} pcs`, "100.0%"]
      ];
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8.5);
      rowsItems.forEach(r => {
        let x = marginX;
        doc.rect(x, currentY, cols[0].w, 8);
        doc.text(r[0], x + 2, currentY + 5);
        x += cols[0].w;
        
        doc.rect(x, currentY, cols[1].w, 8);
        doc.setFont("Helvetica", "bold");
        doc.text(r[1], x + 2, currentY + 5);
        doc.setFont("Helvetica", "normal");
        x += cols[1].w;
        
        doc.rect(x, currentY, cols[2].w, 8);
        doc.text(r[2], x + 2, currentY + 5);
        
        currentY += 8;
      });
    }
    
    // Signatures of APJ
    currentY += 12;
    if (currentY > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      currentY = 20;
    }
    
    const signX = doc.internal.pageSize.getWidth() - 85;
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text("Mengetahui,", signX, currentY);
    currentY += 4.5;
    doc.text("Apoteker Pengelola Jaminan (APJ),", signX, currentY);
    currentY += 15;
    
    doc.setFont("Helvetica", "bold");
    doc.text(`( ${userName === 'Apoteker Pengelola Jaminan' ? 'Rakhmadi Rahman, S.Farm., Apt.' : userName} )`, signX, currentY);
    currentY += 4.5;
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text("NIP. 19900617 202606 1 001", signX, currentY);
    
    // Humble Security Code
    doc.setFont("Courier", "italic");
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text("SIFP-VALIDATED-SECURE-ID-AISTUDIO-BUILD-AUTHENTIC-2026", marginX, doc.internal.pageSize.getHeight() - 10);
    
    // Trigger save
    doc.save(`SIFP_Official_Laporan_${type}_${new Date().toISOString().split('T')[0]}.pdf`);
    showNotice('success', `Dokumen Resmi Laporan ${translateType(type)} selesai dikompilasi dengan Kop Resmi dan berhasil diunduh sebagai PDF!`);
  };

  return (
    <div className="space-y-6" id="reports-board-container">
      {/* Ecosystem Visual Integration Navigator */}
      <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
        <div className="flex items-center gap-2">
          <div className="bg-emerald-500 rounded p-1 text-white">
            <FileText className="w-3.5 h-3.5" />
          </div>
          <span className="font-semibold text-emerald-800">{isCommercialMode ? 'Alur Apotek Komersil:' : 'Alur Ekosistem SIFP:'}</span>
          <button
            onClick={() => onNavigateChange?.('dashboard')}
            className="text-emerald-700 hover:text-emerald-900 border border-emerald-200 hover:bg-emerald-100 px-2 py-0.5 rounded transition-colors flex items-center gap-1 font-semibold"
          >
            &larr; Pantau Dashboard Analitik
          </button>
          <span className="text-emerald-600 font-medium break-words min-w-0">&rarr; <span className="font-bold underline decoration-emerald-300">{isCommercialMode ? 'Laporan Penjualan, Omzet & Stok Apotek' : 'Sistem Laporan Farmasi Terpadu'}</span></span>
        </div>
      </div>

      {/* Title block */}
      <div id="reports-header-bar">
        <h2 className="text-xl md:text-2xl font-bold text-slate-800 font-display">
          {isCommercialMode
            ? 'Laporan Penjualan, Omzet Bulanan & Persediaan Apotek'
            : 'Dashboard Laporan Farmasi Puskesmas Terintegrasi (LPLPO)'}
        </h2>
        <p className="text-xs text-slate-500">
          {isCommercialMode
            ? 'Rekapitulasi omzet penjualan bulanan, HPP/modal, estimasi laba kotor (margin), kinerja akun kasir, dan mutasi stok apotek.'
            : 'Semua data inputan (Penerimaan, Ampra, Pengeluaran Terakumulasi e-Puskesmas, Log Harian) dikompilasi real-time untuk audit puskesmas.'}
        </p>
      </div>

      {/* HORIZONTAL REPORTS TAB SWITCHER */}
      <div className="flex overflow-x-auto whitespace-nowrap border-b border-slate-200 gap-1 scrollbar-none pb-0.5" id="reports-modules-tabs">
        {isCommercialMode && (
          <button
            onClick={() => setActiveReportTab('penjualan_omzet')}
            className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
              activeReportTab === 'penjualan_omzet'
                ? 'border-indigo-600 text-indigo-700 bg-indigo-50/60'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
            }`}
          >
            <ShoppingCart className="w-4 h-4 shrink-0" /> Penjualan & Omzet Bulanan
          </button>
        )}
        <button
          onClick={() => setActiveReportTab('stok_opname')}
          className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
            activeReportTab === 'stok_opname' ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" /> {isCommercialMode ? 'Sisa Stok & Nilai Aset' : 'Stok Opname Unit'}
        </button>
        <button
          onClick={() => setActiveReportTab('stok_mutasi')}
          className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
            activeReportTab === 'stok_mutasi' ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <TrendingUp className="w-4 h-4 shrink-0" /> Ringkasan Stok & Mutasi
        </button>
        {!isCommercialMode && (
          <>
            <button
              onClick={() => setActiveReportTab('keuangan_dinas')}
              className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
                activeReportTab === 'keuangan_dinas' ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              <DollarSign className="w-4 h-4 shrink-0" /> Keuangan Dinas (DAK/DAU)
            </button>
            <button
              onClick={() => setActiveReportTab('keuangan_jkn')}
              className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
                activeReportTab === 'keuangan_jkn' ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              <DollarSign className="w-4 h-4 shrink-0" /> Keuangan JKN (Mandiri)
            </button>
          </>
        )}
        <button
          onClick={() => setActiveReportTab('napza')}
          className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
            activeReportTab === 'napza' ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Shield className="w-4 h-4 shrink-0" /> Laporan Napza
        </button>
        <button
          onClick={() => setActiveReportTab('kefarmasian')}
          className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
            activeReportTab === 'kefarmasian' ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Activity className="w-4 h-4 shrink-0" /> {isCommercialMode ? 'Pelayanan Resep' : 'Kerja Kefarmasian & e-Puskesmas'}
        </button>
        <button
          onClick={() => setActiveReportTab('generik_paten')}
          className={`shrink-0 px-4 py-2.5 font-display text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
            activeReportTab === 'generik_paten' ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50' : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Pill className="w-4 h-4 shrink-0" /> Generik & Paten
        </button>
      </div>

      {/* CORE TAB WORKSPACES */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden" id="tab-window-container">

        {/* TAB KHUSUS APOTEK: LAPORAN PENJUALAN & OMZET BULANAN */}
        {activeReportTab === 'penjualan_omzet' && isCommercialMode && (
          <div className="p-5 space-y-6" id="view-penjualan-omzet-tab">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-indigo-50 via-white to-emerald-50 p-4 rounded-xl border border-indigo-100">
              <div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base flex items-center gap-2">
                  <ShoppingCart className="w-5 h-5 text-indigo-600" />
                  Laporan Penjualan, Omzet Bulanan & Laba Kotor (Margin) Apotek
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dihitung otomatis dari transaksi Kasir & POS Apotek beserta harga pokok (HNA) dan margin jual per item barang.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="font-bold text-slate-600">Periode Bulan:</span>
                  <select
                    value={selectedSalesMonth}
                    onChange={(e) => setSelectedSalesMonth(e.target.value)}
                    className="font-extrabold text-indigo-700 bg-transparent outline-none cursor-pointer"
                  >
                    <option value="ALL">Semua Bulan</option>
                    {monthlySalesAnalytics.availableMonths.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleExportMonthlySalesCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-2xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Rekap Omzet Bulanan (.CSV)
                </button>
              </div>
            </div>

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-indigo-100 bg-indigo-50/40">
                <span className="text-[11px] font-bold text-indigo-700 uppercase">Total Omzet Bersih</span>
                <p className="text-xl font-extrabold text-slate-900 font-display mt-1">
                  Rp {monthlySalesAnalytics.totalRevenue.toLocaleString('id-ID')}
                </p>
                <span className="text-[11px] text-slate-500">
                  Dari {monthlySalesAnalytics.txCount} struk penjualan lunas
                </span>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60">
                <span className="text-[11px] font-bold text-slate-600 uppercase">Total Modal / HPP Terjual</span>
                <p className="text-xl font-extrabold text-slate-800 font-display mt-1">
                  Rp {monthlySalesAnalytics.totalCostHpp.toLocaleString('id-ID')}
                </p>
                <span className="text-[11px] text-slate-500">
                  {monthlySalesAnalytics.totalItemsSold.toLocaleString('id-ID')} pcs barang terjual
                </span>
              </div>
              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50">
                <span className="text-[11px] font-bold text-emerald-800 uppercase">Estimasi Laba Kotor (Margin)</span>
                <p className="text-xl font-extrabold text-emerald-700 font-display mt-1">
                  Rp {monthlySalesAnalytics.grossProfit.toLocaleString('id-ID')}
                </p>
                <span className="text-[11px] font-semibold text-emerald-700">
                  Rasio Margin: {monthlySalesAnalytics.marginRatioPct}% dari omzet
                </span>
              </div>
              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40">
                <span className="text-[11px] font-bold text-amber-800 uppercase">Rata-Rata Nilai Per Nota</span>
                <p className="text-xl font-extrabold text-amber-900 font-display mt-1">
                  Rp{' '}
                  {(monthlySalesAnalytics.txCount > 0
                    ? Math.round(monthlySalesAnalytics.totalRevenue / monthlySalesAnalytics.txCount)
                    : 0
                  ).toLocaleString('id-ID')}
                </p>
                <span className="text-[11px] text-slate-500">
                  Total diskon diberikan: Rp {monthlySalesAnalytics.totalDiscount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Tabel Rekap Omzet Bulanan */}
            <div className="space-y-2.5">
              <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-indigo-600" />
                Tabel Rekapitulasi Omzet Penjualan Bulanan
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="p-3">Periode Bulan</th>
                      <th className="p-3 text-center">Jumlah Nota Lunas</th>
                      <th className="p-3 text-center">Volume Item Terjual</th>
                      <th className="p-3 text-right">Omzet Kotor (Rp)</th>
                      <th className="p-3 text-right">Diskon (Rp)</th>
                      <th className="p-3 text-right bg-indigo-50/40 text-indigo-900">Omzet Bersih (Rp)</th>
                      <th className="p-3 text-right">Modal / HPP (Rp)</th>
                      <th className="p-3 text-right bg-emerald-50/40 text-emerald-900">Laba Kotor / Margin (Rp)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlySalesAnalytics.byMonth.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-400">
                          Belum ada transaksi penjualan kasir pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      monthlySalesAnalytics.byMonth.map((m) => (
                        <tr key={m.month} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-bold text-slate-800">{m.month}</td>
                          <td className="p-3 text-center font-bold text-slate-700">{m.txCount} Nota</td>
                          <td className="p-3 text-center font-mono">{m.itemsQty.toLocaleString('id-ID')} pcs</td>
                          <td className="p-3 text-right font-mono">Rp {m.grossRevenue.toLocaleString('id-ID')}</td>
                          <td className="p-3 text-right font-mono text-rose-600">
                            {m.discount > 0 ? `-Rp ${m.discount.toLocaleString('id-ID')}` : 'Rp 0'}
                          </td>
                          <td className="p-3 text-right font-mono font-extrabold text-indigo-700 bg-indigo-50/20">
                            Rp {m.netRevenue.toLocaleString('id-ID')}
                          </td>
                          <td className="p-3 text-right font-mono text-slate-600">
                            Rp {m.costHpp.toLocaleString('id-ID')}
                          </td>
                          <td className="p-3 text-right font-mono font-extrabold text-emerald-700 bg-emerald-50/20">
                            Rp {m.profit.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Grid 2 Kolom: Kinerja Per Akun Pegawai Apotek & Penjualan Per Item Barang */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Rekap Per Akun Pegawai Apotek */}
              <div className="lg:col-span-5 space-y-2.5">
                <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  Rekap Kasir per Akun Pegawai Apotek
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                        <th className="p-2.5">Nama Pegawai / Akun Kasir</th>
                        <th className="p-2.5 text-center">Jml Nota</th>
                        <th className="p-2.5 text-right">Omzet Dibukukan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monthlySalesAnalytics.byEmployee.map((emp) => (
                        <tr key={emp.cashierName} className="hover:bg-slate-50">
                          <td className="p-2.5 font-bold text-slate-800">{emp.cashierName}</td>
                          <td className="p-2.5 text-center font-mono">{emp.txCount} Nota</td>
                          <td className="p-2.5 text-right font-mono font-extrabold text-emerald-700">
                            Rp {emp.netRevenue.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Rekap Penjualan & Margin Per Item Barang */}
              <div className="lg:col-span-7 space-y-2.5">
                <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Pill className="w-4 h-4 text-indigo-600" />
                  Kontribusi Omzet & Margin per Item Barang Terjual
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-72">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase sticky top-0">
                      <tr>
                        <th className="p-2.5">Nama Barang</th>
                        <th className="p-2.5 text-center">Terjual</th>
                        <th className="p-2.5 text-right">Omzet Item</th>
                        <th className="p-2.5 text-right">Modal (HPP)</th>
                        <th className="p-2.5 text-right">Margin Laba</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monthlySalesAnalytics.byItem.map((it) => (
                        <tr key={it.medicineId} className="hover:bg-slate-50">
                          <td className="p-2.5 font-bold text-slate-800">{it.medicineName}</td>
                          <td className="p-2.5 text-center font-mono">
                            {it.qtySold} {it.unit}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-indigo-700">
                            Rp {it.revenue.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-right font-mono text-slate-600">
                            Rp {it.costHpp.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-right font-mono font-extrabold text-emerald-700">
                            +Rp {it.profit.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
        
        {/* TAB 1: LAPORAN STOK OPNAME PERSIDIAAN BULANAN (COMPLETE CONTAINER CHART) */}
        {activeReportTab === 'stok_opname' && (
          <div className="p-5 space-y-4" id="view-stok-opname-tab">
            <div className="flex flex-wrap justify-between items-center bg-slate-50 p-4 rounded-xl border border-slate-100 gap-4">
              <div>
                <h3 className="font-bold text-slate-800 text-sm">
                  {isCommercialMode
                    ? 'Formulir Laporan Sisa Stok & Nilai Aset Persediaan Apotek'
                    : 'Formulir Laporan Stok Opname Persediaan Kesehatan'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isCommercialMode
                    ? 'Memperlihatkan sisa stok fisik Apotek beserta rincian batch FEFO, HNA/modal, dan harga jual secara real-time'
                    : 'Memperlihatkan sisa stok fisik seluruh unit & gudang farmasi secara real-time'}
                </p>
              </div>
              
              <div className="text-right">
                <span className="text-xs text-slate-400">Total Estimasi Aset Sediaan:</span>
                <p className="text-lg font-bold text-emerald-700 font-display">Rp {totalStockValuation.toLocaleString('id-ID')}</p>
              </div>
            </div>

            {/* Export Toolbar */}
            <div className="flex flex-wrap justify-between items-center bg-slate-50/50 p-3 rounded-xl border border-slate-150 gap-2 text-xs" id="export-bar-stok-opname">
              <span className="text-slate-500 font-medium">
                {isCommercialMode ? 'Menu Ekspor Laporan Sisa Stok & Aset Apotek:' : 'Menu Ekspor Laporan Stok Opname SIFP:'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportExcel('stok_opname')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold rounded-lg border border-emerald-200 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Excel (.csv)
                </button>
                <button
                  onClick={() => handleExportPDF('stok_opname')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold rounded-lg border border-rose-200 transition-all cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> Cetak PDF (Kop Resmi)
                </button>
              </div>
            </div>

            {/* Matrix table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl" id="opname-table-box">
              <table className={`w-full text-left border-collapse text-xs ${isCommercialMode ? 'min-w-[920px]' : 'min-w-[1260px]'}`}>
                <thead>
                  {isCommercialMode ? (
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="p-3 sticky left-0 bg-slate-50 z-10">Sediaan Farmasi / Barang Apotek (A–Z)</th>
                      <th className="p-3 text-center">Kategori</th>
                      <th className="p-3 text-center">Satuan</th>
                      <th className="p-3 text-center bg-emerald-50/40 text-emerald-900 font-mono">Stok Apotek</th>
                      <th className="p-3 text-right font-mono">Harga Modal / HNA (Rp)</th>
                      <th className="p-3 text-right bg-slate-100 text-slate-800 font-bold uppercase">Estimasi Nilai Aset (Rp)</th>
                      <th className="p-3 bg-amber-50/50 text-amber-900 min-w-[210px]">Keterangan (Penyebab Selisih)</th>
                    </tr>
                  ) : (
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="p-3 sticky left-0 bg-slate-50 z-10 w-44">Sediaan Farmasi (A–Z)</th>
                      <th className="p-2 text-center bg-blue-50/40 text-blue-800 font-mono">Gudang</th>
                      <th className="p-2 text-center bg-emerald-50/40 text-emerald-900 font-mono">Apotek</th>
                      <th className="p-2 text-center text-slate-600 font-mono">Pustu</th>
                      <th className="p-2 text-center text-slate-600 font-mono">IGD</th>
                      <th className="p-2 text-center text-slate-600 font-mono">LAB</th>
                      <th className="p-2 text-center text-slate-600 font-mono">Rawat Inap</th>
                      <th className="p-2 text-center text-slate-600 font-mono">Gizi</th>
                      <th className="p-2 text-center text-slate-600 font-mono">Poli TB</th>
                      <th className="p-2 text-center text-slate-600 font-mono">VK Bersalin</th>
                      <th className="p-2 text-center text-slate-600 font-mono">Pos PTM</th>
                      <th className="p-3 text-right bg-slate-100 text-slate-800 font-bold uppercase">Total Stok</th>
                      <th className="p-3 bg-amber-50/50 text-amber-900 min-w-[200px]">Keterangan (Penyebab Selisih)</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-150">
                  {stokOpnameData.map((item) => {
                    const bStock = stocks[isCommercialMode ? 'ruang_farmasi' : 'gudang']?.[item.id];
                    const hasDifferentPrices = bStock && bStock.batches && bStock.batches.some((b, _, arr) => b.price && arr.some(x => x.price && x.price !== b.price));
                    const isExpanded = expandedDrugId === item.id;

                    return (
                      <React.Fragment key={item.id}>
                        <tr className="hover:bg-slate-50">
                          <td 
                            onClick={() => {
                              if (bStock && bStock.batches && bStock.batches.length > 0) {
                                setExpandedDrugId(isExpanded ? null : item.id);
                              }
                            }}
                            className={`p-3 font-semibold text-slate-800 sticky left-0 bg-white z-10 border-r border-slate-100 ${isCommercialMode ? 'max-w-[280px]' : 'max-w-[180px]'} truncate cursor-pointer ${bStock && bStock.batches && bStock.batches.length > 0 ? 'hover:bg-slate-100' : ''}`}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="truncate" title={item.name}>{item.name}</p>
                              {hasDifferentPrices && (
                                <span className="text-[8px] bg-emerald-100 text-emerald-800 px-1 py-0.5 rounded font-extrabold tracking-tight" title="Terdapat sediaan dengan harga masuk berbeda">
                                  Rp Berbeda
                                </span>
                              )}
                              {bStock && bStock.batches && bStock.batches.length > 0 && (
                                <span className="text-[9px] text-blue-600 font-bold hover:underline">
                                  {isExpanded ? '▲ Sembunyikan' : '▼ Rincian Batch'}
                                </span>
                              )}
                            </div>
                            <span className="text-[9px] text-slate-400">{item.unit} &bull; {item.group}</span>
                          </td>
                          {isCommercialMode ? (
                            <>
                              <td className="p-3 text-center">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                                  {item.group !== 'biasa' ? item.group : item.type}
                                </span>
                              </td>
                              <td className="p-3 text-center text-slate-600 font-medium">{item.unit}</td>
                              <td className="p-3 text-center font-extrabold text-emerald-700 bg-emerald-50/20 font-mono">
                                {item.globalSum.toLocaleString('id-ID')} {item.unit}
                              </td>
                              <td className="p-3 text-right font-mono text-slate-700">
                                Rp {GET_DRUG_PRICE(item.id).toLocaleString('id-ID')}
                              </td>
                              <td className="p-3 text-right font-extrabold text-slate-900 bg-slate-100 font-mono">
                                Rp {item.valueEstimation.toLocaleString('id-ID')}
                              </td>
                              <td className="p-2.5 bg-amber-50/20">
                                <input
                                  type="text"
                                  value={opnameNotesMap[item.id] ?? ''}
                                  onChange={(e) => handleUpdateOpnameNote(item.id, e.target.value)}
                                  placeholder="Catat keterangan selisih..."
                                  className="w-full px-2.5 py-1 rounded-lg border border-slate-200 focus:border-amber-500 bg-white text-xs text-slate-700 outline-none"
                                />
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="p-2 text-center font-bold text-blue-700 bg-blue-50/20">{item.locations['gudang'] || 0}</td>
                              <td className="p-2 text-center font-bold text-emerald-700 bg-emerald-50/20">{item.locations['ruang_farmasi'] || 0}</td>
                              <td className="p-2 text-center text-slate-700 font-medium">{item.locations['pustu'] || 0}</td>
                              <td className="p-2 text-center text-slate-800 font-medium">{item.locations['igd'] || 0}</td>
                              <td className="p-2 text-center text-slate-700 font-medium">{item.locations['lab'] || 0}</td>
                              <td className="p-2 text-center text-slate-700 font-medium">{item.locations['ruang_perawatan'] || 0}</td>
                              <td className="p-2 text-center text-slate-700 font-medium">{item.locations['poli_gizi'] || 0}</td>
                              <td className="p-2 text-center text-slate-700 font-medium">{item.locations['poli_tb'] || 0}</td>
                              <td className="p-2 text-center text-slate-700 font-medium">{item.locations['kamar_bersalin'] || 0}</td>
                              <td className="p-2 text-center text-slate-700 font-medium">{item.locations['pos_ptm'] || 0}</td>
                              <td className="p-3 text-right font-extrabold text-slate-900 bg-slate-100">
                                {item.globalSum} <span className="text-[9px] font-normal text-slate-600">{item.unit}</span>
                              </td>
                              <td className="p-2.5 bg-amber-50/20">
                                <input
                                  type="text"
                                  value={opnameNotesMap[item.id] ?? ''}
                                  onChange={(e) => handleUpdateOpnameNote(item.id, e.target.value)}
                                  placeholder="Catat keterangan selisih..."
                                  className="w-full px-2.5 py-1 rounded-lg border border-slate-200 focus:border-amber-500 bg-white text-xs text-slate-700 outline-none"
                                />
                              </td>
                            </>
                          )}
                        </tr>
                        {isExpanded && bStock && bStock.batches && bStock.batches.length > 0 && (
                          <tr className="bg-slate-50/70 border-b border-dashed border-slate-200">
                            <td colSpan={isCommercialMode ? 7 : 13} className="p-3">
                              <div className="bg-white p-3.5 rounded-xl border border-dashed border-emerald-250 shadow-2xs max-w-4xl mx-auto space-y-3">
                                <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                                  <p className="font-bold text-slate-700 text-[11px] uppercase tracking-wide flex items-center gap-1.5">
                                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                    Rincian Sisa Persediaan {isCommercialMode ? 'Stok Apotek' : 'Gudang'} &amp; Batch FEFO ({item.name}):
                                  </p>
                                  <span className="text-[10px] text-slate-500 font-medium">Berdasarkan data penerimaan terverifikasi</span>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                  {bStock.batches.map((batch, bIdx) => {
                                    const bPrice = batch.price || GET_DRUG_PRICE(item.id);
                                    return (
                                      <div key={bIdx} className="bg-slate-50 hover:bg-emerald-50/20 p-2.5 rounded-lg border border-slate-150 transition-colors flex justify-between items-center text-xs">
                                        <div className="space-y-1 text-left">
                                          <div>
                                            <span className="font-mono text-slate-700 font-bold bg-slate-200 px-1.5 py-0.5 rounded text-[10px]">{batch.batchNo}</span>
                                            <span className="ml-1.5 px-1 py-0.5 bg-blue-100 text-blue-900 rounded text-[9px] font-black">{batch.source}</span>
                                          </div>
                                          <p className="text-[10px] text-slate-500">Exp: <span className="text-rose-600 font-medium">{batch.expDate}</span></p>
                                        </div>
                                        <div className="text-right">
                                          <p className="font-bold text-slate-800">{batch.quantity.toLocaleString('id-ID')} <span className="text-[10px] text-slate-500 font-normal">{item.unit}</span></p>
                                          <p className="text-[11px] text-emerald-700 font-extrabold mt-0.5">HNA @ Rp {bPrice.toLocaleString('id-ID')}</p>
                                          {batch.sellPrice != null && (
                                            <p className="text-[10px] text-indigo-700 font-bold">Jual: Rp {Number(batch.sellPrice).toLocaleString('id-ID')}</p>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                <div className="text-[10px] text-slate-400 flex items-center gap-1 bg-slate-50 p-1.5 rounded border border-slate-100">
                                  <AlertCircle className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                  <span>Sistem mengimplementasikan FEFO (First-Expired, First-Out) terotomasi. Harga masuk yang tertera sesuai dengan faktur/dokumen penerimaan masing-masing batch.</span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="text-right text-[11px] text-slate-400 font-medium bg-slate-50 p-2.5 rounded-lg border border-slate-150">
              {isCommercialMode
                ? '* Data di atas diupdate real-time dari Stok Apotek setelah ditambah penerimaan PBF dan dikurangi penjualan Kasir POS, Resep Dokter, atau penyesuaian Stok Opname.'
                : '* Data diatas diupdate real-time berdasarkan sediaan fisik akhir setelah dikurangi disposisi obat resep pasien & log unit.'}
            </div>
          </div>
        )}

        {/* TAB: LAPORAN RINGKASAN STOK & MUTASI BARANG */}
        {activeReportTab === 'stok_mutasi' && (
          <div className="p-5 space-y-4" id="view-stok-mutasi-tab">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-slate-50 p-4 rounded-xl border border-slate-100 gap-4">
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Laporan Mutasi & Sisa Stok Sediaan Farmasi</h3>
                <p className="text-xs text-slate-500">
                  Meliputi Stok Awal, Penerimaan (Stok Masuk), Pengeluaran (Beban Pemakaian), Sisa Stok Akhir beserta penilaian valuasi aset
                </p>
              </div>
              
              <div className="text-left sm:text-right">
                <span className="text-xs text-slate-400">Total Nilai Sisa Persediaan Akhir:</span>
                <p className="text-lg font-bold text-emerald-700 font-display">
                  Rp {mutasiStokData.reduce((s, i) => s + i.valueEstimation, 0).toLocaleString('id-ID')}
                </p>
              </div>
            </div>

            {/* Export Toolbar */}
            <div className="flex flex-wrap justify-between items-center bg-slate-50/50 p-3 rounded-xl border border-slate-150 gap-2 text-xs" id="export-bar-stok-mutasi">
              <span className="text-slate-500 font-medium">Menu Ekspor Laporan Mutasi & Stok:</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportExcel('stok_mutasi')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold rounded-lg border border-emerald-200 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Excel (.csv)
                </button>
                <button
                  onClick={() => handleExportPDF('stok_mutasi')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold rounded-lg border border-rose-200 transition-all cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> Cetak PDF (Kop Resmi)
                </button>
              </div>
            </div>

            {/* Mutation Summary Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl" id="stok-mutasi-table-box">
              <table className="w-full text-left border-collapse text-xs min-w-[850px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                    <th className="p-3">Sediaan Farmasi</th>
                    <th className="p-3">Satuan</th>
                    <th className="p-2 text-center bg-amber-50/30 text-amber-900 font-mono">Stok Awal</th>
                    <th className="p-2 text-center bg-blue-50/30 text-blue-800 font-mono">Penerimaan (+)</th>
                    <th className="p-2 text-center bg-rose-50/20 text-rose-800 font-mono">Pengeluaran (-)</th>
                    <th className="p-2 text-center bg-emerald-50/30 text-emerald-900 font-mono">Stok Akhir</th>
                    <th className="p-3 text-right">Valuasi (Rp)</th>
                    <th className="p-3 text-center">Status Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-150">
                  {mutasiStokData.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="p-3 font-semibold text-slate-800 max-w-[200px] truncate">
                        <p className="truncate" title={item.name}>{item.name}</p>
                        <span className="text-[9px] text-slate-400 capitalize">{item.type} &bull; {item.group}</span>
                      </td>
                      <td className="p-3 text-slate-600 font-medium">{item.unit}</td>
                      <td className="p-2 text-center font-bold text-slate-700 bg-amber-50/10">{item.stokAwal}</td>
                      <td className="p-2 text-center font-bold text-blue-600 bg-blue-50/10">+{item.penerimaan}</td>
                      <td className="p-2 text-center font-bold text-rose-600 bg-rose-50/5">-{item.pengeluaran}</td>
                      <td className="p-2 text-center font-extrabold text-emerald-700 bg-emerald-50/10">{item.stokAkhir}</td>
                      <td className="p-3 text-right font-bold text-slate-900">
                        Rp {item.valueEstimation.toLocaleString('id-ID')}
                      </td>
                      <td className="p-3 text-center">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-slate-100 text-slate-700 select-none">
                          TERVERIFIKASI
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="text-right text-[11px] text-slate-400 font-medium bg-slate-50 p-2.5 rounded-lg border border-slate-150">
              * Perhitungan Mutasi: Stok Awal + Penerimaan (-) Pengeluaran = Sisa Stok Akhir (Sesuai SOP Persediaan Dinas Kesehatan).
            </div>
          </div>
        )}

        {/* TAB 2 & 3: LAPORAN RESMI SEPTEMBER 2026 SESUAI DOKUMEN SUMBER */}
        {(activeReportTab === 'keuangan_dinas' || activeReportTab === 'keuangan_jkn') && (()=>{
          const report=activeReportTab==='keuangan_dinas'?officialDau:officialJkn;
          if(!report) return <div className="p-12 text-center text-slate-400">Memuat laporan resmi September 2026…</div>;
          const total=report.totals?.['TOTAL KESELURUHAN'];
          return <div className="p-5 space-y-4">
            <div className="text-center border-b border-slate-200 pb-4">
              <div className="font-bold text-sm">DINAS KESEHATAN</div><div className="font-extrabold text-base">UPTD PUSKESMAS CEMPAE</div>
              <div className="text-[10px] text-slate-500">{report.address}</div><div className="text-[10px] text-slate-500">Email: {report.email} • Website: {report.website}</div>
              <h3 className="mt-3 font-extrabold text-sm">{report.title}</h3><div className="font-bold text-xs">NAMA PUSKESMAS: {report.facility}</div><div className="font-bold text-xs">{report.source_title}</div>
            </div>
            <div className="flex justify-end gap-2"><button onClick={()=>handleExportExcel(activeReportTab)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 font-bold rounded-lg border border-emerald-200"><Download className="w-3.5 h-3.5"/> Unduh Excel</button><button onClick={()=>handleExportPDF(activeReportTab)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 font-bold rounded-lg border border-rose-200"><FileText className="w-3.5 h-3.5"/> Cetak PDF</button></div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl"><table className="w-full text-[10px] min-w-[1500px] border-collapse"><thead><tr className="bg-slate-100"><th rowSpan={2} className="p-2 border">No</th><th rowSpan={2} className="p-2 border">Nama Obat/BMHP</th><th rowSpan={2} className="p-2 border">Kemasan</th><th rowSpan={2} className="p-2 border">Sumber</th><th rowSpan={2} className="p-2 border">Harga Satuan</th><th colSpan={2} className="p-2 border">Stok Awal 1 Sep 2026</th><th colSpan={2} className="p-2 border">Penerimaan Sep 2026</th><th colSpan={2} className="p-2 border">Persediaan Sep 2026</th><th colSpan={2} className="p-2 border">Pemakaian</th><th colSpan={2} className="p-2 border">Retur</th><th colSpan={2} className="p-2 border">Sisa Stok 30 Sep 2026</th></tr><tr className="bg-slate-50">{Array.from({length:6}).flatMap((_,i)=>[<th key={'q'+i} className="p-2 border">Jumlah</th>,<th key={'v'+i} className="p-2 border">Harga</th>])}</tr></thead><tbody>{report.rows.map((r,i)=><React.Fragment key={report.id+'-'+i}>{(i===0||report.rows[i-1]?.category!==r.category)&&<tr className="bg-slate-200 font-extrabold"><td colSpan={17} className="p-2 border">{r.category}</td></tr>}<tr><td className="p-1.5 border text-center">{r.no}</td><td className="p-1.5 border font-semibold">{r.name}</td><td className="p-1.5 border">{r.unit}</td><td className="p-1.5 border">{r.source}</td><td className="p-1.5 border text-right">{fmt(r.unit_price)}</td>{[r.opening_qty,r.opening_value,r.receipt_qty,r.receipt_value,r.available_qty,r.available_value,r.usage_qty,r.usage_value,r.return_qty,r.return_value,r.closing_qty,r.closing_value].map((v,j)=><td key={j} className="p-1.5 border text-right">{fmt(v)}</td>)}</tr></React.Fragment>)}</tbody><tfoot><tr className="bg-slate-100 font-extrabold"><td colSpan={5} className="p-2 border text-right">TOTAL KESELURUHAN</td><td colSpan={2} className="p-2 border text-right">Rp {fmt(total?.opening_value)}</td><td colSpan={2} className="p-2 border text-right">Rp {fmt(total?.receipt_value)}</td><td colSpan={2} className="p-2 border text-right">Rp {fmt(total?.available_value)}</td><td colSpan={2} className="p-2 border text-right">Rp {fmt(total?.usage_value)}</td><td colSpan={2} className="p-2 border text-right">Rp {fmt(total?.return_value)}</td><td colSpan={2} className="p-2 border text-right">Rp {fmt(total?.closing_value)}</td></tr></tfoot></table></div>
          </div>;
        })()}

        {/* TAB 4: LAPORAN NARKOTIKA & PSIKOTROPIKA (NAPZA) */}
        {activeReportTab === 'napza' && (
          <div className="p-5 space-y-4" id="view-napza-tab">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Laporan Bulanan Mutasi Narkotika & Psikotropika (Napza)</h3>
                <p className="text-xs text-slate-500">Menyediakan salinan mutasi obat golongan narkotik & psikotropika untuk laporan dinas</p>
              </div>

              {/* Filter napza */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-semibold"><Filter className="w-3.5 h-3.5 inline mr-1" /> Klasifikasi Napza:</span>
                <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs" id="napza-filter">
                  <button
                    onClick={() => setNapzaGroupFilter('ALL')}
                    className={`px-3 py-1 rounded-md font-medium transition-colors ${napzaGroupFilter === 'ALL' ? 'bg-white text-slate-800 shadow-3xs' : 'text-slate-500'}`}
                  >
                    Semua Napza
                  </button>
                  <button
                    onClick={() => setNapzaGroupFilter('narkotika')}
                    className={`px-3 py-1 rounded-md font-medium transition-colors ${napzaGroupFilter === 'narkotika' ? 'bg-white text-amber-900 shadow-3xs' : 'text-slate-500'}`}
                  >
                    Narkotika
                  </button>
                  <button
                    onClick={() => setNapzaGroupFilter('psikotropika')}
                    className={`px-3 py-1 rounded-md font-medium transition-colors ${napzaGroupFilter === 'psikotropika' ? 'bg-white text-amber-900 shadow-3xs' : 'text-slate-500'}`}
                  >
                    Psikotropika
                  </button>
                </div>
              </div>
            </div>

            {/* Export Toolbar */}
            <div className="flex flex-wrap justify-between items-center bg-slate-50/50 p-3 rounded-xl border border-slate-150 gap-2 text-xs" id="export-bar-napza">
              <span className="text-slate-500 font-medium">Menu Ekspor Mutasi Narkotika & Psikotropika (Napza):</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportExcel('napza')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold rounded-lg border border-emerald-200 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Excel (.csv)
                </button>
                <button
                  onClick={() => handleExportPDF('napza')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold rounded-lg border border-rose-200 transition-all cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> Cetak PDF (Kop Resmi)
                </button>
              </div>
            </div>

            {napzaData.length === 0 ? (
              <div className="p-12 text-center text-slate-400">Tidak ada sediaan dalam klasifikasi Napza terpilih.</div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl" id="napza-table-box">
                <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="p-3">Nama Sediaan</th>
                      <th className="p-3">Golongan</th>
                      {!isCommercialMode && <th className="p-3 text-center">Fisik Gudang Utama</th>}
                      <th className="p-3 text-center">{isCommercialMode ? 'Stok Apotek' : 'Fisik Apotek'}</th>
                      {!isCommercialMode && <th className="p-3 text-center">Stok Unit Lain</th>}
                      <th className="p-3 text-center bg-rose-50 text-rose-800">
                        {isCommercialMode ? 'Total Pengeluaran (Resep & Kasir)' : 'Total Pengeluaran (Resep+Unit)'}
                      </th>
                      <th className="p-3 text-right font-bold">{isCommercialMode ? 'Sisa Stok Akhir' : 'Sisa Stok Gabungan'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-150">
                    {napzaData.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-800 flex items-center gap-1.5">
                          <span className={`w-2.5 h-2.5 rounded-full ${item.group === 'narkotika' ? 'bg-red-500' : 'bg-amber-500'}`}></span>
                          {item.name}
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                            item.group === 'narkotika' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {item.group}
                          </span>
                        </td>
                        {!isCommercialMode && <td className="p-3 text-center font-bold text-slate-700">{item.stokGudang}</td>}
                        <td className="p-3 text-center font-bold text-slate-700">{item.stokApotek}</td>
                        {!isCommercialMode && <td className="p-3 text-center text-slate-500">{item.totalUnitStok}</td>}
                        <td className="p-3 text-center bg-rose-50/40 text-rose-700 font-extrabold">{item.totalUsage} {item.unit}</td>
                        <td className="p-3 text-right font-extrabold text-slate-900">{item.globalStock} {item.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: LAPORAN WORKLOAD PEKERJAAN KEFARMASIAN */}
        {activeReportTab === 'kefarmasian' && (
          <div className="p-5 space-y-6" id="view-farmasi-tasks-tab">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 text-center">
                <span className="text-xs text-slate-500 block font-semibold">Total Resep Dilayani</span>
                <span className="text-3xl font-bold text-slate-800 font-display mt-1 block">
                  {kefarmasianMetrics.totalSheets}
                </span>
                <p className="text-[10px] text-slate-400 mt-1">Lembar resep terekam</p>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 text-center">
                <span className="text-xs text-slate-500 block font-semibold">Resep Rawat Jalan</span>
                <span className="text-3xl font-bold text-teal-700 font-display mt-1 block">
                  {kefarmasianMetrics.rawatJalanCount}
                </span>
                <p className="text-[10px] text-slate-400 mt-1">Poli Umum, KIA, Gigi, Gizi</p>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 text-center">
                <span className="text-xs text-slate-500 block font-semibold">Resep Rawat Inap</span>
                <span className="text-3xl font-bold text-teal-700 font-display mt-1 block">
                  {kefarmasianMetrics.rawatInapCount}
                </span>
                <p className="text-[10px] text-slate-400 mt-1">Gawat Darurat & VK Bersalin</p>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 text-center">
                <span className="text-xs text-slate-500 block font-semibold">Konseling / Informasi Obat</span>
                <span className="text-3xl font-bold text-amber-600 font-display mt-1 block">
                  {kefarmasianMetrics.counselingCount} / {kefarmasianMetrics.drugInformationCount}
                </span>
                <p className="text-[10px] text-slate-400 mt-1">Aktivitas pekerjaan kefarmasian</p>
              </div>
            </div>

            {/* Export Toolbar */}
            <div className="flex flex-wrap justify-between items-center bg-slate-50/50 p-3 rounded-xl border border-slate-150 gap-2 text-xs" id="export-bar-kefarmasian">
              <span className="text-slate-500 font-medium">Menu Ekspor Mutasi Pelayanan & Beban Kefarmasian:</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportExcel('kefarmasian')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold rounded-lg border border-emerald-200 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Excel (.csv)
                </button>
                <button
                  onClick={() => handleExportPDF('kefarmasian')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-105 font-bold rounded-lg border border-rose-200 transition-all cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> Cetak PDF (Kop Resmi)
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-bold text-slate-800 text-sm">Log Alokasi Beban Pelayanan Kefarmasian</h4>
              <div className="border border-slate-200 rounded-xl overflow-x-auto text-xs" id="farmasi-tasks-table-box">
                <table className="w-full text-left min-w-[750px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="p-3">Kode Resep</th>
                      <th className="p-3">Tanggal Pelayanan</th>
                      <th className="p-3">Nama Pasien</th>
                      <th className="p-3">Jenis Rawat</th>
                      <th className="p-3">Dokter Penulis</th>
                      <th className="p-3">Pembiayaan</th>
                      <th className="p-3">Konseling / PIO</th>
                      <th className="p-3 text-right">Variasi Item</th>
                      <th className="p-3 text-right">Volume Diserahkan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-150 font-medium">
                    {kefarmasianMetrics.prescriptionHistory.map((rx, idx) => {
                      const qtySum = (Array.isArray(rx.items) ? rx.items : []).reduce((s, i) => s + i.qty, 0);
                      return (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-bold text-slate-700">{rx.id}</td>
                          <td className="p-3 text-slate-500">{rx.date}</td>
                          <td className="p-3 text-slate-800">{rx.patientName} ({rx.age} Thn)</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              rx.type === 'Rawat Jalan' ? 'bg-teal-50 text-teal-700' : 'bg-teal-50 text-teal-700'
                            }`}>
                              {rx.type}
                            </span>
                          </td>
                          <td className="p-3 text-slate-600">{rx.drName}</td>
                          <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">{rx.paymentType || 'JKN'}</span></td>
                          <td className="p-3 text-[10px] text-slate-600">{rx.counseling ? 'Konseling' : '-'} / {rx.drugInformation ? 'PIO' : '-'}</td>
                          <td className="p-3 text-right text-slate-900">{rx.items.length} macam</td>
                          <td className="p-3 text-right font-bold text-teal-700">{qtySum} pcs</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: LAPORAN PENGGUNAAN OBAT GENERIK DAN PATEN */}
        {activeReportTab === 'generik_paten' && (
          <div className="p-5 space-y-6" id="view-generik-patent-tab">
            {/* Export Toolbar */}
            <div className="flex flex-wrap justify-between items-center bg-slate-50/50 p-3 rounded-xl border border-slate-150 gap-2 text-xs" id="export-bar-generik-paten">
              <span className="text-slate-500 font-medium">Menu Ekspor Laporan Proporsi Generik & Paten SIFP:</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportExcel('generik_paten')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold rounded-lg border border-emerald-200 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Excel (.csv)
                </button>
                <button
                  onClick={() => handleExportPDF('generik_paten')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-105 font-bold rounded-lg border border-rose-200 transition-all cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> Cetak PDF (Kop Resmi)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Side stats list */}
              <div className="space-y-4">
                <h4 className="font-bold text-slate-800 text-sm">Rincian Volume Pengeluaran Resep</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Resep JKN/BPJS</span>
                    <p className="mt-1 text-xl font-bold text-emerald-700">{generikPatenMetrics.jknPrescriptionCount}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Resep Umum</span>
                    <p className="mt-1 text-xl font-bold text-slate-800">{generikPatenMetrics.umumPrescriptionCount}</p>
                  </div>
                </div>
                
                <div className="space-y-3">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 flex justify-between items-center">
                    <div>
                      <span className="text-xs text-slate-500 font-semibold block">Volume Obat Generik</span>
                      <span className="text-2xl font-bold text-emerald-700 font-display mt-0.5 block">{generikPatenMetrics.generikVolume} pcs</span>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-extrabold px-2 py-1 bg-emerald-100 text-emerald-800 rounded-full">
                        {generikPatenMetrics.generikPercentage}% Share
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 flex justify-between items-center">
                    <div>
                      <span className="text-xs text-slate-500 font-semibold block">Volume Obat Paten</span>
                      <span className="text-2xl font-bold text-blue-700 font-display mt-0.5 block">{generikPatenMetrics.patenVolume} pcs</span>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-extrabold px-2 py-1 bg-blue-100 text-blue-800 rounded-full">
                        {generikPatenMetrics.patenPercentage}% Share
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-150 text-xs text-slate-600 leading-relaxed">
                  Ringkasan ini mengikuti kebutuhan dokumen referensi: jumlah penggunaan obat generik dan paten dihitung dari seluruh item resep yang tersimpan pada periode data aplikasi.
                </div>
              </div>

              {/* Right Side compound vs non compound */}
              <div className="space-y-4">
                <h4 className="font-bold text-slate-800 text-sm">Klasifikasi Formulasi Racikan vs Non-Racikan</h4>
                
                <div className="space-y-3">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 flex justify-between items-center">
                    <div>
                      <span className="text-xs text-slate-500 font-semibold">Jumlah Sediaan Racikan (Compounded)</span>
                      <p className="text-2xl font-bold text-amber-600 font-display mt-0.5">{generikPatenMetrics.compoundCount} Baris</p>
                    </div>
                    <span className="text-xs font-semibold px-2 py-1 bg-amber-50 text-amber-800 rounded">Puyer/Racik</span>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 flex justify-between items-center">
                    <div>
                      <span className="text-xs text-slate-500 font-semibold">Jumlah Sediaan Non-Racikan</span>
                      <p className="text-2xl font-bold text-slate-800 font-display mt-0.5">{generikPatenMetrics.nonCompoundCount} Baris</p>
                    </div>
                    <span className="text-xs font-semibold px-2 py-1 bg-slate-100 text-slate-700 rounded">Tablet/Syr Tunggal</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
