/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Medicine,
  Receipt,
  ReceiptItem,
  FacilityMode,
  MarginProfileType,
  InvoicePaymentStatus,
  StockStore,
  PurchaseOrderPbf,
  getDrugDefaultPrice
} from '../types';
import {
  Plus,
  Check,
  Trash2,
  ShieldCheck,
  ClipboardCheck,
  ArrowDownLeft,
  AlertCircle,
  Sparkles,
  Edit,
  X,
  Database,
  Tag,
  Percent,
  FileText,
  FileSpreadsheet,
  Building2,
  Calendar,
  CalendarClock,
  CreditCard,
  Wallet,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Archive,
  Search
} from 'lucide-react';
import SuratPesananPbfView, { COMMON_PBF_LIST } from './SuratPesananPbfView';
import DateInputDdMmYyyy from './DateInputDdMmYyyy';
import { formatDateDdMmYyyy } from '../utils/dateFormat';

interface PenerimaanGudangViewProps {
  medicines: Medicine[];
  receipts: Receipt[];
  stocks?: StockStore;
  initialSubTab?: 'faktur' | 'sp_pbf';
  activeRole: 'apj' | 'gudang' | 'farmasi' | 'unit' | 'admin';
  userName: string;
  facilityMode?: FacilityMode;
  onAddReceipt: (receipt: Receipt) => void;
  onVerifyReceipt: (receiptId: string, apjName: string) => void;
  onDeleteReceipt?: (receiptId: string) => void;
  onUpdateReceipt?: (receiptId: string, updatedReceipt: Receipt) => void;
  systemDate: string;
  onNotify?: (type: 'success' | 'error' | 'warning' | 'info', message: string) => void;
  onNavigateChange?: (view: string) => void;
}

const PRICE_BOOK_STORAGE_KEY = 'sifp_pos_custom_prices_v1';
const ITEM_MARGINS_STORAGE_KEY = 'sifp_pos_item_margins_v1';

const MARGIN_PROFILE_PRESETS: Array<{
  id: MarginProfileType;
  label: string;
  shortLabel: string;
  defaultPct: number;
  desc: string;
}> = [
  { id: 'fast_moving', label: 'Fast Moving (Cepat Laku)', shortLabel: 'Fast Moving', defaultPct: 15, desc: 'Perputaran cepat, margin kompetitif (15%)' },
  { id: 'slow_moving', label: 'Slow Moving (Jarang Keluar)', shortLabel: 'Slow Moving', defaultPct: 30, desc: 'Perputaran lambat, kompensasi stok (30%)' },
  { id: 'generik', label: 'Obat Generik Murah', shortLabel: 'Generik Murah', defaultPct: 35, desc: 'HNA rendah (< Rp 2.000), margin % lebih tinggi (35%)' },
  { id: 'paten', label: 'Obat Bermerk / Paten Mahal', shortLabel: 'Bermerk/Paten', defaultPct: 20, desc: 'HNA tinggi, margin proporsional (20%)' },
  { id: 'alkes_bmhp', label: 'BMHP / Alkes', shortLabel: 'BMHP/Alkes', defaultPct: 25, desc: 'Bahan medis habis pakai & alat kesehatan (25%)' },
  { id: 'custom', label: 'Margin Kustom Bebas', shortLabel: 'Kustom', defaultPct: 25, desc: 'Atur % margin atau harga jual bebas per item' }
];

function parseFlexibleNumber(raw: string | number): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const normalized = String(raw || '').trim().replace(',', '.');
  const parsed = parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundPriceToNearest(price: number, step: 100 | 500 | 1000): number {
  if (price <= 0) return 0;
  return Math.round(price / step) * step;
}

function computeSellPriceFromMargin(cost: number, marginPct: number): number {
  if (cost <= 0) return 0;
  const raw = cost * (1 + Math.max(0, marginPct) / 100);
  return Math.round(raw / 100) * 100;
}

function computeMarginFromSellPrice(cost: number, sellPrice: number): number {
  if (cost <= 0 || sellPrice <= 0) return 0;
  return Number((((sellPrice - cost) / cost) * 100).toFixed(1));
}

function addDaysToDate(dateStr: string, days: number): string {
  const base = new Date((dateStr || new Date().toISOString().slice(0, 10)) + 'T00:00:00');
  if (Number.isNaN(base.getTime())) return dateStr;
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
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
  'Desember'
];

function formatMonthYearId(ym: string): string {
  if (!ym || ym === 'ALL') return 'Semua Bulan';
  const [yearStr, monthStr] = ym.split('-');
  const monthIdx = Number(monthStr) - 1;
  if (!yearStr || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return ym;
  return `${INDONESIAN_MONTHS[monthIdx]} ${yearStr}`;
}

function computeItemNetCost(cost: number, discountPct?: number, discountAmount?: number): number {
  if (cost <= 0) return 0;
  const pct = Math.max(0, Math.min(100, Number(discountPct || 0)));
  if (pct > 0) {
    return Math.max(0, Math.round(cost * (1 - pct / 100)));
  }
  const discAmt = Math.max(0, Number(discountAmount || 0));
  return Math.max(0, Math.round(cost - discAmt));
}

function computeItemsTotalGrossCost(items: ReceiptItem[]): number {
  return (items || []).reduce(
    (sum, it) => sum + Number(it.quantity || 0) * Number(it.price ?? 0),
    0
  );
}

function computeItemsTotalDiscount(items: ReceiptItem[]): number {
  return (items || []).reduce((sum, it) => {
    const qtyVal = Number(it.quantity || 0);
    const unitGross = Number(it.price ?? 0);
    const pct = Math.max(0, Math.min(100, Number(it.discountPct || 0)));
    if (pct > 0) {
      return sum + Math.round(qtyVal * unitGross * (pct / 100));
    }
    if (it.discountAmount && it.discountAmount > 0) {
      return sum + Math.round(it.discountAmount);
    }
    return sum;
  }, 0);
}

function computeItemsTotalCost(items: ReceiptItem[]): number {
  const gross = computeItemsTotalGrossCost(items);
  const disc = computeItemsTotalDiscount(items);
  return Math.max(0, gross - disc);
}

function getSuggestedMarginProfile(med?: Medicine, costPrice?: number): { profile: MarginProfileType; pct: number } {
  if (!med) return { profile: 'fast_moving', pct: 20 };
  if (med.itemKind === 'bmhp') return { profile: 'alkes_bmhp', pct: 25 };
  const cost = costPrice || 0;
  if (med.type === 'generik' && cost > 0 && cost <= 2500) {
    return { profile: 'generik', pct: 35 };
  }
  if (med.type === 'paten' || cost >= 25000) {
    return { profile: 'paten', pct: 20 };
  }
  return { profile: 'fast_moving', pct: 25 };
}

export function syncReceiptPricesToPriceBook(items: ReceiptItem[]) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const rawPrices = localStorage.getItem(PRICE_BOOK_STORAGE_KEY);
    const priceMap: Record<string, number> = rawPrices ? JSON.parse(rawPrices) : {};
    const rawMargins = localStorage.getItem(ITEM_MARGINS_STORAGE_KEY);
    const marginMap: Record<string, { marginPct: number; marginProfile?: MarginProfileType; costPrice?: number; sellPrice?: number }> =
      rawMargins ? JSON.parse(rawMargins) : {};

    for (const item of items || []) {
      const cost = Number(item.price || getDrugDefaultPrice(item.medicineId));
      const sell = Number(
        item.sellPrice ||
          (item.marginPct != null ? computeSellPriceFromMargin(cost, item.marginPct) : 0)
      );
      if (sell > 0) {
        priceMap[item.medicineId] = Math.round(sell);
        marginMap[item.medicineId] = {
          marginPct: item.marginPct ?? computeMarginFromSellPrice(cost, sell),
          marginProfile: item.marginProfile || 'custom',
          costPrice: cost,
          sellPrice: Math.round(sell)
        };
      }
    }
    localStorage.setItem(PRICE_BOOK_STORAGE_KEY, JSON.stringify(priceMap));
    localStorage.setItem(ITEM_MARGINS_STORAGE_KEY, JSON.stringify(marginMap));
    window.dispatchEvent(new Event('sifp-pricebook-updated'));
  } catch {
    // ignore storage errors
  }
}

