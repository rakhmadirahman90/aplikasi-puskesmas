/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ThemeInfo {
  id: string;
  name: string;
  desc: string;
  colorValue: string;
}

export const THEMES_LIST: ThemeInfo[] = [
  { id: 'emerald', name: 'Emerald', desc: 'Hijau Sehat Puskesmas', colorValue: '#10b981' },
  { id: 'blue', name: 'Sapphire', desc: 'Biru Apotek Modern', colorValue: '#3b82f6' },
  { id: 'teal', name: 'Herbal Teal', desc: 'Toska Mint Alami', colorValue: '#14b8a6' },
  { id: 'violet', name: 'Amethyst', desc: 'Ungu Premium Spesialis', colorValue: '#8b5cf6' },
  { id: 'slate', name: 'Carbon Steel', desc: 'Professional Modern Steel', colorValue: '#64748b' }
];

export interface Medicine {
  id: string;
  name: string;
  itemKind?: 'obat' | 'bmhp'; // default legacy records to obat
  type: 'generik' | 'paten' | 'tidak-ditentukan';
  isNarkotikaPsikotropika: boolean;
  group: 'narkotika' | 'psikotropika' | 'biasa' | 'tidak-ditentukan';
  unit: string; // tablet, botol, vial, ampul, sirup, dll
  compoundType: 'non-racikan' | 'racikan' | 'tidak-ditentukan';
  description?: string;
}

export type FacilityMode = 'puskesmas' | 'apotek_komersil';

export type MarginProfileType =
  | 'fast_moving'
  | 'slow_moving'
  | 'generik'
  | 'paten'
  | 'alkes_bmhp'
  | 'custom';

export interface BatchStock {
  batchNo: string;
  expDate: string; // YYYY-MM-DD
  quantity: number;
  source: string;
  price?: number; // Harga masuk obat (HNA)
  discountPct?: number; // Persentase diskon pembelian per item (%)
  discountAmount?: number; // Nominal diskon per item (Rp)
  marginPct?: number; // Persentase margin per item (%)
  sellPrice?: number; // Harga jual satuan yang ditetapkan (Rp)
  marginProfile?: MarginProfileType;
}

export interface StockStore {
  // Key represents the unit id (e.g. 'gudang', 'ruang_farmasi', 'igd', etc.)
  // Value is a record where key is medicineId, and value is physical balance
  [unitId: string]: {
    [medicineId: string]: {
      total: number;
      batches?: BatchStock[]; // Gudang keeps batch breakdown for alerts and financial reports
    };
  };
}

export interface ReceiptItem {
  medicineId: string;
  quantity: number;
  batchNo: string;
  expDate: string; // YYYY-MM-DD
  source: string;
  condition: 'Baik' | 'Rusak';
  price?: number; // Harga masuk obat (HNA)
  discountPct?: number; // Diskon pembelian per item (%)
  discountAmount?: number; // Nominal diskon per item (Rp)
  marginPct?: number; // Margin jual per item (%)
  sellPrice?: number; // Harga jual satuan (Rp)
  marginProfile?: MarginProfileType; // Kategori margin (Fast Moving / Slow Moving / Generik / Bermerk)
}

export type InvoicePaymentStatus = 'Belum Lunas' | 'Lunas' | 'Cicilan';

export interface Receipt {
  id: string;
  date: string; // YYYY-MM-DD
  sourceType: 'Instalasi Farmasi Kota' | 'PBF';
  documentType: 'BAP' | 'Faktur' | 'Surat Jalan';
  documentNo: string;
  pbfName?: string; // Nama PBF / Distributor (Per Faktur)
  invoiceTotalAmount?: number; // Jumlah Harga Faktur (Rp)
  discountTotalAmount?: number; // Total Diskon Faktur (Rp)
  dueDate?: string; // Tanggal Jatuh Tempo Pembayaran (YYYY-MM-DD)
  paymentStatus?: InvoicePaymentStatus; // Status Pembayaran Faktur
  paidAt?: string; // Tanggal pelunasan
  spNo?: string; // Nomor Surat Pesanan (SP) referensi
  items: ReceiptItem[];
  verifiedByGudang: boolean;
  verifiedByAPJ: boolean;
  gudangOfficer: string;
  apjName: string;
  timestamp: string;
}

export type SpPbfCategory =
  | 'Reguler'
  | 'Prekursor'
  | 'OOT'
  | 'Psikotropika'
  | 'Narkotika'
  | 'BMHP / Alkes';

export interface SpPbfItem {
  medicineId?: string;
  medicineName: string;
  activeIngredient?: string;
  dosageForm?: string;
  qty: number;
  unit: string;
  notes?: string;
}

export interface PurchaseOrderPbf {
  id: string;
  spNo: string;
  date: string;
  category: SpPbfCategory;
  pbfName: string;
  pbfAddress?: string;
  pbfPhone?: string;
  pharmacyName: string;
  siaNo: string;
  pharmacyAddress: string;
  apjName: string;
  sipaNo: string;
  items: SpPbfItem[];
  status: 'Draft' | 'Dikirim ke PBF' | 'Selesai (Faktur Masuk)';
  notes?: string;
  timestamp: string;
}

export interface AmpraItem {
  medicineId: string;
  requestedQty: number;
  approvedQty: number;
}

export interface Ampra {
  id: string;
  date: string; // YYYY-MM-DD
  sourceUnitId: string; // 'ruang_farmasi', 'pustu', 'igd', etc.
  cycleType: 'Harian' | 'Bulanan' | 'Insidentil';
  status: 'Draft' | 'Diajukan' | 'Disiapkan' | 'Diterima' | 'Selesai';
  items: AmpraItem[];
  verifiedGudang: boolean;
  verifiedAPJ: boolean;
  verifiedUnit: boolean;
  gudangOfficer?: string;
  unitOfficer?: string;
  apjName?: string;
  noBAP?: string; // Berita Acara Penyerahan
  timestamp: string;
}

