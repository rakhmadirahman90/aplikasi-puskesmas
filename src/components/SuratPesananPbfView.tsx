/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Medicine,
  StockStore,
  PurchaseOrderPbf,
  SpPbfCategory,
  SpPbfItem,
  FacilityMode
} from '../types';
import {
  FileText,
  Plus,
  Trash2,
  Printer,
  Download,
  Share2,
  Send,
  CheckCircle2,
  Building2,
  Sparkles,
  Eye,
  X,
  ArrowRight,
  FileSpreadsheet,
  AlertTriangle
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';

interface SuratPesananPbfViewProps {
  medicines: Medicine[];
  stocks: StockStore;
  userName: string;
  systemDate: string;
  facilityMode?: FacilityMode;
  facilityTitle?: string;
  onConvertSpToReceipt?: (sp: PurchaseOrderPbf) => void;
  onNotify?: (type: 'success' | 'error' | 'warning' | 'info', message: string) => void;
}

const SP_STORAGE_KEY = 'sifp_purchase_orders_pbf_v1';
const PHARMACY_PROFILE_STORAGE_KEY = 'sifp_sp_pharmacy_profile_v1';

export const COMMON_PBF_LIST: Array<{ name: string; address: string; phone: string }> = [
  {
    name: 'PT Kimia Farma Trading & Distribution (KFTD)',
    address: 'Jl. Sultan Hasanuddin, Makassar / Cabang Sulawesi Selatan',
    phone: '628114440001'
  },
  {
    name: 'PT Anugrah Argon Medica (AAM)',
    address: 'Kawasan Industri Makassar (KIMA), Makassar',
    phone: '628114440002'
  },
  {
    name: 'PT Enseval Putera Megatrading Tbk',
    address: 'Jl. Perintis Kemerdekaan KM 16, Makassar',
    phone: '628114440003'
  },
  {
    name: 'PT Mensa Bina Sukses (MBS)',
    address: 'Jl. Ir. Sutami, Makassar',
    phone: '628114440004'
  },
  {
    name: 'PT Antar Mitra Sembada (AMS)',
    address: 'Jl. Perintis Kemerdekaan, Makassar',
    phone: '628114440005'
  },
  {
    name: 'PT Bina San Prima (BSP)',
    address: 'Jl. Pettarani / Kawasan Pergudangan Makassar',
    phone: '628114440006'
  },
  {
    name: 'PT Parit Padang Global (PPG)',
    address: 'Kawasan Industri KIMA, Makassar',
    phone: '628114440007'
  },
  {
    name: 'PT Merapi Utama Pharma',
    address: 'Jl. Veteran Utara, Makassar',
    phone: '628114440008'
  },
  {
    name: 'PT Dos Ni Roha (DNR)',
    address: 'Jl. Urip Sumoharjo, Makassar',
    phone: '628114440009'
  },
  {
    name: 'PT Kalista Prima',
    address: 'Makassar / Parepare',
    phone: '628114440010'
  }
];

const SP_ORDER_UNITS = [
  'Box / Kotak',
  'Botol',
  'Strip',
  'Tablet',
  'Kaplet',
  'Kapsul',
  'Ampul',
  'Vial',
  'Tube',
  'Sachet',
  'Flabot',
  'Pcs',
  'Set',
  'Roll',
  'Pasang',
  'Karton'
];

// Helper untuk mengubah angka ke huruf terbilang Bahasa Indonesia (wajib pada SP BPOM)
export function angkaKeTerbilang(n: number): string {
  const num = Math.floor(Math.abs(Number(n) || 0));
  if (num === 0) return 'Nol';
  const satuan = [
    '',
    'Satu',
    'Dua',
    'Tiga',
    'Empat',
    'Lima',
    'Enam',
    'Tujuh',
    'Delapan',
    'Sembilan',
    'Sepuluh',
    'Sebelas'
  ];
  const convert = (x: number): string => {
    if (x < 12) return satuan[x];
    if (x < 20) return convert(x - 10) + ' Belas';
    if (x < 100) return ( convert(Math.floor(x / 10)) + ' Puluh ' + convert(x % 10) ).trim();
    if (x < 200) return ('Seratus ' + convert(x - 100)).trim();
    if (x < 1000) return (convert(Math.floor(x / 100)) + ' Ratus ' + convert(x % 100)).trim();
    if (x < 2000) return ('Seribu ' + convert(x - 1000)).trim();
    if (x < 1000000) return (convert(Math.floor(x / 1000)) + ' Ribu ' + convert(x % 1000)).trim();
    return String(x);
  };
  return convert(num);
}

function getRomanMonth(dateStr: string): string {
  const m = Number((dateStr || '').slice(5, 7)) || new Date().getMonth() + 1;
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return romans[Math.max(0, Math.min(11, m - 1))] || 'XII';
}

function buildSpNumber(seq: number, category: SpPbfCategory, dateStr: string): string {
  const codeMap: Record<SpPbfCategory, string> = {
    Reguler: 'SP-REG',
    Prekursor: 'SP-PREK',
    OOT: 'SP-OOT',
    Psikotropika: 'SP-PSI',
    Narkotika: 'SP-NAR',
    'BMHP / Alkes': 'SP-ALKES'
  };
  const year = (dateStr || new Date().toISOString().slice(0, 10)).slice(0, 4);
  const roman = getRomanMonth(dateStr);
  return `${String(seq).padStart(3, '0')}/${codeMap[category]}/APT/${roman}/${year}`;
}

const INITIAL_SAMPLE_SPS: PurchaseOrderPbf[] = [
  {
    id: 'SP-20261208-001',
    spNo: '001/SP-REG/APT/XII/2026',
    date: '2026-12-08',
    category: 'Reguler',
    pbfName: 'PT Kimia Farma Trading & Distribution (KFTD)',
    pbfAddress: 'Jl. Sultan Hasanuddin, Makassar / Cabang Sulawesi Selatan',
    pbfPhone: '628114440001',
    pharmacyName: 'Apotek Sehat Mandiri',
    siaNo: 'SIA: 503/018/APT-DINKES/2026',
    pharmacyAddress: 'Jl. Bau Massepe No. 45, Kota Parepare',
    apjName: 'apt. Ami Rahmawati, S.Farm.',
    sipaNo: 'SIPA: 446/092/SIPA-APT/2026',
    status: 'Dikirim ke PBF',
    notes: 'Mohon dikirimkan batch dengan masa kadaluarsa minimal > 18 bulan.',
    timestamp: '2026-12-08T08:30:00.000Z',
    items: [
      {
        medicineId: 'med-01',
        medicineName: 'Paracetamol 500mg Tablet',
        dosageForm: 'Tablet 500 mg (10 Strip @ 10 Tablet)',
        qty: 10,
        unit: 'Box / Kotak',
        notes: 'Fast Moving'
      },
      {
        medicineId: 'med-02',
        medicineName: 'Amoxicillin 500mg Tablet',
        dosageForm: 'Kaplet 500 mg (10 Strip @ 10 Kaplet)',
        qty: 5,
        unit: 'Box / Kotak',
        notes: 'Generik'
      },
      {
        medicineId: 'med-05',
        medicineName: 'Amoxsan 125mg/5ml Sirup',
        dosageForm: 'Sirup Kering 60 ml',
        qty: 15,
        unit: 'Botol',
        notes: 'Paten'
      }
    ]
  }
];

export default function SuratPesananPbfView({
  medicines,
  stocks,
  userName,
  systemDate,
  facilityMode = 'apotek_komersil',
  facilityTitle = 'SIM-APOTEK • Sistem Informasi Manajemen & Kasir Apotek',
  onConvertSpToReceipt,
  onNotify
}: SuratPesananPbfViewProps) {
  const isCommercialMode = facilityMode === 'apotek_komersil';

  const [orders, setOrders] = useState<PurchaseOrderPbf[]>(() => {
    try {
      const raw = localStorage.getItem(SP_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return INITIAL_SAMPLE_SPS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SP_STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  // Pharmacy & APJ Identity Profile
  const [pharmacyProfile, setPharmacyProfile] = useState(() => {
    try {
      const raw = localStorage.getItem(PHARMACY_PROFILE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {
      pharmacyName: isCommercialMode ? 'Apotek Sehat Mandiri' : 'Instalasi Farmasi Puskesmas',
      siaNo: 'SIA: 503/018/APT-DINKES/2026',
      pharmacyAddress: 'Jl. Bau Massepe No. 45, Kota Parepare',
      apjName: userName.toLowerCase().includes('apt') ? userName : 'apt. Ami Rahmawati, S.Farm.',
      sipaNo: 'SIPA: 446/092/SIPA-APT/2026'
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(PHARMACY_PROFILE_STORAGE_KEY, JSON.stringify(pharmacyProfile));
    } catch {
      // ignore
    }
  }, [pharmacyProfile]);

  // Form states
  const [showCreateForm, setShowCreateForm] = useState<boolean>(true);
  const [spCategory, setSpCategory] = useState<SpPbfCategory>('Reguler');
  const [spNo, setSpNo] = useState<string>(() =>
    buildSpNumber(orders.length + 1, 'Reguler', systemDate)
  );
  const [spDate, setSpDate] = useState<string>(systemDate);
  const [pbfName, setPbfName] = useState<string>(COMMON_PBF_LIST[0].name);
  const [pbfAddress, setPbfAddress] = useState<string>(COMMON_PBF_LIST[0].address);
  const [pbfPhone, setPbfPhone] = useState<string>(COMMON_PBF_LIST[0].phone);
  const [spNotes, setSpNotes] = useState<string>(
    'Mohon dikirimkan sediaan dengan masa kedaluwarsa (ED) minimal 18 bulan.'
  );
  const [spItems, setSpItems] = useState<SpPbfItem[]>([]);

  // Item line state
  const [selectedMedId, setSelectedMedId] = useState<string>('');
  const [customMedName, setCustomMedName] = useState<string>('');
  const [dosageFormInput, setDosageFormInput] = useState<string>('');
  const [activeIngredientInput, setActiveIngredientInput] = useState<string>('');
  const [itemQty, setItemQty] = useState<number>(5);
  const [itemUnit, setItemUnit] = useState<string>('Box / Kotak');
  const [itemNote, setItemNote] = useState<string>('');

  // Active Preview / Print modal
  const [activePreviewSp, setActivePreviewSp] = useState<PurchaseOrderPbf | null>(null);

  const activeUnitStock = stocks.ruang_farmasi || stocks.gudang || {};

  // Low stock medicines suggestion (< 100 units)
  const lowStockMedicines = useMemo(() => {
    return medicines
      .map((m) => ({
        med: m,
        currentStock: Number(activeUnitStock[m.id]?.total || 0)
      }))
      .filter((x) => x.currentStock <= 100)
      .sort((a, b) => a.currentStock - b.currentStock);
  }, [medicines, activeUnitStock]);

  const handleCategoryChange = (cat: SpPbfCategory) => {
    setSpCategory(cat);
    setSpNo(buildSpNumber(orders.length + 1, cat, spDate));
  };

  const handlePbfNameChange = (val: string) => {
    setPbfName(val);
    const matched = COMMON_PBF_LIST.find((p) => p.name.toLowerCase() === val.toLowerCase());
    if (matched) {
      setPbfAddress(matched.address);
      setPbfPhone(matched.phone);
    }
  };

  const handleSelectMedicine = (medId: string) => {
    setSelectedMedId(medId);
    const m = medicines.find((x) => x.id === medId);
    if (m) {
      setCustomMedName(m.name);
      setDosageFormInput(`${m.unit} (${m.type === 'paten' ? 'Paten/Bermerk' : 'Generik'})`);
      if (m.unit === 'Botol' || m.unit === 'Ampul' || m.unit === 'Vial') {
        setItemUnit('Box / Kotak');
      } else {
        setItemUnit('Box / Kotak');
      }
    }
  };

  const handleAddSpItem = () => {
    const finalName = customMedName.trim();
    if (!finalName || itemQty <= 0) {
      onNotify?.('warning', 'Pilih atau ketik nama obat/BMHP serta jumlah pesanan minimal 1.');
      return;
    }
    setSpItems((prev) => [
      ...prev,
      {
        medicineId: selectedMedId || undefined,
        medicineName: finalName,
        activeIngredient: activeIngredientInput.trim() || undefined,
        dosageForm: dosageFormInput.trim() || undefined,
        qty: itemQty,
        unit: itemUnit,
        notes: itemNote.trim() || undefined
      }
    ]);
    setSelectedMedId('');
    setCustomMedName('');
    setDosageFormInput('');
    setActiveIngredientInput('');
    setItemQty(5);
    setItemNote('');
  };

  const handleAddLowStockItem = (med: Medicine, currentStock: number) => {
    if (spItems.some((i) => i.medicineId === med.id || i.medicineName === med.name)) {
      onNotify?.('info', `${med.name} sudah ada di daftar Surat Pesanan.`);
      return;
    }
    setSpItems((prev) => [
      ...prev,
      {
        medicineId: med.id,
        medicineName: med.name,
        dosageForm: `${med.unit} (${med.type === 'paten' ? 'Bermerk' : 'Generik'})`,
        qty: currentStock === 0 ? 10 : 5,
        unit: 'Box / Kotak',
        notes: `Restock (Sisa stok: ${currentStock} ${med.unit})`
      }
    ]);
  };

  const handleSaveSp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pbfName.trim()) {
      onNotify?.('error', 'Mohon isi Nama PBF Tujuan.');
      return;
    }
    if (spItems.length === 0) {
      onNotify?.('warning', 'Mohon tambahkan minimal 1 item obat/BMHP ke dalam Surat Pesanan (SP).');
      return;
    }

    const newSp: PurchaseOrderPbf = {
      id: `SP-${spDate.replace(/-/g, '')}-${String(orders.length + 1).padStart(3, '0')}`,
      spNo: spNo.trim(),
      date: spDate,
      category: spCategory,
      pbfName: pbfName.trim(),
      pbfAddress: pbfAddress.trim() || undefined,
      pbfPhone: pbfPhone.trim() || undefined,
      pharmacyName: pharmacyProfile.pharmacyName,
      siaNo: pharmacyProfile.siaNo,
      pharmacyAddress: pharmacyProfile.pharmacyAddress,
      apjName: pharmacyProfile.apjName,
      sipaNo: pharmacyProfile.sipaNo,
      items: spItems,
      status: 'Dikirim ke PBF',
      notes: spNotes.trim() || undefined,
      timestamp: new Date().toISOString()
    };

    setOrders((prev) => [newSp, ...prev]);
    setSpItems([]);
    setSpNo(buildSpNumber(orders.length + 2, spCategory, spDate));
    setActivePreviewSp(newSp);
    onNotify?.(
      'success',
      `Surat Pesanan ${newSp.spNo} ke ${newSp.pbfName} berhasil dibuat! Siap dicetak atau dikirim sebagai file PDF/Excel/WA.`
    );
  };

  // Generate PDF Document for SP
  const createSpPdfDoc = (sp: PurchaseOrderPbf): jsPDF => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();

    // Letterhead / Kop Apotek
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(sp.pharmacyName.toUpperCase(), pageW / 2, 16, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`${sp.siaNo}  |  APJ: ${sp.apjName} (${sp.sipaNo})`, pageW / 2, 21.5, {
      align: 'center'
    });
    doc.text(sp.pharmacyAddress, pageW / 2, 26.5, { align: 'center' });

    doc.setLineWidth(0.6);
    doc.line(15, 30, pageW - 15, 30);
    doc.setLineWidth(0.2);
    doc.line(15, 31, pageW - 15, 31);

    // Title
    const titleMap: Record<SpPbfCategory, string> = {
      Reguler: 'SURAT PESANAN OBAT / SEDIAAN FARMASI',
      Prekursor: 'SURAT PESANAN OBAT MENGANDUNG PREKURSOR FARMASI',
      OOT: 'SURAT PESANAN OBAT-OBATAN TERTENTU (OOT)',
      Psikotropika: 'SURAT PESANAN PSIKOTROPIKA',
      Narkotika: 'SURAT PESANAN NARKOTIKA',
      'BMHP / Alkes': 'SURAT PESANAN ALAT KESEHATAN & BMHP'
    };

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(titleMap[sp.category] || 'SURAT PESANAN OBAT', pageW / 2, 39, { align: 'center' });

    doc.setFontSize(10);
    doc.text(`Nomor SP: ${sp.spNo}`, pageW / 2, 44.5, { align: 'center' });

    // Applicant & PBF Block
    let y = 53;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('Yang bertanda tangan di bawah ini:', 15, y);
    y += 5.5;
    doc.text('Nama Apoteker (APJ)', 18, y);
    doc.text(`: ${sp.apjName}`, 60, y);
    y += 5;
    doc.text('Nomor SIPA', 18, y);
    doc.text(`: ${sp.sipaNo}`, 60, y);
    y += 5;
    doc.text('Nama Sarana / Apotek', 18, y);
    doc.text(`: ${sp.pharmacyName} (${sp.siaNo})`, 60, y);
    y += 7;

    doc.text('Mengajukan pesanan sediaan farmasi / alat kesehatan kepada:', 15, y);
    y += 5.5;
    doc.setFont('helvetica', 'bold');
    doc.text('Nama PBF / Distributor', 18, y);
    doc.text(`: ${sp.pbfName}`, 60, y);
    doc.setFont('helvetica', 'normal');
    if (sp.pbfAddress) {
      y += 5;
      doc.text('Alamat PBF', 18, y);
      doc.text(`: ${sp.pbfAddress}`, 60, y);
    }
    y += 7;
    doc.text('Adapun rincian sediaan farmasi / BMHP yang dipesan adalah sebagai berikut:', 15, y);
    y += 4;

    // Table Header
    const colX = {
      no: 15,
      name: 24,
      form: 92,
      qty: 132,
      terbilang: 158,
      end: pageW - 15
    };

    doc.setFillColor(241, 245, 249);
    doc.rect(colX.no, y, colX.end - colX.no, 8, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.rect(colX.no, y, colX.end - colX.no, 8, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('No', colX.no + 2, y + 5.3);
    doc.text('Nama Sediaan Obat / BMHP', colX.name + 2, y + 5.3);
    doc.text('Bentuk / Kekuatan', colX.form + 2, y + 5.3);
    doc.text('Jumlah & Satuan', colX.qty + 2, y + 5.3);
    doc.text('Terbilang', colX.terbilang + 2, y + 5.3);
    y += 8;

    doc.setFont('helvetica', 'normal');
    sp.items.forEach((it, idx) => {
      const rowH = 8.5;
      if (y + rowH > 245) {
        doc.addPage();
        y = 20;
      }
      doc.rect(colX.no, y, colX.end - colX.no, rowH, 'S');
      doc.text(String(idx + 1), colX.no + 2.5, y + 5.5);
      const medLabel = it.activeIngredient
        ? `${it.medicineName} (${it.activeIngredient})`
        : it.medicineName;
      doc.text(medLabel.slice(0, 38), colX.name + 2, y + 5.5);
      doc.text((it.dosageForm || '-').slice(0, 22), colX.form + 2, y + 5.5);
      doc.setFont('helvetica', 'bold');
      doc.text(`${it.qty} ${it.unit}`, colX.qty + 2, y + 5.5);
      doc.setFont('helvetica', 'italic');
      doc.text(`${angkaKeTerbilang(it.qty)} ${it.unit.split('/')[0].trim()}`, colX.terbilang + 2, y + 5.5);
      doc.setFont('helvetica', 'normal');
      y += rowH;
    });

    y += 6;
    if (sp.notes) {
      doc.setFontSize(8.5);
      doc.text(`Catatan: ${sp.notes}`, 15, y);
      y += 7;
    }

    // Signature block
    y = Math.max(y + 4, 215);
    if (y > 245) {
      doc.addPage();
      y = 35;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('Penerima Pesanan (PBF),', 22, y + 5);
    doc.text('_____________________________', 18, y + 28);
    doc.setFontSize(8);
    doc.text('Tanda Tangan & Stempel PBF', 22, y + 33);

    doc.setFontSize(9.5);
    doc.text(`Parepare, ${sp.date}`, pageW - 75, y);
    doc.text('Apoteker Penanggung Jawab,', pageW - 75, y + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(sp.apjName, pageW - 75, y + 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(sp.sipaNo, pageW - 75, y + 33);

    return doc;
  };

  const handleDownloadPdfSp = (sp: PurchaseOrderPbf) => {
    try {
      const doc = createSpPdfDoc(sp);
      const safeNo = sp.spNo.replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`Surat_Pesanan_PBF_${safeNo}.pdf`);
      onNotify?.('success', `File PDF Surat Pesanan (${sp.spNo}) berhasil diunduh.`);
    } catch (e: any) {
      onNotify?.('error', 'Gagal membuat file PDF: ' + (e?.message || e));
    }
  };

  const handleDownloadExcelSp = (sp: PurchaseOrderPbf) => {
    try {
      const rows = [
        [sp.pharmacyName.toUpperCase()],
        [`${sp.siaNo} • APJ: ${sp.apjName} (${sp.sipaNo})`],
        [sp.pharmacyAddress],
        [],
        [`SURAT PESANAN (${sp.category.toUpperCase()})`],
        [`Nomor SP: ${sp.spNo}`, '', `Tanggal: ${sp.date}`],
        [`Kepada PBF: ${sp.pbfName}`],
        [`Alamat PBF: ${sp.pbfAddress || '-'}`],
        [],
        ['No.', 'Nama Obat / BMHP', 'Zat Aktif', 'Bentuk / Kekuatan', 'Jumlah', 'Satuan', 'Terbilang', 'Keterangan'],
        ...sp.items.map((it, idx) => [
          idx + 1,
          it.medicineName,
          it.activeIngredient || '-',
          it.dosageForm || '-',
          it.qty,
          it.unit,
          `${angkaKeTerbilang(it.qty)} ${it.unit}`,
          it.notes || '-'
        ]),
        [],
        ['Catatan:', sp.notes || '-'],
        [],
        ['', '', '', '', '', `Parepare, ${sp.date}`],
        ['', '', '', '', '', 'Apoteker Penanggung Jawab'],
        [],
        ['', '', '', '', '', sp.apjName],
        ['', '', '', '', '', sp.sipaNo]
      ];
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Surat_Pesanan_PBF');
      const safeNo = sp.spNo.replace(/[^a-zA-Z0-9_-]/g, '_');
      XLSX.writeFile(wb, `Surat_Pesanan_PBF_${safeNo}.xlsx`);
      onNotify?.('success', `File Excel Surat Pesanan (${sp.spNo}) berhasil diunduh.`);
    } catch (e: any) {
      onNotify?.('error', 'Gagal membuat file Excel: ' + (e?.message || e));
    }
  };

  // Kirim File PDF menggunakan Web Share API (atau unduh file + kirim pesan ke WA PBF)
  const handleSendFileSp = async (sp: PurchaseOrderPbf) => {
    try {
      const doc = createSpPdfDoc(sp);
      const pdfBlob = doc.output('blob');
      const safeNo = sp.spNo.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `Surat_Pesanan_PBF_${safeNo}.pdf`;
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

      const shareText = [
        `*SURAT PESANAN OBAT / BMHP (${sp.category.toUpperCase()})*`,
        `No. SP: *${sp.spNo}*`,
        `Tanggal: ${sp.date}`,
        `Dari: *${sp.pharmacyName}* (${sp.siaNo})`,
        `APJ: ${sp.apjName} (${sp.sipaNo})`,
        `Kepada Yth: *${sp.pbfName}*`,
        '',
        '*Rincian Pesanan:*',
        ...sp.items.map(
          (it, idx) =>
            `${idx + 1}. *${it.medicineName}* — *${it.qty} ${it.unit}* (${angkaKeTerbilang(it.qty)} ${it.unit})`
        ),
        '',
        sp.notes ? `Catatan: _${sp.notes}_` : '',
        'Terlampir file resmi Surat Pesanan (PDF).'
      ]
        .filter(Boolean)
        .join('\n');

      const navAny = navigator as any;
      if (navAny.canShare && navAny.canShare({ files: [pdfFile] })) {
        await navAny.share({
          title: `Surat Pesanan ${sp.spNo} - ${sp.pharmacyName}`,
          text: shareText,
          files: [pdfFile]
        });
        onNotify?.('success', `File PDF Surat Pesanan ${sp.spNo} berhasil dibagikan!`);
        return;
      }

      // Fallback untuk browser desktop: unduh file PDF secara otomatis & salin teks SP ke clipboard
      doc.save(fileName);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText).catch(() => {});
      }
      onNotify?.(
        'success',
        `File PDF "${fileName}" telah diunduh otomatis dan rincian teks SP telah disalin ke Clipboard untuk dilampirkan ke WhatsApp / Email PBF!`
      );
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        onNotify?.('error', 'Gagal mengirim file SP: ' + (e?.message || e));
      }
    }
  };

  // Cetak lembar resmi Surat Pesanan
  const handlePrintOfficialSp = (sp: PurchaseOrderPbf) => {
    setActivePreviewSp(sp);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <div className="space-y-6" id="sp-pbf-container">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-extrabold uppercase tracking-wider mb-1">
            <Sparkles className="w-3 h-3" /> Pengadaan & Pemesanan Resmi Apotek ke PBF
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-slate-900 font-display">
            Surat Pesanan (SP) Obat & BMHP ke PBF
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Buat Surat Pesanan resmi (Reguler, Prekursor, OOT, Psikotropika, Narkotika, Alkes), cetak lembar resmi bertanda tangan APJ, atau kirim file PDF/Excel langsung ke PBF.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Sembunyikan Form SP' : 'Buat Surat Pesanan (SP) Baru'}
        </button>
      </div>

      {/* Low Stock Quick Restock Strip */}
      {lowStockMedicines.length > 0 && showCreateForm && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2.5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Rekomendasi Restock Cepat: {lowStockMedicines.length} Item Stok Menipis (&le; 100 satuan)
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                lowStockMedicines.forEach(({ med, currentStock }) =>
                  handleAddLowStockItem(med, currentStock)
                );
                onNotify?.('info', 'Seluruh item stok menipis telah dimasukkan ke draf Surat Pesanan.');
              }}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition"
            >
              + Masukkan Semua ke SP
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {lowStockMedicines.slice(0, 10).map(({ med, currentStock }) => (
              <button
                key={med.id}
                type="button"
                onClick={() => handleAddLowStockItem(med, currentStock)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-200 text-[11px] font-semibold text-slate-800 transition"
              >
                <span>{med.name}</span>
                <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 font-mono text-[10px] font-bold">
                  Sisa: {currentStock} {med.unit}
                </span>
                <Plus className="w-3 h-3 text-amber-700" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CREATE SP FORM */}
      {showCreateForm && (
        <form
          onSubmit={handleSaveSp}
          className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-5 print:hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              Form Pembuatan Surat Pesanan (SP) ke PBF
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {(
                ['Reguler', 'Prekursor', 'OOT', 'Psikotropika', 'Narkotika', 'BMHP / Alkes'] as SpPbfCategory[]
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategoryChange(cat)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all ${
                    spCategory === cat
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50'
                  }`}
                >
                  SP {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Section 1: SP Metadata & PBF Target */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Nomor Surat Pesanan (SP)
              </label>
              <input
                type="text"
                required
                value={spNo}
                onChange={(e) => setSpNo(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold text-slate-800 bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Tanggal Surat Pesanan
              </label>
              <input
                type="date"
                required
                value={spDate}
                onChange={(e) => setSpDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono text-slate-800 bg-white"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-indigo-800 mb-1">
                Nama PBF / Distributor Tujuan (Bisa Pilih atau Ketik Manual)
              </label>
              <input
                type="text"
                required
                list="sp-pbf-datalist"
                value={pbfName}
                onChange={(e) => handlePbfNameChange(e.target.value)}
                placeholder="Ketik atau pilih Nama PBF..."
                className="w-full rounded-xl border-2 border-indigo-300 bg-indigo-50/30 focus:bg-white px-3 py-2 text-xs font-bold text-slate-900"
              />
              <datalist id="sp-pbf-datalist">
                {COMMON_PBF_LIST.map((p) => (
                  <option key={p.name} value={p.name} />
                ))}
              </datalist>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Alamat / Cabang PBF
              </label>
              <input
                type="text"
                value={pbfAddress}
                onChange={(e) => setPbfAddress(e.target.value)}
                placeholder="Contoh: Kawasan Industri KIMA, Makassar"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                No. WhatsApp Sales / Admin PBF
              </label>
              <input
                type="text"
                value={pbfPhone}
                onChange={(e) => setPbfPhone(e.target.value)}
                placeholder="Contoh: 628114440001"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono text-slate-800 bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Apoteker Penanggung Jawab (APJ)
              </label>
              <input
                type="text"
                required
                value={pharmacyProfile.apjName}
                onChange={(e) =>
                  setPharmacyProfile((p: any) => ({ ...p, apjName: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 bg-white"
              />
            </div>
          </div>

          {/* Collapsible / Compact Pharmacy SIA & SIPA Identity Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Nama Apotek / Sarana Pemesan
              </label>
              <input
                type="text"
                value={pharmacyProfile.pharmacyName}
                onChange={(e) =>
                  setPharmacyProfile((p: any) => ({ ...p, pharmacyName: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Nomor SIA Apotek
              </label>
              <input
                type="text"
                value={pharmacyProfile.siaNo}
                onChange={(e) =>
                  setPharmacyProfile((p: any) => ({ ...p, siaNo: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-700"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Nomor SIPA Apoteker
              </label>
              <input
                type="text"
                value={pharmacyProfile.sipaNo}
                onChange={(e) =>
                  setPharmacyProfile((p: any) => ({ ...p, sipaNo: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-700"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Alamat Apotek
              </label>
              <input
                type="text"
                value={pharmacyProfile.pharmacyAddress}
                onChange={(e) =>
                  setPharmacyProfile((p: any) => ({ ...p, pharmacyAddress: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              />
            </div>
          </div>

          {/* Section 2: Add Items to SP */}
          <div className="bg-indigo-50/40 border border-indigo-100 rounded-xl p-4 space-y-3">
            <div className="text-xs font-bold text-indigo-950 uppercase tracking-wider">
              Tambah Item Obat / BMHP yang Dipesan ke PBF
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
              <div className="lg:col-span-3">
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Pilih dari Master Obat (Opsional)
                </label>
                <select
                  value={selectedMedId}
                  onChange={(e) => handleSelectMedicine(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
                >
                  <option value="">-- Pilih Master / Ketik Manual --</option>
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (Stok: {activeUnitStock[m.id]?.total || 0} {m.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Nama Sediaan Obat / BMHP
                </label>
                <input
                  type="text"
                  value={customMedName}
                  onChange={(e) => setCustomMedName(e.target.value)}
                  placeholder="Ketik nama obat yang dipesan..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Bentuk / Kekuatan
                </label>
                <input
                  type="text"
                  value={dosageFormInput}
                  onChange={(e) => setDosageFormInput(e.target.value)}
                  placeholder="Mis: Tablet 500 mg"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
                />
              </div>

              <div className="lg:col-span-1">
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Jumlah
                </label>
                <input
                  type="number"
                  min={1}
                  value={itemQty || ''}
                  onChange={(e) => setItemQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono font-bold text-slate-900 text-center"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Satuan Pesan
                </label>
                <select
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
                >
                  {SP_ORDER_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-1">
                <button
                  type="button"
                  onClick={handleAddSpItem}
                  className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs py-2 px-3 transition flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah
                </button>
              </div>
            </div>

            {spCategory !== 'Reguler' && spCategory !== 'BMHP / Alkes' && (
              <div className="pt-1">
                <label className="block text-[10px] font-bold text-indigo-800 uppercase mb-1">
                  Kandungan Zat Aktif ({spCategory}) — Wajib untuk SP {spCategory}
                </label>
                <input
                  type="text"
                  value={activeIngredientInput}
                  onChange={(e) => setActiveIngredientInput(e.target.value)}
                  placeholder="Contoh: Pseudoephedrine HCl 30 mg / Dextromethorphan HBr 15 mg / Diazepam 2 mg"
                  className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs text-slate-800"
                />
              </div>
            )}

            {/* Staged SP Items Table */}
            {spItems.length > 0 && (
              <div className="border border-slate-200 rounded-xl bg-white overflow-x-auto mt-3">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                    <tr>
                      <th className="p-2.5 w-10">No</th>
                      <th className="p-2.5">Nama Obat / BMHP</th>
                      <th className="p-2.5">Bentuk & Kekuatan</th>
                      <th className="p-2.5 text-center">Jumlah Pesanan</th>
                      <th className="p-2.5">Terbilang (Otomatis)</th>
                      <th className="p-2.5 text-center w-14">Hapus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {spItems.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2.5 font-mono text-slate-500">{idx + 1}</td>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{it.medicineName}</div>
                          {it.activeIngredient && (
                            <div className="text-[10px] text-indigo-700 font-semibold">
                              Zat Aktif: {it.activeIngredient}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-slate-600">{it.dosageForm || '-'}</td>
                        <td className="p-2.5 text-center font-mono font-extrabold text-indigo-800">
                          {it.qty} {it.unit}
                        </td>
                        <td className="p-2.5 italic text-slate-600">
                          ({angkaKeTerbilang(it.qty)} {it.unit.split('/')[0].trim()})
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => setSpItems((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-500 hover:text-rose-700"
                          >
                            <Trash2 className="w-4 h-4 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <input
              type="text"
              value={spNotes}
              onChange={(e) => setSpNotes(e.target.value)}
              placeholder="Catatan tambahan pada SP..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              Simpan & Siapkan Cetak / Kirim File SP
            </button>
          </div>
        </form>
      )}

      {/* SP HISTORY & ACTION LIST */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs print:hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h4 className="font-bold text-slate-800 text-sm">
              Daftar Surat Pesanan (SP) ke PBF ({orders.length} Dokumen)
            </h4>
            <p className="text-xs text-slate-500">
              Cetak lembar SP resmi, unduh PDF/Excel, kirim file ke PBF, atau tarik ke Penerimaan Faktur saat barang tiba.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[880px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
              <tr>
                <th className="p-3.5">No. Surat Pesanan & Tgl</th>
                <th className="p-3.5">Jenis SP</th>
                <th className="p-3.5">Nama PBF Tujuan</th>
                <th className="p-3.5">Rincian Item Dipesan</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Cetak & Kirim File SP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((sp) => (
                <tr key={sp.id} className="hover:bg-slate-50/80">
                  <td className="p-3.5">
                    <div className="font-mono font-bold text-slate-900">{sp.spNo}</div>
                    <div className="text-[11px] text-slate-500">
                      Tgl: {sp.date} • APJ: {sp.apjName}
                    </div>
                  </td>
                  <td className="p-3.5">
                    <span className="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      SP {sp.category}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-800">{sp.pbfName}</div>
                    {sp.pbfAddress && (
                      <div className="text-[10px] text-slate-500 truncate max-w-xs">{sp.pbfAddress}</div>
                    )}
                  </td>
                  <td className="p-3.5">
                    <div className="space-y-0.5">
                      {sp.items.map((it, i) => (
                        <div key={i} className="text-[11px] text-slate-700">
                          • <b>{it.medicineName}</b>: {it.qty} {it.unit}
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        sp.status === 'Selesai (Faktur Masuk)'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-sky-50 text-sky-700 border border-sky-200'
                      }`}
                    >
                      {sp.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActivePreviewSp(sp)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1"
                        title="Lihat & Cetak Lembar Resmi SP"
                      >
                        <Printer className="w-3.5 h-3.5 text-slate-600" /> Cetak SP
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdfSp(sp)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] inline-flex items-center gap-1"
                        title="Unduh File PDF Resmi Surat Pesanan"
                      >
                        <Download className="w-3.5 h-3.5" /> File PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadExcelSp(sp)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold text-[11px] inline-flex items-center gap-1"
                        title="Unduh File Excel Surat Pesanan"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendFileSp(sp)}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] inline-flex items-center gap-1 shadow-2xs"
                        title="Kirim / Bagikan File PDF Surat Pesanan ke PBF"
                      >
                        <Share2 className="w-3.5 h-3.5" /> Kirim File
                      </button>
                      {onConvertSpToReceipt && (
                        <button
                          type="button"
                          onClick={() => {
                            setOrders((prev) =>
                              prev.map((o) =>
                                o.id === sp.id ? { ...o, status: 'Selesai (Faktur Masuk)' } : o
                              )
                            );
                            onConvertSpToReceipt(sp);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-bold text-[11px] inline-flex items-center gap-1"
                          title="Tarik pesanan ini ke form Penerimaan Faktur saat barang datang"
                        >
                          Terima Faktur <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setOrders((prev) => prev.filter((o) => o.id !== sp.id))
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Hapus SP"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* OFFICIAL PRINT & PREVIEW MODAL FOR SURAT PESANAN (SP) */}
      {activePreviewSp && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 p-4 flex items-center justify-center overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-5 max-h-[92dvh] overflow-y-auto">
            {/* Toolbar (hidden when printing) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 print:hidden">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pratinjau Cetak & Kirim File Surat Pesanan (SP) ke PBF
                </h3>
                <p className="text-xs text-slate-500">
                  Format resmi BPOM/Kemenkes lengkap dengan jumlah angka & huruf terbilang.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPdfSp(activePreviewSp)}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExcelSp(activePreviewSp)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Unduh Excel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSendFileSp(activePreviewSp)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" /> Kirim File PDF
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintOfficialSp(activePreviewSp)}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => setActivePreviewSp(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Official Printable SP Sheet */}
            <div className="border border-slate-300 rounded-xl p-6 sm:p-8 bg-white text-slate-900 space-y-5 font-sans">
              {/* Kop Apotek */}
              <div className="text-center border-b-2 border-slate-900 pb-3">
                <div className="text-lg font-black tracking-wide uppercase">
                  {activePreviewSp.pharmacyName}
                </div>
                <div className="text-xs font-semibold text-slate-700 mt-0.5">
                  {activePreviewSp.siaNo} • Apoteker Penanggung Jawab: {activePreviewSp.apjName} ({activePreviewSp.sipaNo})
                </div>
                <div className="text-xs text-slate-600">{activePreviewSp.pharmacyAddress}</div>
              </div>

              {/* Title */}
              <div className="text-center space-y-1">
                <div className="text-sm font-black uppercase underline decoration-slate-800">
                  SURAT PESANAN {activePreviewSp.category === 'Reguler' ? 'OBAT / SEDIAAN FARMASI' : activePreviewSp.category.toUpperCase()}
                </div>
                <div className="text-xs font-mono font-bold">
                  Nomor SP: {activePreviewSp.spNo}
                </div>
              </div>

              {/* Identitas APJ & PBF */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-700 uppercase text-[10px]">
                    Pemesan (Apoteker Penanggung Jawab):
                  </div>
                  <div>
                    Nama APJ: <b>{activePreviewSp.apjName}</b>
                  </div>
                  <div>No. SIPA: {activePreviewSp.sipaNo}</div>
                  <div>
                    Sarana: <b>{activePreviewSp.pharmacyName}</b>
                  </div>
                </div>
                <div className="space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-700 uppercase text-[10px]">
                    Kepada Yth. PBF / Distributor:
                  </div>
                  <div className="font-bold text-sm text-slate-900">
                    {activePreviewSp.pbfName}
                  </div>
                  <div>Alamat: {activePreviewSp.pbfAddress || '-'}</div>
                  {activePreviewSp.pbfPhone && <div>Kontak/WA: {activePreviewSp.pbfPhone}</div>}
                </div>
              </div>

              {/* Items Table */}
              <div>
                <p className="text-xs text-slate-700 mb-2">
                  Mohon dikirimkan sediaan farmasi / BMHP untuk kebutuhan pelayanan apotek sebagai berikut:
                </p>
                <table className="w-full text-left border-collapse border border-slate-400 text-xs">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="border border-slate-400 p-2 w-10 text-center">No</th>
                      <th className="border border-slate-400 p-2">Nama Sediaan Obat / BMHP</th>
                      <th className="border border-slate-400 p-2">Bentuk / Kekuatan</th>
                      <th className="border border-slate-400 p-2 text-center">Jumlah & Satuan</th>
                      <th className="border border-slate-400 p-2">Terbilang</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activePreviewSp.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-400 p-2 text-center font-mono">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-400 p-2 font-bold">
                          {it.medicineName}
                          {it.activeIngredient && (
                            <span className="block text-[10px] font-normal text-slate-600">
                              Zat Aktif: {it.activeIngredient}
                            </span>
                          )}
                        </td>
                        <td className="border border-slate-400 p-2">{it.dosageForm || '-'}</td>
                        <td className="border border-slate-400 p-2 text-center font-mono font-bold">
                          {it.qty} {it.unit}
                        </td>
                        <td className="border border-slate-400 p-2 italic">
                          {angkaKeTerbilang(it.qty)} {it.unit.split('/')[0].trim()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {activePreviewSp.notes && (
                <div className="text-xs text-slate-600 italic">
                  Catatan: {activePreviewSp.notes}
                </div>
              )}

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-6 pt-6 text-xs">
                <div className="text-center space-y-14">
                  <div>
                    <div className="text-slate-500">Diterima oleh PBF,</div>
                    <div className="font-semibold">{activePreviewSp.pbfName}</div>
                  </div>
                  <div>
                    <div className="border-b border-slate-400 w-48 mx-auto" />
                    <div className="text-[10px] text-slate-500 mt-1">
                      Tanda Tangan & Stempel PBF
                    </div>
                  </div>
                </div>
                <div className="text-center space-y-14">
                  <div>
                    <div>Parepare, {activePreviewSp.date}</div>
                    <div className="font-semibold">Apoteker Penanggung Jawab,</div>
                  </div>
                  <div>
                    <div className="font-bold underline">{activePreviewSp.apjName}</div>
                    <div className="text-[11px] text-slate-600">{activePreviewSp.sipaNo}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
