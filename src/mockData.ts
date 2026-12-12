/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Medicine, UnitInfo, StockStore, Receipt, Ampra, Prescription, DailyUsage, Disposal, UserAccount, PosTransaction, DEFAULT_MEDICINE_PRICES } from './types';

export const INITIAL_USERS: UserAccount[] = [
  {
    id: 'usr_apj',
    username: 'apj',
    pin: '123456',
    role: 'apj',
    name: 'apt. Hj. Asmawati, S.Farm',
    employeeCode: 'APJ-01',
    shift: 'Apoteker Penanggung Jawab (Penuh)'
  },
  {
    id: 'usr_pegawai_1',
    username: 'pegawai1',
    pin: '123456',
    role: 'farmasi',
    name: 'Pegawai Apotek 1 (Kasir & TTK)',
    employeeCode: 'PGW-01',
    shift: 'Shift Pagi (08:00 - 15:00)',
    unitId: 'ruang_farmasi'
  },
  {
    id: 'usr_1',
    username: 'admin',
    pin: '123456',
    role: 'admin',
    name: 'Administrator / Owner Apotek',
    employeeCode: 'ADM-01',
    shift: 'Shift Penuh / Reguler'
  },
  {
    id: 'usr_2',
    username: 'apoteker',
    pin: '123456',
    role: 'apj',
    name: 'Ami Rahmawati, S.Farm, Apt',
    employeeCode: 'APJ-02',
    shift: 'Shift Penuh / Reguler'
  },
  {
    id: 'usr_3',
    username: 'gudang',
    pin: '123456',
    role: 'gudang',
    name: 'Andi Sukri, A.Md.Farm',
    employeeCode: 'GDG-01',
    shift: 'Shift Pagi (08:00 - 15:00)'
  },
  {
    id: 'usr_4',
    username: 'farmasi',
    pin: '123456',
    role: 'farmasi',
    name: 'Hj. Syarifah, S.Farm., Apt',
    employeeCode: 'FRM-01',
    shift: 'Shift Pagi (08:00 - 15:00)',
    unitId: 'ruang_farmasi'
  },
  {
    id: 'usr_5',
    username: 'pustu',
    pin: '123456',
    role: 'unit',
    name: 'Bidan Marni',
    employeeCode: 'UNT-01',
    shift: 'Shift Pagi (08:00 - 15:00)',
    unitId: 'pustu'
  },
  {
    id: 'usr_6',
    username: 'dinkes',
    pin: '123456',
    role: 'dinkes',
    name: 'Tim Monitoring Dinkes Parepare',
    employeeCode: 'DNK-01',
    shift: 'Shift Penuh / Reguler'
  }
];

export const INITIAL_UNITS: UnitInfo[] = [
  { id: 'gudang', name: 'Gudang Farmasi Utama', type: 'gudang', description: 'Gudang induk penerimaan sediaan farmasi dari Dinas Kesehatan Parepare & PBF', manager: 'Andi Sukri, A.Md.Farm' },
  { id: 'ruang_farmasi', name: 'Ruang Farmasi (Apotek)', type: 'apotek', description: 'Pelayanan resep pasien rawat jalan dan rawat inap puskesmas', manager: 'Hj. Syarifah, S.Farm., Apt' },
  { id: 'pustu', name: 'Puskesmas Pembantu (Pustu) Soreang', type: 'jejaring', description: 'Unit pelayanan kesehatan pembantu di luar puskesmas induk', manager: 'Salmawati, S.Kep' },
  { id: 'igd', name: 'Unit IGD (Gawat Darurat)', type: 'unit_internal', description: 'Pelayanan tindakan gawat darurat 24 jam', manager: 'dr. Akhmad' },
  { id: 'lab', name: 'Laboratorium', type: 'unit_internal', description: 'Unit penunjang pemeriksaan laboratorium klinis', manager: 'Fitriani, A.Md.AK' },
  { id: 'ruang_perawatan', name: 'Ruang Perawatan (Rawat Inap)', type: 'unit_internal', description: 'Pelayanan asuhan keperawatan rawat inap puskesmas', manager: 'Nrs. Suhartini, S.Kep' },
  { id: 'poli_gizi', name: 'Poli Gizi', type: 'unit_internal', description: 'Konseling dan pemberian PMT/vitamin gizi', manager: 'Asma, S.Gz' },
  { id: 'poli_tb', name: 'Poli TB (Paru)', type: 'unit_internal', description: 'Pelayanan khusus pasien tuberkulosis dengan obat DOTS', manager: 'Iswandi, S.Kep' },
  { id: 'kamar_bersalin', name: 'Kamar Bersalin (VK)', type: 'unit_internal', description: 'Pelayanan persalinan normal dan nifas', manager: 'Bidan Rahmah, Str.Keb' },
  { id: 'pos_ptm', name: 'Pos PTM (Penyakit Tidak Menular)', type: 'jejaring', description: 'Pelayanan skrinning dan terapi penyakit kronis di masyarakat', manager: 'Siti Sarah, S.Kep' }
];

