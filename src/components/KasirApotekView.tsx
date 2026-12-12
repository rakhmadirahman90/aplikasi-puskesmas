import React, { useState, useMemo, useEffect } from 'react';
import {
  Medicine,
  StockStore,
  Prescription,
  Receipt,
  UnitInfo,
  PosSaleItem,
  PosTransaction,
  getDrugDefaultPrice
} from '../types';
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Printer,
  CheckCircle2,
  FileText,
  Download,
  CreditCard,
  Banknote,
  QrCode,
  ShieldCheck,
  RotateCcw,
  SlidersHorizontal,
  X,
  Receipt as ReceiptIcon,
  History,
  UserCheck
} from 'lucide-react';

interface KasirApotekViewProps {
  medicines: Medicine[];
  stocks: StockStore;
  prescriptions: Prescription[];
  receipts: Receipt[];
  units: UnitInfo[];
  posTransactions: PosTransaction[];
  activeRole: string;
  activeUnitId: string;
  userName: string;
  systemDate: string;
  facilityTitle: string;
  onCheckoutPos: (tx: PosTransaction) => Promise<boolean>;
  onVoidPos: (txId: string, reason: string) => Promise<boolean>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}

const PRICE_BOOK_STORAGE_KEY = 'sifp_pos_custom_prices_v1';
const MARGIN_STORAGE_KEY = 'sifp_pos_default_margin_pct_v1';
const ITEM_MARGINS_STORAGE_KEY = 'sifp_pos_item_margins_v1';

