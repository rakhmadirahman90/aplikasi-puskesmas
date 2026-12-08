/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Medicine, Receipt, ReceiptItem, FacilityMode, MarginProfileType, getDrugDefaultPrice } from '../types';
import { Plus, Check, Trash2, ShieldCheck, ClipboardCheck, ArrowDownLeft, AlertCircle, Sparkles, Edit, X, Database, Tag, Percent } from 'lucide-react';

interface PenerimaanGudangViewProps {
  medicines: Medicine[];
  receipts: Receipt[];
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
  // Pembulatan terdekat kelipatan Rp 100 (contoh: HNA 13.400 + margin 27% = 17.018 -> dibulatkan ke Rp 17.000)
  return Math.round(raw / 100) * 100;
}

function computeMarginFromSellPrice(cost: number, sellPrice: number): number {
  if (cost <= 0 || sellPrice <= 0) return 0;
  return Number((((sellPrice - cost) / cost) * 100).toFixed(1));
}

function getSuggestedMarginProfile(med?: Medicine, costPrice?: number): { profile: MarginProfileType; pct: number } {
  if (!med) return { profile: 'fast_moving', pct: 20 };
  if (med.itemKind === 'bmhp') return { profile: 'alkes_bmhp', pct: 25 };
  const cost = costPrice || getDrugDefaultPrice(med.id);
  if (med.type === 'generik' && cost <= 2500) {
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

  // Helpers for notifications
  const showNotice = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    if (onNotify) {
      onNotify(type, message);
    } else {
      onNotify?.('warning', message);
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
  const [sourceType, setSourceType] = useState<'Instalasi Farmasi Kota' | 'PBF'>(
    isCommercialMode ? 'PBF' : 'Instalasi Farmasi Kota'
  );
  const [documentType, setDocumentType] = useState<'BAP' | 'Faktur' | 'Surat Jalan'>(
    isCommercialMode ? 'Faktur' : 'BAP'
  );
  const [documentNo, setDocumentNo] = useState('');
  const [gudangOfficer, setGudangOfficer] = useState(userName || 'Petugas Farmasi');
  const [items, setItems] = useState<ReceiptItem[]>([]);

  // Item row form state
  const [selectedMedId, setSelectedMedId] = useState('');
  const [mSearchTerm, setMSearchTerm] = useState('');
  const [qty, setQty] = useState<number>(0);
  const [batchNo, setBatchNo] = useState('');
  const [expDate, setExpDate] = useState('');
  const [fundSource, setFundSource] = useState<'DAK' | 'DAU' | 'Program' | 'JKN' | 'PBF'>(
    isCommercialMode ? 'PBF' : 'DAK'
  );
  const [priceInput, setPriceInput] = useState<number>(0);
  const [marginProfileInput, setMarginProfileInput] = useState<MarginProfileType>('fast_moving');
  const [marginPctInput, setMarginPctInput] = useState<number>(25);
  const [sellPriceInput, setSellPriceInput] = useState<number>(0);
  const [pricingDriver, setPricingDriver] = useState<'sell_price' | 'margin_pct'>('sell_price');

  // EDIT STATE FOR MODAL
  const [editingReceipt, setEditingReceipt] = useState<Receipt | null>(null);
  
  // EDIT FORM STATE
  const [editSourceType, setEditSourceType] = useState<'Instalasi Farmasi Kota' | 'PBF'>('Instalasi Farmasi Kota');
  const [editDocumentType, setEditDocumentType] = useState<'BAP' | 'Faktur' | 'Surat Jalan'>('BAP');
  const [editDocumentNo, setEditDocumentNo] = useState('');
  const [editGudangOfficer, setEditGudangOfficer] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editItems, setEditItems] = useState<ReceiptItem[]>([]);

  // Selected item addition inside Edit Modal
  const [editSelectedMedId, setEditSelectedMedId] = useState('');
  const [editMSearchTerm, setEditMSearchTerm] = useState('');
  const [editQty, setEditQty] = useState<number>(0);
  const [editBatchNo, setEditBatchNo] = useState('');
  const [editExpDate, setEditExpDate] = useState('');
  const [editFundSource, setEditFundSource] = useState<'DAK' | 'DAU' | 'Program' | 'JKN' | 'PBF'>('DAK');
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editMarginProfile, setEditMarginProfile] = useState<MarginProfileType>('fast_moving');
  const [editMarginPct, setEditMarginPct] = useState<number>(25);
  const [editSellPrice, setEditSellPrice] = useState<number>(0);

  const initiateEdit = (rcp: Receipt) => {
    setEditingReceipt(rcp);
    setEditSourceType(rcp.sourceType);
    setEditDocumentType(rcp.documentType);
    setEditDocumentNo(rcp.documentNo);
    setEditGudangOfficer(rcp.gudangOfficer);
    setEditDate(rcp.date);
    setEditItems([...rcp.items]);
  };

  const handleAddEditItem = () => {
    if (!editSelectedMedId || editQty <= 0 || !editBatchNo || !editExpDate) {
      showNotice('warning', 'Peringatan: Mohon pilih obat, isi jumlah masuk, nomor batch, dan kedaluwarsa dengan lengkap!');
      return;
    }

    if (isBelowSixMonthsShelfLife(editExpDate)) {
      showNotice('error', 'Penerimaan ditolak: masa kedaluwarsa item kurang dari 6 bulan dari tanggal penerimaan. Persediaan tidak dapat dimasukkan.');
      return;
    }

    const priceToSet = editPrice > 0 ? editPrice : getDrugDefaultPrice(editSelectedMedId);
    const sellToSet = editSellPrice > 0 ? Math.round(editSellPrice) : computeSellPriceFromMargin(priceToSet, Number.isFinite(editMarginPct) ? editMarginPct : 25);
    const marginToSet = priceToSet > 0 && sellToSet > 0
      ? computeMarginFromSellPrice(priceToSet, sellToSet)
      : (Number.isFinite(editMarginPct) ? editMarginPct : 25);

    const newItem: ReceiptItem = {
      medicineId: editSelectedMedId,
      quantity: editQty,
      batchNo: editBatchNo,
      expDate: editExpDate,
      source: editFundSource,
      condition: 'Baik',
      price: priceToSet,
      marginProfile: editMarginProfile,
      marginPct: marginToSet,
      sellPrice: sellToSet
    };

    setEditItems([...editItems, newItem]);
    
    // Clear item fields
    setEditSelectedMedId('');
    setEditMSearchTerm('');
    setEditQty(0);
    setEditBatchNo('');
    setEditExpDate('');
    setEditPrice(0);
    setEditSellPrice(0);
  };

  const handleRemoveEditItem = (idx: number) => {
    setEditItems(editItems.filter((_, i) => i !== idx));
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
      gudangOfficer: editGudangOfficer,
      date: editDate,
      items: editItems
    };

    syncReceiptPricesToPriceBook(editItems);
    onUpdateReceipt(editingReceipt.id, updatedRcp);
    setEditingReceipt(null);
  };

  const filteredMedicines = medicines.filter(m => 
    String(m?.name || '').toLowerCase().includes(mSearchTerm.toLowerCase()) || 
    String(m?.type || '').toLowerCase().includes(mSearchTerm.toLowerCase()) || 
    String(m?.group || '').toLowerCase().includes(mSearchTerm.toLowerCase())
  );

  const handleSelectMedicineForInput = (mId: string) => {
    setSelectedMedId(mId);
    if (!mId) {
      setPriceInput(0);
      setSellPriceInput(0);
      return;
    }
    const medObj = medicines.find(x => x.id === mId);
    const defaultCost = getDrugDefaultPrice(mId);
    setPriceInput(defaultCost);
    const suggested = getSuggestedMarginProfile(medObj, defaultCost);
    setMarginProfileInput(suggested.profile);
    setMarginPctInput(suggested.pct);
    setSellPriceInput(computeSellPriceFromMargin(defaultCost, suggested.pct));
  };

  const handleCostChange = (newCost: number) => {
    setPriceInput(newCost);
    if (pricingDriver === 'sell_price' && sellPriceInput > 0 && newCost > 0) {
      // Jika pengguna menetapkan Harga Jual sendiri, maka Margin otomatis mengikuti saat HNA berubah
      setMarginPctInput(computeMarginFromSellPrice(newCost, sellPriceInput));
    } else {
      setSellPriceInput(computeSellPriceFromMargin(newCost, marginPctInput));
    }
  };

  const handleProfileChange = (profile: MarginProfileType) => {
    setMarginProfileInput(profile);
    const preset = MARGIN_PROFILE_PRESETS.find(p => p.id === profile);
    if (preset && profile !== 'custom') {
      setPricingDriver('margin_pct');
      setMarginPctInput(preset.defaultPct);
      const baseCost = priceInput || (selectedMedId ? getDrugDefaultPrice(selectedMedId) : 0);
      setSellPriceInput(computeSellPriceFromMargin(baseCost, preset.defaultPct));
    } else if (profile === 'custom') {
      setPricingDriver('sell_price');
    }
  };

  const handleMarginPctChange = (pct: number) => {
    setPricingDriver('margin_pct');
    setMarginPctInput(pct);
    const baseCost = priceInput || (selectedMedId ? getDrugDefaultPrice(selectedMedId) : 0);
    setSellPriceInput(computeSellPriceFromMargin(baseCost, pct));
  };

  const handleSellPriceChange = (sell: number) => {
    setPricingDriver('sell_price');
    setSellPriceInput(sell);
    setMarginProfileInput('custom');
    const baseCost = priceInput || (selectedMedId ? getDrugDefaultPrice(selectedMedId) : 0);
    if (baseCost > 0 && sell > 0) {
      setMarginPctInput(computeMarginFromSellPrice(baseCost, sell));
    }
  };

  const handleRoundSellPriceInput = (step: 100 | 500 | 1000) => {
    const baseCost = priceInput || (selectedMedId ? getDrugDefaultPrice(selectedMedId) : 0);
    const currentSell = sellPriceInput > 0 ? sellPriceInput : computeSellPriceFromMargin(baseCost, marginPctInput);
    if (currentSell <= 0) return;
    const rounded = roundPriceToNearest(currentSell, step);
    handleSellPriceChange(rounded);
  };

  const handleAddItemRow = () => {
    if (!selectedMedId || qty <= 0 || !batchNo || !expDate) {
      showNotice('error', 'Gagal menambahkan obat: Mohon lengkapi jenis obat, jumlah, nomor batch, dan tanggal kadaluarsa!');
      return;
    }

    if (isBelowSixMonthsShelfLife(expDate)) {
      showNotice('error', 'Penerimaan ditolak: masa kedaluwarsa item kurang dari 6 bulan dari tanggal penerimaan. Persediaan tidak dapat dimasukkan.');
      return;
    }

    const finalCost = priceInput || getDrugDefaultPrice(selectedMedId);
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
      source: fundSource,
      condition: 'Baik',
      price: finalCost,
      marginProfile: marginProfileInput,
      marginPct: finalMarginPct,
      sellPrice: finalSellPrice
    };

    setItems([...items, newItem]);
    // Reset item form
    setSelectedMedId('');
    setMSearchTerm('');
    setQty(0);
    setBatchNo('');
    setExpDate('');
    setPriceInput(0);
    setSellPriceInput(0);
  };

  const handleRemoveItemRow = (index: number) => {
    setItems(items.filter((_, idx) => idx !== index));
  };

  const updateStagedItemPricing = (idx: number, field: 'price' | 'marginPct' | 'sellPrice' | 'marginProfile', value: any) => {
    setItems(prev => prev.map((it, i) => {
      if (i !== idx) return it;
      const currentCost = Number(it.price ?? getDrugDefaultPrice(it.medicineId));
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
          sellPrice: computeSellPriceFromMargin(currentCost, pct)
        };
      }
      if (field === 'price') {
        const nextCost = Math.max(0, Math.round(parseFlexibleNumber(value)));
        const existingSell = Number(it.sellPrice || 0);
        // Jika kategori Kustom dan harga jual sudah ditetapkan pengguna, pertahankan harga jual & sesuaikan margin
        if ((it.marginProfile === 'custom' || pricingDriver === 'sell_price') && existingSell > 0 && nextCost > 0) {
          return {
            ...it,
            price: nextCost,
            marginPct: computeMarginFromSellPrice(nextCost, existingSell)
          };
        }
        const pct = it.marginPct ?? 25;
        return {
          ...it,
          price: nextCost,
          sellPrice: computeSellPriceFromMargin(nextCost, pct)
        };
      }
      if (field === 'marginPct') {
        const nextPct = Math.max(0, parseFlexibleNumber(value));
        return {
          ...it,
          marginPct: nextPct,
          sellPrice: computeSellPriceFromMargin(currentCost, nextPct)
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
      showNotice('error', 'Gagal mengajukan penerimaan: Mohon isi nomor dokumen!');
      return;
    }
    if (items.length === 0) {
      showNotice('warning', 'Gagal mengajukan penerimaan: Mohon tambahkan minimal 1 item obat!');
      return;
    }

    if (items.some(item => isBelowSixMonthsShelfLife(item.expDate))) {
      showNotice('error', 'Penerimaan ditolak: terdapat persediaan dengan masa kedaluwarsa kurang dari 6 bulan. Periksa kembali seluruh item.');
      return;
    }

    const newReceipt: Receipt = {
      id: `RCP-${Date.now().toString().slice(-5)}`,
      date: systemDate,
      sourceType: sourceType,
      documentType: documentType,
      documentNo: documentNo,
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
    setItems([]);
    showNotice(
      'success',
      'Penerimaan & penetapan harga jual per item berhasil disimpan! Harga jual otomatis disinkronkan ke Kasir & POS Apotek.'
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
            {isCommercialMode ? 'Alur Apotek Komersil:' : 'Alur Ekosistem SIFP:'}
          </span>
          <span className="min-w-0 flex-1 text-emerald-600 font-medium leading-relaxed break-words">
            Dashboard &rarr; <span className="font-bold underline decoration-emerald-300">Penerimaan & Penetapan Margin Harga Jual</span> &rarr;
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

      {/* Header and Toggle Button */}
      <div className="flex flex-wrap justify-between items-center gap-4" id="receipts-header-bar">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-800 font-display">
            {isCommercialMode ? 'Penerimaan Faktur PBF & Penetapan Margin Jual' : 'Penerimaan Sediaan Farmasi & Margin Harga'}
          </h2>
          <p className="text-xs text-slate-500">
            {isCommercialMode
              ? 'Catat obat masuk dari PBF dan atur margin harga jual per item (Fast Moving, Slow Moving, Generik Murah, atau Obat Bermerk)'
              : 'Pencatatan obat masuk Gudang Farmasi dari IFK/PBF beserta pengaturan margin harga jual per item'}
          </p>
        </div>
        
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
              <Sparkles className="w-4 h-4 text-emerald-500" /> Form Penerimaan Obat & Pengaturan Margin Harga Jual Per Item
            </h3>
            <button
              onClick={() => setShowForm(false)}
              className="text-xs font-semibold text-slate-400 hover:text-slate-600 px-2 py-1"
            >
              Batal
            </button>
          </div>

          <form onSubmit={handleSubmitReceipt} noValidate className="p-5 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Sumber Pengiriman</label>
                <select
                  value={sourceType}
                  onChange={(e) => {
                    const val = e.target.value as 'Instalasi Farmasi Kota' | 'PBF';
                    setSourceType(val);
                    setDocumentType(val === 'Instalasi Farmasi Kota' ? 'BAP' : 'Faktur');
                    if (val === 'PBF') setFundSource('PBF');
                  }}
                  className="w-full border border-slate-200 bg-slate-50 outline-none focus:ring-2 focus:ring-emerald-500 rounded px-2 py-1.5 text-xs text-slate-700"
                  id="source-type-select"
                >
                  <option value="PBF">PBF (Pedagang Besar Farmasi)</option>
                  <option value="Instalasi Farmasi Kota">Instalasi Farmasi Kota (IFK Parepare)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Dokumen</label>
                <select
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as 'BAP' | 'Faktur' | 'Surat Jalan')}
                  className="w-full border border-slate-200 bg-slate-50 outline-none focus:ring-2 focus:ring-emerald-500 rounded px-2 py-1.5 text-xs text-slate-700"
                  id="document-type-select"
                >
                  {sourceType === 'Instalasi Farmasi Kota' ? (
                    <>
                      <option value="BAP">Berita Acara Penyerahan (BAP)</option>
                      <option value="Surat Jalan">Surat Jalan</option>
                    </>
                  ) : (
                    <>
                      <option value="Faktur">Faktur Dagang PBF</option>
                      <option value="Surat Jalan">Surat Jalan / Delivery Order</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nomor Faktur / BAP (Fisik)</label>
                <input
                  type="text"
                  placeholder={isCommercialMode ? 'Contoh: FKT-PBF/2026/0891' : 'Contoh: BAP/IFK/0626-081'}
                  value={documentNo}
                  onChange={(e) => setDocumentNo(e.target.value)}
                  className="w-full border border-slate-200 rounded px-3 py-1.5 text-xs outline-none focus:ring-1 focus:ring-emerald-500 bg-white text-slate-700"
                  id="document-no-input"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Petugas Penerima</label>
                <input
                  type="text"
                  value={gudangOfficer}
                  onChange={(e) => setGudangOfficer(e.target.value)}
                  className="w-full border border-slate-200 rounded px-3 py-1.5 text-xs outline-none focus:ring-1 focus:ring-emerald-500 bg-white text-slate-700"
                  id="gudang-officer-input"
                  required
                />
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
                <div className="sm:col-span-2 lg:col-span-2 text-left">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Cari & Pilih Obat / BMHP</label>
                  <div className="space-y-1">
                    <input
                      type="text"
                      placeholder="Ketik nama obat..."
                      value={mSearchTerm}
                      onChange={(e) => setMSearchTerm(e.target.value)}
                      className="w-full border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-emerald-500 rounded px-2.5 py-1 text-xs text-slate-700 placeholder-slate-400"
                      id="medicine-search-input"
                    />
                    <select
                      value={selectedMedId}
                      onChange={(e) => handleSelectMedicineForInput(e.target.value)}
                      className="w-full border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-emerald-500 rounded px-2.5 py-1.5 text-xs text-slate-700 font-medium"
                      id="medicine-item-select"
                    >
                      <option value="">-- {filteredMedicines.length === 0 ? "Tidak ada sediaan cocok" : `Pilih Sediaan (${filteredMedicines.length} ditemukan)`} --</option>
                      {filteredMedicines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.unit}) • {m.type === 'paten' ? 'Bermerk/Paten' : 'Generik'}
                        </option>
                      ))}
                    </select>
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
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Masa Kadaluarsa (ED)</label>
                  <input
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full border border-slate-200 rounded px-2.5 py-1.5 text-xs bg-white text-slate-700"
                    id="medicine-exp-input"
                  />
                </div>
              </div>

              {/* Per-Item Pricing & Margin Configuration Box */}
              <div className="bg-white p-3.5 rounded-xl border border-emerald-200/80 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                      <Percent className="w-3.5 h-3.5 text-emerald-600" />
                      Penetapan Harga Jual & Margin Per Item:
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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1 uppercase">
                      1. Harga Modal / HNA Satuan (Rp)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={priceInput === 0 ? '' : priceInput}
                      onChange={(e) => handleCostChange(Math.max(0, Math.round(parseFlexibleNumber(e.target.value))))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-slate-50 focus:bg-white text-slate-800 font-mono font-bold tabular-nums"
                      placeholder="Contoh: 13400"
                      id="medicine-price-input"
                    />
                    <span className="block text-[10px] text-slate-400 mt-1">
                      Harga beli satuan dari faktur PBF
                    </span>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-emerald-800 mb-1 uppercase">
                      2. Harga Jual Satuan (Rp) — Bisa Diketik Bebas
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
                      3. Margin Keuntungan (%) — Otomatis Mengikuti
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
                        +Rp {Math.max(0, (sellPriceInput || computeSellPriceFromMargin(priceInput, marginPctInput)) - priceInput).toLocaleString('id-ID')}
                      </b>
                    </span>
                    {qty > 0 && (
                      <span>
                        Total Nilai Masuk ({qty} item):{' '}
                        <b className="text-slate-800 font-mono">
                          Rp {(priceInput * qty).toLocaleString('id-ID')}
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

              <div className="flex flex-wrap justify-between items-center pt-1 gap-2">
                <div>
                  <label className="inline-block text-xs font-semibold text-slate-600 mr-2">Sumber Dana / Pembelian:</label>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" id="funds-radio-group">
                    {(isCommercialMode ? (['PBF', 'JKN', 'DAK', 'DAU'] as const) : (['DAK', 'DAU', 'Program', 'JKN', 'PBF'] as const)).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setFundSource(src)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${fundSource === src ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                      >
                        {src === 'PBF' ? 'Mandiri / PBF' : src}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddItemRow}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs rounded-xl flex items-center gap-1.5 transition shadow-xs"
                  id="add-item-row-btn"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambahkan ke Daftar Penerimaan
                </button>
              </div>

              {/* Added table preview with inline editable margin & sellPrice per row */}
              {items.length > 0 && (
                <div className="border border-slate-200 rounded-xl bg-white overflow-x-auto" id="added-items-preview">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[10px] uppercase font-bold text-slate-500">
                        <th className="p-3">Obat / BMHP</th>
                        <th className="p-3">Qty & Batch</th>
                        <th className="p-3">Kategori Margin</th>
                        <th className="p-3 text-right">HNA / Modal (Rp)</th>
                        <th className="p-3 text-right">Margin (%)</th>
                        <th className="p-3 text-right">Harga Jual (Rp)</th>
                        <th className="p-3 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {items.map((item, idx) => {
                        const med = medicines.find(m => m.id === item.medicineId);
                        const cost = item.price !== undefined ? item.price : getDrugDefaultPrice(item.medicineId);
                        const pct = item.marginPct ?? 25;
                        const sell = item.sellPrice !== undefined ? item.sellPrice : computeSellPriceFromMargin(cost, pct);
                        return (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3">
                              <div className="font-semibold text-slate-800">{med ? med.name : 'Unknown'}</div>
                              <div className="text-[10px] text-slate-500">
                                {med?.type === 'paten' ? 'Obat Bermerk/Paten' : 'Obat Generik'} • Sumber: <b>{item.source}</b>
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="font-bold text-slate-800">{item.quantity} {med?.unit}</div>
                              <div className="text-[10px] font-mono text-slate-500">{item.batchNo} • ED: {item.expDate}</div>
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
                                value={cost === 0 ? '' : cost}
                                onChange={(e) => updateStagedItemPricing(idx, 'price', e.target.value)}
                                className="w-24 border border-slate-200 rounded-lg px-2 py-1 text-right font-mono font-semibold text-slate-700"
                              />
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
        <div className="p-5 border-b border-slate-100">
          <h3 className="font-semibold text-slate-800 font-display text-sm">
            Riwayat Dokumen Penerimaan & Penetapan Harga Jual Obat
          </h3>
        </div>

        {receipts.length === 0 ? (
          <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
            <ArrowDownLeft className="w-12 h-12 text-slate-300" />
            <p className="font-medium">Belum ada riwayat penerimaan obat.</p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-100" id="receipts-mobile-list">
              {receipts.map((rcp) => {
                const totalItems = (Array.isArray(rcp.items) ? rcp.items : []).reduce((sum, i) => sum + i.quantity, 0);
                return (
                  <article key={rcp.id} className="p-3.5 bg-white">
                    <div className="flex items-start justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-[12px] text-slate-800">{rcp.id}</span>
                          <span className="text-[10px] text-slate-400">•</span>
                          <span className="text-[11px] font-medium text-slate-500">{rcp.date}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 break-words">
                          {rcp.documentType} • <span className="font-mono text-slate-700">{rcp.documentNo}</span>
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-bold border ${rcp.verifiedByAPJ ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-amber-50 text-amber-700 border-amber-100'}`}>
                        {rcp.verifiedByAPJ ? 'Terverifikasi' : 'Menunggu'}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                      <div className="min-w-0">
                        <p className="text-[9px] uppercase tracking-wide font-bold text-slate-400">Sumber / PBF</p>
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-700 break-words">{rcp.sourceType}</p>
                      </div>
                      <div className="min-w-0 text-right">
                        <p className="text-[9px] uppercase tracking-wide font-bold text-slate-400">Total</p>
                        <p className="mt-0.5 text-[11px] font-bold text-slate-700">{totalItems} pcs</p>
                      </div>
                    </div>

                    <div className="mt-2.5">
                      <p className="text-[9px] uppercase tracking-wide font-bold text-slate-400 mb-1.5">Item Rincian & Margin Jual</p>
                      <div className="space-y-1.5">
                        {(Array.isArray(rcp.items) ? rcp.items : []).map((line, lIdx) => {
                          const medNode = medicines.find(m => m.id === line.medicineId);
                          const cost = line.price ?? getDrugDefaultPrice(line.medicineId);
                          const pct = line.marginPct ?? 25;
                          const sell = line.sellPrice ?? computeSellPriceFromMargin(cost, pct);
                          return (
                            <div key={lIdx} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                              <p className="font-semibold text-[11px] text-slate-800 break-words">{medNode ? medNode.name : 'Unknown'}</p>
                              <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                                <span>Qty: <b className="text-slate-700">{line.quantity} pcs</b></span>
                                <span className="text-right">Batch: <b className="font-mono text-slate-600">{line.batchNo}</b></span>
                                <span>HNA: <b className="text-slate-700">Rp {cost.toLocaleString('id-ID')}</b></span>
                                <span className="text-right">Jual ({pct}%): <b className="text-emerald-700">Rp {sell.toLocaleString('id-ID')}</b></span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-slate-400">
                      <span>Petugas: <b className="text-slate-600">{rcp.gudangOfficer}</b></span>
                      {rcp.verifiedByAPJ && <span>APJ: <b className="text-slate-600">{rcp.apjName}</b></span>}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {!rcp.verifiedByAPJ && (activeRole === 'apj' || activeRole === 'admin') && (
                        <button onClick={() => {
                          const apjName = userName || 'Ami Rahmawati, S.Farm, Apt';
                          syncReceiptPricesToPriceBook(rcp.items || []);
                          onVerifyReceipt(rcp.id, apjName);
                          showNotice('success', `Dokumen ${rcp.documentNo} Berhasil Diverifikasi oleh Apoteker Penanggung Jawab! Stok & Harga Jual telah terupdate secara otomatis.`);
                        }} className="min-h-8 flex-1 sm:flex-none px-2.5 py-1.5 bg-blue-600 text-white font-bold text-[10px] rounded-lg flex items-center justify-center gap-1">
                          <Check className="w-3 h-3" /> Verifikasi APJ
                        </button>
                      )}
                      {(activeRole === 'admin' || activeRole === 'apj' || (activeRole === 'gudang' && !rcp.verifiedByAPJ)) && onUpdateReceipt && (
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
            <table className="w-full text-left border-collapse min-w-[850px]">
              <thead>
                <tr className="bg-slate-55 border-b border-slate-100 text-slate-500 font-bold text-[10px] uppercase">
                  <th className="p-4">Kode ID</th>
                  <th className="p-4">Tanggal Terima</th>
                  <th className="p-4">Jenis Dokumen</th>
                  <th className="p-4">No. Dokumen</th>
                  <th className="p-4">Sumber / PBF</th>
                  <th className="p-4">Total Item</th>
                  <th className="p-4">Status & Verifikasi</th>
                  <th className="p-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {receipts.map((rcp) => {
                  const totalItems = (Array.isArray(rcp.items) ? rcp.items : []).reduce((sum, i) => sum + i.quantity, 0);

                  return (
                    <React.Fragment key={rcp.id}>
                      <tr className="hover:bg-slate-50/50">
                        <td className="p-4 font-bold text-slate-700 font-mono">{rcp.id}</td>
                        <td className="p-4 font-medium text-slate-600">{rcp.date}</td>
                        <td className="p-4 text-slate-600">{rcp.documentType}</td>
                        <td className="p-4 font-mono font-medium text-slate-800">{rcp.documentNo}</td>
                        <td className="p-4">
                          <span className="font-medium text-slate-800">{rcp.sourceType}</span>
                        </td>
                        <td className="p-4 font-semibold text-slate-700">{totalItems} pcs</td>
                        <td className="p-4">
                          {rcp.verifiedByAPJ ? (
                            <div className="flex items-center gap-1 text-emerald-700 font-bold text-[11px] bg-emerald-50 px-2.5 py-1 rounded-full w-fit border border-emerald-100">
                              <ShieldCheck className="w-3.5 h-3.5" /> Terverifikasi APJ
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-amber-700 font-bold text-[11px] bg-amber-50 px-2.5 py-1 rounded-full w-fit border border-amber-100 animate-pulse">
                              <AlertCircle className="w-3.5 h-3.5" /> Menunggu Verifikasi
                            </div>
                          )}
                        </td>
                        <td className="p-4 text-center">
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            {rcp.verifiedByAPJ ? (
                              <span className="text-[10px] text-slate-400 font-medium block">
                                Terverifikasi oleh:<br />
                                <span className="font-bold text-slate-600">{rcp.apjName || 'APJ'}</span>
                              </span>
                            ) : (activeRole === 'apj' || activeRole === 'admin') ? (
                              <button
                                onClick={() => {
                                  const apjName = userName || 'Ami Rahmawati, S.Farm, Apt';
                                  syncReceiptPricesToPriceBook(rcp.items || []);
                                  onVerifyReceipt(rcp.id, apjName);
                                  showNotice('success', `Dokumen ${rcp.documentNo} Berhasil Diverifikasi oleh Apoteker Penanggung Jawab! Stok & Harga Jual telah terupdate secara otomatis.`);
                                }}
                                className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1 mx-auto shadow-xs"
                                id={`verify-btn-${rcp.id}`}
                              >
                                <Check className="w-3.5 h-3.5" /> Verifikasi APJ
                              </button>
                            ) : (
                              <span className="text-[10px] text-amber-600 font-semibold italic block">
                                Menunggu Verifikasi APJ
                              </span>
                            )}

                            {/* EDIT BUTTON WITH ROLE RESTRICTION */}
                            {(activeRole === 'admin' || activeRole === 'apj' || (activeRole === 'gudang' && !rcp.verifiedByAPJ)) && onUpdateReceipt && (
                              <button
                                onClick={() => initiateEdit(rcp)}
                                className="text-[10px] text-teal-600 hover:text-teal-700 font-bold flex items-center gap-1 px-2 py-1 hover:bg-teal-50 rounded-md transition duration-150"
                                title="Edit / Koreksi Dokumen Penerimaan ini"
                                id={`edit-rcp-${rcp.id}`}
                              >
                                <Edit className="w-3 h-3" /> Edit / Koreksi
                              </button>
                            )}

                            {/* DELETE BUTTON WITH ROLE RESTRICTION */}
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
                      
                      {/* Nested details drawer view */}
                      <tr className="bg-slate-50/40">
                        <td colSpan={8} className="p-4 border-b border-slate-100">
                          <div className="px-4 py-2 border-l-2 border-slate-200">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-2">Item Rincian Penerimaan & Margin Harga Jual:</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              {(Array.isArray(rcp.items) ? rcp.items : []).map((line, lIdx) => {
                                const medNode = medicines.find(m => m.id === line.medicineId);
                                const cost = line.price ?? getDrugDefaultPrice(line.medicineId);
                                const pct = line.marginPct ?? 25;
                                const sell = line.sellPrice ?? computeSellPriceFromMargin(cost, pct);
                                const profileLabel = MARGIN_PROFILE_PRESETS.find(p => p.id === line.marginProfile)?.shortLabel;
                                return (
                                  <div key={lIdx} className="bg-white p-2.5 rounded-lg border border-slate-150 shadow-2xs space-y-1">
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
                                    <div className="flex justify-between items-center text-[11px] bg-emerald-50/70 px-2 py-1 rounded border border-emerald-100">
                                      <span className="text-emerald-800 font-semibold">Harga Jual:</span>
                                      <span className="font-black text-emerald-800 font-mono">Rp {sell.toLocaleString('id-ID')}</span>
                                    </div>
                                    <div className="flex justify-between items-center text-[10px] text-slate-400">
                                      <span>Exp: <span className="text-rose-600">{line.expDate}</span></span>
                                      <span>Sumber: <span className="text-slate-600 bg-slate-100 px-1 rounded text-[9px] font-bold">{line.source}</span></span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            <div className="mt-3 flex gap-4 text-[10px] text-slate-500 border-t border-slate-100 pt-2">
                              <span>Petugas Penerima: <b className="text-slate-700">{rcp.gudangOfficer}</b></span>
                              {rcp.verifiedByAPJ && <span>Diverifikasi Oleh: <b className="text-slate-700">{rcp.apjName}</b></span>}
                            </div>
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>

            </div>
          </>

        )}
      </div>

      {/* PROFESSIONAL EDIT RECEIPT MODAL */}
      {editingReceipt && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto overscroll-contain" id="edit-receipt-modal-backdrop">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-4xl w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col animate-in fade-in zoom-in duration-200" id="edit-receipt-modal-content">
            
            {/* Modal Header */}
            <div className="p-4 md:p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 sticky top-0 z-10">
              <div>
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Edit className="w-4 h-4 text-teal-600" /> Edit / Koreksi Dokumen Penerimaan Obat di Gudang Farmasi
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
              
              {/* Alert Warning if Already Verified */}
              {editingReceipt.verifiedByAPJ && (
                <div className="p-3 bg-amber-50/80 rounded-lg border border-amber-200 flex gap-3 text-xs text-amber-800">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <span className="font-bold">Perhatian:</span> Dokumen penerimaan ini telah diverifikasi oleh APJ. 
                    Mengubah item di sini akan otomatis merevisian saldo fisik obat dan detail batch di Gudang secara real-time.
                  </div>
                </div>
              )}

              {/* Grid 1: Document Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Sumber Pengirim</label>
                  <select
                    value={editSourceType}
                    onChange={(e) => setEditSourceType(e.target.value as any)}
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-emerald-500 bg-white"
                  >
                    <option value="Instalasi Farmasi Kota">Instalasi Farmasi Kota</option>
                    <option value="PBF">PBF (Pedagang Besar Farmasi)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Jenis Dokumen</label>
                  <select
                    value={editDocumentType}
                    onChange={(e) => setEditDocumentType(e.target.value as any)}
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-emerald-500 bg-white"
                  >
                    <option value="BAP">BAP</option>
                    <option value="Faktur">Faktur</option>
                    <option value="Surat Jalan">Surat Jalan</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">No. Dokumen</label>
                  <input
                    type="text"
                    value={editDocumentNo}
                    onChange={(e) => setEditDocumentNo(e.target.value)}
                    placeholder="Contoh: BAP/112/2026"
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-emerald-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Tanggal Dokumen / Masuk</label>
                  <input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-emerald-500"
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
              </div>

              {/* Sub-section: Items Table in editItems callback */}
              <div className="border border-slate-150 rounded-xl overflow-hidden bg-slate-50 p-3 md:p-4 space-y-4">
                <div className="flex justify-between items-center">
                  <h4 className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Item Diterima ({editItems.length})</h4>
                  <span className="text-[10px] text-slate-400 font-medium italic">Tambahkan obat baru atau hapus melalui baris pengisian di bawah</span>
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
                          <th className="p-2">Sumber</th>
                          <th className="p-2 text-right">Jumlah</th>
                          <th className="p-2 text-right">HNA Satuan</th>
                          <th className="p-2 text-right">Margin (%)</th>
                          <th className="p-2 text-right">Harga Jual</th>
                          <th className="p-2 text-center w-12">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {editItems.map((it, idx) => {
                          const originalMed = medicines.find(m => m.id === it.medicineId);
                          const cost = it.price !== undefined ? it.price : getDrugDefaultPrice(it.medicineId);
                          const pct = it.marginPct ?? 25;
                          const sell = it.sellPrice !== undefined ? it.sellPrice : computeSellPriceFromMargin(cost, pct);
                          return (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-2 pl-3 font-medium text-slate-800">{originalMed ? originalMed.name : 'Unknown'}</td>
                              <td className="p-2">
                                <div className="font-mono text-slate-600">{it.batchNo}</div>
                                <div className="text-[10px] text-rose-600">{it.expDate}</div>
                              </td>
                              <td className="p-2"><span className="px-1.5 py-0.5 rounded font-bold text-[9px] bg-slate-100 text-slate-600">{it.source}</span></td>
                              <td className="p-2 text-right font-bold text-slate-700">{it.quantity} pcs</td>
                              <td className="p-2 text-right font-mono text-slate-700">Rp {cost.toLocaleString('id-ID')}</td>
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
                  
                  <div className="md:col-span-4">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Obat</label>
                    <input
                      type="text"
                      value={editMSearchTerm}
                      onChange={(e) => setEditMSearchTerm(e.target.value)}
                      placeholder="Cari obat..."
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200"
                    />
                    <select
                      value={editSelectedMedId}
                      onChange={(e) => {
                        const mId = e.target.value;
                        setEditSelectedMedId(mId);
                        const medObj = medicines.find(x => x.id === mId);
                        const standardPrice = getDrugDefaultPrice(mId);
                        const sug = getSuggestedMarginProfile(medObj, standardPrice);
                        setEditPrice(standardPrice);
                        setEditMarginProfile(sug.profile);
                        setEditMarginPct(sug.pct);
                        setEditSellPrice(computeSellPriceFromMargin(standardPrice, sug.pct));
                      }}
                      className="w-full text-xs p-1.5 mt-1 bg-white rounded-md border border-slate-200"
                    >
                      <option value="">-- Pilih Obat --</option>
                      {medicines
                        .filter(m => String(m?.name || '').toLowerCase().includes(editMSearchTerm.toLowerCase()))
                        .map(m => (
                          <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>
                        ))
                      }
                    </select>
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
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kadaluarsa</label>
                    <input
                      type="date"
                      value={editExpDate}
                      onChange={(e) => setEditExpDate(e.target.value)}
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Anggaran</label>
                    <select
                      value={editFundSource}
                      onChange={(e) => setEditFundSource(e.target.value as any)}
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200"
                    >
                      <option value="PBF">PBF / Mandiri</option>
                      <option value="DAK">DAK</option>
                      <option value="DAU">DAU</option>
                      <option value="Program">Program</option>
                      <option value="JKN">JKN</option>
                    </select>
                  </div>

                  <div className="md:col-span-1">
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
                    <span className="text-[10px] font-bold text-emerald-900 uppercase shrink-0">HNA & Margin Item:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-600">HNA Rp</span>
                      <input
                        type="number"
                        step="any"
                        value={editPrice === 0 ? '' : editPrice}
                        onChange={(e) => {
                          const c = Math.max(0, Math.round(parseFlexibleNumber(e.target.value)));
                          setEditPrice(c);
                          if (editSellPrice > 0 && c > 0) {
                            setEditMarginPct(computeMarginFromSellPrice(c, editSellPrice));
                          } else {
                            setEditSellPrice(computeSellPriceFromMargin(c, editMarginPct));
                          }
                        }}
                        placeholder="HNA"
                        className="text-xs p-1 w-28 bg-white rounded-md border border-slate-200 font-bold text-slate-800 font-mono"
                      />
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
                          const c = editPrice || getDrugDefaultPrice(editSelectedMedId);
                          if (c > 0 && s > 0) setEditMarginPct(computeMarginFromSellPrice(c, s));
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
                          setEditSellPrice(computeSellPriceFromMargin(editPrice || getDrugDefaultPrice(editSelectedMedId), p));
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