export default function PenerimaanGudangView({
  medicines,
  receipts,
  stocks = {},
  initialSubTab = 'faktur',
  activeRole,
  userName,
  facilityMode = 'puskesmas',
  onAddReceipt,
  onVerifyReceipt,
  onDeleteReceipt,
  onUpdateReceipt,
  systemDate,
  onNotify,
  onNavigateChange,
}: PenerimaanGudangViewProps) {
  const isCommercialMode = facilityMode === 'apotek_komersil';
  const [activeSubTab, setActiveSubTab] = useState<'faktur' | 'sp_pbf'>(initialSubTab);

  useEffect(() => {
    setActiveSubTab(initialSubTab);
  }, [initialSubTab]);

  // Helpers for notifications
  const showNotice = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    if (onNotify) {
      onNotify(type, message);
    }
  };
  // Reject incoming inventory whose remaining shelf life is below 6 calendar months.
  const isBelowSixMonthsShelfLife = (dateValue: string) => {
    if (!dateValue) return false;
    const expiry = new Date(dateValue + 'T00:00:00');
    const base = new Date((systemDate || new Date().toISOString().slice(0, 10)) + 'T00:00:00');
    if (Number.isNaN(expiry.getTime()) || Number.isNaN(base.getTime())) return false;
    const minimumExpiry = new Date(base);
    minimumExpiry.setMonth(minimumExpiry.getMonth() + 6);
    return expiry < minimumExpiry;
  };

  // Add Receipt Form State
  const [showForm, setShowForm] = useState(false);
  const [sourceType, setSourceType] = useState<'Instalasi Farmasi Kota' | 'PBF'>('PBF');
  const [documentType, setDocumentType] = useState<'BAP' | 'Faktur' | 'Surat Jalan'>('Faktur');
  const [documentNo, setDocumentNo] = useState('');
  const [receiptDate, setReceiptDate] = useState<string>(systemDate);
  const [pbfName, setPbfName] = useState(COMMON_PBF_LIST[0].name);
  const [invoiceTotalAmountInput, setInvoiceTotalAmountInput] = useState<number>(0);
  const [isInvoiceTotalCustom, setIsInvoiceTotalCustom] = useState<boolean>(false);
  const [dueDate, setDueDate] = useState<string>(() => addDaysToDate(systemDate, 30));
  const [paymentStatus, setPaymentStatus] = useState<InvoicePaymentStatus>('Belum Lunas');
  const [spNoRef, setSpNoRef] = useState<string>('');
  const [gudangOfficer, setGudangOfficer] = useState(userName || 'Petugas Farmasi');
  const [items, setItems] = useState<ReceiptItem[]>([]);

  useEffect(() => {
    setReceiptDate(systemDate);
  }, [systemDate]);

  // Filter Riwayat Faktur: sembunyikan faktur Lunas secara default & filter otomatis per bulan aktif
  const activeSystemMonthKey = useMemo(
    () => (systemDate || new Date().toISOString().slice(0, 10)).slice(0, 7),
    [systemDate]
  );
  const [selectedPeriodMonth, setSelectedPeriodMonth] = useState<string>(activeSystemMonthKey);
  const [paymentFilter, setPaymentFilter] = useState<'unpaid' | 'paid' | 'all'>(
    isCommercialMode ? 'unpaid' : 'all'
  );
  const [receiptSearchQuery, setReceiptSearchQuery] = useState('');
  const [expandedReceiptIds, setExpandedReceiptIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSelectedPeriodMonth(activeSystemMonthKey);
  }, [activeSystemMonthKey]);

  useEffect(() => {
    setPaymentFilter(isCommercialMode ? 'unpaid' : 'all');
  }, [isCommercialMode]);

  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>([activeSystemMonthKey]);
    receipts.forEach((r) => {
      const ym = String(r.date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) monthSet.add(ym);
    });
    return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  }, [receipts, activeSystemMonthKey]);

  const periodReceipts = useMemo(() => {
    if (selectedPeriodMonth === 'ALL') return receipts;
    return receipts.filter((r) => String(r.date || '').slice(0, 7) === selectedPeriodMonth);
  }, [receipts, selectedPeriodMonth]);

  const unpaidInPeriodCount = useMemo(
    () => periodReceipts.filter((r) => (r.paymentStatus || 'Belum Lunas') !== 'Lunas').length,
    [periodReceipts]
  );
  const paidInPeriodCount = useMemo(
    () => periodReceipts.filter((r) => r.paymentStatus === 'Lunas').length,
    [periodReceipts]
  );
  const unpaidOtherMonthsCount = useMemo(() => {
    if (selectedPeriodMonth === 'ALL') return 0;
    return receipts.filter(
      (r) =>
        String(r.date || '').slice(0, 7) !== selectedPeriodMonth &&
        (r.paymentStatus || 'Belum Lunas') !== 'Lunas'
    ).length;
  }, [receipts, selectedPeriodMonth]);

  const filteredReceipts = useMemo(() => {
    const q = receiptSearchQuery.trim().toLowerCase();
    return periodReceipts.filter((r) => {
      const status = r.paymentStatus || 'Belum Lunas';
      if (paymentFilter === 'unpaid' && status === 'Lunas') return false;
      if (paymentFilter === 'paid' && status !== 'Lunas') return false;
      if (!q) return true;
      const pbf = (r.pbfName || r.sourceType || '').toLowerCase();
      return (
        String(r.documentNo || '').toLowerCase().includes(q) ||
        pbf.includes(q) ||
        String(r.id || '').toLowerCase().includes(q) ||
        String(r.gudangOfficer || '').toLowerCase().includes(q)
      );
    });
  }, [periodReceipts, paymentFilter, receiptSearchQuery]);

  const toggleExpandReceipt = (id: string) => {
    setExpandedReceiptIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const areAllFilteredExpanded =
    filteredReceipts.length > 0 && filteredReceipts.every((r) => !!expandedReceiptIds[r.id]);

  const toggleExpandAllFiltered = () => {
    if (areAllFilteredExpanded) {
      setExpandedReceiptIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredReceipts.forEach((r) => {
        next[r.id] = true;
      });
      setExpandedReceiptIds(next);
    }
  };

  // Auto-sync invoice total from items unless manually overridden
  const computedItemsGrossSubtotal = useMemo(() => computeItemsTotalGrossCost(items), [items]);
  const computedItemsDiscountTotal = useMemo(() => computeItemsTotalDiscount(items), [items]);
  const computedItemsSubtotal = useMemo(() => computeItemsTotalCost(items), [items]);
  useEffect(() => {
    if (!isInvoiceTotalCustom) {
      setInvoiceTotalAmountInput(computedItemsSubtotal);
    }
  }, [computedItemsSubtotal, isInvoiceTotalCustom]);

  // Item row form state
  const [selectedMedId, setSelectedMedId] = useState('');
  const [mSearchTerm, setMSearchTerm] = useState('');
  const [isMedDropdownOpen, setIsMedDropdownOpen] = useState(false);
  const [qty, setQty] = useState<number>(0);
  const [batchNo, setBatchNo] = useState('');
  const [expDate, setExpDate] = useState('');
  const [priceInput, setPriceInput] = useState<number>(0);
  const [discountPctInput, setDiscountPctInput] = useState<number>(0);
  const [marginProfileInput, setMarginProfileInput] = useState<MarginProfileType>('fast_moving');
  const [marginPctInput, setMarginPctInput] = useState<number>(25);
  const [sellPriceInput, setSellPriceInput] = useState<number>(0);
  const [pricingDriver, setPricingDriver] = useState<'sell_price' | 'margin_pct'>('sell_price');

  // EDIT STATE FOR MODAL
  const [editingReceipt, setEditingReceipt] = useState<Receipt | null>(null);
  
  // EDIT FORM STATE
  const [editSourceType, setEditSourceType] = useState<'Instalasi Farmasi Kota' | 'PBF'>('PBF');
  const [editDocumentType, setEditDocumentType] = useState<'BAP' | 'Faktur' | 'Surat Jalan'>('Faktur');
  const [editDocumentNo, setEditDocumentNo] = useState('');
  const [editPbfName, setEditPbfName] = useState('');
  const [editInvoiceTotalAmount, setEditInvoiceTotalAmount] = useState<number>(0);
  const [editDueDate, setEditDueDate] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState<InvoicePaymentStatus>('Belum Lunas');
  const [editGudangOfficer, setEditGudangOfficer] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editItems, setEditItems] = useState<ReceiptItem[]>([]);

  // Selected item addition inside Edit Modal
  const [editSelectedMedId, setEditSelectedMedId] = useState('');
  const [editMSearchTerm, setEditMSearchTerm] = useState('');
  const [isEditMedDropdownOpen, setIsEditMedDropdownOpen] = useState(false);
  const [editQty, setEditQty] = useState<number>(0);
  const [editBatchNo, setEditBatchNo] = useState('');
  const [editExpDate, setEditExpDate] = useState('');
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editDiscountPct, setEditDiscountPct] = useState<number>(0);
  const [editMarginProfile, setEditMarginProfile] = useState<MarginProfileType>('fast_moving');
  const [editMarginPct, setEditMarginPct] = useState<number>(25);
  const [editSellPrice, setEditSellPrice] = useState<number>(0);

  const initiateEdit = (rcp: Receipt) => {
    setEditingReceipt(rcp);
    setEditSourceType(rcp.sourceType);
    setEditDocumentType(rcp.documentType);
    setEditDocumentNo(rcp.documentNo);
    setEditPbfName(rcp.pbfName || COMMON_PBF_LIST[0].name);
    setEditInvoiceTotalAmount(
      rcp.invoiceTotalAmount != null && rcp.invoiceTotalAmount > 0
        ? rcp.invoiceTotalAmount
        : computeItemsTotalCost(rcp.items || [])
    );
    setEditDueDate(rcp.dueDate || addDaysToDate(rcp.date || systemDate, 30));
    setEditPaymentStatus(rcp.paymentStatus || 'Belum Lunas');
    setEditGudangOfficer(rcp.gudangOfficer);
    setEditDate(rcp.date);
    setEditItems([...rcp.items]);
  };

  const handleQuickTogglePaymentStatus = (rcp: Receipt) => {
    if (!onUpdateReceipt) return;
    const currentStatus = rcp.paymentStatus || 'Belum Lunas';
    const nextStatus: InvoicePaymentStatus =
      currentStatus === 'Lunas' ? 'Belum Lunas' : 'Lunas';
    const updated: Receipt = {
      ...rcp,
      paymentStatus: nextStatus,
      paidAt: nextStatus === 'Lunas' ? systemDate : undefined
    };
    onUpdateReceipt(rcp.id, updated);
    showNotice(
      'success',
      nextStatus === 'Lunas' && paymentFilter === 'unpaid'
        ? `Faktur ${rcp.documentNo} (${rcp.pbfName || rcp.sourceType}) ditandai LUNAS dan otomatis disembunyikan ke tab Arsip Lunas.`
        : `Status pembayaran faktur ${rcp.documentNo} (${rcp.pbfName || rcp.sourceType}) diperbarui menjadi ${nextStatus.toUpperCase()}.`
    );
  };

  const handleConvertSpToReceipt = (sp: PurchaseOrderPbf) => {
    setActiveSubTab('faktur');
    setShowForm(true);
    setSourceType('PBF');
    setDocumentType('Faktur');
    setPbfName(sp.pbfName);
    setSpNoRef(sp.spNo);
    setDocumentNo(`FKT-${sp.spNo.split('/')[0]}-${systemDate.replace(/-/g, '').slice(-4)}`);
    setDueDate(addDaysToDate(systemDate, 30));
    setPaymentStatus('Belum Lunas');

    const defaultExp = addDaysToDate(systemDate, 730);
    const convertedItems: ReceiptItem[] = sp.items
      .map((spIt, idx) => {
        const med =
          medicines.find((m) => m.id === spIt.medicineId) ||
          medicines.find((m) => m.name.toLowerCase() === spIt.medicineName.toLowerCase());
        if (!med) return null;
        const sug = getSuggestedMarginProfile(med, 0);
        return {
          medicineId: med.id,
          quantity: spIt.qty,
          batchNo: `B-${systemDate.replace(/-/g, '').slice(-4)}-${idx + 1}`,
          expDate: defaultExp,
          source: 'PBF',
          condition: 'Baik' as const,
          price: 0,
          discountPct: 0,
          discountAmount: 0,
          marginProfile: sug.profile,
          marginPct: sug.pct,
          sellPrice: 0
        };
      })
      .filter(Boolean) as ReceiptItem[];

    if (convertedItems.length > 0) {
      setItems(convertedItems);
      setIsInvoiceTotalCustom(false);
    }
    showNotice(
      'info',
      `Surat Pesanan ${sp.spNo} (${sp.pbfName}) berhasil ditarik ke Form Penerimaan Faktur. Silakan isi No. Faktur, Batch, Harga Modal (HNA), dan Diskon sesuai faktur.`
    );
  };

  const handleAddEditItem = () => {
    if (!editSelectedMedId || editQty <= 0 || !editBatchNo || !editExpDate) {
      showNotice('warning', 'Peringatan: Mohon pilih obat, isi jumlah masuk, nomor batch, dan kedaluwarsa dengan lengkap!');
      return;
    }

    if (editPrice <= 0) {
      showNotice('warning', 'Peringatan: Mohon isi Harga Modal / HNA Satuan (Rp) sesuai faktur terlebih dahulu!');
      return;
    }

    if (isBelowSixMonthsShelfLife(editExpDate)) {
      showNotice('error', 'Penerimaan ditolak: masa kedaluwarsa item kurang dari 6 bulan dari tanggal penerimaan. Persediaan tidak dapat dimasukkan.');
      return;
    }

    const priceToSet = editPrice;
    const discPctToSet = Math.max(0, Math.min(100, Number(editDiscountPct || 0)));
    const discAmtToSet = Math.round(editQty * priceToSet * (discPctToSet / 100));
    const sellToSet = editSellPrice > 0 ? Math.round(editSellPrice) : computeSellPriceFromMargin(priceToSet, Number.isFinite(editMarginPct) ? editMarginPct : 25);
    const marginToSet = priceToSet > 0 && sellToSet > 0
      ? computeMarginFromSellPrice(priceToSet, sellToSet)
      : (Number.isFinite(editMarginPct) ? editMarginPct : 25);

    const newItem: ReceiptItem = {
      medicineId: editSelectedMedId,
      quantity: editQty,
      batchNo: editBatchNo,
      expDate: editExpDate,
      source: 'PBF',
      condition: 'Baik',
      price: priceToSet,
      discountPct: discPctToSet,
      discountAmount: discAmtToSet,
      marginProfile: editMarginProfile,
      marginPct: marginToSet,
      sellPrice: sellToSet
    };

    const nextEditItems = [...editItems, newItem];
    setEditItems(nextEditItems);
    setEditInvoiceTotalAmount(computeItemsTotalCost(nextEditItems));
    
    // Clear item fields
    setEditSelectedMedId('');
    setEditMSearchTerm('');
    setIsEditMedDropdownOpen(false);
    setEditQty(0);
    setEditBatchNo('');
    setEditExpDate('');
    setEditPrice(0);
    setEditDiscountPct(0);
    setEditSellPrice(0);
  };

  const handleRemoveEditItem = (idx: number) => {
    const nextEditItems = editItems.filter((_, i) => i !== idx);
    setEditItems(nextEditItems);
    setEditInvoiceTotalAmount(computeItemsTotalCost(nextEditItems));
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReceipt || !onUpdateReceipt) return;

    if (!editDocumentNo || !editGudangOfficer || !editDate) {
      showNotice('error', 'Gagal menyimpan: Informasi dokumen utama tidak boleh kosong!');
      return;
    }

    if (editItems.length === 0) {
      showNotice('error', 'Gagal menyimpan: Mohon masukkan minimal 1 item obat yang diterima!');
      return;
    }

    const updatedRcp: Receipt = {
      ...editingReceipt,
      sourceType: editSourceType,
      documentType: editDocumentType,
      documentNo: editDocumentNo,
      pbfName: editPbfName.trim() || COMMON_PBF_LIST[0].name,
      discountTotalAmount: computeItemsTotalDiscount(editItems),
      invoiceTotalAmount:
        editInvoiceTotalAmount > 0 ? editInvoiceTotalAmount : computeItemsTotalCost(editItems),
      dueDate: editDueDate || addDaysToDate(editDate, 30),
      paymentStatus: editPaymentStatus,
      gudangOfficer: editGudangOfficer,
      date: editDate,
      items: editItems
    };

    syncReceiptPricesToPriceBook(editItems);
    onUpdateReceipt(editingReceipt.id, updatedRcp);
    setEditingReceipt(null);
  };

  const sortedMedicines = useMemo(() => {
    return [...medicines].sort((a, b) =>
      String(a?.name || '').localeCompare(String(b?.name || ''), 'id', { sensitivity: 'base' })
    );
  }, [medicines]);

  const filteredMedicines = useMemo(() => {
    const q = mSearchTerm.trim().toLowerCase();
    if (!q) return sortedMedicines;
    return sortedMedicines.filter(
      (m) =>
        String(m?.name || '').toLowerCase().includes(q) ||
        String(m?.id || '').toLowerCase().includes(q) ||
        String(m?.type || '').toLowerCase().includes(q) ||
        String(m?.group || '').toLowerCase().includes(q)
    );
  }, [sortedMedicines, mSearchTerm]);

  const filteredEditMedicines = useMemo(() => {
    const q = editMSearchTerm.trim().toLowerCase();
    if (!q) return sortedMedicines;
    return sortedMedicines.filter(
      (m) =>
        String(m?.name || '').toLowerCase().includes(q) ||
        String(m?.id || '').toLowerCase().includes(q)
    );
  }, [sortedMedicines, editMSearchTerm]);

  const handleSelectMedicineForInput = (mId: string) => {
    setSelectedMedId(mId);
    setIsMedDropdownOpen(false);
    if (!mId) {
      setPriceInput(0);
      setDiscountPctInput(0);
      setSellPriceInput(0);
      return;
    }
    const medObj = medicines.find((x) => x.id === mId);
    if (medObj) {
      setMSearchTerm(`${medObj.name} (${medObj.unit})`);
    }
    // Biarkan kolom Harga Modal (HNA) dan Harga Jual TETAP KOSONG (0) agar petugas selalu menginput sesuai faktur terbaru
    setPriceInput(0);
    setDiscountPctInput(0);
    setSellPriceInput(0);
    const suggested = getSuggestedMarginProfile(medObj, 0);
    setMarginProfileInput(suggested.profile);
    setMarginPctInput(suggested.pct);
  };

  const handleCostChange = (newCost: number) => {
    setPriceInput(newCost);
    if (newCost <= 0) {
      setSellPriceInput(0);
      return;
    }
    if (pricingDriver === 'sell_price' && sellPriceInput > 0) {
      // Jika pengguna menetapkan Harga Jual sendiri, maka Margin otomatis mengikuti saat HNA berubah
      setMarginPctInput(computeMarginFromSellPrice(newCost, sellPriceInput));
    } else {
      setSellPriceInput(computeSellPriceFromMargin(newCost, marginPctInput));
    }
  };

  const handleProfileChange = (profile: MarginProfileType) => {
    setMarginProfileInput(profile);
    const preset = MARGIN_PROFILE_PRESETS.find((p) => p.id === profile);
    if (preset && profile !== 'custom') {
      setPricingDriver('margin_pct');
      setMarginPctInput(preset.defaultPct);
      if (priceInput > 0) {
        setSellPriceInput(computeSellPriceFromMargin(priceInput, preset.defaultPct));
      }
    } else if (profile === 'custom') {
      setPricingDriver('sell_price');
    }
  };

  const handleMarginPctChange = (pct: number) => {
    setPricingDriver('margin_pct');
    setMarginPctInput(pct);
    if (priceInput > 0) {
      setSellPriceInput(computeSellPriceFromMargin(priceInput, pct));
    }
  };

  const handleSellPriceChange = (sell: number) => {
    setPricingDriver('sell_price');
    setSellPriceInput(sell);
    setMarginProfileInput('custom');
    if (priceInput > 0 && sell > 0) {
      setMarginPctInput(computeMarginFromSellPrice(priceInput, sell));
    }
  };

  const handleRoundSellPriceInput = (step: 100 | 500 | 1000) => {
    const currentSell = sellPriceInput > 0 ? sellPriceInput : (priceInput > 0 ? computeSellPriceFromMargin(priceInput, marginPctInput) : 0);
    if (currentSell <= 0) return;
    const rounded = roundPriceToNearest(currentSell, step);
    handleSellPriceChange(rounded);
  };

  const handleAddItemRow = () => {
    if (!selectedMedId || qty <= 0 || !batchNo || !expDate) {
      showNotice('error', 'Gagal menambahkan obat: Mohon pilih obat dari daftar yang muncul, lalu isi jumlah masuk, nomor batch, dan tanggal kadaluarsa!');
      return;
    }

    if (priceInput <= 0) {
      showNotice('warning', 'Mohon isi Harga Modal / HNA Satuan (Rp) sesuai faktur terlebih dahulu sebelum menambahkan item!');
      return;
    }

    if (isBelowSixMonthsShelfLife(expDate)) {
      showNotice('error', 'Penerimaan ditolak: masa kedaluwarsa item kurang dari 6 bulan dari tanggal penerimaan. Persediaan tidak dapat dimasukkan.');
      return;
    }

    const finalCost = priceInput;
    const finalDiscountPct = Math.max(0, Math.min(100, Number(discountPctInput || 0)));
    const finalDiscountAmount = Math.round(qty * finalCost * (finalDiscountPct / 100));
    const rawMarginPct = Number.isFinite(marginPctInput) ? marginPctInput : 25;
    const finalSellPrice = sellPriceInput > 0 ? Math.round(sellPriceInput) : computeSellPriceFromMargin(finalCost, rawMarginPct);
    const finalMarginPct = finalCost > 0 && finalSellPrice > 0
      ? computeMarginFromSellPrice(finalCost, finalSellPrice)
      : rawMarginPct;

    const newItem: ReceiptItem = {
      medicineId: selectedMedId,
      quantity: qty,
      batchNo: batchNo,
      expDate: expDate,
      source: 'PBF',
      condition: 'Baik',
      price: finalCost,
      discountPct: finalDiscountPct,
      discountAmount: finalDiscountAmount,
      marginProfile: marginProfileInput,
      marginPct: finalMarginPct,
      sellPrice: finalSellPrice
    };

    setItems([...items, newItem]);
    // Reset item form
    setSelectedMedId('');
    setMSearchTerm('');
    setIsMedDropdownOpen(false);
    setQty(0);
    setBatchNo('');
    setExpDate('');
    setPriceInput(0);
    setDiscountPctInput(0);
    setSellPriceInput(0);
  };

  const handleRemoveItemRow = (index: number) => {
    setItems(items.filter((_, idx) => idx !== index));
  };

  const updateStagedItemPricing = (idx: number, field: 'price' | 'discountPct' | 'marginPct' | 'sellPrice' | 'marginProfile', value: any) => {
    setItems(prev => prev.map((it, i) => {
      if (i !== idx) return it;
      const currentCost = Number(it.price ?? 0);
      if (field === 'discountPct') {
        const nextDiscPct = Math.max(0, Math.min(100, parseFlexibleNumber(value)));
        const nextDiscAmt = Math.round(Number(it.quantity || 0) * currentCost * (nextDiscPct / 100));
        return {
          ...it,
          discountPct: nextDiscPct,
          discountAmount: nextDiscAmt
        };
      }
      if (field === 'marginProfile') {
        const preset = MARGIN_PROFILE_PRESETS.find(p => p.id === value);
        if (value === 'custom') {
          return {
            ...it,
            marginProfile: 'custom'
          };
        }
        const pct = preset ? preset.defaultPct : (it.marginPct ?? 25);
        return {
          ...it,
          marginProfile: value,
          marginPct: pct,
          sellPrice: currentCost > 0 ? computeSellPriceFromMargin(currentCost, pct) : (it.sellPrice || 0)
        };
      }
      if (field === 'price') {
        const nextCost = Math.max(0, Math.round(parseFlexibleNumber(value)));
        const existingSell = Number(it.sellPrice || 0);
        const curDiscPct = Math.max(0, Math.min(100, Number(it.discountPct || 0)));
        const nextDiscAmt = Math.round(Number(it.quantity || 0) * nextCost * (curDiscPct / 100));
        // Jika kategori Kustom dan harga jual sudah ditetapkan pengguna, pertahankan harga jual & sesuaikan margin
        if ((it.marginProfile === 'custom' || pricingDriver === 'sell_price') && existingSell > 0 && nextCost > 0) {
          return {
            ...it,
            price: nextCost,
            discountAmount: nextDiscAmt,
            marginPct: computeMarginFromSellPrice(nextCost, existingSell)
          };
        }
        const pct = it.marginPct ?? 25;
        return {
          ...it,
          price: nextCost,
          discountAmount: nextDiscAmt,
          sellPrice: nextCost > 0 ? computeSellPriceFromMargin(nextCost, pct) : 0
        };
      }
      if (field === 'marginPct') {
        const nextPct = Math.max(0, parseFlexibleNumber(value));
        return {
          ...it,
          marginPct: nextPct,
          sellPrice: currentCost > 0 ? computeSellPriceFromMargin(currentCost, nextPct) : (it.sellPrice || 0)
        };
      }
      if (field === 'sellPrice') {
        const nextSell = Math.max(0, Math.round(parseFlexibleNumber(value)));
        return {
          ...it,
          marginProfile: 'custom',
          sellPrice: nextSell,
          marginPct: currentCost > 0 && nextSell > 0 ? computeMarginFromSellPrice(currentCost, nextSell) : 0
        };
      }
      return it;
    }));
  };

  const handleSubmitReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentNo) {
      showNotice('error', 'Gagal mengajukan penerimaan: Mohon isi nomor faktur / dokumen!');
      return;
    }
    if (!pbfName.trim()) {
      showNotice('error', 'Gagal mengajukan penerimaan: Mohon isi Nama PBF!');
      return;
    }
    if (items.length === 0) {
      showNotice('warning', 'Gagal mengajukan penerimaan: Mohon tambahkan minimal 1 item obat!');
      return;
    }

    if (items.some(item => Number(item.price || 0) <= 0)) {
      showNotice('warning', 'Terdapat item pada daftar penerimaan yang Harga Modal / HNA-nya masih kosong (Rp 0). Mohon isi HNA terlebih dahulu.');
      return;
    }

    if (items.some(item => isBelowSixMonthsShelfLife(item.expDate))) {
      showNotice('error', 'Penerimaan ditolak: terdapat persediaan dengan masa kedaluwarsa kurang dari 6 bulan. Periksa kembali seluruh item.');
      return;
    }

    const effectiveReceiptDate = receiptDate || systemDate;
    const finalInvoiceTotal =
      invoiceTotalAmountInput > 0 ? Math.round(invoiceTotalAmountInput) : computeItemsTotalCost(items);
    const finalDiscountTotal = computeItemsTotalDiscount(items);
    const finalDueDate = dueDate || addDaysToDate(effectiveReceiptDate, 30);

    const newReceipt: Receipt = {
      id: `RCP-${Date.now().toString().slice(-5)}`,
      date: effectiveReceiptDate,
      sourceType: sourceType,
      documentType: documentType,
      documentNo: documentNo,
      pbfName: pbfName.trim(),
      discountTotalAmount: finalDiscountTotal,
      invoiceTotalAmount: finalInvoiceTotal,
      dueDate: finalDueDate,
      paymentStatus: paymentStatus,
      paidAt: paymentStatus === 'Lunas' ? effectiveReceiptDate : undefined,
      spNo: spNoRef || undefined,
      items: items,
      verifiedByGudang: true,
      verifiedByAPJ: false, // APJ must verify this manually in the system!
      gudangOfficer: gudangOfficer,
      apjName: '',
      timestamp: new Date().toISOString(),
    };

    syncReceiptPricesToPriceBook(items);
    onAddReceipt(newReceipt);
    
    // Reset state
    setShowForm(false);
    setDocumentNo('');
    setReceiptDate(systemDate);
    setSpNoRef('');
    setItems([]);
    setInvoiceTotalAmountInput(0);
    setIsInvoiceTotalCustom(false);
    setDueDate(addDaysToDate(systemDate, 30));
    setPaymentStatus('Belum Lunas');
    showNotice(
      'success',
      'Penerimaan Faktur PBF & penetapan harga jual per item berhasil disimpan! Harga jual otomatis disinkronkan ke Kasir & POS Apotek.'
    );
  };

  const canCreateReceipt =
    activeRole === 'gudang' ||
    activeRole === 'admin' ||
    activeRole === 'apj' ||
    (isCommercialMode && activeRole === 'farmasi');

  return (
    <div className="space-y-6" id="receipts-container">
      {/* Ecosystem Visual Integration Navigator */}
      <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 text-xs shadow-sm overflow-hidden">
        <div className="min-w-0 flex flex-wrap items-center gap-2">
          <div className="bg-emerald-500 rounded p-1 text-white">
            <ClipboardCheck className="w-3.5 h-3.5" />
          </div>
          <span className="font-semibold text-emerald-800">
            {isCommercialMode ? 'Alur Pengadaan & Kasir Apotek:' : 'Alur Ekosistem SIFP:'}
          </span>
          <span className="min-w-0 flex-1 text-emerald-600 font-medium leading-relaxed break-words">
            Surat Pesanan (SP) ke PBF &rarr; <span className="font-bold underline decoration-emerald-300">Penerimaan Faktur & Margin Harga Jual</span> &rarr;
          </span>
          {isCommercialMode ? (
            <button
              onClick={() => onNavigateChange?.('kasir')}
              className="w-full sm:w-auto max-w-full text-left text-emerald-700 hover:text-emerald-900 border border-emerald-200 hover:bg-emerald-100 px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-center sm:justify-start gap-1 font-semibold leading-snug break-words"
            >
              Penjualan (Kasir & POS Apotek)
              <ArrowDownLeft className="w-3 h-3 rotate-[135deg]" />
            </button>
          ) : (
            <button
              onClick={() => onNavigateChange?.('ampra')}
              className="w-full sm:w-auto max-w-full text-left text-emerald-700 hover:text-emerald-900 border border-emerald-200 hover:bg-emerald-100 px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-center sm:justify-start gap-1 font-semibold leading-snug break-words"
            >
              Distribusi / Ampra Unit
              <ArrowDownLeft className="w-3 h-3 rotate-[135deg]" />
            </button>
          )}
        </div>
        <div className="w-full sm:w-auto text-[10px] text-emerald-700 font-mono flex items-center gap-1 leading-relaxed">
          <Database className="w-3 h-3" /> Harga Jual & Margin Tersinkron ke Kasir
        </div>
      </div>

      {/* Sub-Tab Switcher: Penerimaan Faktur & Margin vs Surat Pesanan (SP) ke PBF */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-2xs flex flex-wrap gap-1.5" id="penerimaan-subtabs">
        <button
          type="button"
          onClick={() => setActiveSubTab('faktur')}
          className={`flex-1 min-w-[220px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
            activeSubTab === 'faktur'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
          id="subtab-penerimaan-faktur-btn"
        >
          <Building2 className="w-4 h-4" />
          <span>Penerimaan Faktur PBF & Margin Harga Jual</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('sp_pbf')}
          className={`flex-1 min-w-[220px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
            activeSubTab === 'sp_pbf'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
          id="subtab-sp-pbf-btn"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Surat Pesanan (SP) ke PBF — Bisa Dicetak & Kirim File</span>
        </button>
      </div>

      {activeSubTab === 'sp_pbf' ? (
        <SuratPesananPbfView
          medicines={medicines}
          stocks={stocks}
          userName={userName}
          activeRole={activeRole}
          systemDate={systemDate}
          facilityMode={facilityMode}
          onNotify={onNotify}
          onConvertSpToReceipt={handleConvertSpToReceipt}
        />
      ) : (
        <>
          {/* Header and Toggle Button */}
          <div className="flex flex-wrap justify-between items-center gap-4" id="receipts-header-bar">
            <div>
              <h2 className="text-xl md:text-2xl font-bold text-slate-800 font-display">
                {isCommercialMode ? 'Penerimaan Faktur PBF & Penetapan Margin Jual' : 'Penerimaan Sediaan Farmasi & Margin Harga'}
              </h2>
              <p className="text-xs text-slate-500">
                Catat faktur masuk per PBF (Nama PBF, Jumlah Harga Faktur, Tanggal Jatuh Tempo, Status Pembayaran) serta atur margin & harga jual per item.
              </p>
            </div>
            
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSubTab('sp_pbf')}
                className="flex items-center gap-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-xs px-3.5 py-2.5 rounded-xl transition shadow-2xs"
              >
                <FileSpreadsheet className="w-4 h-4" /> Buat / Cetak SP ke PBF
              </button>
              {canCreateReceipt && !showForm && (
                <button
                  onClick={() => setShowForm(true)}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm px-4 py-2.5 rounded-xl transition duration-155 shadow-sm"
                  id="register-receipt-btn"
                >
                  <Plus className="w-4 h-4" /> Catat Penerimaan & Harga Jual
                </button>
              )}
            </div>
          </div>

          {/* Role Alert warning */}
          {!canCreateReceipt && !showForm && (
            <div className="p-3 bg-blue-50 border border-blue-100 text-blue-700 text-xs rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>Pencatatan penerimaan baru dilakukan oleh Petugas Gudang Farmasi, Apoteker, atau Administrator. Role Anda saat ini: **{activeRole.toUpperCase()}**.</span>
            </div>
          )}

          {/* Draft form for registering raw receipt */}
          {showForm && (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden" id="receipt-add-card">
              <div className="bg-slate-50 p-5 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-semibold text-slate-800 font-display flex items-center gap-2 text-sm">
                  <Sparkles className="w-4 h-4 text-emerald-500" /> Form Penerimaan Faktur PBF & Pengaturan Margin Harga Jual Per Item
                </h3>
                <button
                  onClick={() => setShowForm(false)}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-600 px-2 py-1"
                >
                  Batal
                </button>
              </div>

              <form onSubmit={handleSubmitReceipt} noValidate className="p-5 space-y-6">
                {spNoRef && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs text-emerald-800 flex items-center justify-between gap-2">
                    <span>
                      Ditarik dari Surat Pesanan (SP) PBF: <b className="font-mono">{spNoRef}</b>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSpNoRef('')}
                      className="text-[11px] font-bold text-emerald-700 hover:underline"
                    >
                      Lepas Referensi SP
                    </button>
                  </div>
                )}

                {/* Baris 1: Informasi Dokumen & Nama PBF (Per Faktur) */}
                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Nama PBF (Per Faktur) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      list="pbf-master-list-options"
                      placeholder="Ketik atau pilih Nama PBF..."
                      value={pbfName}
                      onChange={(e) => setPbfName(e.target.value)}
                      className="w-full border border-emerald-300 rounded-lg px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-emerald-500 bg-white text-slate-800 font-semibold"
                      id="pbf-name-input"
                      required
                    />
                    <datalist id="pbf-master-list-options">
                      {COMMON_PBF_LIST.map((p) => (
                        <option key={p.name} value={p.name} />
                      ))}
                    </datalist>
                    <span className="block text-[10px] text-slate-400 mt-0.5">
                      Bisa pilih dari daftar PBF atau ketik manual
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Nomor Faktur / Dokumen <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder={isCommercialMode ? 'Contoh: FKT-PBF/2026/0891' : 'Contoh: BAP/IFK/0626-081'}
                      value={documentNo}
                      onChange={(e) => setDocumentNo(e.target.value)}
                      className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-emerald-500 bg-white text-slate-700 font-mono"
                      id="document-no-input"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Tanggal Faktur (Tgl/Bln/Thn) <span className="text-rose-500">*</span>
                    </label>
                    <DateInputDdMmYyyy
                      value={receiptDate}
                      onChange={(val) => setReceiptDate(val)}
                      className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-800 min-h-[44px]"
                      id="receipt-date-input"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Dokumen</label>
                    <select
                      value={documentType}
                      onChange={(e) => {
                        const val = e.target.value as 'BAP' | 'Faktur' | 'Surat Jalan';
                        setDocumentType(val);
                        setSourceType(val === 'BAP' ? 'Instalasi Farmasi Kota' : 'PBF');
                      }}
                      className="w-full border border-slate-200 bg-slate-50 outline-none focus:ring-2 focus:ring-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-700"
                      id="document-type-select"
                    >
                      <option value="Faktur">Faktur Dagang PBF</option>
                      <option value="Surat Jalan">Surat Jalan / Delivery Order</option>
                      <option value="BAP">Berita Acara Penyerahan (BAP)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Petugas Penerima</label>
                    <input
                      type="text"
                      value={gudangOfficer}
                      onChange={(e) => setGudangOfficer(e.target.value)}
                      className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-emerald-500 bg-white text-slate-700"
                      id="gudang-officer-input"
                      required
                    />
                  </div>
                </div>

                {/* Baris 2: Jumlah Harga Faktur, Tanggal Jatuh Tempo Pembayaran, Status Pembayaran */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-emerald-50/50 p-4 rounded-xl border border-emerald-200/80">
                  <div>
                    <label className="block text-xs font-bold text-emerald-900 mb-1 flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                      Jumlah Harga Faktur (Rp)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={invoiceTotalAmountInput === 0 ? '' : invoiceTotalAmountInput}
                      onChange={(e) => {
                        setIsInvoiceTotalCustom(true);
                        setInvoiceTotalAmountInput(Math.max(0, Math.round(parseFlexibleNumber(e.target.value))));
                      }}
                      placeholder="Otomatis dari total item / ketik manual"
                      className="w-full border border-emerald-300 rounded-lg px-3 py-1.5 text-xs bg-white text-emerald-900 font-mono font-black tabular-nums"
                      id="invoice-total-amount-input"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsInvoiceTotalCustom(false);
                          setInvoiceTotalAmountInput(computedItemsSubtotal);
                        }}
                        className="px-2 py-0.5 rounded bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                      >
                        Sesuai Total HNA (Rp {computedItemsSubtotal.toLocaleString('id-ID')})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsInvoiceTotalCustom(true);
                          setInvoiceTotalAmountInput(Math.round(computedItemsSubtotal * 1.11));
                        }}
                        className="px-2 py-0.5 rounded bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                      >
                        + PPN 11%
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-emerald-900 mb-1 flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
                      Tanggal Jatuh Tempo Pembayaran (Tgl/Bln/Thn)
                    </label>
                    <DateInputDdMmYyyy
                      value={dueDate}
                      onChange={(val) => setDueDate(val)}
                      className="w-full border border-emerald-300 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-800 font-semibold min-h-[44px]"
                      id="invoice-due-date-input"
                    />
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      <span className="text-[10px] text-slate-500">Tempo:</span>
                      {[
                        { label: 'Tunai', days: 0 },
                        { label: '+14 Hari', days: 14 },
                        { label: '+21 Hari', days: 21 },
                        { label: '+30 Hari', days: 30 }
                      ].map((t) => (
                        <button
                          key={t.label}
                          type="button"
                          onClick={() => {
                            setDueDate(addDaysToDate(receiptDate || systemDate, t.days));
                            if (t.days === 0) setPaymentStatus('Lunas');
                          }}
                          className="px-1.5 py-0.5 rounded bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-emerald-900 mb-1 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Status Pembayaran Faktur
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Belum Lunas', 'Cicilan', 'Lunas'] as InvoicePaymentStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setPaymentStatus(st)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                            paymentStatus === st
                              ? st === 'Lunas'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                : st === 'Cicilan'
                                  ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                                  : 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                          id={`payment-status-btn-${st.toLowerCase().replace(/\s+/g, '-')}`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    <span className="block text-[10px] text-slate-500 mt-1.5">
                      Status dapat diubah sewaktu-waktu saat pelunasan faktur
                    </span>
                  </div>
                </div>

                {/* Line items creator with Per-Item Margin & Selling Price */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-emerald-600" />
                        Input Item Masuk & Penetapan Harga Jual / Margin Per Item
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Anda bisa <b>menetapkan sendiri Harga Jual (Rp)</b> lalu Margin (%) otomatis mengikuti, atau memilih kategori margin per item.
                      </p>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                    <div className="sm:col-span-2 lg:col-span-2 text-left relative">
                      <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">
                        Cari & Pilih Obat / BMHP (Urut Abjad A–Z)
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          placeholder="Ketik nama obat (langsung muncul pilihan)..."
                          value={mSearchTerm}
                          onFocus={() => setIsMedDropdownOpen(true)}
                          onBlur={() => {
                            setTimeout(() => setIsMedDropdownOpen(false), 180);
                          }}
                          onChange={(e) => {
                            setMSearchTerm(e.target.value);
                            setSelectedMedId('');
                            setIsMedDropdownOpen(true);
                          }}
                          className={`w-full border bg-white outline-none focus:ring-2 focus:ring-emerald-500 rounded-lg px-3 py-1.5 pr-8 text-xs font-medium ${
                            selectedMedId
                              ? 'border-emerald-500 text-emerald-950 bg-emerald-50/40 font-bold'
                              : 'border-slate-200 text-slate-700 placeholder-slate-400'
                          }`}
                          id="medicine-search-input"
                          autoComplete="off"
                        />
                        {(mSearchTerm || selectedMedId) && (
                          <button
                            type="button"
                            onClick={() => {
                              setMSearchTerm('');
                              setSelectedMedId('');
                              setPriceInput(0);
                              setDiscountPctInput(0);
                              setSellPriceInput(0);
                              setIsMedDropdownOpen(true);
                            }}
                            className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600 p-0.5"
                            title="Bersihkan pilihan obat"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {isMedDropdownOpen && (
                          <div
                            className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl border border-emerald-200 bg-white shadow-lg divide-y divide-slate-100"
                            id="medicine-autocomplete-list"
                          >
                            {filteredMedicines.length === 0 ? (
                              <div className="px-3 py-2.5 text-xs text-slate-400 italic">
                                Tidak ada obat/BMHP yang cocok dengan &ldquo;{mSearchTerm}&rdquo;
                              </div>
                            ) : (
                              filteredMedicines.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleSelectMedicineForInput(m.id);
                                  }}
                                  className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition hover:bg-emerald-50 ${
                                    selectedMedId === m.id ? 'bg-emerald-100/80 font-bold text-emerald-950' : 'text-slate-700'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <span className="font-semibold block truncate">{m.name}</span>
                                    <span className="text-[10px] text-slate-400 font-mono">
                                      {m.id} • {m.type === 'paten' ? 'Bermerk/Paten' : 'Generik'}
                                    </span>
                                  </div>
                                  <span className="shrink-0 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                                    {m.unit}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Jumlah Masuk</label>
                      <input
                        type="number"
                        min="1"
                        value={qty || ''}
                        onChange={(e) => setQty(parseInt(e.target.value) || 0)}
                        className="w-full border border-slate-200 rounded px-2.5 py-1.5 text-xs bg-white text-slate-700 font-semibold"
                        placeholder="Contoh: 100"
                        id="medicine-qty-input"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">No. Batch</label>
                      <input
                        type="text"
                        value={batchNo}
                        onChange={(e) => setBatchNo(e.target.value.toUpperCase())}
                        className="w-full border border-slate-200 rounded px-2.5 py-1.5 text-xs bg-white text-slate-700 font-mono"
                        placeholder="B-PCT99"
                        id="medicine-batch-input"
                      />
                    </div>

                    <div className="sm:col-span-2 lg:col-span-2">
                      <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Masa Kadaluarsa / ED (Tgl/Bln/Thn)</label>
                      <DateInputDdMmYyyy
                        value={expDate}
                        onChange={(val) => setExpDate(val)}
                        className="w-full border border-slate-200 rounded px-2.5 py-1.5 text-xs bg-white text-slate-700 min-h-[44px]"
                        id="medicine-exp-input"
                      />
                    </div>
                  </div>

                  {/* Per-Item Pricing, Discount & Margin Configuration Box */}
                  <div className="bg-white p-3.5 rounded-xl border border-emerald-200/80 shadow-2xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                          <Percent className="w-3.5 h-3.5 text-emerald-600" />
                          Penetapan Harga Modal, Diskon Faktur & Margin Per Item:
                        </span>
                        <div className="inline-flex rounded-lg border border-emerald-200 bg-emerald-50/60 p-0.5 text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() => {
                              setPricingDriver('sell_price');
                              setMarginProfileInput('custom');
                            }}
                            className={`px-2.5 py-1 rounded-md transition-all ${
                              pricingDriver === 'sell_price'
                                ? 'bg-emerald-700 text-white shadow-2xs'
                                : 'text-emerald-800 hover:bg-emerald-100/70'
                            }`}
                          >
                            Tetapkan Harga Jual Sendiri (Margin Mengikuti)
                          </button>
                          <button
                            type="button"
                            onClick={() => setPricingDriver('margin_pct')}
                            className={`px-2.5 py-1 rounded-md transition-all ${
                              pricingDriver === 'margin_pct'
                                ? 'bg-emerald-700 text-white shadow-2xs'
                                : 'text-emerald-800 hover:bg-emerald-100/70'
                            }`}
                          >
                            Atur dari % Margin (Harga Jual Mengikuti)
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {MARGIN_PROFILE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleProfileChange(preset.id)}
                            title={preset.desc}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                              marginProfileInput === preset.id
                                ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-800'
                            }`}
                          >
                            {preset.shortLabel} {preset.id !== 'custom' ? `(${preset.defaultPct}%)` : ''}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1 uppercase">
                          1. Harga Modal / HNA Satuan (Rp) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={priceInput === 0 ? '' : priceInput}
                          onChange={(e) => handleCostChange(Math.max(0, Math.round(parseFlexibleNumber(e.target.value))))}
                          className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-slate-50 focus:bg-white text-slate-800 font-mono font-bold tabular-nums"
                          placeholder="Wajib diisi sesuai faktur (mis: 13400)"
                          id="medicine-price-input"
                        />
                        <span className="block text-[10px] text-slate-400 mt-1">
                          Kosongkan dulu sampai diisi sesuai faktur PBF
                        </span>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1 uppercase">
                          2. Diskon Faktur Item (%)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max="100"
                            value={discountPctInput === 0 ? '' : discountPctInput}
                            onChange={(e) =>
                              setDiscountPctInput(
                                Math.max(0, Math.min(100, parseFlexibleNumber(e.target.value)))
                              )
                            }
                            className="w-full border border-amber-300 rounded-lg px-3 py-1.5 pr-8 text-xs bg-amber-50/40 focus:bg-white text-amber-900 font-mono font-bold tabular-nums"
                            placeholder="0 (mis: 5 atau 10)"
                            id="medicine-discount-input"
                          />
                          <span className="absolute right-2.5 top-1.5 text-xs font-bold text-amber-700">%</span>
                        </div>
                        <span className="block text-[10px] text-slate-400 mt-1">
                          {priceInput > 0 && discountPctInput > 0
                            ? `HNA Netto: Rp ${computeItemNetCost(priceInput, discountPctInput).toLocaleString('id-ID')}/satuan`
                            : 'Opsional (potongan diskon dari PBF)'}
                        </span>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-emerald-800 mb-1 uppercase">
                          3. Harga Jual Satuan (Rp) — Bisa Diketik Bebas
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={sellPriceInput === 0 ? '' : sellPriceInput}
                          onChange={(e) => handleSellPriceChange(Math.max(0, Math.round(parseFlexibleNumber(e.target.value))))}
                          className="w-full border-2 border-emerald-500 rounded-lg px-3 py-1.5 text-xs bg-emerald-50/50 focus:bg-white text-emerald-900 font-mono font-black tabular-nums"
                          placeholder="Ketik harga jual (mis: 17000)"
                          id="medicine-sell-price-input"
                        />
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className="text-[10px] text-slate-500 mr-0.5">Bulatkan Harga:</span>
                          <button
                            type="button"
                            onClick={() => handleRoundSellPriceInput(100)}
                            className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                            title="Bulatkan Harga Jual ke ratusan terdekat (Rp 100) dan sesuaikan margin"
                          >
                            Rp 100
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRoundSellPriceInput(500)}
                            className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                            title="Bulatkan Harga Jual ke Rp 500 terdekat (misal 17.100 -> 17.000) dan sesuaikan margin"
                          >
                            Rp 500
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRoundSellPriceInput(1000)}
                            className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                            title="Bulatkan Harga Jual ke ribuan terdekat (Rp 1.000) dan sesuaikan margin"
                          >
                            Rp 1.000
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1 uppercase">
                          4. Margin Keuntungan (%) — Otomatis Mengikuti
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={marginPctInput}
                            onChange={(e) => handleMarginPctChange(parseFlexibleNumber(e.target.value))}
                            className="w-full border border-emerald-300 rounded-lg px-3 py-1.5 pr-8 text-xs bg-white text-emerald-800 font-mono font-bold tabular-nums"
                            placeholder="25"
                            id="medicine-margin-input"
                          />
                          <span className="absolute right-2.5 top-1.5 text-xs font-bold text-emerald-600">%</span>
                        </div>
                        <span className="block text-[10px] text-slate-400 mt-1">
                          Mendukung desimal (misal 26.9% untuk Rp 17.000)
                        </span>
                      </div>
                    </div>

                    {priceInput > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200/80">
                        <span>
                          Estimasi Laba Kotor per Satuan:{' '}
                          <b className="text-emerald-700 font-mono">
                            +Rp {Math.max(0, (sellPriceInput || computeSellPriceFromMargin(priceInput, marginPctInput)) - computeItemNetCost(priceInput, discountPctInput)).toLocaleString('id-ID')}
                          </b>
                        </span>
                        {qty > 0 && (
                          <span>
                            Subtotal Faktur ({qty} item{discountPctInput > 0 ? `, Diskon ${discountPctInput}%` : ''}):{' '}
                            <b className="text-slate-800 font-mono">
                              Rp {(computeItemNetCost(priceInput, discountPctInput) * qty).toLocaleString('id-ID')}
                            </b>{' '}
                            &rarr; Potensi Nilai Jual:{' '}
                            <b className="text-emerald-800 font-mono">
                              Rp {((sellPriceInput || computeSellPriceFromMargin(priceInput, marginPctInput)) * qty).toLocaleString('id-ID')}
                            </b>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap justify-end items-center pt-1 gap-2">
                    <button
                      type="button"
                      onClick={handleAddItemRow}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs rounded-xl flex items-center gap-1.5 transition shadow-xs"
                      id="add-item-row-btn"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambahkan ke Daftar Penerimaan
                    </button>
                  </div>

                  {/* Added table preview with inline editable discount, margin & sellPrice per row */}
                  {items.length > 0 && (
                    <div className="border border-slate-200 rounded-xl bg-white overflow-x-auto" id="added-items-preview">
                      <table className="w-full text-left border-collapse min-w-[920px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100 text-[10px] uppercase font-bold text-slate-500">
                            <th className="p-3">Obat / BMHP</th>
                            <th className="p-3">Qty & Batch</th>
                            <th className="p-3">Kategori Margin</th>
                            <th className="p-3 text-right">HNA / Modal (Rp)</th>
                            <th className="p-3 text-right bg-amber-50/60 text-amber-900">Diskon (%)</th>
                            <th className="p-3 text-right">Subtotal Netto</th>
                            <th className="p-3 text-right">Margin (%)</th>
                            <th className="p-3 text-right">Harga Jual (Rp)</th>
                            <th className="p-3 text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {items.map((item, idx) => {
                            const med = medicines.find(m => m.id === item.medicineId);
                            const cost = item.price !== undefined ? item.price : 0;
                            const discPct = item.discountPct ?? 0;
                            const pct = item.marginPct ?? 25;
                            const sell = item.sellPrice !== undefined ? item.sellPrice : (cost > 0 ? computeSellPriceFromMargin(cost, pct) : 0);
                            const rowGross = Number(item.quantity || 0) * cost;
                            const rowDiscAmt = Math.round(rowGross * (discPct / 100));
                            const rowNet = Math.max(0, rowGross - rowDiscAmt);
                            return (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-3">
                                  <div className="font-semibold text-slate-800">{med ? med.name : 'Unknown'}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {med?.type === 'paten' ? 'Obat Bermerk/Paten' : 'Obat Generik'}
                                  </div>
                                </td>
                                <td className="p-3">
                                  <div className="font-bold text-slate-800">{item.quantity} {med?.unit}</div>
                                  <div className="text-[10px] font-mono text-slate-500">{item.batchNo} • ED: {formatDateDdMmYyyy(item.expDate)}</div>
                                </td>
                                <td className="p-3">
                                  <select
                                    value={item.marginProfile || 'custom'}
                                    onChange={(e) => updateStagedItemPricing(idx, 'marginProfile', e.target.value as MarginProfileType)}
                                    className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] bg-slate-50 font-semibold text-slate-700"
                                  >
                                    {MARGIN_PROFILE_PRESETS.map(p => (
                                      <option key={p.id} value={p.id}>{p.shortLabel}</option>
                                    ))}
                                  </select>
                                </td>
                                <td className="p-3 text-right">
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    placeholder="Isi HNA"
                                    value={cost === 0 ? '' : cost}
                                    onChange={(e) => updateStagedItemPricing(idx, 'price', e.target.value)}
                                    className={`w-24 border rounded-lg px-2 py-1 text-right font-mono font-semibold ${
                                      cost <= 0 ? 'border-amber-400 bg-amber-50/60 text-amber-900' : 'border-slate-200 text-slate-700'
                                    }`}
                                  />
                                </td>
                                <td className="p-3 text-right bg-amber-50/20">
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="number"
                                      step="any"
                                      min="0"
                                      max="100"
                                      placeholder="0"
                                      value={discPct === 0 ? '' : discPct}
                                      onChange={(e) => updateStagedItemPricing(idx, 'discountPct', e.target.value)}
                                      className="w-16 border border-amber-300 rounded-lg px-2 py-1 text-right font-mono font-bold text-amber-800 bg-white"
                                    />
                                    <span className="text-[11px] font-bold text-amber-700">%</span>
                                  </div>
                                  {rowDiscAmt > 0 && (
                                    <div className="text-[10px] font-mono text-amber-700 mt-0.5">
                                      -Rp {rowDiscAmt.toLocaleString('id-ID')}
                                    </div>
                                  )}
                                </td>
                                <td className="p-3 text-right font-mono font-bold text-slate-800">
                                  Rp {rowNet.toLocaleString('id-ID')}
                                </td>
                                <td className="p-3 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="number"
                                      step="any"
                                      min="0"
                                      value={pct}
                                      onChange={(e) => updateStagedItemPricing(idx, 'marginPct', e.target.value)}
                                      className="w-16 border border-emerald-200 rounded-lg px-2 py-1 text-right font-mono font-bold text-emerald-700"
                                    />
                                    <span className="text-[11px] font-bold text-emerald-600">%</span>
                                  </div>
                                </td>
                                <td className="p-3 text-right">
                                  <div className="inline-flex flex-col items-end gap-1">
                                    <input
                                      type="number"
                                      step="any"
                                      min="0"
                                      value={sell === 0 ? '' : sell}
                                      placeholder="Ketik harga jual"
                                      onChange={(e) => updateStagedItemPricing(idx, 'sellPrice', e.target.value)}
                                      className="w-28 border-2 border-emerald-400 bg-emerald-50/40 rounded-lg px-2 py-1 text-right font-mono font-black text-emerald-900"
                                    />
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => updateStagedItemPricing(idx, 'sellPrice', roundPriceToNearest(sell || computeSellPriceFromMargin(cost, pct), 500))}
                                        className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-800 text-[9px] font-bold"
                                        title="Bulatkan ke Rp 500 terdekat (misal 17.100 -> 17.000) dan sesuaikan margin"
                                      >
                                        Bulat 500
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => updateStagedItemPricing(idx, 'sellPrice', roundPriceToNearest(sell || computeSellPriceFromMargin(cost, pct), 1000))}
                                        className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-800 text-[9px] font-bold"
                                        title="Bulatkan ke Rp 1.000 terdekat dan sesuaikan margin"
                                      >
                                        Bulat 1rb
                                      </button>
                                    </div>
                                  </div>
                                </td>
                                <td className="p-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveItemRow(idx)}
                                    className="text-red-500 hover:text-red-700 p-1"
                                  >
                                    <Trash2 className="w-4 h-4 mx-auto" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        {computedItemsDiscountTotal > 0 && (
                          <tfoot>
                            <tr className="bg-amber-50/60 border-t border-amber-100 text-[11px] font-bold text-slate-700">
                              <td colSpan={4} className="p-2.5 text-right">
                                Total Bruto: Rp {computedItemsGrossSubtotal.toLocaleString('id-ID')}
                              </td>
                              <td className="p-2.5 text-right text-amber-800 font-mono">
                                Diskon: -Rp {computedItemsDiscountTotal.toLocaleString('id-ID')}
                              </td>
                              <td className="p-2.5 text-right text-emerald-900 font-mono">
                                Netto: Rp {computedItemsSubtotal.toLocaleString('id-ID')}
                              </td>
                              <td colSpan={3} />
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="w-full sm:w-auto px-4 py-2 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="w-full sm:w-auto px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5"
                    id="submit-receipt-btn"
                  >
                    <ClipboardCheck className="w-4 h-4 shrink-0" /> Simpan Penerimaan & Terapkan Harga Jual
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Receipts list */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden" id="receipts-list-card">
            <div className="p-5 border-b border-slate-100 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-800 font-display text-sm">
                    Riwayat Dokumen Penerimaan Faktur PBF &amp; Penetapan Harga Jual Obat
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Menampilkan faktur <b className="text-slate-700">{formatMonthYearId(selectedPeriodMonth)}</b>. Faktur yang sudah lunas disembunyikan otomatis ke tab Arsip Lunas agar tampilan tetap ringkas, dan setiap bulan baru dimulai bersih.
                  </p>
                </div>

                {/* Filter Periode Bulan */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">Periode:</span>
                    <select
                      value={selectedPeriodMonth}
                      onChange={(e) => setSelectedPeriodMonth(e.target.value)}
                      className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer pr-1"
                      id="receipt-period-month-select"
                    >
                      {availableMonths.map((ym) => (
                        <option key={ym} value={ym}>
                          {formatMonthYearId(ym)}{ym === activeSystemMonthKey ? ' (Bulan Aktif)' : ''}
                        </option>
                      ))}
                      <option value="ALL">Semua Bulan ({receipts.length} Faktur)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Filter Status Pembayaran + Pencarian + Toggle Rincian */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl" id="receipt-payment-filter-tabs">
                  <button
                    type="button"
                    onClick={() => setPaymentFilter('unpaid')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      paymentFilter === 'unpaid'
                        ? 'bg-white text-rose-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    id="filter-tab-unpaid"
                  >
                    <span>Belum Lunas</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-80">({unpaidInPeriodCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentFilter('paid')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      paymentFilter === 'paid'
                        ? 'bg-white text-emerald-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    id="filter-tab-paid"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Arsip Lunas</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-80">({paidInPeriodCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      paymentFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    id="filter-tab-all"
                  >
                    <span>Semua</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-80">({periodReceipts.length})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
                  <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={receiptSearchQuery}
                      onChange={(e) => setReceiptSearchQuery(e.target.value)}
                      placeholder="Cari No. Faktur atau Nama PBF..."
                      className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-700 bg-slate-50 focus:bg-white outline-none focus:ring-2 focus:ring-emerald-500"
                      id="receipt-history-search-input"
                    />
                  </div>
                  {filteredReceipts.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleExpandAllFiltered}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      id="toggle-expand-all-receipts-btn"
                    >
                      {areAllFilteredExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" /> Ringkas Rincian
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" /> Buka Semua Rincian
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Pengingat jika masih ada faktur Belum Lunas dari bulan sebelumnya */}
              {unpaidOtherMonthsCount > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Masih terdapat <b>{unpaidOtherMonthsCount} faktur Belum Lunas</b> dari bulan lain yang belum diselesaikan.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPeriodMonth('ALL');
                      setPaymentFilter('unpaid');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold whitespace-nowrap transition-colors"
                  >
                    Tampilkan Semua Belum Lunas
                  </button>
                </div>
              )}
            </div>

            {filteredReceipts.length === 0 ? (
              <div className="p-10 text-center text-slate-500 flex flex-col items-center justify-center gap-2.5">
                {receiptSearchQuery.trim() ? (
                  <>
                    <Search className="w-10 h-10 text-slate-300" />
                    <p className="font-semibold text-sm text-slate-700">Tidak ada faktur yang cocok dengan pencarian &ldquo;{receiptSearchQuery}&rdquo;.</p>
                    <button
                      type="button"
                      onClick={() => setReceiptSearchQuery('')}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      Reset Pencarian
                    </button>
                  </>
                ) : periodReceipts.length === 0 ? (
                  <>
                    <Calendar className="w-10 h-10 text-slate-300" />
                    <p className="font-semibold text-sm text-slate-700">
                      Belum ada faktur masuk pada periode {formatMonthYearId(selectedPeriodMonth)}.
                    </p>
                    <p className="text-xs text-slate-400 max-w-md">
                      Setiap bulan baru daftar faktur otomatis dimulai kosong agar pencatatan rapi. Riwayat bulan sebelumnya tetap tersimpan aman dan dapat dibuka lewat pilihan Periode di atas.
                    </p>
                    {receipts.length > 0 && selectedPeriodMonth !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setSelectedPeriodMonth('ALL')}
                        className="mt-1 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                      >
                        Lihat Semua Periode ({receipts.length} Faktur)
                      </button>
                    )}
                  </>
                ) : paymentFilter === 'unpaid' && paidInPeriodCount > 0 ? (
                  <>
                    <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                    <p className="font-semibold text-sm text-slate-700">
                      Semua faktur pada {formatMonthYearId(selectedPeriodMonth)} sudah LUNAS!
                    </p>
                    <p className="text-xs text-slate-400">
                      {paidInPeriodCount} faktur yang sudah lunas disembunyikan otomatis agar layar tetap ringkas.
                    </p>
                    <button
                      type="button"
                      onClick={() => setPaymentFilter('paid')}
                      className="mt-1 px-3.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-1.5"
                    >
                      <Archive className="w-3.5 h-3.5" /> Lihat {paidInPeriodCount} Arsip Faktur Lunas
                    </button>
                  </>
                ) : (
                  <>
                    <ArrowDownLeft className="w-10 h-10 text-slate-300" />
                    <p className="font-medium text-sm text-slate-600">
                      Belum ada faktur {paymentFilter === 'paid' ? 'berstatus Lunas' : ''} pada periode {formatMonthYearId(selectedPeriodMonth)}.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100" id="receipts-mobile-list">
                  {filteredReceipts.map((rcp) => {
                    const isExpanded = !!expandedReceiptIds[rcp.id];
                    const totalItems = (Array.isArray(rcp.items) ? rcp.items : []).reduce((sum, i) => sum + i.quantity, 0);
                    const displayPbf = rcp.pbfName || (rcp.sourceType === 'Instalasi Farmasi Kota' ? 'IFK Kota Parepare' : COMMON_PBF_LIST[0].name);
                    const displayDiscountTotal =
                      rcp.discountTotalAmount != null
                        ? rcp.discountTotalAmount
                        : computeItemsTotalDiscount(rcp.items || []);
                    const displayInvoiceAmount =
                      rcp.invoiceTotalAmount != null && rcp.invoiceTotalAmount > 0
                        ? rcp.invoiceTotalAmount
                        : computeItemsTotalCost(rcp.items || []);
                    const displayDueDate = rcp.dueDate || addDaysToDate(rcp.date || systemDate, 30);
                    const displayPayStatus: InvoicePaymentStatus = rcp.paymentStatus || 'Belum Lunas';

                    return (
                      <article key={rcp.id} className="p-3.5 bg-white">
                        <div className="flex items-start justify-between gap-3 min-w-0">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-[12px] text-slate-800">{rcp.id}</span>
                              <span className="text-[10px] text-slate-400">•</span>
                              <span className="text-[11px] font-medium text-slate-500">{formatDateDdMmYyyy(rcp.date)}</span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500 break-words">
                              {rcp.documentType} • <span className="font-mono text-slate-700 font-semibold">{rcp.documentNo}</span>
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-bold border ${
                            displayPayStatus === 'Lunas'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : displayPayStatus === 'Cicilan'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}>
                            {displayPayStatus}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-2.5 text-[11px]">
                          <div className="min-w-0">
                            <p className="text-[9px] uppercase tracking-wide font-bold text-slate-400">Nama PBF</p>
                            <p className="mt-0.5 font-bold text-slate-800 break-words">{displayPbf}</p>
                          </div>
                          <div className="min-w-0 text-right">
                            <p className="text-[9px] uppercase tracking-wide font-bold text-slate-400">Jumlah Harga Faktur</p>
                            <p className="mt-0.5 font-mono font-black text-emerald-800">Rp {displayInvoiceAmount.toLocaleString('id-ID')}</p>
                            {displayDiscountTotal > 0 && (
                              <p className="text-[9px] font-mono text-amber-700">Diskon: -Rp {displayDiscountTotal.toLocaleString('id-ID')}</p>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[9px] uppercase tracking-wide font-bold text-slate-400">Jatuh Tempo</p>
                            <p className="mt-0.5 font-mono font-semibold text-slate-700">{formatDateDdMmYyyy(displayDueDate)}</p>
                          </div>
                          <div className="min-w-0 text-right">
                            <p className="text-[9px] uppercase tracking-wide font-bold text-slate-400">Total Item</p>
                            <p className="mt-0.5 font-bold text-slate-700">{totalItems} pcs</p>
                          </div>
                        </div>

                        <div className="mt-2.5">
                          <button
                            type="button"
                            onClick={() => toggleExpandReceipt(rcp.id)}
                            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 transition-colors"
                          >
                            <span>Rincian Item ({(Array.isArray(rcp.items) ? rcp.items : []).length} jenis obat)</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                          {isExpanded && (
                            <div className="mt-2 space-y-1.5">
                              {(Array.isArray(rcp.items) ? rcp.items : []).map((line, lIdx) => {
                                const medNode = medicines.find(m => m.id === line.medicineId);
                                const cost = line.price ?? getDrugDefaultPrice(line.medicineId);
                                const discPct = line.discountPct ?? 0;
                                const pct = line.marginPct ?? 25;
                                const sell = line.sellPrice ?? computeSellPriceFromMargin(cost, pct);
                                return (
                                  <div key={lIdx} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                                    <p className="font-semibold text-[11px] text-slate-800 break-words">{medNode ? medNode.name : 'Unknown'}</p>
                                    <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                                      <span>Qty: <b className="text-slate-700">{line.quantity} pcs</b></span>
                                      <span className="text-right">Batch: <b className="font-mono text-slate-600">{line.batchNo}</b></span>
                                      <span>HNA: <b className="text-slate-700">Rp {cost.toLocaleString('id-ID')}</b>{discPct > 0 ? ` (Disc ${discPct}%)` : ''}</span>
                                      <span className="text-right">Jual ({pct}%): <b className="text-emerald-700">Rp {sell.toLocaleString('id-ID')}</b></span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {onUpdateReceipt && (activeRole === 'apj' || activeRole === 'admin') && (
                            <button
                              type="button"
                              onClick={() => handleQuickTogglePaymentStatus(rcp)}
                              className={`min-h-8 px-2.5 py-1.5 text-[10px] font-bold rounded-lg flex items-center gap-1 border ${
                                displayPayStatus === 'Lunas'
                                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                                  : 'bg-emerald-600 text-white border-emerald-600'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              {displayPayStatus === 'Lunas' ? 'Ubah ke Belum Lunas' : 'Tandai Lunas'}
                            </button>
                          )}
                          {!rcp.verifiedByAPJ && (activeRole === 'apj' || activeRole === 'admin') && (
                            <button onClick={() => {
                              const apjName = userName || 'apt. Hj. Asmawati, S.Farm';
                              syncReceiptPricesToPriceBook(rcp.items || []);
                              onVerifyReceipt(rcp.id, apjName);
                              showNotice('success', `Dokumen ${rcp.documentNo} Berhasil Diverifikasi oleh Apoteker Penanggung Jawab! Stok & Harga Jual telah terupdate secara otomatis.`);
                            }} className="min-h-8 flex-1 sm:flex-none px-2.5 py-1.5 bg-blue-600 text-white font-bold text-[10px] rounded-lg flex items-center justify-center gap-1">
                              <Check className="w-3 h-3" /> Verifikasi APJ
                            </button>
                          )}
                          {(activeRole === 'admin' || activeRole === 'apj' || (!rcp.verifiedByAPJ && (activeRole === 'gudang' || activeRole === 'farmasi'))) && onUpdateReceipt && (
                            <button onClick={() => initiateEdit(rcp)} className="min-h-8 px-2.5 py-1.5 text-[10px] font-bold text-teal-700 bg-teal-50 rounded-lg flex items-center gap-1" id={`edit-mobile-rcp-${rcp.id}`}>
                              <Edit className="w-3 h-3" /> Edit
                            </button>
                          )}
                          {(activeRole === 'admin' || activeRole === 'apj' || (activeRole === 'gudang' && !rcp.verifiedByAPJ)) && onDeleteReceipt && (
                            <button onClick={() => onDeleteReceipt(rcp.id)} className="min-h-8 px-2.5 py-1.5 text-[10px] font-bold text-red-700 bg-red-50 rounded-lg flex items-center gap-1" id={`delete-mobile-rcp-${rcp.id}`}>
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto" id="receipts-log-table-container">
                <table className="w-full text-left border-collapse min-w-[1120px]">
                  <thead>
                    <tr className="bg-slate-55 border-b border-slate-100 text-slate-500 font-bold text-[10px] uppercase">
                      <th className="p-4">No. Faktur & Tgl</th>
                      <th className="p-4">Nama PBF (Per Faktur)</th>
                      <th className="p-4 text-right">Diskon Faktur</th>
                      <th className="p-4 text-right">Jumlah Harga Faktur</th>
                      <th className="p-4">Tgl Jatuh Tempo</th>
                      <th className="p-4">Status Pembayaran</th>
                      <th className="p-4 text-center">Total Item</th>
                      <th className="p-4">Verifikasi Stok</th>
                      <th className="p-4 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredReceipts.map((rcp) => {
                      const isExpanded = !!expandedReceiptIds[rcp.id];
                      const itemTypeCount = (Array.isArray(rcp.items) ? rcp.items : []).length;
                      const totalItems = (Array.isArray(rcp.items) ? rcp.items : []).reduce((sum, i) => sum + i.quantity, 0);
                      const displayPbf = rcp.pbfName || (rcp.sourceType === 'Instalasi Farmasi Kota' ? 'IFK Kota Parepare' : COMMON_PBF_LIST[0].name);
                      const displayDiscountTotal =
                        rcp.discountTotalAmount != null
                          ? rcp.discountTotalAmount
                          : computeItemsTotalDiscount(rcp.items || []);
                      const displayInvoiceAmount =
                        rcp.invoiceTotalAmount != null && rcp.invoiceTotalAmount > 0
                          ? rcp.invoiceTotalAmount
                          : computeItemsTotalCost(rcp.items || []);
                      const displayDueDate = rcp.dueDate || addDaysToDate(rcp.date || systemDate, 30);
                      const displayPayStatus: InvoicePaymentStatus = rcp.paymentStatus || 'Belum Lunas';

                      const dueTime = new Date(displayDueDate).getTime();
                      const nowTime = new Date(systemDate).getTime();
                      const daysUntilDue = Number.isNaN(dueTime) || Number.isNaN(nowTime)
                        ? 30
                        : Math.ceil((dueTime - nowTime) / (1000 * 60 * 60 * 24));

                      return (
                        <React.Fragment key={rcp.id}>
                          <tr className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-4">
                              <div className="font-mono font-bold text-slate-800">{rcp.documentNo}</div>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {rcp.documentType} • Tgl: <b>{formatDateDdMmYyyy(rcp.date)}</b> ({rcp.id})
                              </div>
                            </td>
                            <td className="p-4">
                              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{displayPbf}</span>
                              </div>
                              {rcp.spNo && (
                                <span className="inline-block mt-0.5 text-[10px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                  Ref SP: {rcp.spNo}
                                </span>
                              )}
                            </td>
                            <td className="p-4 text-right">
                              {displayDiscountTotal > 0 ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-mono font-bold text-xs">
                                  -Rp {displayDiscountTotal.toLocaleString('id-ID')}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono text-xs">Rp 0</span>
                              )}
                            </td>
                            <td className="p-4 text-right">
                              <span className="font-mono font-black text-slate-900 text-xs">
                                Rp {displayInvoiceAmount.toLocaleString('id-ID')}
                              </span>
                            </td>
                            <td className="p-4">
                              <div className="font-mono font-bold text-slate-800">{formatDateDdMmYyyy(displayDueDate)}</div>
                              {displayPayStatus !== 'Lunas' && (
                                <span className={`inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  daysUntilDue < 0
                                    ? 'bg-rose-100 text-rose-700'
                                    : daysUntilDue <= 7
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-600'
                                }`}>
                                  {daysUntilDue < 0
                                    ? `Lewat ${Math.abs(daysUntilDue)} hari`
                                    : daysUntilDue === 0
                                      ? 'Jatuh tempo hari ini'
                                      : `${daysUntilDue} hari lagi`}
                                </span>
                              )}
                            </td>
                            <td className="p-4">
                              <div className="flex flex-col items-start gap-1.5">
                                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                  displayPayStatus === 'Lunas'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : displayPayStatus === 'Cicilan'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}>
                                  {displayPayStatus === 'Lunas' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  ) : (
                                    <CalendarClock className="w-3.5 h-3.5" />
                                  )}
                                  {displayPayStatus}
                                </span>
                                {onUpdateReceipt && (activeRole === 'apj' || activeRole === 'admin') && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickTogglePaymentStatus(rcp)}
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded border transition ${
                                      displayPayStatus === 'Lunas'
                                        ? 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                                    }`}
                                    id={`toggle-payment-btn-${rcp.id}`}
                                  >
                                    {displayPayStatus === 'Lunas' ? 'Ubah Belum Lunas' : '✓ Tandai Lunas'}
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="p-4 text-center">
                              <div className="font-semibold text-slate-700 tabular-nums">{totalItems.toLocaleString('id-ID')} pcs</div>
                              <button
                                type="button"
                                onClick={() => toggleExpandReceipt(rcp.id)}
                                className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-md transition-colors whitespace-nowrap"
                                id={`toggle-detail-rcp-${rcp.id}`}
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="w-3 h-3" /> Tutup ({itemTypeCount})
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3 h-3" /> Rincian ({itemTypeCount})
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="p-4">
                              {rcp.verifiedByAPJ ? (
                                <div className="flex items-center gap-1 text-emerald-700 font-bold text-[11px] bg-emerald-50 px-2.5 py-1 rounded-full w-fit border border-emerald-100">
                                  <ShieldCheck className="w-3.5 h-3.5" /> Terverifikasi APJ
                                </div>
                              ) : (
                                <div className="flex items-center gap-1 text-amber-700 font-bold text-[11px] bg-amber-50 px-2.5 py-1 rounded-full w-fit border border-amber-100">
                                  <AlertCircle className="w-3.5 h-3.5" /> Menunggu APJ
                                </div>
                              )}
                              {rcp.gudangOfficer && (
                                <div className="text-[10px] text-slate-400 mt-1">
                                  Input: {rcp.gudangOfficer}
                                </div>
                              )}
                            </td>
                            <td className="p-4 text-center">
                              <div className="flex flex-col items-center justify-center gap-1.5">
                                {!rcp.verifiedByAPJ && (activeRole === 'apj' || activeRole === 'admin') && (
                                  <button
                                    onClick={() => {
                                      const apjName = userName || 'apt. Hj. Asmawati, S.Farm';
                                      syncReceiptPricesToPriceBook(rcp.items || []);
                                      onVerifyReceipt(rcp.id, apjName);
                                      showNotice('success', `Dokumen ${rcp.documentNo} Berhasil Diverifikasi oleh Apoteker Penanggung Jawab! Stok & Harga Jual telah terupdate secara otomatis.`);
                                    }}
                                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1 mx-auto shadow-xs"
                                    id={`verify-btn-${rcp.id}`}
                                  >
                                    <Check className="w-3.5 h-3.5" /> Verifikasi APJ
                                  </button>
                                )}

                                {(activeRole === 'admin' || activeRole === 'apj' || (!rcp.verifiedByAPJ && (activeRole === 'gudang' || activeRole === 'farmasi'))) && onUpdateReceipt && (
                                  <button
                                    onClick={() => initiateEdit(rcp)}
                                    className="text-[10px] text-teal-600 hover:text-teal-700 font-bold flex items-center gap-1 px-2 py-1 hover:bg-teal-50 rounded-md transition duration-150"
                                    title="Edit Faktur / Status Pembayaran"
                                    id={`edit-rcp-${rcp.id}`}
                                  >
                                    <Edit className="w-3 h-3" /> Edit Faktur
                                  </button>
                                )}

                                {(activeRole === 'admin' || activeRole === 'apj' || (activeRole === 'gudang' && !rcp.verifiedByAPJ)) && onDeleteReceipt && (
                                  <button
                                    onClick={() => onDeleteReceipt(rcp.id)}
                                    className="text-[10px] text-red-600 hover:text-red-700 font-bold flex items-center gap-1 px-2 py-1 hover:bg-red-50 rounded-md transition duration-150"
                                    title="Hapus Penerimaan ini"
                                    id={`delete-rcp-${rcp.id}`}
                                  >
                                    <Trash2 className="w-3 h-3" /> Hapus
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          
                          {/* Nested details drawer view (collapsible agar daftar faktur tetap ringkas) */}
                          {isExpanded && (
                            <tr className="bg-slate-50/60">
                              <td colSpan={9} className="p-4 border-b border-slate-100">
                                <div className="px-3 py-1">
                                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-2">Item Rincian Penerimaan, Diskon Faktur &amp; Margin Harga Jual:</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                    {(Array.isArray(rcp.items) ? rcp.items : []).map((line, lIdx) => {
                                      const medNode = medicines.find(m => m.id === line.medicineId);
                                      const cost = line.price ?? getDrugDefaultPrice(line.medicineId);
                                      const discPct = line.discountPct ?? 0;
                                      const pct = line.marginPct ?? 25;
                                      const sell = line.sellPrice ?? computeSellPriceFromMargin(cost, pct);
                                      const profileLabel = MARGIN_PROFILE_PRESETS.find(p => p.id === line.marginProfile)?.shortLabel;
                                      return (
                                        <div key={lIdx} className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs space-y-1">
                                          <div className="flex items-start justify-between gap-1">
                                            <p className="font-bold text-slate-800 text-xs">{medNode ? medNode.name : 'Unknown'}</p>
                                            {profileLabel && (
                                              <span className="shrink-0 bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded text-[9px] font-bold">
                                                {profileLabel}
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex justify-between items-center text-[11px] text-slate-500">
                                            <span>Qty: <span className="font-bold text-slate-700">{line.quantity} pcs</span></span>
                                            <span>Batch: <span className="font-mono text-slate-600">{line.batchNo}</span></span>
                                          </div>
                                          <div className="flex justify-between items-center text-[11px] text-slate-500">
                                            <span>HNA Masuk: <span className="font-bold text-slate-700">Rp {cost.toLocaleString('id-ID')}</span></span>
                                            <span>Margin: <span className="font-bold text-emerald-700">{pct}%</span></span>
                                          </div>
                                          <div className="flex justify-between items-center text-[11px] text-slate-500">
                                            <span>Diskon Item: <span className="font-bold text-amber-700">{discPct > 0 ? `${discPct}%` : '0%'}</span></span>
                                            <span>HNA Netto: <span className="font-bold text-slate-700">Rp {computeItemNetCost(cost, discPct, line.discountAmount).toLocaleString('id-ID')}</span></span>
                                          </div>
                                          <div className="flex justify-between items-center text-[11px] bg-emerald-50/70 px-2 py-1 rounded border border-emerald-100">
                                            <span className="text-emerald-800 font-semibold">Harga Jual:</span>
                                            <span className="font-black text-emerald-800 font-mono">Rp {sell.toLocaleString('id-ID')}</span>
                                          </div>
                                          <div className="flex justify-between items-center text-[10px] text-slate-400">
                                            <span>Exp: <span className="text-rose-600">{formatDateDdMmYyyy(line.expDate)}</span></span>
                                            <span>PBF: <span className="text-slate-600 font-semibold truncate max-w-[120px]">{displayPbf}</span></span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                  <div className="mt-3 flex flex-wrap gap-4 text-[10px] text-slate-500 border-t border-slate-100 pt-2">
                                    <span>Petugas Penerima: <b className="text-slate-700">{rcp.gudangOfficer}</b></span>
                                    <span>Nama PBF: <b className="text-slate-700">{displayPbf}</b></span>
                                    <span>Total Diskon Faktur: <b className="text-amber-700 font-mono">Rp {displayDiscountTotal.toLocaleString('id-ID')}</b></span>
                                    <span>Jatuh Tempo: <b className="text-slate-700 font-mono">{formatDateDdMmYyyy(displayDueDate)}</b></span>
                                    <span>Status Pembayaran: <b className={displayPayStatus === 'Lunas' ? 'text-emerald-700' : 'text-rose-700'}>{displayPayStatus}</b></span>
                                    {rcp.verifiedByAPJ && <span>Diverifikasi Oleh: <b className="text-slate-700">{rcp.apjName}</b></span>}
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
              </>
            )}
          </div>
        </>
      )}

      {/* PROFESSIONAL EDIT RECEIPT MODAL */}
      {editingReceipt && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto overscroll-contain" id="edit-receipt-modal-backdrop">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-4xl w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col animate-in fade-in zoom-in duration-200" id="edit-receipt-modal-content">
            
            {/* Modal Header */}
            <div className="p-4 md:p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 sticky top-0 z-10">
              <div>
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Edit className="w-4 h-4 text-teal-600" /> Edit Faktur Penerimaan PBF, Diskon, Jatuh Tempo & Status Pembayaran
                </h3>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">ID Dokumen: {editingReceipt.id}</p>
              </div>
              <button 
                type="button"
                onClick={() => setEditingReceipt(null)}
                className="p-1.5 hover:bg-slate-200 text-slate-400 hover:text-slate-600 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSaveEdit} noValidate className="p-4 md:p-6 space-y-6 flex-1">
              {/* Grid 1: Document Metadata & Invoice Payment Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Nama PBF (Per Faktur)</label>
                  <input
                    type="text"
                    list="pbf-master-list-options"
                    value={editPbfName}
                    onChange={(e) => setEditPbfName(e.target.value)}
                    placeholder="Nama PBF..."
                    className="w-full text-xs p-2 rounded-lg border border-emerald-300 focus:ring-1 focus:ring-emerald-500 font-semibold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">No. Faktur / Dokumen</label>
                  <input
                    type="text"
                    value={editDocumentNo}
                    onChange={(e) => setEditDocumentNo(e.target.value)}
                    placeholder="Contoh: FKT-PBF/112/2026"
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-emerald-500 font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Tanggal Faktur / Terima (Tgl/Bln/Thn)</label>
                  <DateInputDdMmYyyy
                    value={editDate}
                    onChange={(val) => setEditDate(val)}
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 bg-white min-h-[44px]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Petugas Penerima</label>
                  <input
                    type="text"
                    value={editGudangOfficer}
                    onChange={(e) => setEditGudangOfficer(e.target.value)}
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-emerald-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-emerald-800 uppercase mb-1">Jumlah Harga Faktur (Rp)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={editInvoiceTotalAmount === 0 ? '' : editInvoiceTotalAmount}
                    onChange={(e) => setEditInvoiceTotalAmount(Math.max(0, Math.round(parseFlexibleNumber(e.target.value))))}
                    className="w-full text-xs p-2 rounded-lg border border-emerald-300 font-mono font-bold text-emerald-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-emerald-800 uppercase mb-1">Tanggal Jatuh Tempo (Tgl/Bln/Thn)</label>
                  <DateInputDdMmYyyy
                    value={editDueDate}
                    onChange={(val) => setEditDueDate(val)}
                    className="w-full text-xs p-2 rounded-lg border border-emerald-300 font-semibold bg-white min-h-[44px]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-emerald-800 uppercase mb-1">Status Pembayaran Faktur</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Belum Lunas', 'Cicilan', 'Lunas'] as InvoicePaymentStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setEditPaymentStatus(st)}
                        className={`py-2 px-3 rounded-lg text-xs font-bold border transition ${
                          editPaymentStatus === st
                            ? st === 'Lunas'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : st === 'Cicilan'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Sub-section: Items Table in editItems callback */}
              <div className="border border-slate-150 rounded-xl overflow-hidden bg-slate-50 p-3 md:p-4 space-y-4">
                <div className="flex justify-between items-center">
                  <h4 className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Item Diterima ({editItems.length})</h4>
                  <span className="text-[10px] text-slate-400 font-medium italic">Tambahkan obat baru atau ubah diskon/margin/harga jual di bawah</span>
                </div>

                {/* Edit Items List */}
                {editItems.length === 0 ? (
                  <div className="p-4 bg-white/60 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-400">
                    Belum ada obat dalam rincian ini. Silakan pilih dan masukkan obat.
                  </div>
                ) : (
                  <div className="overflow-x-auto bg-white rounded-lg border border-slate-200 shadow-2xs max-h-56 scrollbar-thin">
                    <table className="w-full text-left text-xs" id="table-edit-items-receipt">
                      <thead className="bg-slate-100 text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="p-2 pl-3">Obat</th>
                          <th className="p-2">Batch & ED</th>
                          <th className="p-2 text-right">Jumlah</th>
                          <th className="p-2 text-right">HNA Satuan</th>
                          <th className="p-2 text-right">Diskon (%)</th>
                          <th className="p-2 text-right">Margin (%)</th>
                          <th className="p-2 text-right">Harga Jual</th>
                          <th className="p-2 text-center w-12">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {editItems.map((it, idx) => {
                          const originalMed = medicines.find(m => m.id === it.medicineId);
                          const cost = it.price !== undefined ? it.price : getDrugDefaultPrice(it.medicineId);
                          const discPct = it.discountPct ?? 0;
                          const pct = it.marginPct ?? 25;
                          const sell = it.sellPrice !== undefined ? it.sellPrice : computeSellPriceFromMargin(cost, pct);
                          return (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-2 pl-3 font-medium text-slate-800">{originalMed ? originalMed.name : 'Unknown'}</td>
                              <td className="p-2">
                                <div className="font-mono text-slate-600">{it.batchNo}</div>
                                <div className="text-[10px] text-rose-600">{formatDateDdMmYyyy(it.expDate)}</div>
                              </td>
                              <td className="p-2 text-right font-bold text-slate-700">{it.quantity} pcs</td>
                              <td className="p-2 text-right font-mono text-slate-700">Rp {cost.toLocaleString('id-ID')}</td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  max="100"
                                  value={discPct === 0 ? '' : discPct}
                                  placeholder="0"
                                  onChange={(e) => {
                                    const nextDisc = Math.max(0, Math.min(100, parseFlexibleNumber(e.target.value)));
                                    const nextEdit = editItems.map((x, i) =>
                                      i === idx
                                        ? {
                                            ...x,
                                            discountPct: nextDisc,
                                            discountAmount: Math.round(Number(x.quantity || 0) * cost * (nextDisc / 100))
                                          }
                                        : x
                                    );
                                    setEditItems(nextEdit);
                                    setEditInvoiceTotalAmount(computeItemsTotalCost(nextEdit));
                                  }}
                                  className="w-16 border border-amber-300 rounded px-1.5 py-0.5 text-right font-mono font-bold text-amber-800"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={pct}
                                  onChange={(e) => {
                                    const nextPct = Math.max(0, parseFlexibleNumber(e.target.value));
                                    setEditItems(prev => prev.map((x, i) => i === idx ? {
                                      ...x,
                                      marginPct: nextPct,
                                      sellPrice: computeSellPriceFromMargin(cost, nextPct)
                                    } : x));
                                  }}
                                  className="w-16 border border-emerald-200 rounded px-1.5 py-0.5 text-right font-mono font-bold text-emerald-700"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={sell === 0 ? '' : sell}
                                  placeholder="Harga Jual"
                                  onChange={(e) => {
                                    const nextSell = Math.max(0, Math.round(parseFlexibleNumber(e.target.value)));
                                    setEditItems(prev => prev.map((x, i) => i === idx ? {
                                      ...x,
                                      marginProfile: 'custom',
                                      sellPrice: nextSell,
                                      marginPct: cost > 0 && nextSell > 0 ? computeMarginFromSellPrice(cost, nextSell) : 0
                                    } : x));
                                  }}
                                  className="w-24 border border-emerald-400 bg-emerald-50/40 rounded px-1.5 py-0.5 text-right font-mono font-bold text-emerald-800"
                                />
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveEditItem(idx)}
                                  className="text-red-500 hover:text-red-700 p-1 hover:bg-red-55 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Form to insert item inside edit list */}
                <div className="bg-slate-100/90 p-3 rounded-lg border border-slate-200/60 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  
                  <div className="md:col-span-5 relative">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Obat (Ketik & Pilih Langsung)</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={editMSearchTerm}
                        onFocus={() => setIsEditMedDropdownOpen(true)}
                        onBlur={() => {
                          setTimeout(() => setIsEditMedDropdownOpen(false), 180);
                        }}
                        onChange={(e) => {
                          setEditMSearchTerm(e.target.value);
                          setEditSelectedMedId('');
                          setIsEditMedDropdownOpen(true);
                        }}
                        placeholder="Ketik nama obat..."
                        className={`w-full text-xs p-1.5 pr-7 bg-white rounded-md border ${
                          editSelectedMedId ? 'border-emerald-500 font-bold text-emerald-950' : 'border-slate-200'
                        }`}
                      />
                      {(editMSearchTerm || editSelectedMedId) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditMSearchTerm('');
                            setEditSelectedMedId('');
                            setEditPrice(0);
                            setEditDiscountPct(0);
                            setEditSellPrice(0);
                            setIsEditMedDropdownOpen(true);
                          }}
                          className="absolute right-1.5 top-1.5 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isEditMedDropdownOpen && (
                        <div className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-xl border border-emerald-200 bg-white shadow-lg divide-y divide-slate-100">
                          {filteredEditMedicines.length === 0 ? (
                            <div className="p-2.5 text-xs text-slate-400 italic">Tidak ada obat cocok</div>
                          ) : (
                            filteredEditMedicines.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setEditSelectedMedId(m.id);
                                  setEditMSearchTerm(`${m.name} (${m.unit})`);
                                  setIsEditMedDropdownOpen(false);
                                  const sug = getSuggestedMarginProfile(m, 0);
                                  setEditPrice(0);
                                  setEditDiscountPct(0);
                                  setEditMarginProfile(sug.profile);
                                  setEditMarginPct(sug.pct);
                                  setEditSellPrice(0);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-50 flex items-center justify-between gap-2"
                              >
                                <span className="font-semibold text-slate-800 truncate">{m.name}</span>
                                <span className="text-[10px] font-bold text-slate-500 uppercase">{m.unit}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Batch</label>
                    <input
                      type="text"
                      value={editBatchNo}
                      onChange={(e) => setEditBatchNo(e.target.value.toUpperCase())}
                      placeholder="No Batch"
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200 font-mono"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kadaluarsa (Tgl/Bln/Thn)</label>
                    <DateInputDdMmYyyy
                      value={editExpDate}
                      onChange={(val) => setEditExpDate(val)}
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200 min-h-[40px]"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jumlah</label>
                    <input
                      type="number"
                      value={editQty === 0 ? '' : editQty}
                      onChange={(e) => setEditQty(Number(e.target.value))}
                      placeholder="Qty"
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200"
                    />
                  </div>

                  <div className="md:col-span-1 text-center">
                    <button
                      type="button"
                      onClick={handleAddEditItem}
                      className="w-full text-xs p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-md flex items-center justify-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah
                    </button>
                  </div>

                  {/* Pricing & per-item margin fields */}
                  <div className="md:col-span-12 mt-2 bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200 flex flex-wrap items-center gap-3">
                    <span className="text-[10px] font-bold text-emerald-900 uppercase shrink-0">HNA, Diskon & Margin Item:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-600">HNA Rp</span>
                      <input
                        type="number"
                        step="any"
                        value={editPrice === 0 ? '' : editPrice}
                        onChange={(e) => {
                          const c = Math.max(0, Math.round(parseFlexibleNumber(e.target.value)));
                          setEditPrice(c);
                          if (c <= 0) {
                            setEditSellPrice(0);
                          } else if (editSellPrice > 0) {
                            setEditMarginPct(computeMarginFromSellPrice(c, editSellPrice));
                          } else {
                            setEditSellPrice(computeSellPriceFromMargin(c, editMarginPct));
                          }
                        }}
                        placeholder="Wajib isi HNA"
                        className="text-xs p-1 w-28 bg-white rounded-md border border-slate-200 font-bold text-slate-800 font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-amber-800">Diskon</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        max="100"
                        value={editDiscountPct === 0 ? '' : editDiscountPct}
                        onChange={(e) => setEditDiscountPct(Math.max(0, Math.min(100, parseFlexibleNumber(e.target.value))))}
                        placeholder="0"
                        className="text-xs p-1 w-14 bg-white rounded-md border border-amber-300 font-bold text-amber-800 font-mono text-right"
                      />
                      <span className="text-xs font-bold text-amber-700">%</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-emerald-800">Harga Jual Rp</span>
                      <input
                        type="number"
                        step="any"
                        value={editSellPrice === 0 ? '' : editSellPrice}
                        onChange={(e) => {
                          const s = Math.max(0, Math.round(parseFlexibleNumber(e.target.value)));
                          setEditSellPrice(s);
                          if (editPrice > 0 && s > 0) setEditMarginPct(computeMarginFromSellPrice(editPrice, s));
                        }}
                        placeholder="Harga Jual"
                        className="text-xs p-1 w-28 bg-white rounded-md border-2 border-emerald-500 font-black text-emerald-900 font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-600">Margin</span>
                      <input
                        type="number"
                        step="any"
                        value={editMarginPct}
                        onChange={(e) => {
                          const p = Math.max(0, parseFlexibleNumber(e.target.value));
                          setEditMarginPct(p);
                          if (editPrice > 0) {
                            setEditSellPrice(computeSellPriceFromMargin(editPrice, p));
                          }
                        }}
                        className="text-xs p-1 w-16 bg-white rounded-md border border-emerald-300 font-bold text-emerald-700 font-mono text-right"
                      />
                      <span className="text-xs font-bold text-emerald-700">%</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Form Footer Buttons */}
              <div className="mt-8 border-t border-slate-100 pt-4 flex justify-end gap-3.5">
                <button
                  type="button"
                  onClick={() => setEditingReceipt(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2 shadow-sm transition-all"
                >
                  <Check className="w-4 h-4" /> Simpan Perubahan
                </button>
              </div>

            </form>
          </div>
        </div>
      )}
    </div>
  );
}