export interface PrescriptionItem {
  medicineId: string;
  qty: number;
  dosage: string; // e.g. "3x1 tab"
  isCompound: boolean; // racikan vs non-racikan
}

export interface Prescription {
  id: string;
  date: string; // YYYY-MM-DD
  patientName: string;
  drName: string;
  age: number;
  type: 'Rawat Jalan' | 'Rawat Inap';
  paymentType?: 'JKN' | 'Umum';
  counseling?: boolean;
  drugInformation?: boolean;
  items: PrescriptionItem[];
  timestamp: string;
}

export interface DailyUsageItem {
  medicineId: string;
  qtyUsed: number;
}

export interface DailyUsage {
  id: string;
  date: string; // YYYY-MM-DD
  unitId: string; // e.g., 'pustu', 'igd', etc.
  items: DailyUsageItem[];
  officerName: string;
  timestamp: string;
}

export interface Disposal {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'Retur' | 'Kadaluarsa';
  documentNo: string;
  items: {
    medicineId: string;
    qty: number;
    batchNo: string;
    reason: string;
  }[];
  isApprovedAPJ: boolean;
  officerName: string;
  recipientName?: string; // For Retur to Dinas Kesehatan
  timestamp: string;
}

export interface PosSaleItem {
  medicineId: string;
  medicineName: string;
  unit: string;
  qty: number;
  costPrice: number; // HNA / Harga Pokok per satuan
  sellPrice: number; // Harga Jual per satuan
  tuslahFee: number; // Jasa tuslah / embalase
  discountItem: number; // Diskon item (Rp)
  batchNo?: string;
  isCompound?: boolean; // Penanda obat racikan (jumlah tablet & tuslah disembunyikan di struk)
}

export interface PosTransaction {
  id: string; // e.g. INV-20261204-001
  date: string; // YYYY-MM-DD
  timestamp: string;
  unitId: string; // default 'ruang_farmasi'
  saleType: 'OTC / Bebas' | 'Resep Dokter';
  prescriptionId?: string;
  customerName: string;
  doctorName?: string;
  paymentMethod: 'Tunai' | 'QRIS' | 'Debit / Transfer' | 'JKN / BPJS';
  paymentRef?: string;
  items: PosSaleItem[];
  subtotal: number;
  totalTuslah: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  amountPaid: number;
  changeAmount: number;
  deductStock: boolean;
  cashierName: string;
  notes?: string;
  status: 'Lunas' | 'Void';
}

export type AppRole = 'admin' | 'dinkes' | 'apj' | 'gudang' | 'farmasi' | 'unit';

export interface UserAccount {
  id: string;
  username: string; // login identifier
  pin: string; // password/PIN for employee login
  role: AppRole;
  unitId?: string; // unit if role is 'unit' or 'farmasi'
  name: string;
  employeeCode?: string; // NIP / Kode Pegawai Apotek (1 akun = 1 pegawai)
  shift?: string; // Shift Pagi / Siang / Malam / Penuh
  facilityTarget?: 'puskesmas' | 'apotek_komersil' | 'semua';
  authUserId?: string;
  migrationStatus?: string;
}

export interface LiveOpnameRecord {
  id: string;
  date: string;
  timestamp: string;
  unitId: string; // 'ruang_farmasi' or 'gudang'
  medicineId: string;
  medicineName: string;
  unit: string;
  rackLocation?: string;
  snapshotTime: string;
  systemStockAtSnapshot: number;
  soldDuringOpnameQty: number;
  expectedCurrentSystemStock: number;
  physicalCountedQty: number;
  varianceQty: number; // physicalCountedQty - expectedCurrentSystemStock
  officerName: string;
  officerUsername?: string;
  reason?: string;
}

export interface UnitInfo {
  id: string;
  name: string;
  type: 'gudang' | 'apotek' | 'unit_internal' | 'jejaring';
  description: string;
  manager: string;
}

export interface SystemConfig {
  headerTitle: string;
  headerSubtitle: string;
  footerText: string;
  sidebarVisible: boolean;
  systemDate?: string;
  facilityMode?: FacilityMode;
}

export interface AppState {
  medicines: Medicine[];
  stocks: StockStore;
  receipts: Receipt[];
  ampras: Ampra[];
  prescriptions: Prescription[];
  usages: DailyUsage[];
  disposals: Disposal[];
  systemDate: string; // Allows simulating active date for alerts
  systemConfig: SystemConfig; // Global UI config
  roles: {
    activeRole: 'apj' | 'gudang' | 'farmasi' | 'unit';
    activeUnitId: string; // If 'unit' or 'farmasi', which unit is currently accessed
    userName: string;
  };
}

export const DEFAULT_MEDICINE_PRICES: { [k: string]: number } = {
  'med-01': 350,   // Paracetamol
  'med-02': 650,   // Amoxicillin
  'med-03': 1200,  // Amlodipine
  'med-04': 450,   // Metformin
  'med-05': 18500, // Amoxsan Syr
  'med-06': 1500,  // Diazepam
  'med-07': 3500,  // Codein
  'med-08': 2500,  // Alprazolam
  'med-09': 4000,  // Clobazam
  'med-10': 95000, // Ventolin
  'med-11': 45000, // Ceftriaxone
  'med-12': 125000,// Fentanyl
  'med-13': 1500,  // Racikan Flu
  'med-14': 22000, // Sanmol Syr
  'med-15': 38000, // Diazepam Inj
};

export const getDrugDefaultPrice = (medId: string): number => {
  return DEFAULT_MEDICINE_PRICES[medId] || 1000;
};