export const INITIAL_MEDICINES: Medicine[] = [
  { id: 'med-08', name: 'Alprazolam 0.5mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: true, group: 'psikotropika', unit: 'Tablet', compoundType: 'non-racikan', description: 'Pengobatan jangka pendek gangguan cemas' },
  { id: 'med-03', name: 'Amlodipine 5mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Tablet', compoundType: 'non-racikan', description: 'Antihipertensi golongan Calcium Channel Blocker' },
  { id: 'med-02', name: 'Amoxicillin 500mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Tablet', compoundType: 'non-racikan', description: 'Antibiotik lini pertama infeksi bakteri' },
  { id: 'med-05', name: 'Amoxsan 125mg/5ml Sirup', itemKind: 'obat', type: 'paten', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Botol', compoundType: 'non-racikan', description: 'Antibiotik amoxicillin paten untuk anak' },
  { id: 'med-11', name: 'Ceftriaxone 1g Injeksi', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Vial', compoundType: 'non-racikan', description: 'Antibiotik cephalosporin generasi ketiga injeksi' },
  { id: 'med-09', name: 'Clobazam 10mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: true, group: 'psikotropika', unit: 'Tablet', compoundType: 'non-racikan', description: 'Terapi tambahan pada epilepsi golongan benzodiazepin' },
  { id: 'med-07', name: 'Codein 10mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: true, group: 'narkotika', unit: 'Tablet', compoundType: 'non-racikan', description: 'Antitusif dan analgetik narkotik golongan III' },
  { id: 'med-06', name: 'Diazepam 2mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: true, group: 'psikotropika', unit: 'Tablet', compoundType: 'non-racikan', description: 'Antiansietas, antikonvulsan golongan benzodiazepin' },
  { id: 'med-15', name: 'Diazepam 5mg/ml Injeksi', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: true, group: 'psikotropika', unit: 'Ampul', compoundType: 'non-racikan', description: 'Sedatif anti-kejang darurat injeksi ampul' },
  { id: 'med-12', name: 'Fentanyl 0.05mg/ml Injeksi', itemKind: 'obat', type: 'paten', isNarkotikaPsikotropika: true, group: 'narkotika', unit: 'Ampul', compoundType: 'non-racikan', description: 'Analgetik opioid kuat intensif premedikasi anestesi' },
  { id: 'med-04', name: 'Metformin 500mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Tablet', compoundType: 'non-racikan', description: 'Antidiabetes oral golongan biguanid' },
  { id: 'med-13', name: 'Obat Racikan Flu & Batuk', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Puyer', compoundType: 'racikan', description: 'Formulasi racikan Paracetamol + CTM + GG' },
  { id: 'med-01', name: 'Paracetamol 500mg Tablet', itemKind: 'obat', type: 'generik', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Tablet', compoundType: 'non-racikan', description: 'Analgetik dan antipiretik lini pertama' },
  { id: 'med-14', name: 'Sanmol 120mg/5ml Syrup', itemKind: 'obat', type: 'paten', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Botol', compoundType: 'non-racikan', description: 'Paracetamol paten rasa manis untuk anak' },
  { id: 'med-10', name: 'Ventolin Inhaler 100mcg', itemKind: 'obat', type: 'paten', isNarkotikaPsikotropika: false, group: 'biasa', unit: 'Botol', compoundType: 'non-racikan', description: 'Bronkodilator asma akut (Salbutamol paten)' }
];

export const INITIAL_STOCKS: StockStore = {
  gudang: {
    'med-01': {
      total: 5500,
      batches: [
        { batchNo: 'B-PCT01', expDate: '2026-09-15', quantity: 1500, source: 'DAK', price: 350 },
        { batchNo: 'B-PCT02', expDate: '2027-02-10', quantity: 2000, source: 'JKN', price: 420 },
        { batchNo: 'B-PCT03', expDate: '2028-06-20', quantity: 2000, source: 'DAU', price: 450 }
      ]
    },
    'med-02': {
      total: 3200,
      batches: [
        { batchNo: 'B-AMX01', expDate: '2026-08-30', quantity: 1200, source: 'Program', price: 650 },
        { batchNo: 'B-AMX02', expDate: '2027-10-15', quantity: 2000, source: 'DAK', price: 720 }
      ]
    },
    'med-03': {
      total: 4500,
      batches: [
        { batchNo: 'B-AML01', expDate: '2027-01-20', quantity: 2500, source: 'DAU', price: 1200 },
        { batchNo: 'B-AML02', expDate: '2028-08-01', quantity: 2000, source: 'JKN', price: 1380 }
      ]
    },
    'med-04': {
      total: 4000,
      batches: [
        { batchNo: 'B-MET01', expDate: '2026-10-30', quantity: 1000, source: 'DAK', price: 450 },
        { batchNo: 'B-MET02', expDate: '2028-04-12', quantity: 3000, source: 'JKN', price: 480 }
      ]
    },
    'med-05': {
      total: 150,
      batches: [
        { batchNo: 'B-AXS01', expDate: '2026-12-05', quantity: 50, source: 'JKN', price: 18500 },
        { batchNo: 'B-AXS02', expDate: '2027-05-18', quantity: 100, source: 'JKN', price: 18500 }
      ]
    },
    'med-06': {
      total: 800,
      batches: [
        { batchNo: 'B-DIA01', expDate: '2027-03-30', quantity: 300, source: 'Program', price: 1500 },
        { batchNo: 'B-DIA02', expDate: '2028-09-01', quantity: 500, source: 'Program', price: 1500 }
      ]
    },
    'med-07': {
      total: 1200,
      batches: [
        { batchNo: 'B-COD01', expDate: '2027-05-12', quantity: 400, source: 'DAK', price: 3500 },
        { batchNo: 'B-COD02', expDate: '2028-11-20', quantity: 800, source: 'DAK', price: 3500 }
      ]
    },
    'med-08': {
      total: 500,
      batches: [
        { batchNo: 'B-ALP01', expDate: '2026-07-25', quantity: 200, source: 'JKN', price: 2500 },
        { batchNo: 'B-ALP02', expDate: '2027-11-05', quantity: 300, source: 'JKN', price: 2500 }
      ]
    },
    'med-09': {
      total: 600,
      batches: [
        { batchNo: 'B-CLO01', expDate: '2027-08-30', quantity: 600, source: 'DAK', price: 4000 }
      ]
    },
    'med-10': {
      total: 120,
      batches: [
        { batchNo: 'B-VNT01', expDate: '2026-11-10', quantity: 40, source: 'JKN', price: 95000 },
        { batchNo: 'B-VNT02', expDate: '2027-09-22', quantity: 80, source: 'JKN', price: 95000 }
      ]
    },
    'med-11': {
      total: 300,
      batches: [
        { batchNo: 'B-CFT01', expDate: '2027-04-10', quantity: 100, source: 'DAU', price: 45000 },
        { batchNo: 'B-CFT02', expDate: '2028-05-15', quantity: 200, source: 'DAU', price: 45000 }
      ]
    },
    'med-12': {
      total: 150,
      batches: [
        { batchNo: 'B-FNT01', expDate: '2027-06-20', quantity: 50, source: 'Program', price: 125000 },
        { batchNo: 'B-FNT02', expDate: '2029-01-10', quantity: 100, source: 'Program', price: 125000 }
      ]
    },
    'med-13': {
      total: 250,
      batches: [
        { batchNo: 'B-RCK01', expDate: '2027-12-31', quantity: 250, source: 'DAK', price: 1500 }
      ]
    },
    'med-14': {
      total: 180,
      batches: [
        { batchNo: 'B-SNM01', expDate: '2027-07-07', quantity: 180, source: 'JKN', price: 22000 }
      ]
    },
    'med-15': {
      total: 110,
      batches: [
        { batchNo: 'B-DIJ01', expDate: '2026-12-01', quantity: 50, source: 'Program', price: 38000 },
        { batchNo: 'B-DIJ02', expDate: '2028-03-10', quantity: 60, source: 'Program', price: 38000 }
      ]
    }
  },
  ruang_farmasi: {
    'med-01': { total: 450, batches: [{ batchNo: 'B-PCT02', expDate: '2027-02-10', quantity: 450, source: 'DAK', price: 350 }] },
    'med-02': { total: 320, batches: [{ batchNo: 'B-AMX02', expDate: '2027-10-15', quantity: 320, source: 'DAK', price: 650 }] },
    'med-03': { total: 200, batches: [{ batchNo: 'B-AML01', expDate: '2027-01-20', quantity: 200, source: 'DAU', price: 1200 }] },
    'med-04': { total: 280, batches: [{ batchNo: 'B-MET02', expDate: '2028-04-12', quantity: 280, source: 'JKN', price: 450 }] },
    'med-05': { total: 15, batches: [{ batchNo: 'B-AXS02', expDate: '2027-05-18', quantity: 15, source: 'JKN', price: 18500 }] },
    'med-06': { total: 60, batches: [{ batchNo: 'B-DIA01', expDate: '2027-03-30', quantity: 60, source: 'Program', price: 1500 }] },
    'med-07': { total: 80, batches: [{ batchNo: 'B-COD01', expDate: '2027-05-12', quantity: 80, source: 'DAK', price: 3500 }] },
    'med-08': { total: 30, batches: [{ batchNo: 'B-ALP02', expDate: '2027-11-05', quantity: 30, source: 'JKN', price: 2500 }] },
    'med-09': { total: 40, batches: [{ batchNo: 'B-CLO01', expDate: '2027-08-30', quantity: 40, source: 'DAK', price: 4000 }] },
    'med-10': { total: 8, batches: [{ batchNo: 'B-VNT02', expDate: '2027-09-22', quantity: 8, source: 'JKN', price: 95000 }] },
    'med-11': { total: 12, batches: [{ batchNo: 'B-CFT01', expDate: '2027-04-10', quantity: 12, source: 'DAU', price: 45000 }] },
    'med-13': { total: 100, batches: [{ batchNo: 'B-RCK01', expDate: '2027-12-31', quantity: 100, source: 'DAK', price: 1500 }] },
    'med-14': { total: 20, batches: [{ batchNo: 'B-SNM01', expDate: '2027-07-07', quantity: 20, source: 'JKN', price: 22000 }] }
  },
  pustu: {
    'med-01': { total: 120, batches: [{ batchNo: 'B-PCT02', expDate: '2027-02-10', quantity: 120, source: 'DAK', price: 350 }] },
    'med-02': { total: 80, batches: [{ batchNo: 'B-AMX02', expDate: '2027-10-15', quantity: 80, source: 'DAK', price: 650 }] },
    'med-03': { total: 50, batches: [{ batchNo: 'B-AML01', expDate: '2027-01-20', quantity: 50, source: 'DAU', price: 1200 }] },
    'med-04': { total: 60, batches: [{ batchNo: 'B-MET02', expDate: '2028-04-12', quantity: 60, source: 'JKN', price: 450 }] }
  },
  igd: {
    'med-01': { total: 50, batches: [{ batchNo: 'B-PCT03', expDate: '2028-06-20', quantity: 50, source: 'DAU', price: 450 }] },
    'med-02': { total: 30, batches: [{ batchNo: 'B-AMX02', expDate: '2027-10-15', quantity: 30, source: 'DAK', price: 720 }] },
    'med-11': { total: 24, batches: [{ batchNo: 'B-CFT02', expDate: '2028-05-15', quantity: 24, source: 'DAU', price: 45000 }] },
    'med-15': { total: 10, batches: [{ batchNo: 'B-DIJ02', expDate: '2028-03-10', quantity: 10, source: 'Program', price: 38000 }] }
  },
  lab: {
    'med-01': { total: 10, batches: [{ batchNo: 'B-PCT02', expDate: '2027-02-10', quantity: 10, source: 'DAK', price: 350 }] }
  },
  ruang_perawatan: {
    'med-01': { total: 150, batches: [{ batchNo: 'B-PCT03', expDate: '2028-06-20', quantity: 150, source: 'DAU', price: 450 }] },
    'med-02': { total: 100, batches: [{ batchNo: 'B-AMX02', expDate: '2027-10-15', quantity: 100, source: 'DAK', price: 720 }] },
    'med-11': { total: 40, batches: [{ batchNo: 'B-CFT02', expDate: '2028-05-15', quantity: 40, source: 'DAU', price: 45000 }] }
  },
  poli_gizi: {
    'med-14': { total: 15, batches: [{ batchNo: 'B-SNM01', expDate: '2027-07-07', quantity: 15, source: 'JKN', price: 22000 }] }
  },
  poli_tb: {
    'med-02': { total: 250, batches: [{ batchNo: 'B-AMX01', expDate: '2026-08-30', quantity: 250, source: 'Program', price: 650 }] }
  },
  kamar_bersalin: {
    'med-01': { total: 40, batches: [{ batchNo: 'B-PCT03', expDate: '2028-06-20', quantity: 40, source: 'DAU', price: 450 }] },
    'med-15': { total: 8, batches: [{ batchNo: 'B-DIJ02', expDate: '2028-03-10', quantity: 8, source: 'Program', price: 38000 }] }
  },
  pos_ptm: {
    'med-03': { total: 150, batches: [{ batchNo: 'B-AML02', expDate: '2028-08-01', quantity: 150, source: 'JKN', price: 1380 }] },
    'med-04': { total: 120, batches: [{ batchNo: 'B-MET02', expDate: '2028-04-12', quantity: 120, source: 'JKN', price: 480 }] }
  }
};

export const INITIAL_RECEIPTS: Receipt[] = [
  {
    id: 'RCP-001',
    date: '2026-05-10',
    sourceType: 'Instalasi Farmasi Kota',
    documentType: 'BAP',
    documentNo: 'BAP/IFK/0526-22',
    items: [
      { medicineId: 'med-01', quantity: 2000, batchNo: 'B-PCT03', expDate: '2028-06-20', source: 'DAU', condition: 'Baik', price: 450 },
      { medicineId: 'med-03', quantity: 2000, batchNo: 'B-AML02', expDate: '2028-08-01', source: 'JKN', condition: 'Baik', price: 1380 }
    ],
    verifiedByGudang: true,
    verifiedByAPJ: true,
    gudangOfficer: 'Andi Sukri, A.Md.Farm',
    apjName: 'Ami Rahmawati, S.Farm, Apt',
    timestamp: '2026-05-10T10:00:00Z'
  },
  {
    id: 'RCP-002',
    date: '2026-06-01',
    sourceType: 'PBF',
    documentType: 'Faktur',
    documentNo: 'FKT-99221-MKB',
    items: [
      { medicineId: 'med-05', quantity: 100, batchNo: 'B-AXS02', expDate: '2027-05-18', source: 'JKN', condition: 'Baik', price: 18500 },
      { medicineId: 'med-10', quantity: 80, batchNo: 'B-VNT02', expDate: '2027-09-22', source: 'JKN', condition: 'Baik', price: 95000 }
    ],
    verifiedByGudang: true,
    verifiedByAPJ: true,
    gudangOfficer: 'Andi Sukri, A.Md.Farm',
    apjName: 'Ami Rahmawati, S.Farm, Apt',
    timestamp: '2026-06-01T14:30:00Z'
  }
];

export const INITIAL_AMPRAS: Ampra[] = [
  {
    id: 'AMP-001',
    date: '2026-06-15',
    sourceUnitId: 'ruang_farmasi',
    cycleType: 'Harian',
    status: 'Selesai',
    items: [
      { medicineId: 'med-01', requestedQty: 300, approvedQty: 300 },
      { medicineId: 'med-02', requestedQty: 200, approvedQty: 200 },
      { medicineId: 'med-07', requestedQty: 50, approvedQty: 50 }
    ],
    verifiedGudang: true,
    verifiedAPJ: true,
    verifiedUnit: true,
    gudangOfficer: 'Andi Sukri, A.Md.Farm',
    unitOfficer: 'Hj. Syarifah, S.Farm., Apt',
    apjName: 'Ami Rahmawati, S.Farm, Apt',
    noBAP: 'BA-AMP/GUD/2026-06-15/01',
    timestamp: '2026-06-15T09:30:00Z'
  },
  {
    id: 'AMP-002',
    date: '2026-06-16',
    sourceUnitId: 'pustu',
    cycleType: 'Bulanan',
    status: 'Selesai',
    items: [
      { medicineId: 'med-01', requestedQty: 100, approvedQty: 100 },
      { medicineId: 'med-03', requestedQty: 50, approvedQty: 50 }
    ],
    verifiedGudang: true,
    verifiedAPJ: true,
    verifiedUnit: true,
    gudangOfficer: 'Andi Sukri, A.Md.Farm',
    unitOfficer: 'Salmawati, S.Kep',
    apjName: 'Ami Rahmawati, S.Farm, Apt',
    noBAP: 'BA-AMP/GUD/2026-06-16/02',
    timestamp: '2026-06-16T11:00:00Z'
  }
];

export const INITIAL_PRESCRIPTIONS: Prescription[] = [
  {
    id: 'RX-10001',
    date: '2026-06-17',
    patientName: 'Ny. Rosdiana',
    drName: 'dr. Akhmad',
    age: 45,
    type: 'Rawat Jalan',
    paymentType: 'JKN',
    counseling: true,
    drugInformation: true,
    items: [
      { medicineId: 'med-01', qty: 15, dosage: '3 x 1 tablet', isCompound: false },
      { medicineId: 'med-03', qty: 10, dosage: '1 x 1 tablet', isCompound: false }
    ],
    timestamp: '2026-06-17T08:15:00Z'
  },
  {
    id: 'RX-10002',
    date: '2026-06-17',
    patientName: 'Anak Budiarto',
    drName: 'dr. Mega Utami',
    age: 5,
    type: 'Rawat Jalan',
    paymentType: 'Umum',
    counseling: true,
    drugInformation: true,
    items: [
      { medicineId: 'med-13', qty: 10, dosage: '3 x 1 puyer', isCompound: true },
      { medicineId: 'med-14', qty: 1, dosage: '3 x 1 sendok teh (5ml)', isCompound: false }
    ],
    timestamp: '2026-06-17T09:00:00Z'
  },
  {
    id: 'RX-10003',
    date: '2026-06-17',
    patientName: 'Tn. Haris Munandar',
    drName: 'dr. Akhmad',
    age: 52,
    type: 'Rawat Inap',
    paymentType: 'JKN',
    counseling: true,
    drugInformation: true,
    items: [
      { medicineId: 'med-02', qty: 20, dosage: '3 x 1 tablet', isCompound: false },
      { medicineId: 'med-07', qty: 10, dosage: '2 x 1 tablet', isCompound: false }
    ],
    timestamp: '2026-06-17T10:10:00Z'
  }
];

export const INITIAL_USAGES: DailyUsage[] = [
  {
    id: 'USG-001',
    date: '2026-06-17',
    unitId: 'ruang_farmasi',
    items: [
      { medicineId: 'med-01', qtyUsed: 15 },
      { medicineId: 'med-02', qtyUsed: 20 },
      { medicineId: 'med-03', qtyUsed: 10 },
      { medicineId: 'med-07', qtyUsed: 10 },
      { medicineId: 'med-14', qtyUsed: 1 }
    ],
    officerName: 'Hj. Syarifah, S.Farm., Apt',
    timestamp: '2026-06-17T11:45:00Z'
  },
  {
    id: 'USG-002',
    date: '2026-06-17',
    unitId: 'pustu',
    items: [
      { medicineId: 'med-01', qtyUsed: 12 },
      { medicineId: 'med-02', qtyUsed: 8 }
    ],
    officerName: 'Salmawati, S.Kep',
    timestamp: '2026-06-17T12:00:00Z'
  }
];

export const INITIAL_DISPOSALS: Disposal[] = [
  {
    id: 'DSP-001',
    date: '2026-06-10',
    type: 'Retur',
    documentNo: 'BA-RETUR/IFK/2026/01',
    items: [
      { medicineId: 'med-01', qty: 100, batchNo: 'B-PCT01', reason: 'Kelebihan alokasi dinkes' }
    ],
    isApprovedAPJ: true,
    officerName: 'Andi Sukri, A.Md.Farm',
    recipientName: 'Bpk. Ridwan (Logistik IFK Parepare)',
    timestamp: '2026-06-10T14:00:00Z'
  }
];

export const INITIAL_POS_TRANSACTIONS: PosTransaction[] = [
  {
    id: 'INV-20260617-001A',
    date: '2026-06-17',
    timestamp: '2026-06-17T09:10:00Z',
    unitId: 'ruang_farmasi',
    saleType: 'Resep Dokter',
    prescriptionId: 'RX-10002',
    customerName: 'Anak Budiarto',
    doctorName: 'dr. Mega Utami',
    paymentMethod: 'Tunai',
    items: [
      {
        medicineId: 'med-13',
        medicineName: 'Obat Racikan Flu & Batuk',
        unit: 'Puyer',
        qty: 10,
        costPrice: 1500,
        sellPrice: 1900,
        tuslahFee: 3000,
        discountItem: 0,
        batchNo: 'B-RCK01'
      },
      {
        medicineId: 'med-14',
        medicineName: 'Sanmol 120mg/5ml Syrup',
        unit: 'Botol',
        qty: 1,
        costPrice: 22000,
        sellPrice: 27500,
        tuslahFee: 1000,
        discountItem: 0,
        batchNo: 'B-SNM01'
      }
    ],
    subtotal: 46500,
    totalTuslah: 4000,
    discountAmount: 0,
    taxAmount: 0,
    grandTotal: 50500,
    amountPaid: 55000,
    changeAmount: 4500,
    deductStock: false,
    cashierName: 'Hj. Syarifah, S.Farm., Apt',
    status: 'Lunas'
  },
  {
    id: 'INV-20260617-002B',
    date: '2026-06-17',
    timestamp: '2026-06-17T10:30:00Z',
    unitId: 'ruang_farmasi',
    saleType: 'OTC / Bebas',
    customerName: 'Tn. Kamaruddin',
    paymentMethod: 'QRIS',
    paymentRef: 'QRIS-7782910',
    items: [
      {
        medicineId: 'med-01',
        medicineName: 'Paracetamol 500mg Tablet',
        unit: 'Tablet',
        qty: 10,
        costPrice: 350,
        sellPrice: 500,
        tuslahFee: 0,
        discountItem: 0,
        batchNo: 'B-PCT02'
      },
      {
        medicineId: 'med-05',
        medicineName: 'Amoxsan 125mg/5ml Sirup',
        unit: 'Botol',
        qty: 1,
        costPrice: 18500,
        sellPrice: 23200,
        tuslahFee: 0,
        discountItem: 0,
        batchNo: 'B-AXS02'
      }
    ],
    subtotal: 28200,
    totalTuslah: 0,
    discountAmount: 0,
    taxAmount: 0,
    grandTotal: 28200,
    amountPaid: 28200,
    changeAmount: 0,
    deductStock: true,
    cashierName: 'Hj. Syarifah, S.Farm., Apt',
    status: 'Lunas'
  }
];

export const INITIAL_OPENING_RECONCILIATIONS = [
  {
    id: 1,
    unit_id: 'ruang_farmasi',
    unit_name: 'Ruang Farmasi (Apotek)',
    medicine_id: 'med-01',
    medicine_name: 'Paracetamol 500mg Tablet',
    quantity: 450,
    opening_batch_no: 'OPENING-RF-01',
    provenance_status: 'documented',
    evidence_note: 'Kartu Stok Fisik Ruang Farmasi',
    lines: [
      {
        batchNo: 'B-PCT02',
        expDate: '2027-02-10',
        source: 'DAK',
        price: 350,
        quantity: 450,
        evidenceNote: 'Kartu Stok Fisik Ruang Farmasi'
      }
    ]
  },
  {
    id: 2,
    unit_id: 'pustu',
    unit_name: 'Puskesmas Pembantu (Pustu) Soreang',
    medicine_id: 'med-02',
    medicine_name: 'Amoxicillin 500mg Tablet',
    quantity: 80,
    opening_batch_no: 'OPENING-PST-02',
    provenance_status: 'unknown',
    evidence_note: '',
    lines: [
      {
        batchNo: 'B-AMX02',
        expDate: '2027-10-15',
        source: 'DAK',
        price: 650,
        quantity: 80,
        evidenceNote: 'BAP Distribusi Pustu Soreang'
      }
    ]
  },
  {
    id: 3,
    unit_id: 'igd',
    unit_name: 'Unit IGD (Gawat Darurat)',
    medicine_id: 'med-11',
    medicine_name: 'Ceftriaxone 1g Injeksi',
    quantity: 24,
    opening_batch_no: 'OPENING-IGD-11',
    provenance_status: 'verified',
    evidence_note: 'Terverifikasi APJ sesuai fisik lemari IGD',
    lines: [
      {
        batchNo: 'B-CFT02',
        expDate: '2028-05-15',
        source: 'DAU',
        price: 45000,
        quantity: 24,
        evidenceNote: 'Kartu Stok Lemari Obat IGD'
      }
    ]
  }
];

export const INITIAL_PATIENT_IMPORTS = [
  {
    id: 1,
    source_file: 'ePuskesmas_Kunjungan_2026.xlsx',
    source_row: 1,
    visit_date: '2026-06-17',
    patient_name: 'Ny. Rosdiana',
    nik: '7372014505810001',
    erm_no: 'RM-001245',
    age: 45,
    age_year: '45',
    gender: 'P',
    doctor_name: 'dr. Akhmad',
    poli_room: 'Poli Umum',
    clinic_room: 'Poli Umum',
    visit_type: 'Rawat Jalan',
    payment_type: 'JKN',
    insurance: 'BPJS Kesehatan / JKN',
    diagnosis: 'Hipertensi Esensial & Cephalgia',
    diagnosis1: 'Hipertensi Esensial & Cephalgia',
    icd1: 'I10',
    prescribed_text: 'Paracetamol 500mg 3x1 (15), Amlodipine 5mg 1x1 (10)',
    prescription_text: 'Paracetamol 500mg 3x1 (15), Amlodipine 5mg 1x1 (10)'
  },
  {
    id: 2,
    source_file: 'ePuskesmas_Kunjungan_2026.xlsx',
    source_row: 2,
    visit_date: '2026-06-17',
    patient_name: 'Anak Budiarto',
    nik: '7372011208210003',
    erm_no: 'RM-002891',
    age: 5,
    age_year: '5',
    gender: 'L',
    doctor_name: 'dr. Mega Utami',
    poli_room: 'Poli Anak / MTBS',
    clinic_room: 'Poli Anak / MTBS',
    visit_type: 'Rawat Jalan',
    payment_type: 'Umum',
    insurance: 'Umum / Mandiri',
    diagnosis: 'ISPA Akut',
    diagnosis1: 'ISPA Akut',
    icd1: 'J06.9',
    prescribed_text: 'Obat Racikan Flu & Batuk 3x1 (10), Sanmol 120mg/5ml Syrup 3x1 (1)',
    prescription_text: 'Obat Racikan Flu & Batuk 3x1 (10), Sanmol 120mg/5ml Syrup 3x1 (1)'
  },
  {
    id: 3,
    source_file: 'ePuskesmas_Kunjungan_2026.xlsx',
    source_row: 3,
    visit_date: '2026-06-17',
    patient_name: 'Tn. Haris Munandar',
    nik: '7372021903740002',
    erm_no: 'RM-000874',
    age: 52,
    age_year: '52',
    gender: 'L',
    doctor_name: 'dr. Akhmad',
    poli_room: 'Rawat Inap',
    clinic_room: 'Rawat Inap',
    visit_type: 'Rawat Inap',
    payment_type: 'JKN',
    insurance: 'BPJS Kesehatan / JKN',
    diagnosis: 'Bronkitis Akut',
    diagnosis1: 'Bronkitis Akut',
    icd1: 'J20.9',
    prescribed_text: 'Amoxicillin 500mg 3x1 (20), Codein 10mg 2x1 (10)',
    prescription_text: 'Amoxicillin 500mg 3x1 (20), Codein 10mg 2x1 (10)'
  },
  {
    id: 4,
    source_file: 'ePuskesmas_Kunjungan_2026.xlsx',
    source_row: 4,
    visit_date: '2026-06-17',
    patient_name: 'Ny. Hj. Hasnah',
    nik: '7372035001680004',
    erm_no: 'RM-001512',
    age: 58,
    age_year: '58',
    gender: 'P',
    doctor_name: 'dr. Akhmad',
    poli_room: 'Poli PTM / Lansia',
    clinic_room: 'Poli PTM / Lansia',
    visit_type: 'Rawat Jalan',
    payment_type: 'JKN',
    insurance: 'BPJS Kesehatan / JKN',
    diagnosis: 'Diabetes Melitus Tipe 2 & Hipertensi',
    diagnosis1: 'Diabetes Melitus Tipe 2 & Hipertensi',
    icd1: 'E11.9',
    prescribed_text: 'Metformin 500mg 2x1 (20), Amlodipine 5mg 1x1 (10)',
    prescription_text: 'Metformin 500mg 2x1 (20), Amlodipine 5mg 1x1 (10)'
  }
];

export function getDrugDefaultPrice(medId: string): number {
  return DEFAULT_MEDICINE_PRICES[medId] || 1500;
}

export function ensureStockBatchesHydrated(store: StockStore): StockStore {
  const result: StockStore = {};
  for (const [unitId, unitStocks] of Object.entries(store || {})) {
    result[unitId] = {};
    for (const [medId, entry] of Object.entries(unitStocks || {})) {
      const total = Number(entry?.total || 0);
      const defaultPrice = DEFAULT_MEDICINE_PRICES[medId] || 1000;
      const fallbackBatches = INITIAL_STOCKS[unitId]?.[medId]?.batches || INITIAL_STOCKS.gudang?.[medId]?.batches;
      let batches = Array.isArray(entry?.batches) && entry.batches.length > 0
        ? entry.batches.map((b) => ({
            ...b,
            price: b.price && b.price > 0 ? Number(b.price) : defaultPrice
          }))
        : total > 0
        ? [
            {
              batchNo: fallbackBatches?.[0]?.batchNo || `B-${medId.toUpperCase()}`,
              expDate: fallbackBatches?.[0]?.expDate || '2027-12-31',
              quantity: total,
              source: fallbackBatches?.[0]?.source || (unitId === 'pos_ptm' ? 'JKN' : 'DAK'),
              price: fallbackBatches?.[0]?.price || defaultPrice
            }
          ]
        : [];
      result[unitId][medId] = { total, batches };
    }
  }
  return result;
}

