/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef } from 'react';
import { Medicine, Prescription, PrescriptionItem, StockStore, FacilityMode } from '../types';
import { FileText, Plus, Search, Trash2, CheckCircle, Database, AlertCircle, ShoppingBag, Eye, Calendar, Edit, X, ArrowRight, ArrowDownLeft, Pill, Upload, UserRound, Stethoscope, Layers, RefreshCw, Sparkles, CheckSquare } from 'lucide-react';
import * as XLSX from 'xlsx';
import { supabase } from '../firebase';

interface ApotekPasienViewProps {
  medicines: Medicine[];
  prescriptions: Prescription[];
  stocks: StockStore;
  facilityMode?: FacilityMode;
  onAddPrescription: (prescription: Prescription) => void;
  onDeletePrescription?: (rxId: string) => void;
  onUpdatePrescription?: (rxId: string, updatedRx: Prescription) => void;
  activeRole?: string;
  systemDate: string;
  onNotify?: (type: 'success' | 'error' | 'warning' | 'info', message: string) => void;
  onNavigateChange?: (view: string) => void;
}

interface EPuskesmasStagedItem {
  medicineId: string;
  medicineName: string;
  unit: string;
  poliSource: string;
  patientCount: number;
  accumulatedQty: number;
}

export default function ApotekPasienView({
  medicines,
  prescriptions,
  stocks,
  facilityMode = 'puskesmas',
  onAddPrescription,
  onDeletePrescription,
  onUpdatePrescription,
  activeRole,
  systemDate,
  onNotify,
  onNavigateChange,
}: ApotekPasienViewProps) {
  const isCommercialMode = facilityMode === 'apotek_komersil';
  // Notification helper
  const showNotice = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    if (onNotify) {
      onNotify(type, message);
    } else {
      onNotify?.('warning', message);
    }
  };
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importingExcel,setImportingExcel]=useState(false);
  const [importSummary,setImportSummary]=useState<{file:string;rows:number}|null>(null);

  // State for e-Puskesmas Accumulated Expenditure panel (Mode Puskesmas)
  const [showEPuskesmasPanel, setShowEPuskesmasPanel] = useState(!isCommercialMode);
  const [ePuskPoli, setEPuskPoli] = useState('Poli Umum (e-Puskesmas)');
  const [ePuskMedId, setEPuskMedId] = useState('');
  const [ePuskQty, setEPuskQty] = useState<number>(0);
  const [ePuskPatientCount, setEPuskPatientCount] = useState<number>(1);
  const [ePuskPasteText, setEPuskPasteText] = useState('');
  const [ePuskStagedList, setEPuskStagedList] = useState<EPuskesmasStagedItem[]>([]);

  // Parse medicine lines from e-Puskesmas text or Excel column (e.g. "Paracetamol 500mg 30; Amoxicillin 500mg 20")
  const parseAndAccumulateEPuskesmasLines = (rawLines: Array<{ text: string; poli?: string }>) => {
    const map = new Map<string, EPuskesmasStagedItem>();
    ePuskStagedList.forEach((it) => map.set(`${it.medicineId}__${it.poliSource}`, { ...it }));

    let matchedRows = 0;
    rawLines.forEach(({ text, poli }) => {
      const chunks = String(text || '')
        .split(/[\n;|]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      chunks.forEach((chunk) => {
        const lower = chunk.toLowerCase();
        const med = medicines.find((m) => {
          const baseName = m.name.toLowerCase().split('(')[0].trim();
          const firstWord = baseName.split(/\s+/)[0];
          return lower.includes(baseName) || (firstWord.length >= 4 && lower.includes(firstWord));
        });
        if (!med) return;
        const numMatch = chunk.match(/(\d+)\s*(tab|pcs|btl|kap|kaps|strip|amp|supp|bungkus)?$/i) || chunk.match(/\b(\d+)\b/g);
        let parsedQty = 10;
        if (Array.isArray(numMatch)) {
          const lastNum = Number(numMatch[numMatch.length - 1]);
          if (lastNum > 0 && lastNum !== 500 && lastNum !== 250) parsedQty = lastNum;
        }
        const sourcePoli = poli || ePuskPoli;
        const key = `${med.id}__${sourcePoli}`;
        const existing = map.get(key);
        if (existing) {
          existing.accumulatedQty += parsedQty;
          existing.patientCount += 1;
        } else {
          map.set(key, {
            medicineId: med.id,
            medicineName: med.name,
            unit: med.unit,
            poliSource: sourcePoli,
            patientCount: 1,
            accumulatedQty: parsedQty
          });
        }
        matchedRows++;
      });
    });

    setEPuskStagedList(Array.from(map.values()));
    return matchedRows;
  };

  const handleAddEPuskesmasManualItem = () => {
    if (!ePuskMedId || ePuskQty <= 0) {
      showNotice('warning', 'Pilih obat dan masukkan jumlah pengeluaran dari e-Puskesmas.');
      return;
    }
    const med = medicines.find((m) => m.id === ePuskMedId);
    if (!med) return;
    setEPuskStagedList((prev) => {
      const idx = prev.findIndex((x) => x.medicineId === med.id && x.poliSource === ePuskPoli);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          accumulatedQty: copy[idx].accumulatedQty + ePuskQty,
          patientCount: copy[idx].patientCount + Math.max(1, ePuskPatientCount)
        };
        return copy;
      }
      return [
        ...prev,
        {
          medicineId: med.id,
          medicineName: med.name,
          unit: med.unit,
          poliSource: ePuskPoli,
          patientCount: Math.max(1, ePuskPatientCount),
          accumulatedQty: ePuskQty
        }
      ];
    });
    setEPuskMedId('');
    setEPuskQty(0);
    setEPuskPatientCount(1);
  };

  const handleLoadSampleEPuskesmasBatch = () => {
    const sampleLines = [
      { text: 'Paracetamol 500mg 40; Amoxicillin 500mg 30; Amlodipine 5mg 20', poli: 'Poli Umum (e-Puskesmas)' },
      { text: 'Paracetamol 500mg 30; Metformin 500mg 30', poli: 'Poli Lansia / PTM (e-Puskesmas)' },
      { text: 'Amoxsan Sirup 5; Sanmol Sirup 8', poli: 'Poli KIA / MTBS (e-Puskesmas)' },
      { text: 'Amoxicillin 500mg 20; Paracetamol 500mg 20', poli: 'Poli Gigi (e-Puskesmas)' }
    ];
    const count = parseAndAccumulateEPuskesmasLines(sampleLines);
    showNotice('info', `${count} baris pengeluaran obat dari poli e-Puskesmas berhasil ditarik dan diakumulasi per item obat.`);
  };

  const handleCommitEPuskesmasAccumulation = () => {
    if (ePuskStagedList.length === 0) {
      showNotice('warning', 'Belum ada daftar akumulasi pengeluaran e-Puskesmas yang akan diposting.');
      return;
    }

    // Group by poliSource so each poli creates a clear e-Puskesmas accumulated expenditure record & deducts FEFO stock
    const groupedByPoli = new Map<string, { items: PrescriptionItem[]; totalPatients: number }>();
    ePuskStagedList.forEach((st) => {
      const cur = groupedByPoli.get(st.poliSource) || { items: [], totalPatients: 0 };
      const existingItem = cur.items.find((i) => i.medicineId === st.medicineId);
      if (existingItem) {
        existingItem.qty += st.accumulatedQty;
      } else {
        cur.items.push({
          medicineId: st.medicineId,
          qty: st.accumulatedQty,
          dosage: `Akumulasi e-Puskesmas (${st.patientCount} Kunjungan)`,
          isCompound: false
        });
      }
      cur.totalPatients += st.patientCount;
      groupedByPoli.set(st.poliSource, cur);
    });

    let totalItemsPosted = 0;
    groupedByPoli.forEach((group, poliName) => {
      const newRx: Prescription = {
        id: `EPUSK-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
        date: systemDate,
        patientName: `[AKUMULASI e-PUSKESMAS] ${poliName} (${group.totalPatients} Pasien)`,
        drName: 'Sinkronisasi e-Puskesmas',
        age: 35,
        type: poliName.toLowerCase().includes('igd') || poliName.toLowerCase().includes('inap') ? 'Rawat Inap' : 'Rawat Jalan',
        paymentType: 'JKN',
        counseling: true,
        drugInformation: true,
        items: group.items,
        timestamp: new Date().toISOString()
      };
      onAddPrescription(newRx);
      totalItemsPosted += group.items.length;
    });

    setEPuskStagedList([]);
    setEPuskPasteText('');
    showNotice(
      'success',
      `Akumulasi pengeluaran e-Puskesmas (${totalItemsPosted} item obat) berhasil diposting! Stok Ruang Farmasi otomatis terpotong dan terakumulasi ke LPLPO.`
    );
  };

  const importPatientExcel=async(file:File)=>{
    setImportingExcel(true);
    try{
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true}); const ws=wb.Sheets[wb.SheetNames[0]];
      const matrix=XLSX.utils.sheet_to_json<any[]>(ws,{header:1,defval:''}); const headerRow=matrix.findIndex(r=>String(r?.[0]||'').trim()==='No.');
      if(headerRow<0) throw new Error('Header "No." tidak ditemukan. Gunakan format Laporan Harian - Pelayanan Pasien e-Puskesmas.');
      const headers=(matrix[headerRow]||[]).map((x:any)=>String(x||'').trim()); const rows=matrix.slice(headerRow+1).filter(r=>r?.[0]!==''&&r?.[0]!=null);
      const isoDate=(v:any)=>{if(!v)return null;const d=v instanceof Date?v:new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString().slice(0,10)}; const isoTs=(v:any)=>{if(!v)return null;const d=v instanceof Date?v:new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString()};
      const val=(r:any[],h:string)=>r[headers.indexOf(h)]??''; const txt=(v:any)=>v===''||v==null?null:String(v);

      // Automatically accumulate medicine expenditures from the "Resep" and "Poli/Ruangan" columns of e-Puskesmas export!
      const ePuskRxLines: Array<{ text: string; poli?: string }> = [];
      rows.forEach((r: any[]) => {
        const rxTxt = txt(val(r, 'Resep')) || txt(val(r, 'Terapi'));
        const poliTxt = txt(val(r, 'Poli/Ruangan')) || 'Poli e-Puskesmas';
        if (rxTxt) {
          ePuskRxLines.push({ text: rxTxt, poli: `${poliTxt} (e-Puskesmas)` });
        }
      });
      if (ePuskRxLines.length > 0) {
        parseAndAccumulateEPuskesmasLines(ePuskRxLines);
        setShowEPuskesmasPanel(true);
      }

      if (supabase) {
        const payload=rows.map((r:any[],idx:number)=>({source_file:file.name,source_row:headerRow+idx+2,visit_date:isoDate(val(r,'Tanggal')),patient_name:txt(val(r,'Nama Pasien')),erm_no:txt(val(r,'No. eRM')),nik:txt(val(r,'NIK')),kk_no:txt(val(r,'No. KK')),old_rm_no:txt(val(r,'No. RM Lama')),document_rm_no:txt(val(r,'No. Dokumen RM')),gender:txt(val(r,'Jenis Kelamin')),phone:txt(val(r,'No Telp')),address:txt(val(r,'Alamat')),rt:txt(val(r,'RT')),rw:txt(val(r,'RW')),occupation:txt(val(r,'Pekerjaan')),examination_at:isoTs(val(r,'Tanggal Pemeriksaan')),village:txt(val(r,'Kelurahan')),birth_place:txt(val(r,'Tempat Lahir')),birth_date:isoDate(val(r,'Tgl.Lahir')),age_year:txt(val(r,'Umur Tahun')),age_month:txt(val(r,'Umur Bulan')),age_day:txt(val(r,'Umur Hari')),father_name:txt(val(r,'Nama Ayah')),mother_name:txt(val(r,'Nama Ibu')),visit_type:txt(val(r,'Jenis Kunjungan')),clinic_room:txt(val(r,'Poli/Ruangan')),insurance:txt(val(r,'Asuransi')),insurance_no:txt(val(r,'No. Asuransi')),abnormality:txt(val(r,'Kelainan')),doctor_name:txt(val(r,'Dokter / Tenaga Medis')),care_provider:txt(val(r,'Perawat / Bidan / Nutrisionist / Sanitarian')),soap_assessment:txt(val(r,'SOAP Assessment')),soap_subjective:txt(val(r,'SOAP Subjective')),soap_objective:txt(val(r,'SOAP Objective')),soap_planning:txt(val(r,'SOAP Planning')),chief_complaint:txt(val(r,'Keluhan Utama')),additional_complaint:txt(val(r,'Keluhan Tambahan')),illness_duration:txt(val(r,'Lama Sakit')),smoking:txt(val(r,'Merokok')),alcohol:txt(val(r,'Konsumsi Alkohol')),low_fruit_vegetable:txt(val(r,'Kurang Sayur/Buah')),therapy:txt(val(r,'Terapi')),education:txt(val(r,'Edukasi')),nursing_action:txt(val(r,'Tindakan Keperawatan')),notes:txt(val(r,'Keterangan')),rps:txt(val(r,'RPS')),rpd:txt(val(r,'RPD')),rpk:txt(val(r,'RPK')),allergy:txt(val(r,'Alergi')),consciousness:txt(val(r,'Kesadaran')),triage:txt(val(r,'Triage')),height:txt(val(r,'Tinggi')),weight:txt(val(r,'Berat Badan')),waist:txt(val(r,'Lingkar Perut')),bmi:txt(val(r,'IMT')),bmi_result:txt(val(r,'Hasil IMT')),systolic:txt(val(r,'Sistole')),diastolic:txt(val(r,'Diastole')),respiration:txt(val(r,'Nafas')),pulse:txt(val(r,'Detak Nadi')),heart_rate:txt(val(r,'Detak Jantung')),temperature:txt(val(r,'Suhu')),functional_assessment:txt(val(r,'Aktifitas Fisik dan Assessment Fungsional')),pain_scale:txt(val(r,'Skala Nyeri')),icd1:txt(val(r,'ICD-X 1')),diagnosis1:txt(val(r,'Diagnosa 1')),case_type1:txt(val(r,'Jenis Kasus 1')),icd2:txt(val(r,'ICD-X 2')),diagnosis2:txt(val(r,'Diagnosa 2')),case_type2:txt(val(r,'Jenis Kasus 2')),icd3:txt(val(r,'ICD-X 3')),diagnosis3:txt(val(r,'Diagnosa 3')),case_type3:txt(val(r,'Jenis Kasus 3')),icd4:txt(val(r,'ICD-X 4')),diagnosis4:txt(val(r,'Diagnosa 4')),case_type4:txt(val(r,'Jenis Kasus 4')),icd5:txt(val(r,'ICD-X 5')),diagnosis5:txt(val(r,'Diagnosa 5')),case_type5:txt(val(r,'Jenis Kasus 5')),procedure_text:txt(val(r,'Tindakan')),prescription_text:txt(val(r,'Resep')),pharmacist:txt(val(r,'Apoteker')),internal_referral:txt(val(r,'Pendaftaran/Rujukan Internal')),queue_duration:txt(val(r,'Lama Antrean')),examination_duration:txt(val(r,'Lama Pemeriksaan')),medication_service_duration:txt(val(r,'Lama Pelayanan Obat')),registration_officer:txt(val(r,'Petugas Pendaftaran')),raw_data:Object.fromEntries(headers.map((h,i)=>[h,r[i] instanceof Date?r[i].toISOString():r[i]]))}));
        for(let i=0;i<payload.length;i+=200){const {error}=await supabase.from('patient_service_imports').upsert(payload.slice(i,i+200),{onConflict:'source_file,source_row'});if(error)throw error;}
      }
      setImportSummary({file:file.name,rows:rows.length});showNotice('success',`${rows.length} baris e-Puskesmas berhasil diimpor & pengeluaran obat telah diakumulasi otomatis.`);
    }catch(err:any){showNotice('error','Import Excel gagal: '+(err?.message||err));}finally{setImportingExcel(false);if(importInputRef.current)importInputRef.current.value='';}
  };

  type ImportedPatient = Record<string,any>;
  const [patientLookup,setPatientLookup]=useState('');
  const [patientMatches,setPatientMatches]=useState<ImportedPatient[]>([]);
  const [patientSearching,setPatientSearching]=useState(false);
  const [selectedImportedPatient,setSelectedImportedPatient]=useState<ImportedPatient|null>(null);
  const searchImportedPatients=async(q:string)=>{
    setPatientLookup(q); setSelectedImportedPatient(null); if(!supabase||q.trim().length<2){setPatientMatches([]);return;}
    setPatientSearching(true); try{const safe=q.trim().replace(/[%_,]/g,' ');const {data,error}=await supabase.from('patient_service_imports').select('*').or(`patient_name.ilike.%${safe}%,nik.ilike.%${safe}%,erm_no.ilike.%${safe}%`).order('visit_date',{ascending:false}).limit(12);if(error)throw error;setPatientMatches(data||[]);}catch(e:any){showNotice('error','Pencarian pasien gagal: '+(e?.message||e));}finally{setPatientSearching(false);}
  };
  const applyImportedPatient=(p:ImportedPatient)=>{
    setSelectedImportedPatient(p);setPatientLookup(p.patient_name||p.nik||p.erm_no||'');setPatientMatches([]);setPatientName(p.patient_name||'');setDrName(p.doctor_name||'');setAge(parseInt(p.age_year)||0);setRxType(String(p.visit_type||'').toLowerCase().includes('inap')?'Rawat Inap':'Rawat Jalan');setPaymentType(String(p.insurance||'').toLowerCase().includes('jkn')||String(p.insurance||'').toLowerCase().includes('bpjs')?'JKN':'Umum');
    setShowForm(true); showNotice('success','Data pasien, dokter, diagnosis, resep, asuransi dan pelayanan berhasil dimuat dari hasil import Excel.');
  };

  // Prescription Form State
  const [showForm, setShowForm] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [drName, setDrName] = useState('');
  const [age, setAge] = useState<number>(0);
  const [rxType, setRxType] = useState<'Rawat Jalan' | 'Rawat Inap'>('Rawat Jalan');
  const [paymentType, setPaymentType] = useState<'JKN' | 'Umum'>('JKN');
  const [counseling, setCounseling] = useState(false);
  const [drugInformation, setDrugInformation] = useState(true);
  const [lines, setLines] = useState<PrescriptionItem[]>([]);

  // Item row form state
  const [selectedMedId, setSelectedMedId] = useState('');
  const [mSearchTerm, setMSearchTerm] = useState('');
  const [qty, setQty] = useState<number>(0);
  const [dosage, setDosage] = useState('');
  const [isCompound, setIsCompound] = useState(false);

  const filteredMedicines = useMemo(() => {
    return medicines.filter(m =>
      String(m?.name || '').toLowerCase().includes(mSearchTerm.toLowerCase()) ||
      String(m?.type || '').toLowerCase().includes(mSearchTerm.toLowerCase()) ||
      String(m?.group || '').toLowerCase().includes(mSearchTerm.toLowerCase())
    );
  }, [medicines, mSearchTerm]);

  // Search/Lookup State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDr, setSearchDr] = useState('');
  const [searchDate, setSearchDate] = useState('');

  // PRESCRIPTION EDITING ACTION STATE
  const [editingRx, setEditingRx] = useState<Prescription | null>(null);
  const [editPatientName, setEditPatientName] = useState('');
  const [editDrName, setEditDrName] = useState('');
  const [editAge, setEditAge] = useState<number>(0);
  const [editRxType, setEditRxType] = useState<'Rawat Jalan' | 'Rawat Inap'>('Rawat Jalan');
  const [editRxDate, setEditRxDate] = useState('');
  const [editLines, setEditLines] = useState<PrescriptionItem[]>([]);

  // Selected item addition inside Edit Modal
  const [editSelectedMedId, setEditSelectedMedId] = useState('');
  const [editMSearchTerm, setEditMSearchTerm] = useState('');
  const [editQty, setEditQty] = useState<number>(0);
  const [editDosage, setEditDosage] = useState('');
  const [editIsCompound, setEditIsCompound] = useState(false);

  const initiateEditRx = (rx: Prescription) => {
    setEditingRx(rx);
    setEditPatientName(rx.patientName);
    setEditDrName(rx.drName);
    setEditAge(rx.age);
    setEditRxType(rx.type);
    setEditRxDate(rx.date || systemDate);
    setEditLines([...rx.items]);
  };

  const handleAddEditLine = () => {
    if (!editSelectedMedId || editQty <= 0 || !editDosage) {
      showNotice('warning', 'Peringatan: Silakan pilih obat, tentukan jumlah, dan cara pakai dengan lengkap!');
      return;
    }

    const newLine: PrescriptionItem = {
      medicineId: editSelectedMedId,
      qty: editQty,
      dosage: editDosage,
      isCompound: editIsCompound
    };

    setEditLines([...editLines, newLine]);
    setEditSelectedMedId('');
    setEditQty(0);
    setEditDosage('');
  };

  const handleRemoveEditLine = (idx: number) => {
    setEditLines(editLines.filter((_, i) => i !== idx));
  };

  const handleSaveEditRx = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRx || !onUpdatePrescription) return;

    if (!editPatientName || !editDrName || editAge <= 0) {
      showNotice('error', 'Gagal menyimpan: Informasi pasien, usia, dan dokter tidak boleh kosong!');
      return;
    }

    if (editLines.length === 0) {
      showNotice('error', 'Gagal menyimpan: Mohon masukkan minimal 1 sediaan obat dalam resep!');
      return;
    }

    const updatedRx: Prescription = {
      ...editingRx,
      patientName: editPatientName,
      drName: editDrName,
      age: editAge,
      type: editRxType,
      date: editRxDate,
      items: editLines
    };

    onUpdatePrescription(editingRx.id, updatedRx);
    setEditingRx(null);
  };

  // Active Ruang Farmasi Stocks
  const apotekStock = useMemo(() => {
    return stocks['ruang_farmasi'] || {};
  }, [stocks]);

  const handleAddLineRow = () => {
    if (!selectedMedId || qty <= 0 || !dosage) {
      showNotice('warning', 'Peringatan: Silakan pilih obat, tentukan jumlah, dan cara pakai resep dengan lengkap!');
      return;
    }

    // Check stock limit in Apotek
    const available = apotekStock[selectedMedId]?.total || 0;
    if (qty > available) {
      const confirmForce = window.confirm(
        `Perhatian: Stok obat ini di Ruang Farmasi hanya ada ${available} pcs (Kurang ${qty - available} pcs). Tetap layani atau sesuaikan?`
      );
      if (!confirmForce) return;
    }

    const newLine: PrescriptionItem = {
      medicineId: selectedMedId,
      qty: qty,
      dosage: dosage,
      isCompound: isCompound
    };

    setLines([...lines, newLine]);
    // Reset inputs
    setSelectedMedId('');
    setMSearchTerm('');
    setQty(0);
    setDosage('');
    setIsCompound(false);
  };

  const handleRemoveLineRow = (index: number) => {
    setLines(lines.filter((_, idx) => idx !== index));
  };

  const handleSubmitPrescription = (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName || !drName || age <= 0) {
      showNotice('error', 'Gagal memproses resep: Mohon lengkapi nama pasien, umur, dan nama dokter!');
      return;
    }
    if (lines.length === 0) {
      showNotice('error', 'Gagal memproses resep: Masukkan minimal 1 item obat dalam draf resep!');
      return;
    }

    const newPrescription: Prescription = {
      id: `RX-${Date.now().toString().slice(-5)}`,
      date: systemDate,
      patientName: patientName,
      drName: drName,
      age: age,
      type: rxType,
      paymentType,
      counseling,
      drugInformation,
      items: lines,
      timestamp: new Date().toISOString()
    };

    onAddPrescription(newPrescription);
    setShowForm(false);
    
    // Clear
    setPatientName('');
    setDrName('');
    setAge(0);
    setPaymentType('JKN');
    setCounseling(false);
    setDrugInformation(true);
    setLines([]);
    showNotice('success', `Resep pasien ${newPrescription.patientName} berhasil disimpan. Sisa stok di Ruang Farmasi langsung dipotong secara real-time.`);
  };

  // Filtered prescription lookup for Doctor query
  const filteredPrescriptions = useMemo(() => {
    return prescriptions.filter(rx => {
      const matchQuery = !searchQuery || 
        rx.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        rx.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        rx.items.some(i => {
          const m = medicines.find(med => med.id === i.medicineId);
          return m && String(m?.name || '').toLowerCase().includes(searchQuery.toLowerCase());
        });

      const matchDr = !searchDr || rx.drName.toLowerCase().includes(searchDr.toLowerCase());
      const matchDate = !searchDate || rx.date === searchDate;

      return matchQuery && matchDr && matchDate;
    });
  }, [prescriptions, searchQuery, searchDr, searchDate, medicines]);

  return (
    <div className="space-y-6" id="apotek-container">
      {/* Ecosystem Visual Integration Navigator */}
      <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="bg-emerald-500 rounded p-1 text-white">
            <Pill className="w-3.5 h-3.5" />
          </div>
          <span className="font-semibold text-emerald-800">
            {isCommercialMode ? 'Alur Apotek Komersil:' : 'Alur Pelayanan Puskesmas (Tanpa Penjualan):'}
          </span>
          {!isCommercialMode && (
            <button
              onClick={() => onNavigateChange?.('ampra')}
              className="text-emerald-700 hover:text-emerald-900 border border-emerald-200 hover:bg-emerald-100 px-2 py-0.5 rounded transition-colors flex items-center gap-1 font-semibold"
            >
              &larr; Distribusi Ampra Unit
            </button>
          )}
          <span className="text-emerald-600 font-medium break-words min-w-0">
            &rarr;{' '}
            <span className="font-bold underline decoration-emerald-300">
              {isCommercialMode ? 'Pelayanan Resep Dokter' : 'Pelayanan Resep & Akumulasi e-Puskesmas'}
            </span>{' '}
            &rarr;
          </span>
          {isCommercialMode && (
            <button
              onClick={() => onNavigateChange?.('kasir')}
              className="text-emerald-800 hover:text-emerald-950 bg-emerald-100/80 border border-emerald-300 hover:bg-emerald-200 px-2.5 py-0.5 rounded transition-colors flex items-center gap-1 font-bold"
            >
              Kasir & POS Apotek &rarr;
            </button>
          )}
          <button
            onClick={() => onNavigateChange?.('reports')}
            className="text-emerald-700 hover:text-emerald-900 border border-emerald-200 hover:bg-emerald-100 px-2 py-0.5 rounded transition-colors flex items-center gap-1 font-semibold"
          >
            {isCommercialMode ? 'Laporan Resep' : 'Rekap LPLPO & e-Puskesmas'}
            <FileText className="w-3 h-3" />
          </button>
        </div>
        <div className="text-[10px] text-emerald-700 font-mono shadow-xs bg-white px-2.5 py-0.5 rounded border border-emerald-100 flex items-center gap-1 font-bold">
          <CheckCircle className="w-3 h-3 text-emerald-500" />
          {isCommercialMode ? 'Terhubung ke Kasir POS' : 'Puskesmas: Non-Komersil (Akumulasi e-Puskesmas)'}
        </div>
      </div>

      {/* Overview stats and title */}
      <div className="flex flex-wrap justify-between items-center gap-4" id="apotek-header-bar">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-800 font-display">
            {isCommercialMode
              ? 'Pelayanan Resep Dokter (Apotek)'
              : 'Pelayanan Resep & Akumulasi Pengeluaran e-Puskesmas'}
          </h2>
          <p className="text-xs text-slate-500">
            {isCommercialMode
              ? 'Penyiapan obat resep pelanggan apotek. Stok dipotong seketika secara real-time.'
              : 'Puskesmas tidak menjual obat. Pengeluaran obat terakumulasi otomatis dari inputan aplikasi e-Puskesmas maupun resep ruang farmasi.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <input ref={importInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e=>e.target.files?.[0]&&importPatientExcel(e.target.files[0])}/>
          <button onClick={()=>importInputRef.current?.click()} disabled={importingExcel} className="flex items-center justify-center gap-2 border border-emerald-200 bg-white text-emerald-700 font-semibold text-sm px-4 py-2.5 rounded-xl hover:bg-emerald-50 disabled:opacity-50">
            <Upload className="w-4 h-4"/>
            {importingExcel ? 'Mengimpor…' : 'Impor File e-Puskesmas (.xlsx)'}
          </button>
          {!isCommercialMode && (
            <button
              type="button"
              onClick={() => setShowEPuskesmasPanel((v) => !v)}
              className="flex items-center justify-center gap-2 border border-teal-300 bg-teal-50 text-teal-800 font-bold text-sm px-4 py-2.5 rounded-xl hover:bg-teal-100 transition"
            >
              <Layers className="w-4 h-4" />
              {showEPuskesmasPanel ? 'Sembunyikan Panel e-Puskesmas' : 'Akumulasi Inputan e-Puskesmas'}
            </button>
          )}
          {!showForm && (
            <button onClick={() => setShowForm(true)} className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm px-4 py-2.5 rounded-xl transition shadow-sm" id="register-rx-btn">
              <Plus className="w-4 h-4" /> Input Resep Individual
            </button>
          )}
        </div>
      </div>

      {importSummary&&<div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"><b>Import e-Puskesmas terakhir:</b> {importSummary.file} • {importSummary.rows.toLocaleString('id-ID')} baris pelayanan pasien telah diakumulasi.</div>}

      {/* KHUSUS MODE PUSKESMAS: AKUMULASI PENGELUARAN DARI INPUTAN APLIKASI E-PUSKESMAS */}
      {!isCommercialMode && showEPuskesmasPanel && (
        <div className="bg-white rounded-2xl border-2 border-teal-200/80 shadow-xs overflow-hidden" id="epuskesmas-accumulation-card">
          <div className="bg-gradient-to-r from-teal-900 to-emerald-900 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-emerald-200 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                <Sparkles className="w-3 h-3" /> Integrasi Pengeluaran Non-Penjualan Puskesmas
              </div>
              <h3 className="font-bold font-display text-base sm:text-lg">
                Akumulasi Pengeluaran Obat dari Inputan Aplikasi e-Puskesmas
              </h3>
              <p className="text-xs text-teal-100 mt-0.5">
                Kumpulkan dan akumulasikan pengeluaran obat harian dari setiap Poli pada aplikasi <b>e-Puskesmas</b> untuk langsung memotong stok Ruang Farmasi & mengisi pemakaian LPLPO.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLoadSampleEPuskesmasBatch}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Tarik Batch Harian e-Puskesmas
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-5">
            {/* Input Akumulasi Cepat per Poli e-Puskesmas atau Paste */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-3">
                <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                  1. Input / Tambah Pengeluaran dari Poli e-Puskesmas
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Poli / Sumber e-Puskesmas</label>
                    <select
                      value={ePuskPoli}
                      onChange={(e) => setEPuskPoli(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="Poli Umum (e-Puskesmas)">Poli Umum (e-Puskesmas)</option>
                      <option value="Poli Gigi (e-Puskesmas)">Poli Gigi (e-Puskesmas)</option>
                      <option value="Poli KIA / KB (e-Puskesmas)">Poli KIA / KB (e-Puskesmas)</option>
                      <option value="Poli MTBS / Anak (e-Puskesmas)">Poli MTBS / Anak (e-Puskesmas)</option>
                      <option value="Poli Lansia / PTM (e-Puskesmas)">Poli Lansia / PTM (e-Puskesmas)</option>
                      <option value="IGD / Rawat Tindakan (e-Puskesmas)">IGD / Rawat Tindakan (e-Puskesmas)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Obat / BMHP</label>
                    <select
                      value={ePuskMedId}
                      onChange={(e) => setEPuskMedId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="">-- Pilih Obat --</option>
                      {medicines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} (Stok: {apotekStock[m.id]?.total || 0} {m.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jml Keluar</label>
                    <input
                      type="number"
                      min={1}
                      value={ePuskQty || ''}
                      onChange={(e) => setEPuskQty(Number(e.target.value) || 0)}
                      placeholder="Qty"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddEPuskesmasManualItem}
                      className="w-full rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs py-2 px-3 transition"
                    >
                      + Akumulasi
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-2.5">
                <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                  2. Atau Tempel Salinan Resep dari e-Puskesmas
                </h4>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={ePuskPasteText}
                    onChange={(e) => setEPuskPasteText(e.target.value)}
                    placeholder="Contoh: Paracetamol 500mg 30; Amoxicillin 500mg 20"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!ePuskPasteText.trim()) return;
                      const c = parseAndAccumulateEPuskesmasLines([{ text: ePuskPasteText, poli: ePuskPoli }]);
                      setEPuskPasteText('');
                      showNotice('info', `${c} item obat dari teks e-Puskesmas berhasil ditambahkan ke akumulasi.`);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shrink-0"
                  >
                    Proses Teks
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Anda juga dapat menekan tombol <b>Impor File e-Puskesmas (.xlsx)</b> di kanan atas untuk mengakumulasi ratusan baris kunjungan pasien sekaligus.
                </p>
              </div>
            </div>

            {/* Staged e-Puskesmas Accumulation Table */}
            {ePuskStagedList.length > 0 && (
              <div className="border border-teal-200 rounded-xl overflow-hidden bg-teal-50/30">
                <div className="p-3 bg-teal-100/60 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-teal-900">
                    Daftar Akumulasi Pengeluaran e-Puskesmas Siap Posting ({ePuskStagedList.length} Baris Rekap)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEPuskStagedList([])}
                      className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50"
                    >
                      Bersihkan
                    </button>
                    <button
                      type="button"
                      onClick={handleCommitEPuskesmasAccumulation}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                    >
                      <CheckSquare className="w-3.5 h-3.5" /> Posting Akumulasi & Potong Stok Ruang Farmasi
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-white border-b border-teal-100 text-[10px] font-bold text-slate-500 uppercase">
                      <tr>
                        <th className="p-2.5">Poli / Sumber e-Puskesmas</th>
                        <th className="p-2.5">Nama Obat / BMHP</th>
                        <th className="p-2.5 text-center">Jml Resep / Pasien</th>
                        <th className="p-2.5 text-center">Total Pengeluaran Terakumulasi</th>
                        <th className="p-2.5 text-center">Stok Ruang Farmasi</th>
                        <th className="p-2.5 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-teal-100/60 bg-white">
                      {ePuskStagedList.map((item, idx) => {
                        const avail = apotekStock[item.medicineId]?.total || 0;
                        return (
                          <tr key={`${item.medicineId}-${idx}`}>
                            <td className="p-2.5 font-semibold text-teal-800">{item.poliSource}</td>
                            <td className="p-2.5 font-bold text-slate-800">{item.medicineName}</td>
                            <td className="p-2.5 text-center font-mono">{item.patientCount} Kunjungan</td>
                            <td className="p-2.5 text-center font-mono font-extrabold text-rose-700">
                              -{item.accumulatedQty} {item.unit}
                            </td>
                            <td className="p-2.5 text-center font-mono text-slate-600">
                              {avail} {item.unit}
                            </td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setEPuskStagedList((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-rose-500 hover:text-rose-700 p-1"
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
              </div>
            )}
          </div>
        </div>
      )}

            {/* RETAIL PRESCRIPTION INPUT FORM */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden" id="prescription-input-card">
          <div className="bg-slate-50 p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-semibold text-slate-800 font-display flex items-center gap-2 text-sm">
              <ShoppingBag className="w-4.5 h-4.5 text-emerald-500" /> Layanan Input Resep Real-Time
            </h3>
            <button
              onClick={() => setShowForm(false)}
              className="text-xs font-semibold text-slate-400 hover:text-slate-600 px-2 py-1"
            >
              Tutup
            </button>
          </div>

          <form onSubmit={handleSubmitPrescription} className="p-4 md:p-5 space-y-5">
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-3">
              <div className="flex items-center gap-2"><Search className="w-4 h-4 text-emerald-600"/><div><div className="text-xs font-extrabold text-slate-800">Cari Pasien dari Data Import Excel</div><div className="text-[10px] text-slate-500">Cari berdasarkan nama pasien, NIK, atau No. eRM.</div></div></div>
              <div className="relative"><input value={patientLookup} onChange={e=>searchImportedPatients(e.target.value)} placeholder="Ketik Nama / NIK / No. eRM…" className="w-full rounded-xl border border-emerald-200 bg-white px-4 py-3 pr-10 text-sm outline-none focus:ring-2 focus:ring-emerald-100"/>{patientSearching&&<span className="absolute right-3 top-3 text-xs text-slate-400">Mencari…</span>}</div>
              {patientMatches.length>0&&<div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">{patientMatches.map(p=><button type="button" key={p.id} onClick={()=>applyImportedPatient(p)} className="w-full text-left p-3 hover:bg-emerald-50 transition"><div className="flex items-start justify-between gap-2"><div><div className="font-bold text-sm text-slate-800">{p.patient_name||'Tanpa nama'}</div><div className="text-[10px] text-slate-500 mt-0.5">eRM: {p.erm_no||'—'} • NIK: {p.nik||'—'}</div></div><div className="text-[10px] text-slate-400">{p.visit_date||''}</div></div><div className="text-[10px] text-slate-500 mt-1">{p.clinic_room||'—'} • {p.doctor_name||'Dokter belum tercatat'} • {p.insurance||'Pembiayaan belum tercatat'}</div></button>)}</div>}
              {selectedImportedPatient&&<div className="rounded-xl bg-white border border-emerald-200 p-4"><div className="flex items-center justify-between gap-2 mb-3"><div className="font-extrabold text-sm text-emerald-800">{selectedImportedPatient.patient_name}</div><span className="text-[10px] font-bold px-2 py-1 rounded-full bg-emerald-100 text-emerald-700">DATA EXCEL TERHUBUNG</span></div><div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs"><div><span className="text-slate-400">NIK / eRM</span><div className="font-semibold">{selectedImportedPatient.nik||'—'} / {selectedImportedPatient.erm_no||'—'}</div></div><div><span className="text-slate-400">Dokter / Poli</span><div className="font-semibold">{selectedImportedPatient.doctor_name||'—'} • {selectedImportedPatient.clinic_room||'—'}</div></div><div><span className="text-slate-400">Asuransi</span><div className="font-semibold">{selectedImportedPatient.insurance||'—'} {selectedImportedPatient.insurance_no?('• '+selectedImportedPatient.insurance_no):''}</div></div><div><span className="text-slate-400">Diagnosis</span><div className="font-semibold">{[selectedImportedPatient.icd1&&selectedImportedPatient.diagnosis1?selectedImportedPatient.icd1+' '+selectedImportedPatient.diagnosis1:null,selectedImportedPatient.icd2&&selectedImportedPatient.diagnosis2?selectedImportedPatient.icd2+' '+selectedImportedPatient.diagnosis2:null].filter(Boolean).join(' • ')||'—'}</div></div><div><span className="text-slate-400">Resep dari pelayanan</span><div className="font-semibold whitespace-pre-wrap">{selectedImportedPatient.prescription_text||'—'}</div></div><div><span className="text-slate-400">Terapi / Tindakan</span><div className="font-semibold">{selectedImportedPatient.therapy||selectedImportedPatient.procedure_text||'—'}</div></div></div></div>}
            </div>

            <div className="flex items-center gap-2 text-xs font-bold text-slate-700"><UserRound className="w-4 h-4 text-emerald-600"/> Identitas Pasien & Kunjungan</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap Pasien</label>
                <input
                  type="text"
                  placeholder="Contoh: Ny. Kartini"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className="w-full border border-slate-200 rounded px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-emerald-500 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Umur Pasien (Tahun)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="Umur"
                  value={age || ''}
                  onChange={(e) => setAge(parseInt(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded px-2.5 py-1.5 text-xs outline-none bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Dokter Pemeriksa / Penulis Resep (Bisa Ketik Manual)
                </label>
                <input
                  type="text"
                  list="prescription-doctor-suggestions"
                  value={drName}
                  onChange={(e) => setDrName(e.target.value)}
                  placeholder="Ketik nama dokter (mis: dr. Akhmad / dr. Andi, Sp.PD)"
                  className="w-full border border-slate-200 rounded px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-emerald-500 bg-white font-medium text-slate-800"
                  required
                />
                <datalist id="prescription-doctor-suggestions">
                  {Array.from(
                    new Set([
                      'dr. Akhmad',
                      'dr. Mega Utami',
                      'drg. Soraya',
                      'Bidan Rahmah, Str.Keb',
                      ...prescriptions.map((p) => p.drName).filter(Boolean)
                    ])
                  ).map((dr) => (
                    <option key={dr} value={dr} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Pelayanan Resep</label>
                <div className="flex bg-slate-100 p-0.5 rounded-lg" id="rx-type-tabs">
                  <button
                    type="button"
                    onClick={() => setRxType('Rawat Jalan')}
                    className={`flex-1 py-1 text-center font-medium rounded-md text-xs transition-colors ${rxType === 'Rawat Jalan' ? 'bg-white text-slate-800 shadow-3xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    Rawat Jalan
                  </button>
                  <button
                    type="button"
                    onClick={() => setRxType('Rawat Inap')}
                    className={`flex-1 py-1 text-center font-medium rounded-md text-xs transition-colors ${rxType === 'Rawat Inap' ? 'bg-white text-slate-800 shadow-3xs' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    Rawat Inap
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Pembiayaan</label>
                <select value={paymentType} onChange={(e) => setPaymentType(e.target.value as 'JKN' | 'Umum')} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white font-semibold">
                  <option value="JKN">JKN / BPJS</option>
                  <option value="Umum">Umum</option>
                </select>
              </div>
              <label className="flex items-center gap-3 rounded-lg border border-emerald-100 bg-white px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={counseling} onChange={(e) => setCounseling(e.target.checked)} className="w-4 h-4" /> Konseling pasien
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-emerald-100 bg-white px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={drugInformation} onChange={(e) => setDrugInformation(e.target.checked)} className="w-4 h-4" /> Informasi obat diberikan
              </label>
            </div>

            {/* Recipe item Row Inputs */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 space-y-4">
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">Tambahkan Sediaan Obat Pada Resep:</p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4 text-left">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Cari & Pilih Nama Obat</label>
                  <div className="space-y-1">
                    <input
                      type="text"
                      placeholder="🔍 Ketik nama obat..."
                      value={mSearchTerm}
                      onChange={(e) => setMSearchTerm(e.target.value)}
                      className="w-full border border-slate-200 bg-white outline-none rounded px-2.5 py-1 text-xs text-slate-700 placeholder-slate-400 font-semibold"
                      id="prescription-med-search"
                    />
                    <select
                      value={selectedMedId}
                      onChange={(e) => setSelectedMedId(e.target.value)}
                      className="w-full border border-slate-200 bg-white outline-none rounded px-2.5 py-1.5 text-xs text-slate-700 font-semibold"
                      id="line-item-med"
                    >
                      <option value="">-- {filteredMedicines.length === 0 ? "Tidak ada sediaan cocok" : `Cari Sediaan Obat (${filteredMedicines.length} ditemukan)`} --</option>
                      {filteredMedicines.map(m => {
                        const avail = apotekStock[m.id]?.total || 0;
                        return (
                          <option key={m.id} value={m.id}>
                            {m.name} [Stok: {avail} {m.unit}]
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Jumlah (Pcs/Btl)</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Qyt"
                    value={qty || ''}
                    onChange={(e) => setQty(parseInt(e.target.value) || 0)}
                    className="w-full border border-slate-200 bg-white rounded px-2.5 py-1.5 text-xs text-slate-700 font-bold"
                    id="line-item-qty"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Aturan Pakai (Signa)</label>
                  <input
                    type="text"
                    placeholder="Contoh: 3 x 1 tablet"
                    value={dosage}
                    onChange={(e) => setDosage(e.target.value)}
                    className="w-full border border-slate-200 bg-white rounded px-2.5 py-1.5 text-xs text-slate-700"
                    id="line-item-dosage"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase">Kondisi Obat</label>
                  <div className="flex bg-white rounded-lg border border-slate-200 p-0.5 justify-around">
                    <button
                      type="button"
                      onClick={() => setIsCompound(false)}
                      className={`flex-1 py-1 text-[11px] font-semibold rounded-md ${!isCompound ? 'bg-slate-800 text-white' : 'text-slate-600'}`}
                    >
                      Biasa / Paten
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCompound(true)}
                      className={`flex-1 py-1 text-[11px] font-semibold rounded-md ${isCompound ? 'bg-amber-600 text-white animate-pulse-once' : 'text-slate-600'}`}
                    >
                      Racikan
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-2">
                {selectedMedId && (
                  <div className="bg-emerald-50 text-emerald-800 px-3 py-1 rounded text-xs font-semibold">
                    Stok Tersedia di Ruang Farmasi: <b className="text-emerald-900 font-display">{(apotekStock[selectedMedId]?.total || 0)} pcs</b>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleAddLineRow}
                  className="ml-auto px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-medium text-xs rounded-lg flex items-center gap-1 transition"
                  id="add-rx-line-btn"
                >
                  + Tambah Sediaan Obat
                </button>
              </div>

              {/* Current lines visual block */}
              {lines.length > 0 && (
                <div className="border border-slate-250 rounded-xl bg-white overflow-x-auto" id="added-rx-lines">
                  <table className="w-full text-left border-collapse min-w-[600px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[10px] uppercase font-bold text-slate-500">
                        <th className="p-3">Obat</th>
                        <th className="p-3">Jumlah</th>
                        <th className="p-3">Cara Pakai (Signa)</th>
                        <th className="p-3">Formulasi</th>
                        <th className="p-3 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {lines.map((line, idx) => {
                        const med = medicines.find(m => m.id === line.medicineId);
                        return (
                          <tr key={idx} className="hover:bg-slate-55">
                            <td className="p-3 font-semibold text-slate-900">{med ? med.name : 'Unknown'}</td>
                            <td className="p-3 font-bold text-slate-800">{line.qty} {med?.unit}</td>
                            <td className="p-3 text-slate-600 italic font-mono">{line.dosage}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                line.isCompound ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                              }`}>
                                {line.isCompound ? 'Racikan' : 'Non-Racikan'}
                              </span>
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveLineRow(idx)}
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
                className="w-full sm:w-auto px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 shadow-sm"
                id="submit-rx-btn"
              >
                <CheckCircle className="w-4 h-4 shrink-0" /> Simpan Resep & Potong Stok Realtime
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SEARCH / ADVANCED PATIENT PRESCRIPTION LOOKUP PANEL (Dokter Query) */}
      <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-3xs space-y-4" id="doctor-search-panel">
        <div className="flex flex-wrap items-center justify-between border-b border-slate-50 pb-3 gap-2">
          <div className="flex items-center gap-2">
            <Search className="w-5 h-5 text-indigo-600" />
            <h3 className="font-semibold text-slate-800 font-display text-sm">Mesin Pencari Resep & Diserahkan ke Pasien</h3>
          </div>
          <span className="text-xs text-slate-400">Verifikasi instan tanpa membongkar bundel resep fisik</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <input
              type="text"
              placeholder="Cari Nama Pasien / Kode ID / Nama Obat..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-slate-700 text-xs px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl outline-none border border-slate-150 focus:border-indigo-500 focus:bg-white pl-9 transition-all"
              id="search-patient-input"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          </div>

          <div className="relative">
            <input
              type="text"
              list="prescription-doctor-filter-list"
              placeholder="Ketik / Filter Nama Dokter Pemeriksa..."
              value={searchDr}
              onChange={(e) => setSearchDr(e.target.value)}
              className="w-full text-slate-700 text-xs px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl outline-none border border-slate-150 focus:border-indigo-500 focus:bg-white transition-all font-medium"
              id="search-dr-select"
            />
            <datalist id="prescription-doctor-filter-list">
              {Array.from(new Set(prescriptions.map((p) => p.drName).filter(Boolean))).map((dr) => (
                <option key={dr} value={dr} />
              ))}
            </datalist>
          </div>

          <div className="relative">
            <input
              type="date"
              value={searchDate}
              onChange={(e) => setSearchDate(e.target.value)}
              className="w-full text-slate-700 text-xs px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl outline-none border border-slate-150 focus:border-indigo-500 transition-all font-medium"
              id="search-date-input"
            />
          </div>
        </div>

        {/* Info card of match size */}
        {filteredPrescriptions.length === 0 ? (
          <div className="p-8 border border-dashed border-slate-150 bg-slate-50/50 rounded-xl text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-1.5 py-10">
            <AlertCircle className="w-8 h-8 text-slate-300" />
            <p>Arsip nihil. Tidak ada data pasien yang pas untuk parameter pencarian di atas.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[460px] overflow-y-auto pr-2" id="prescriptions-search-results">
            {filteredPrescriptions.map(rx => (
              <div key={rx.id} className="p-4 bg-slate-50 hover:bg-slate-100/50 border border-slate-200 rounded-2xl transition duration-150 space-y-3 relative group overflow-hidden">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-150 px-2 py-0.5 rounded-md">
                        {rx.id}
                      </span>
                      {onUpdatePrescription && (activeRole === 'admin' || activeRole === 'farmasi' || activeRole === 'apj') && (
                        <button
                          onClick={() => initiateEditRx(rx)}
                          className="p-1 text-slate-400 hover:text-emerald-600 transition rounded hover:bg-emerald-50"
                          title="Edit / Koreksi Isi Resep Pasien"
                          id={`edit-rx-${rx.id}`}
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      )}
                      
                      {onDeletePrescription && (activeRole === 'admin' || activeRole === 'farmasi' || activeRole === 'apj') && (
                        <button
                          onClick={() => onDeletePrescription(rx.id)}
                          className="p-1 text-slate-400 hover:text-red-600 transition rounded hover:bg-rose-50"
                          title="Hapus / Batalkan Resep"
                          id={`delete-rx-${rx.id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <h4 className="font-bold text-slate-800 text-sm mt-1.5">{rx.patientName} &bull; <span className="text-slate-500 font-medium text-xs">{rx.age} Thn</span></h4>
                    <p className="text-xs text-slate-500 font-medium">Dokter: <span className="text-slate-700 font-semibold">{rx.drName}</span></p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-slate-200 text-slate-700 rounded-md">
                      {rx.type}
                    </span>
                    <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-2 justify-end">
                      <Calendar className="w-3 h-3" />
                      <span>{rx.date}</span>
                    </div>
                  </div>
                </div>

                {/* Items loop */}
                <div className="border-t border-slate-200/90 pt-3 space-y-1.5">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">Sediaan yang Diserahkan:</p>
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="text-[9px] text-slate-400 font-semibold">
                        <th>Obat</th>
                        <th className="text-right">Jumlah</th>
                        <th className="text-right">Aturan Signa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {(Array.isArray(rx.items) ? rx.items : []).map((line, idx) => {
                        const m = medicines.find(med => med.id === line.medicineId);
                        return (
                          <tr key={idx} className="text-slate-700">
                            <td className="py-1 flex items-center gap-1 truncate max-w-[140px]">
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 block"></span>
                              <span className="truncate">{m ? m.name : 'Unknown'}</span>
                            </td>
                            <td className="py-1 text-right text-indigo-700 font-bold">{line.qty} {m?.unit}</td>
                            <td className="py-1 text-right italic font-mono text-[10px] text-slate-500">{line.dosage}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Micro info */}
                <div className="text-[9px] text-slate-400 flex justify-between pt-1 border-t border-slate-100">
                  <span>Input: {new Date(rx.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB</span>
                  <span className="font-semibold text-emerald-600 flex items-center gap-0.5"><Database className="w-2.5 h-2.5" /> Terarsip Aman</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* APOETEK STOCK CONTROL & HEALTH CHECK CARD */}
      <div className="bg-white p-5 rounded-2xl shadow-3xs border border-slate-100 space-y-3" id="apotek-stock-overview">
        <h3 className="font-semibold text-slate-800 font-display text-sm flex items-center gap-2">
          <Database className="w-4.5 h-4.5 text-emerald-500" /> Sisa Stok Riil Apotek (Ruang Farmasi) saat ini:
        </h3>
        <p className="text-xs text-slate-500">Mencakup persediaan obat aktif di apotek untuk pelayanan hari ini.</p>
        
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 pt-1">
          {medicines.map(m => {
            const qty = apotekStock[m.id]?.total || 0;
            return (
              <div key={m.id} className="p-3 bg-slate-50 rounded-xl border border-slate-150 hover:bg-slate-100/50 transition-all font-sans">
                <span className="text-[10px] text-slate-400 font-semibold uppercase">{m.type}</span>
                <p className="font-bold text-slate-800 text-xs truncate" title={m.name}>{m.name}</p>
                <div className="flex justify-between items-center pt-2 mt-1 border-t border-slate-200">
                  <span className={`text-[11px] font-extrabold ${qty === 0 ? 'text-rose-600' : qty < 50 ? 'text-amber-600' : 'text-slate-800'}`}>
                    {qty} <span className="text-[9px] font-normal text-slate-500">{m.unit}</span>
                  </span>
                  {qty === 0 && <span className="text-[9px] font-bold text-red-500 animate-pulse">Habis!</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* PROFESSIONAL EDIT PRESCRIPTION MODAL */}
      {editingRx && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto overscroll-contain" id="edit-prescription-modal-backdrop">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-3xl w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col animate-in fade-in zoom-in duration-200" id="edit-prescription-modal-content">
            
            {/* Header */}
            <div className="p-4 md:p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 sticky top-0 z-10">
              <div>
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Edit className="w-4 h-4 text-indigo-600" /> Edit / Koreksi Resep Pasien
                </h3>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">ID Resep: {editingRx.id}</p>
              </div>
              <button 
                type="button"
                onClick={() => setEditingRx(null)}
                className="p-1.5 hover:bg-slate-200 text-slate-400 hover:text-slate-600 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body Form */}
            <form onSubmit={handleSaveEditRx} className="p-4 md:p-6 space-y-5 flex-1">
              
              {/* Patient and Dr Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Nama Pasien</label>
                  <input
                    type="text"
                    value={editPatientName}
                    onChange={(e) => setEditPatientName(e.target.value)}
                    placeholder="Nama Lengkap Pasien"
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Usia (Tahun)</label>
                  <input
                    type="number"
                    value={editAge || ''}
                    onChange={(e) => setEditAge(Number(e.target.value))}
                    placeholder="Usia"
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Jenis Layanan</label>
                  <select
                    value={editRxType}
                    onChange={(e) => setEditRxType(e.target.value as any)}
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-indigo-500 bg-white font-medium"
                  >
                    <option value="Rawat Jalan">Rawat Jalan</option>
                    <option value="Rawat Inap">Rawat Inap</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Dokter Penulis Resep</label>
                  <input
                    type="text"
                    value={editDrName}
                    onChange={(e) => setEditDrName(e.target.value)}
                    placeholder="Nama Dokter Penulis"
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Tanggal Resep</label>
                  <input
                    type="date"
                    value={editRxDate}
                    onChange={(e) => setEditRxDate(e.target.value)}
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 focus:ring-1 focus:ring-indigo-500"
                    required
                  />
                </div>
              </div>

              {/* Items List in editLines */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50 p-4 space-y-4">
                <div className="flex justify-between items-center">
                  <h4 className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Item Obat / Sediaan ({editLines.length})</h4>
                  <span className="text-[10px] text-slate-400 italic">Tambahkan obat atau resep di panel input bawah</span>
                </div>

                {/* Lines List Table */}
                {editLines.length === 0 ? (
                  <div className="p-4 bg-white/70 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-500">
                    Sediaan resep kosong. Silakan tambahkan obat.
                  </div>
                ) : (
                  <div className="overflow-x-auto bg-white rounded-lg border border-slate-200 shadow-2xs max-h-40">
                    <table className="w-full text-left text-xs" id="table-edit-prescription-lines">
                      <thead className="bg-slate-100 text-[10px] font-semibold text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 pl-3">Obat</th>
                          <th className="p-2.5">Sediaan Formula</th>
                          <th className="p-2.5 text-right">Jumlah</th>
                          <th className="p-2.5 text-right">Signa Aturan</th>
                          <th className="p-2.5 text-center w-12">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {editLines.map((it, idx) => {
                          const medMatch = medicines.find(m => m.id === it.medicineId);
                          return (
                            <tr key={idx} className="hover:bg-slate-50 text-slate-700">
                              <td className="p-2 pl-3 font-semibold text-slate-800">{medMatch ? medMatch.name : 'Unknown'}</td>
                              <td className="p-2 text-slate-500 font-mono text-[10px]">{it.isCompound ? 'Racikan' : 'Non-Racikan'}</td>
                              <td className="p-2 text-right font-bold text-indigo-700">{it.qty} {medMatch?.unit || 'pcs'}</td>
                              <td className="p-2 text-right italic font-mono text-slate-600 text-[11px]">{it.dosage}</td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveEditLine(idx)}
                                  className="text-red-500 hover:text-red-700 p-1 hover:bg-rose-50 rounded"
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

                {/* Sub-form input selector inside Modal */}
                <div className="bg-slate-100 p-3 rounded-lg border border-slate-200/60 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  
                  <div className="md:col-span-5">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Pilih Obat</label>
                    <input
                      type="text"
                      value={editMSearchTerm}
                      onChange={(e) => setEditMSearchTerm(e.target.value)}
                      placeholder="Ketik cari nama obat..."
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200 outline-none mb-1"
                    />
                    <select
                      value={editSelectedMedId}
                      onChange={(e) => setEditSelectedMedId(e.target.value)}
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200"
                    >
                      <option value="">-- Pilih Sediaan Obat --</option>
                      {medicines
                        .filter(m => String(m?.name || '').toLowerCase().includes(editMSearchTerm.toLowerCase()))
                        .map(m => (
                          <option key={m.id} value={m.id}>
                            {m.name} [Stok Apotek: {apotekStock[m.id]?.total || 0} {m.unit}]
                          </option>
                        ))
                      }
                    </select>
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

                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Signa Aturan (3x1 tab)</label>
                    <input
                      type="text"
                      value={editDosage}
                      onChange={(e) => setEditDosage(e.target.value)}
                      placeholder="Contoh: 3x1 tablet"
                      className="w-full text-xs p-1.5 bg-white rounded-md border border-slate-200"
                    />
                  </div>

                  <div className="md:col-span-2 text-center">
                    <button
                      type="button"
                      onClick={handleAddEditLine}
                      className="w-full text-xs p-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg flex items-center justify-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah
                    </button>
                  </div>

                  {/* Racikan checkbox */}
                  <div className="md:col-span-12 flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="edit-is-compound"
                      checked={editIsCompound}
                      onChange={(e) => setEditIsCompound(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-505"
                    />
                    <label htmlFor="edit-is-compound" className="text-[11px] font-semibold text-slate-600 cursor-pointer">
                      Sediaan Formula merupakan Racikan Apoteker
                    </label>
                  </div>

                </div>
              </div>

              {/* Save / Footer */}
              <div className="mt-8 border-t border-slate-100 pt-4 flex justify-end gap-3 font-sans">
                <button
                  type="button"
                  onClick={() => setEditingRx(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2 shadow-sm transition-all"
                >
                  <CheckCircle className="w-4 h-4" /> Simpan Koreksi Resep & Atur Stok
                </button>
              </div>

            </form>
          </div>
        </div>
      )}
    </div>
  );
}