export default function KasirApotekView({
  medicines,
  stocks,
  prescriptions,
  receipts,
  units,
  posTransactions,
  activeRole,
  activeUnitId,
  userName,
  systemDate,
  facilityTitle,
  onCheckoutPos,
  onVoidPos,
  onNotify
}: KasirApotekViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'pos' | 'history' | 'pricebook'>('pos');
  const selectedUnitId = 'ruang_farmasi';
  const isApjOrAdmin = activeRole === 'apj' || activeRole === 'admin';

  // Default Margin % for selling price over cost price (HNA)
  const [defaultMarginPct, setDefaultMarginPct] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(MARGIN_STORAGE_KEY);
      return saved != null ? Number(saved) : 25;
    } catch {
      return 25;
    }
  });

  // Custom override sell prices per medicineId
  const [customSellPrices, setCustomSellPrices] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(PRICE_BOOK_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Custom per-item margin % and profile synced with Penerimaan
  const [itemMargins, setItemMargins] = useState<
    Record<string, { marginPct: number; marginProfile?: string; costPrice?: number; sellPrice?: number }>
  >(() => {
    try {
      const raw = localStorage.getItem(ITEM_MARGINS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    const reloadPriceBook = () => {
      try {
        const rawPrices = localStorage.getItem(PRICE_BOOK_STORAGE_KEY);
        if (rawPrices) setCustomSellPrices(JSON.parse(rawPrices));
        const rawMargins = localStorage.getItem(ITEM_MARGINS_STORAGE_KEY);
        if (rawMargins) setItemMargins(JSON.parse(rawMargins));
      } catch {
        // ignore
      }
    };
    window.addEventListener('sifp-pricebook-updated', reloadPriceBook);
    return () => window.removeEventListener('sifp-pricebook-updated', reloadPriceBook);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(MARGIN_STORAGE_KEY, String(defaultMarginPct));
    } catch {
      // ignore
    }
  }, [defaultMarginPct]);

  const saveCustomSellPrice = (medicineId: string, price: number, costBasis?: number, profileOverride?: string) => {
    const next = { ...customSellPrices };
    const nextMargins = { ...itemMargins };
    const cost = costBasis ?? getCostPrice(medicineId);

    if (price > 0) {
      const rounded = Math.round(price);
      next[medicineId] = rounded;
      const calcPct = cost > 0 ? Number((((rounded - cost) / cost) * 100).toFixed(1)) : defaultMarginPct;
      nextMargins[medicineId] = {
        marginPct: calcPct,
        marginProfile: profileOverride || nextMargins[medicineId]?.marginProfile || 'custom',
        costPrice: cost,
        sellPrice: rounded
      };
    } else {
      delete next[medicineId];
      delete nextMargins[medicineId];
    }
    setCustomSellPrices(next);
    setItemMargins(nextMargins);
    try {
      localStorage.setItem(PRICE_BOOK_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(ITEM_MARGINS_STORAGE_KEY, JSON.stringify(nextMargins));
    } catch {
      // ignore
    }
  };

  const saveCustomItemMarginPct = (medicineId: string, pct: number, profileOverride?: string) => {
    const cost = getCostPrice(medicineId);
    const sell = Math.round((cost * (1 + Math.max(0, pct) / 100)) / 100) * 100;
    const next = { ...customSellPrices, [medicineId]: sell };
    const nextMargins = {
      ...itemMargins,
      [medicineId]: {
        marginPct: pct,
        marginProfile: profileOverride || itemMargins[medicineId]?.marginProfile || 'custom',
        costPrice: cost,
        sellPrice: sell
      }
    };
    setCustomSellPrices(next);
    setItemMargins(nextMargins);
    try {
      localStorage.setItem(PRICE_BOOK_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(ITEM_MARGINS_STORAGE_KEY, JSON.stringify(nextMargins));
    } catch {
      // ignore
    }
  };

  // Resolve HNA / Cost Price from live batch -> receipt -> default catalog price
  const getCostPrice = (medId: string): number => {
    const unitBatches = stocks[selectedUnitId]?.[medId]?.batches || [];
    for (const b of unitBatches) {
      if (b.price && b.price > 0) return Number(b.price);
    }
    const gudangBatches = stocks.gudang?.[medId]?.batches || [];
    for (const b of gudangBatches) {
      if (b.price && b.price > 0) return Number(b.price);
    }
    for (const r of receipts) {
      for (const item of r.items || []) {
        if (item.medicineId === medId && item.price && item.price > 0) {
          return Number(item.price);
        }
      }
    }
    return getDrugDefaultPrice(medId);
  };

  const getRecommendedSellPrice = (medId: string): number => {
    if (customSellPrices[medId] && customSellPrices[medId] > 0) {
      return customSellPrices[medId];
    }
    // Check if latest receipt has per-item sellPrice or marginPct
    for (const r of receipts) {
      for (const item of r.items || []) {
        if (item.medicineId === medId) {
          if (item.sellPrice && item.sellPrice > 0) return Number(item.sellPrice);
          if (item.marginPct != null && item.price && item.price > 0) {
            return Math.round((Number(item.price) * (1 + Number(item.marginPct) / 100)) / 100) * 100;
          }
        }
      }
    }
    const cost = getCostPrice(medId);
    const itemPct = itemMargins[medId]?.marginPct ?? defaultMarginPct;
    const rawSell = cost * (1 + itemPct / 100);
    return Math.round(rawSell / 100) * 100; // Round to nearest Rp 100
  };

  // POS Cart State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'obat' | 'bmhp'>('ALL');
  const [saleType, setSaleType] = useState<'OTC / Bebas' | 'Resep Dokter'>('OTC / Bebas');
  const [linkedPrescriptionId, setLinkedPrescriptionId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('Pelanggan Umum');
  const [doctorName, setDoctorName] = useState<string>('');
  const [cart, setCart] = useState<PosSaleItem[]>([]);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [includePpn, setIncludePpn] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<'Tunai' | 'QRIS' | 'Debit / Transfer' | 'JKN / BPJS'>('Tunai');
  const [paymentRef, setPaymentRef] = useState<string>('');
  const [amountPaidInput, setAmountPaidInput] = useState<string>('');
  const [deductStock, setDeductStock] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Receipt Print Modal State
  const [activeReceiptTx, setActiveReceiptTx] = useState<PosTransaction | null>(null);
  const [showRxPickerModal, setShowRxPickerModal] = useState<boolean>(false);

  // History filter state
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>('ALL');

  const unitStocks = stocks[selectedUnitId] || {};

  // Set of prescription IDs already paid in POS
  const paidPrescriptionIds = useMemo(() => {
    const s = new Set<string>();
    posTransactions.forEach((tx) => {
      if (tx.status === 'Lunas' && tx.prescriptionId) {
        s.add(tx.prescriptionId);
      }
    });
    return s;
  }, [posTransactions]);

  // Catalog items filtered
  const catalogMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return medicines.filter((m) => {
      const kind = m.itemKind || 'obat';
      if (categoryFilter !== 'ALL' && kind !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.unit.toLowerCase().includes(q)
      );
    });
  }, [medicines, searchQuery, categoryFilter]);

  const getFefoBatchNo = (medId: string): string | undefined => {
    const batches = [...(unitStocks[medId]?.batches || [])]
      .filter((b) => Number(b.quantity) > 0)
      .sort((a, b) => String(a.expDate).localeCompare(String(b.expDate)));
    if (batches.length > 0) return batches[0].batchNo;
    const gBatches = [...(stocks.gudang?.[medId]?.batches || [])]
      .filter((b) => Number(b.quantity) > 0)
      .sort((a, b) => String(a.expDate).localeCompare(String(b.expDate)));
    return gBatches[0]?.batchNo;
  };

  const addToCart = (med: Medicine, defaultQty = 1, isCompound = false) => {
    const available = Number(unitStocks[med.id]?.total || 0);
    const existingIdx = cart.findIndex((c) => c.medicineId === med.id);
    const currentInCart = existingIdx >= 0 ? cart[existingIdx].qty : 0;

    if (deductStock && currentInCart + defaultQty > available) {
      onNotify(
        'warning',
        `Stok ${med.name} di unit ini tersisa ${available} ${med.unit}.`
      );
      if (available <= currentInCart) return;
    }

    const costPrice = getCostPrice(med.id);
    const sellPrice = getRecommendedSellPrice(med.id);
    const compoundFlag = Boolean(isCompound || med.compoundType === 'racikan' || med.unit?.toLowerCase() === 'puyer');
    const defaultTuslah = compoundFlag ? 3000 : saleType === 'Resep Dokter' ? 1000 : 0;

    if (existingIdx >= 0) {
      setCart((prev) =>
        prev.map((item, i) =>
          i === existingIdx ? { ...item, qty: item.qty + defaultQty } : item
        )
      );
    } else {
      setCart((prev) => [
        ...prev,
        {
          medicineId: med.id,
          medicineName: med.name,
          unit: med.unit,
          qty: defaultQty,
          costPrice,
          sellPrice,
          tuslahFee: defaultTuslah,
          discountItem: 0,
          batchNo: getFefoBatchNo(med.id),
          isCompound: compoundFlag
        }
      ]);
    }
  };

  const updateCartItem = (medId: string, patch: Partial<PosSaleItem>) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.medicineId !== medId) return item;
        const next = { ...item, ...patch };
        if (next.qty < 1) next.qty = 1;
        const available = Number(unitStocks[medId]?.total || 0);
        if (deductStock && next.qty > available && available > 0) {
          onNotify('warning', `Maksimal stok tersedia: ${available} ${item.unit}`);
          next.qty = available;
        }
        return next;
      })
    );
  };

  const removeFromCart = (medId: string) => {
    setCart((prev) => prev.filter((item) => item.medicineId !== medId));
  };

  const clearCart = () => {
    setCart([]);
    setLinkedPrescriptionId('');
    setSaleType('OTC / Bebas');
    setCustomerName('Pelanggan Umum');
    setDoctorName('');
    setDiscountAmount(0);
    setAmountPaidInput('');
    setPaymentRef('');
    setDeductStock(true);
    setNotes('');
  };

  // Pull items from an existing Prescription
  const importPrescriptionToCart = (rx: Prescription) => {
    const newItems: PosSaleItem[] = [];
    for (const rxItem of rx.items || []) {
      const med = medicines.find((m) => m.id === rxItem.medicineId);
      if (!med) continue;
      const costPrice = getCostPrice(med.id);
      const sellPrice = getRecommendedSellPrice(med.id);
      const compoundFlag = Boolean(rxItem.isCompound || med.compoundType === 'racikan' || med.unit?.toLowerCase() === 'puyer');
      newItems.push({
        medicineId: med.id,
        medicineName: med.name,
        unit: med.unit,
        qty: Number(rxItem.qty || 1),
        costPrice,
        sellPrice,
        tuslahFee: compoundFlag ? 3000 : 1000,
        discountItem: 0,
        batchNo: getFefoBatchNo(med.id),
        isCompound: compoundFlag
      });
    }
    setCart(newItems);
    setSaleType('Resep Dokter');
    setLinkedPrescriptionId(rx.id);
    setCustomerName(rx.patientName || 'Pasien Resep');
    setDoctorName(rx.drName || '');
    // Prescriptions saved via Ruang Farmasi already deducted stock when dispensed
    setDeductStock(false);
    if (rx.paymentType === 'JKN') {
      setPaymentMethod('JKN / BPJS');
    } else {
      setPaymentMethod('Tunai');
    }
    setShowRxPickerModal(false);
    onNotify(
      'info',
      `Resep ${rx.id} (${rx.patientName}) dimuat ke kasir. Pemotongan stok dinonaktifkan otomatis karena stok sudah dipotong saat pelayanan resep.`
    );
  };

  // Totals Calculation
  const subtotal = useMemo(
    () =>
      cart.reduce(
        (acc, item) => acc + Math.max(0, item.qty * item.sellPrice - (item.discountItem || 0)),
        0
      ),
    [cart]
  );

  const totalTuslah = useMemo(
    () => cart.reduce((acc, item) => acc + Number(item.tuslahFee || 0), 0),
    [cart]
  );

  const taxableBase = Math.max(0, subtotal + totalTuslah - (discountAmount || 0));
  const taxAmount = includePpn ? Math.round(taxableBase * 0.11) : 0;
  const grandTotal = Math.max(0, taxableBase + taxAmount);

  const effectiveAmountPaid =
    paymentMethod === 'Tunai'
      ? Number(amountPaidInput || 0)
      : grandTotal;

  const changeAmount = Math.max(0, effectiveAmountPaid - grandTotal);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      onNotify('warning', 'Keranjang kasir masih kosong. Tambahkan obat atau BMHP terlebih dahulu.');
      return;
    }
    if (paymentMethod === 'Tunai' && effectiveAmountPaid < grandTotal) {
      onNotify('error', 'Nominal uang diterima kurang dari total tagihan.');
      return;
    }

    if (deductStock) {
      for (const item of cart) {
        const avail = Number(unitStocks[item.medicineId]?.total || 0);
        if (item.qty > avail) {
          onNotify(
            'error',
            `Stok ${item.medicineName} tidak mencukupi (tersedia ${avail}, diminta ${item.qty}).`
          );
          return;
        }
      }
    }

    setIsSubmitting(true);
    const dateCompact = systemDate.replace(/-/g, '');
    const seq = String(posTransactions.length + 1).padStart(3, '0');
    const rand = Math.random().toString(36).substring(2, 5).toUpperCase();
    const tx: PosTransaction = {
      id: `INV-${dateCompact}-${seq}${rand}`,
      date: systemDate,
      timestamp: new Date().toISOString(),
      unitId: selectedUnitId,
      saleType,
      prescriptionId: linkedPrescriptionId || undefined,
      customerName: customerName.trim() || 'Pelanggan Umum',
      doctorName: doctorName.trim() || undefined,
      paymentMethod,
      paymentRef: paymentRef.trim() || undefined,
      items: cart,
      subtotal,
      totalTuslah,
      discountAmount: Number(discountAmount || 0),
      taxAmount,
      grandTotal,
      amountPaid: effectiveAmountPaid,
      changeAmount,
      deductStock,
      cashierName: userName,
      notes: notes.trim() || undefined,
      status: 'Lunas'
    };

    const ok = await onCheckoutPos(tx);
    setIsSubmitting(false);
    if (ok) {
      setActiveReceiptTx(tx);
      clearCart();
    }
  };

  // Summary metrics for History & Shift Report
  const activeTransactions = useMemo(
    () => posTransactions.filter((t) => t.status === 'Lunas'),
    [posTransactions]
  );

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return posTransactions.filter((t) => {
      if (historyDateFilter && t.date !== historyDateFilter) return false;
      if (historyPaymentFilter !== 'ALL' && t.paymentMethod !== historyPaymentFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.cashierName.toLowerCase().includes(q) ||
        t.items.some((i) => i.medicineName.toLowerCase().includes(q))
      );
    });
  }, [posTransactions, historySearch, historyDateFilter, historyPaymentFilter]);

  const kpiSummary = useMemo(() => {
    const validList = filteredHistory.filter((t) => t.status === 'Lunas');
    let omzet = 0;
    let hpp = 0;
    let cashTotal = 0;
    let nonCashTotal = 0;
    let jknTotal = 0;

    for (const t of validList) {
      omzet += Number(t.grandTotal || 0);
      for (const item of t.items || []) {
        hpp += Number(item.costPrice || 0) * Number(item.qty || 0);
      }
      if (t.paymentMethod === 'Tunai') cashTotal += Number(t.grandTotal || 0);
      else if (t.paymentMethod === 'JKN / BPJS') jknTotal += Number(t.grandTotal || 0);
      else nonCashTotal += Number(t.grandTotal || 0);
    }

    const grossProfit = omzet - hpp;
    return {
      count: validList.length,
      omzet,
      hpp,
      grossProfit,
      cashTotal,
      nonCashTotal,
      jknTotal
    };
  }, [filteredHistory]);

  const handleExportCsv = () => {
    const headers = [
      'No_Nota',
      'Tanggal',
      'Jenis_Transaksi',
      'Pelanggan',
      'Metode_Bayar',
      'Subtotal',
      'Tuslah_Embalase',
      'Diskon',
      'PPN',
      'Grand_Total',
      'HPP_Estimasi',
      'Margin_Kotor',
      'Kasir',
      'Status'
    ];
    const rows = filteredHistory.map((t) => {
      const hpp = (t.items || []).reduce((s, i) => s + Number(i.costPrice || 0) * Number(i.qty || 0), 0);
      const margin = t.status === 'Lunas' ? Number(t.grandTotal || 0) - hpp : 0;
      return [
        t.id,
        t.date,
        `"${t.saleType}"`,
        `"${t.customerName.replace(/"/g, '""')}"`,
        `"${t.paymentMethod}"`,
        t.subtotal,
        t.totalTuslah,
        t.discountAmount,
        t.taxAmount,
        t.grandTotal,
        hpp,
        margin,
        `"${t.cashierName}"`,
        t.status
      ].join(',');
    });
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Rekap_Kasir_Apotek_${systemDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintReceipt = (tx: PosTransaction) => {
    setActiveReceiptTx(tx);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const formatRupiah = (n: number) =>
    'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');

  return (
    <div className="space-y-5">
      {/* Top Workspace Header & Sub-Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900 font-display tracking-tight">
            Kasir & Point of Sale (POS) Apotek
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Penjualan obat bebas (OTC), pembayaran resep dokter, cetak struk kasir, dan rekapitulasi omzet harian terintegrasi stok FEFO.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveSubTab('pos')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'pos'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              Kasir Penjualan
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('history')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'history'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Riwayat & Omzet ({activeTransactions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('pricebook')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'pricebook'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {isApjOrAdmin ? 'Pengaturan Harga Jual (APJ)' : 'Daftar Harga Jual (Lihat Saja)'}
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: POINT OF SALE (KASIR) */}
      {activeSubTab === 'pos' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT 7 COLS: Medicine Catalog & Quick Prescription Import */}
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Katalog Obat & BMHP Siap Jual
                </h3>
                <p className="text-xs text-slate-500">
                  Klik item untuk memasukkan ke keranjang kasir. Harga jual otomatis dihitung dari HNA + Margin ({defaultMarginPct}%).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800 whitespace-nowrap">
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                  Stok Aktif: Stok Apotek (FEFO)
                </span>
                <button
                  type="button"
                  onClick={() => setShowRxPickerModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Tarik Resep ({prescriptions.filter((r) => !paidPrescriptionIds.has(r.id)).length})
                </button>
              </div>
            </div>

            {/* Search & Category Filter */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama obat, BMHP, kode item, atau satuan..."
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-4 py-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                {(['ALL', 'obat', 'bmhp'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      categoryFilter === cat
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat === 'ALL' ? 'Semua Item' : cat === 'obat' ? 'Obat' : 'BMHP / Alkes'}
                  </button>
                ))}
              </div>
            </div>

            {/* Catalog Table Grid */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-[520px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Nama Sediaan / Item</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Stok</th>
                    <th className="py-2.5 px-3 font-semibold text-right">HNA / Modal</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Harga Jual</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {catalogMedicines.map((med) => {
                    const avail = Number(unitStocks[med.id]?.total || 0);
                    const cost = getCostPrice(med.id);
                    const sell = getRecommendedSellPrice(med.id);
                    const fefoBatch = getFefoBatchNo(med.id);
                    const inCart = cart.find((c) => c.medicineId === med.id)?.qty || 0;

                    return (
                      <tr
                        key={med.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{med.name}</div>
                          <div className="text-[11px] text-slate-500">
                            <span>{(med.itemKind || 'obat').toUpperCase()}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{med.unit}</span>
                            {fefoBatch && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono">Batch {fefoBatch}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <span
                            className={`font-bold ${
                              avail <= 0
                                ? 'text-rose-600'
                                : avail < 50
                                ? 'text-amber-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {avail.toLocaleString('id-ID')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                          {formatRupiah(cost)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-800">
                          {formatRupiah(sell)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => addToCart(med, 1, med.compoundType === 'racikan')}
                            disabled={deductStock && avail <= 0}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {inCart > 0 ? `Tambah (${inCart})` : 'Pilih'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {catalogMedicines.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Tidak ada obat atau BMHP yang sesuai dengan pencarian.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* RIGHT 5 COLS: Active Cashier Register & Payment Checkout */}
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ReceiptIcon className="w-4 h-4 text-emerald-700" />
                  Keranjang & Pembayaran Kasir
                </h3>
                <p className="text-xs text-slate-500">
                  Kasir aktif: <strong className="text-slate-700">{userName}</strong> · Tanggal: <span className="font-mono">{systemDate}</span>
                </p>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors"
                >
                  Kosongkan
                </button>
              )}
            </div>

            <form onSubmit={handleCheckout} className="space-y-4">
              {/* Customer & Transaction Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Kategori Penjualan
                  </label>
                  <select
                    value={saleType}
                    onChange={(e) => setSaleType(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 bg-white"
                  >
                    <option value="OTC / Bebas">OTC / Penjualan Bebas</option>
                    <option value="Resep Dokter">Pelayanan Resep Dokter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Nama Pembeli / Pasien
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Pelanggan Umum / Nama Pasien"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                {saleType === 'Resep Dokter' && (
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Dokter Penulis Resep
                      </label>
                      <input
                        type="text"
                        value={doctorName}
                        onChange={(e) => setDoctorName(e.target.value)}
                        placeholder="dr. Pemeriksa"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        No. Referensi Resep
                      </label>
                      <input
                        type="text"
                        value={linkedPrescriptionId}
                        onChange={(e) => setLinkedPrescriptionId(e.target.value)}
                        placeholder="Opsional (mis. RX-001)"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Cart Items List */}
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {cart.length === 0 ? (
                  <div className="py-10 px-4 text-center text-xs text-slate-500">
                    Belum ada item di keranjang. Pilih obat dari daftar di sebelah kiri atau klik <strong>Tarik Resep</strong>.
                  </div>
                ) : (
                  cart.map((item) => {
                    const lineTotal = Math.max(0, item.qty * item.sellPrice + (item.tuslahFee || 0) - (item.discountItem || 0));
                    return (
                      <div key={item.medicineId} className="p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900">{item.medicineName}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCartItem(item.medicineId, {
                                    isCompound: !item.isCompound,
                                    tuslahFee: !item.isCompound && item.tuslahFee === 0 ? 3000 : item.tuslahFee
                                  })
                                }
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                                  item.isCompound
                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                                }`}
                                title="Klik untuk menandai sebagai Obat Racikan (jumlah tablet & tuslah otomatis disembunyikan pada struk)"
                              >
                                {item.isCompound ? 'Racikan (Sembunyikan Tablet & Tuslah di Struk)' : 'Non-Racikan'}
                              </button>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              HNA {formatRupiah(item.costPrice)} / {item.unit}
                              {item.batchNo ? ` · Batch ${item.batchNo}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.medicineId)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                            aria-label="Hapus item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-12 gap-2 items-center">
                          {/* Qty Stepper */}
                          <div className="col-span-4 flex items-center border border-slate-200 rounded-lg overflow-hidden">
                            <button
                              type="button"
                              onClick={() => updateCartItem(item.medicineId, { qty: Math.max(1, item.qty - 1) })}
                              className="px-2 py-1 bg-slate-50 hover:bg-slate-100 text-slate-700"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={item.qty}
                              onChange={(e) =>
                                updateCartItem(item.medicineId, { qty: Math.max(1, Number(e.target.value) || 1) })
                              }
                              className="w-full text-center text-xs font-mono font-bold tabular-nums py-1 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartItem(item.medicineId, { qty: item.qty + 1 })}
                              className="px-2 py-1 bg-slate-50 hover:bg-slate-100 text-slate-700"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          {/* Editable Unit Sell Price */}
                          <div className="col-span-4">
                            <label className="block text-[10px] text-slate-500">Harga @ (Rp)</label>
                            <input
                              type="number"
                              min={0}
                              value={item.sellPrice}
                              onChange={(e) =>
                                updateCartItem(item.medicineId, { sellPrice: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono tabular-nums text-right"
                            />
                          </div>

                          {/* Tuslah / Jasa */}
                          <div className="col-span-4">
                            <label className="block text-[10px] text-slate-500">Tuslah/Jasa (Rp)</label>
                            <input
                              type="number"
                              min={0}
                              value={item.tuslahFee}
                              onChange={(e) =>
                                updateCartItem(item.medicineId, { tuslahFee: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono tabular-nums text-right"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1">
                          <span className="text-slate-500">
                            {item.qty} {item.unit} × {formatRupiah(item.sellPrice)}
                            {item.tuslahFee > 0 ? ` + Tuslah ${formatRupiah(item.tuslahFee)}` : ''}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-slate-900">
                            {formatRupiah(lineTotal)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Stock Deduction & Tax Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={deductStock}
                    onChange={(e) => setDeductStock(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>Potong stok unit otomatis (FEFO)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={includePpn}
                    onChange={(e) => setIncludePpn(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>PPN 11%</span>
                </label>
              </div>

              {/* Financial Summary */}
              <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal Obat & BMHP</span>
                  <span className="font-mono tabular-nums font-semibold">{formatRupiah(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Total Jasa Tuslah & Embalase</span>
                  <span className="font-mono tabular-nums font-semibold">{formatRupiah(totalTuslah)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Potongan / Diskon Nota (Rp)</span>
                  <input
                    type="number"
                    min={0}
                    value={discountAmount || ''}
                    onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="0"
                    className="w-28 rounded-lg border border-slate-200 px-2 py-1 text-right font-mono tabular-nums text-xs"
                  />
                </div>
                {includePpn && (
                  <div className="flex justify-between text-slate-600">
                    <span>PPN (11%)</span>
                    <span className="font-mono tabular-nums font-semibold">{formatRupiah(taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                  <span>Total Tagihan</span>
                  <span className="font-mono tabular-nums text-lg text-emerald-800">
                    {formatRupiah(grandTotal)}
                  </span>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-2.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Metode Pembayaran
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'Tunai', icon: Banknote },
                      { id: 'QRIS', icon: QrCode },
                      { id: 'Debit / Transfer', icon: CreditCard },
                      { id: 'JKN / BPJS', icon: ShieldCheck }
                    ] as const
                  ).map((pm) => {
                    const Icon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{pm.id}</span>
                      </button>
                    );
                  })}
                </div>

                {paymentMethod === 'Tunai' ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Uang Diterima (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={amountPaidInput}
                        onChange={(e) => setAmountPaidInput(e.target.value)}
                        placeholder={String(grandTotal)}
                        className="w-40 rounded-xl border border-slate-300 px-3 py-2 text-right font-mono font-bold tabular-nums text-sm text-slate-900"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAmountPaidInput(String(grandTotal))}
                        className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                      >
                        Uang Pas
                      </button>
                      {[10000, 20000, 50000, 100000, 200000].map((denom) => (
                        <button
                          key={denom}
                          type="button"
                          onClick={() => setAmountPaidInput(String(denom))}
                          className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-mono tabular-nums font-semibold text-slate-700"
                        >
                          {denom.toLocaleString('id-ID')}
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-between items-center rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs">
                      <span className="font-semibold text-emerald-900">Kembalian</span>
                      <span className="font-mono font-bold tabular-nums text-sm text-emerald-800">
                        {formatRupiah(changeAmount)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="pt-1">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Nomor Referensi / Approval / SEP ({paymentMethod})
                    </label>
                    <input
                      type="text"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="Contoh: REF-QRIS-99281 / No. Kartu BPJS"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting || cart.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white py-3 px-4 text-sm font-bold transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isSubmitting ? 'Memproses Pembayaran...' : `Selesaikan & Cetak Struk (${formatRupiah(grandTotal)})`}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 2: HISTORY & SHIFT OMZET REPORT */}
      {activeSubTab === 'history' && (
        <div className="space-y-5">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Total Omzet Penjualan</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatRupiah(kpiSummary.omzet)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                <span>{kpiSummary.count} nota lunas</span>
                <span aria-hidden="true"> · </span>
                <span>HPP {formatRupiah(kpiSummary.hpp)}</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Estimasi Margin & Jasa</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {formatRupiah(kpiSummary.grossProfit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Selisih harga jual + tuslah terhadap HNA
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Penerimaan Kas Tunai</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatRupiah(kpiSummary.cashTotal)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Uang fisik laci kasir
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Non-Tunai & Klaim JKN</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatRupiah(kpiSummary.nonCashTotal + kpiSummary.jknTotal)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                <span>QRIS/Debit {formatRupiah(kpiSummary.nonCashTotal)}</span>
                <span aria-hidden="true"> · </span>
                <span>JKN {formatRupiah(kpiSummary.jknTotal)}</span>
              </div>
            </div>
          </div>

          {/* Filter & Export Toolbar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Cari nomor nota, pelanggan, kasir, atau obat..."
                    className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <input
                  type="date"
                  value={historyDateFilter}
                  onChange={(e) => setHistoryDateFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
                <select
                  value={historyPaymentFilter}
                  onChange={(e) => setHistoryPaymentFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold bg-white"
                >
                  <option value="ALL">Semua Metode Bayar</option>
                  <option value="Tunai">Tunai</option>
                  <option value="QRIS">QRIS</option>
                  <option value="Debit / Transfer">Debit / Transfer</option>
                  <option value="JKN / BPJS">JKN / BPJS</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh CSV Rekap Kasir
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">No. Nota & Waktu</th>
                    <th className="py-2.5 px-3 font-semibold">Pelanggan & Kategori</th>
                    <th className="py-2.5 px-3 font-semibold">Rincian Item</th>
                    <th className="py-2.5 px-3 font-semibold">Metode Bayar</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total Nota</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Status & Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredHistory.map((tx) => (
                    <tr key={tx.id} className={tx.status === 'Void' ? 'bg-rose-50/40 text-slate-400' : 'hover:bg-slate-50/80'}>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        <div className="font-bold text-slate-900">{tx.id}</div>
                        <div className="text-[11px] text-slate-500">
                          {tx.date} · {tx.cashierName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{tx.customerName}</div>
                        <div className="text-[11px] text-slate-500">
                          <span>{tx.saleType}</span>
                          {tx.doctorName ? ` · ${tx.doctorName}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-800">
                          {(tx.items || []).map((i) => `${i.medicineName} (${i.qty})`).join(', ')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800">{tx.paymentMethod}</div>
                        {tx.paymentRef && (
                          <div className="text-[11px] font-mono text-slate-500">{tx.paymentRef}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatRupiah(tx.grandTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span
                            className={`text-[11px] font-bold ${
                              tx.status === 'Lunas' ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {tx.status.toUpperCase()}
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveReceiptTx(tx)}
                            className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700"
                          >
                            Struk
                          </button>
                          {tx.status === 'Lunas' && isApjOrAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                const reason = window.prompt(`Alasan pembatalan (Void) nota ${tx.id} (Otorisasi APJ):`);
                                if (reason && reason.trim()) {
                                  void onVoidPos(tx.id, reason.trim());
                                }
                              }}
                              className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700"
                              title="Batalkan Nota & Kembalikan Stok (Kewenangan APJ)"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {tx.status === 'Lunas' && !isApjOrAdmin && (
                            <span
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500"
                              title="Pembatalan nota (Void) memerlukan otorisasi akun APJ"
                            >
                              Void: Khusus APJ
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Belum ada riwayat transaksi kasir pada filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PRICE BOOK & MARGIN CONFIGURATION */}
      {activeSubTab === 'pricebook' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Daftar Harga Jual Apotek (Price Book) & Margin Per Item
              </h3>
              <p className="text-xs text-slate-500">
                {isApjOrAdmin
                  ? 'Kewenangan APJ: Atur margin berbeda per item obat (Fast Moving 15%, Slow Moving 30%, Generik Murah 35%, Obat Bermerk 20%, atau Kustom). Otomatis tersinkronisasi dengan menu Penerimaan.'
                  : 'Mode Lihat Saja (Pegawai Apotek): Perubahan harga jual & margin global dikunci khusus untuk akun APJ (Apoteker Penanggung Jawab).'}
              </p>
            </div>
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <label className="text-xs font-semibold text-slate-700">
                Margin Acuan Default (%):
              </label>
              <input
                type="number"
                min={0}
                max={500}
                disabled={!isApjOrAdmin}
                value={defaultMarginPct}
                onChange={(e) => setDefaultMarginPct(Math.max(0, Number(e.target.value) || 0))}
                className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono font-bold tabular-nums text-xs disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs min-w-[780px]">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Kode & Nama Sediaan</th>
                  <th className="py-2.5 px-3 font-semibold">Jenis & Satuan</th>
                  <th className="py-2.5 px-3 font-semibold">Kategori Pergerakan / Margin</th>
                  <th className="py-2.5 px-3 font-semibold text-right">HNA / Modal</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Margin Item (%)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Harga Jual Aktif (Rp)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {medicines.map((med) => {
                  const cost = getCostPrice(med.id);
                  const activeSell = getRecommendedSellPrice(med.id);
                  const activePct =
                    itemMargins[med.id]?.marginPct ??
                    (cost > 0 ? Number((((activeSell - cost) / cost) * 100).toFixed(1)) : defaultMarginPct);
                  const activeProfile =
                    itemMargins[med.id]?.marginProfile ||
                    (med.itemKind === 'bmhp'
                      ? 'alkes_bmhp'
                      : med.type === 'generik' && cost <= 2500
                      ? 'generik'
                      : med.type === 'paten'
                      ? 'paten'
                      : 'fast_moving');

                  return (
                    <tr key={med.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{med.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{med.id}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div>{med.unit}</div>
                        <div className="text-[10px] text-slate-400">
                          {med.type === 'paten' ? 'Bermerk / Paten' : 'Generik'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          disabled={!isApjOrAdmin}
                          value={activeProfile}
                          onChange={(e) => {
                            const val = e.target.value;
                            const presetPctMap: Record<string, number> = {
                              fast_moving: 15,
                              slow_moving: 30,
                              generik: 35,
                              paten: 20,
                              alkes_bmhp: 25
                            };
                            const pctToApply = presetPctMap[val] ?? activePct;
                            saveCustomItemMarginPct(med.id, pctToApply, val);
                          }}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 disabled:opacity-60"
                        >
                          <option value="fast_moving">Fast Moving (15%)</option>
                          <option value="slow_moving">Slow Moving (30%)</option>
                          <option value="generik">Generik Murah (35%)</option>
                          <option value="paten">Bermerk / Paten (20%)</option>
                          <option value="alkes_bmhp">BMHP / Alkes (25%)</option>
                          <option value="custom">Kustom Manual</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatRupiah(cost)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1 justify-end">
                          <input
                            type="number"
                            step="any"
                            min={0}
                            disabled={!isApjOrAdmin}
                            value={activePct}
                            onChange={(e) => {
                              const parsed = parseFloat(String(e.target.value || '').replace(',', '.'));
                              saveCustomItemMarginPct(med.id, Math.max(0, Number.isFinite(parsed) ? parsed : 0), 'custom');
                            }}
                            className="w-20 rounded-lg border border-emerald-200 px-2 py-1 text-right font-mono tabular-nums font-bold text-emerald-700 disabled:bg-slate-100 disabled:text-slate-500"
                          />
                          <span className="text-xs font-bold text-emerald-600">%</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex flex-col items-end gap-1">
                          <input
                            type="number"
                            step="any"
                            min={0}
                            disabled={!isApjOrAdmin}
                            value={customSellPrices[med.id] ?? activeSell}
                            onChange={(e) => {
                              const parsed = parseFloat(String(e.target.value || '').replace(',', '.'));
                              saveCustomSellPrice(med.id, Number.isFinite(parsed) ? parsed : 0, cost, 'custom');
                            }}
                            className="w-32 rounded-lg border-2 border-emerald-400 bg-emerald-50/30 px-2.5 py-1 text-right font-mono tabular-nums font-bold text-emerald-900 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-600"
                          />
                          {isApjOrAdmin && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const cur = customSellPrices[med.id] ?? activeSell;
                                  if (cur > 0) saveCustomSellPrice(med.id, Math.round(cur / 500) * 500, cost, 'custom');
                                }}
                                className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-800 text-[9px] font-bold"
                                title="Bulatkan ke Rp 500 terdekat dan sesuaikan margin"
                              >
                                Bulat 500
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const cur = customSellPrices[med.id] ?? activeSell;
                                  if (cur > 0) saveCustomSellPrice(med.id, Math.round(cur / 1000) * 1000, cost, 'custom');
                                }}
                                className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-800 text-[9px] font-bold"
                                title="Bulatkan ke Rp 1.000 terdekat dan sesuaikan margin"
                              >
                                Bulat 1rb
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* MODAL 1: Pull from Prescription Queue */}
      {showRxPickerModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 p-4 flex items-center justify-center overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4 max-h-[85dvh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700" />
                  Tarik Resep Pasien ke Kasir
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih resep dari Ruang Farmasi untuk langsung menghitung tagihan obat dan jasa tuslah.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRxPickerModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {prescriptions.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Belum ada data resep pasien di Ruang Farmasi.
                </div>
              ) : (
                prescriptions.map((rx) => {
                  const isPaid = paidPrescriptionIds.has(rx.id);
                  return (
                    <div key={rx.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-slate-900">{rx.patientName}</span>
                          <span className="text-[11px] font-mono text-slate-500">({rx.id})</span>
                          <span className="text-[11px] text-slate-500">
                            · {rx.paymentType || 'JKN'} · {rx.date}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          Dokter: {rx.drName} · {(rx.items || []).length} item obat
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => importPrescriptionToCart(rx)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isPaid
                            ? 'border border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                            : 'bg-emerald-700 text-white hover:bg-emerald-800'
                        }`}
                      >
                        {isPaid ? 'Sudah Lunas (Muat Ulang)' : 'Muat ke Kasir'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Printable Thermal Receipt / Struk Kasir */}
      {activeReceiptTx && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 p-4 flex items-center justify-center overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 print:hidden">
              <h3 className="text-sm font-bold text-slate-900">
                Struk Pembayaran Kasir Apotek
              </h3>
              <button
                type="button"
                onClick={() => setActiveReceiptTx(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Printable Receipt Container */}
            <div className="border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs space-y-3 bg-slate-50/50">
              <div className="text-center border-b border-dashed border-slate-300 pb-2.5">
                <div className="font-bold text-sm text-slate-900">{facilityTitle}</div>
                <div className="text-[11px] text-slate-600">UNIT LAYANAN APOTEK & FARMASI</div>
                <div className="text-[10px] text-slate-500">Bukti Pembayaran Sah</div>
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-slate-300 pb-2.5">
                <div className="flex justify-between">
                  <span>No. Nota:</span>
                  <span className="font-bold">{activeReceiptTx.id}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tanggal:</span>
                  <span>{activeReceiptTx.date}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kasir:</span>
                  <span>{activeReceiptTx.cashierName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Pelanggan:</span>
                  <span>{activeReceiptTx.customerName}</span>
                </div>
                {activeReceiptTx.doctorName && (
                  <div className="flex justify-between">
                    <span>Dokter:</span>
                    <span>{activeReceiptTx.doctorName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Metode:</span>
                  <span>{activeReceiptTx.paymentMethod}</span>
                </div>
              </div>

              <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2.5">
                {(activeReceiptTx.items || []).map((item, idx) => {
                  const lineSum = item.qty * item.sellPrice + (item.tuslahFee || 0) - (item.discountItem || 0);
                  const isRacikanItem = Boolean(
                    item.isCompound ||
                      item.unit?.toLowerCase() === 'puyer' ||
                      item.medicineName?.toLowerCase().includes('racikan')
                  );
                  const unitPriceWithTuslah =
                    item.qty > 0 ? Math.round(lineSum / item.qty) : item.sellPrice;

                  return (
                    <div key={idx} className="text-[11px]">
                      <div className="font-bold text-slate-900">{item.medicineName}</div>
                      <div className="flex justify-between text-slate-600">
                        {isRacikanItem ? (
                          <span>Sediaan Obat Racikan</span>
                        ) : (
                          <span>
                            {item.qty} {item.unit} × {formatRupiah(unitPriceWithTuslah)}
                          </span>
                        )}
                        <span className="tabular-nums font-semibold text-slate-900">
                          {formatRupiah(lineSum)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="tabular-nums">
                    {formatRupiah(activeReceiptTx.subtotal + activeReceiptTx.totalTuslah)}
                  </span>
                </div>
                {activeReceiptTx.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Diskon:</span>
                    <span className="tabular-nums">- {formatRupiah(activeReceiptTx.discountAmount)}</span>
                  </div>
                )}
                {activeReceiptTx.taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span>PPN (11%):</span>
                    <span className="tabular-nums">{formatRupiah(activeReceiptTx.taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm text-slate-900 border-t border-dashed border-slate-300 pt-1.5">
                  <span>TOTAL:</span>
                  <span className="tabular-nums">{formatRupiah(activeReceiptTx.grandTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Bayar ({activeReceiptTx.paymentMethod}):</span>
                  <span className="tabular-nums">{formatRupiah(activeReceiptTx.amountPaid)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Kembali:</span>
                  <span className="tabular-nums">{formatRupiah(activeReceiptTx.changeAmount)}</span>
                </div>
              </div>

              <div className="text-center text-[10px] text-slate-500 border-t border-dashed border-slate-300 pt-2.5">
                Terima kasih. Semoga lekas sembuh.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setActiveReceiptTx(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => handlePrintReceipt(activeReceiptTx)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Struk
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
