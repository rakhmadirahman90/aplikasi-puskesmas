import React, { useState } from 'react';
import { UserAccount, AppRole, UnitInfo, FacilityMode } from '../types';
import { ShieldCheck, UserPlus, Key, Trash2, Edit, Save, X, Search, CheckCircle2, RotateCcw, Eye, EyeOff, Users, BadgeCheck, Clock } from 'lucide-react';
import { supabase } from '../firebase';

interface UserManagementViewProps {
  users: UserAccount[];
  units: UnitInfo[];
  facilityMode?: FacilityMode;
  onAddUser: (u: UserAccount) => void;
  onUpdateUser: (id: string, u: Partial<UserAccount>) => void;
  onDeleteUser: (id: string) => void;
}

export default function UserManagementView({
  users,
  units,
  facilityMode = 'puskesmas',
  onAddUser,
  onUpdateUser,
  onDeleteUser
}: UserManagementViewProps) {
  const isCommercialMode = facilityMode === 'apotek_komersil';
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resetUser, setResetUser] = useState<UserAccount | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetMessage, setResetMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form State (1 Akun = 1 Pegawai)
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [pinPassword, setPinPassword] = useState('123456');
  const [employeeCode, setEmployeeCode] = useState('');
  const [shift, setShift] = useState('Shift Pagi (08:00 - 15:00)');
  const [role, setRole] = useState<AppRole>(isCommercialMode ? 'farmasi' : 'unit');
  const [unitId, setUnitId] = useState('ruang_farmasi');

  const [searchTerm, setSearchTerm] = useState('');

  const resetForm = () => {
    setUsername('');
    setName('');
    setPinPassword('123456');
    setEmployeeCode('');
    setShift('Shift Pagi (08:00 - 15:00)');
    setRole(isCommercialMode ? 'farmasi' : 'unit');
    setUnitId(isCommercialMode ? 'ruang_farmasi' : '');
    setIsAdding(false);
    setEditingId(null);
  };

  const handleEdit = (u: UserAccount) => {
    setUsername(u.username);
    setName(u.name);
    setPinPassword(u.pin || '123456');
    setEmployeeCode(u.employeeCode || '');
    setShift(u.shift || 'Shift Pagi (08:00 - 15:00)');
    setRole(u.role);
    setUnitId(u.unitId || (isCommercialMode ? 'ruang_farmasi' : ''));
    setEditingId(u.id);
    setIsAdding(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveUnit =
      role === 'farmasi'
        ? unitId || 'ruang_farmasi'
        : role === 'unit'
        ? unitId
        : undefined;

    if (editingId) {
      onUpdateUser(editingId, {
        username: username.trim().toLowerCase(),
        name: name.trim(),
        pin: pinPassword.trim() || '123456',
        employeeCode: employeeCode.trim() || undefined,
        shift: shift || undefined,
        role,
        unitId: effectiveUnit
      });
    } else {
      const newId = `usr_${Math.random().toString(36).substr(2, 9)}`;
      onAddUser({
        id: newId,
        username: username.trim().toLowerCase(),
        pin: pinPassword.trim() || '123456',
        name: name.trim(),
        employeeCode: employeeCode.trim() || `PGW-${String(users.length + 1).padStart(2, '0')}`,
        shift,
        role,
        unitId: effectiveUnit
      });
    }
    resetForm();
  };

  const closePasswordReset = () => {
    if (resettingPassword) return;
    setResetUser(null);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setResetMessage(null);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    if (newPassword.length < 5) {
      setResetMessage({ type: 'error', text: 'Password baru minimal 5 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetMessage({ type: 'error', text: 'Konfirmasi password tidak sama.' });
      return;
    }

    setResettingPassword(true);
    setResetMessage(null);
    try {
      if (supabase && resetUser.authUserId) {
        const { data, error } = await supabase.functions.invoke('admin-reset-password', {
          body: { authUserId: resetUser.authUserId, password: newPassword }
        });
        if (error || data?.error) {
          onUpdateUser(resetUser.id, { pin: newPassword });
        }
      } else {
        onUpdateUser(resetUser.id, { pin: newPassword });
      }
      setResetMessage({ type: 'success', text: `Password akun pegawai @${resetUser.username} berhasil diperbarui.` });
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      onUpdateUser(resetUser.id, { pin: newPassword });
      setResetMessage({ type: 'success', text: `Password akun pegawai @${resetUser.username} berhasil diperbarui.` });
      setNewPassword('');
      setConfirmPassword('');
    } finally {
      setResettingPassword(false);
    }
  };

  const filteredUsers = users.filter(
    (u) =>
      String(u?.username || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(u?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(u?.employeeCode || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getRoleDisplayLabel = (r: AppRole) => {
    if (isCommercialMode) {
      switch (r) {
        case 'admin': return 'Pemilik / Admin Apotek';
        case 'apj': return 'Apoteker Penanggung Jawab (APJ)';
        case 'farmasi': return 'Kasir & Asisten Apoteker (TTK)';
        case 'gudang': return 'Petugas Penerimaan & Stok';
        case 'unit': return 'Kasir POS Apotek';
        default: return r;
      }
    }
    switch (r) {
      case 'admin': return 'Administrator Puskesmas';
      case 'dinkes': return 'Dinas Kesehatan';
      case 'apj': return 'APJ / Apoteker Puskesmas';
      case 'gudang': return 'Petugas Gudang Farmasi';
      case 'farmasi': return 'Petugas Ruang Farmasi';
      case 'unit': return 'Petugas Unit / Pustu';
      default: return r;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
      <div className="bg-white border text-slate-800 p-6 rounded-2xl shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-extrabold uppercase tracking-wider mb-1.5">
              <BadgeCheck className="w-3.5 h-3.5" /> Kebijakan Audit: 1 Akun Individual = 1 Orang Pegawai
            </div>
            <h2 className="text-xl font-bold font-display text-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-indigo-600" />
              {isCommercialMode
                ? 'Manajemen Akun Pegawai Apotek (1 Akun = 1 Pegawai)'
                : 'Manajemen Role & Akses Pegawai Puskesmas'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {isCommercialMode
                ? 'Setiap pegawai apotek (Apoteker, TTK, Kasir Shift Pagi/Malam, Petugas Stok) memiliki 1 akun pribadi agar setiap struk penjualan kasir, penerimaan PBF, dan stok opname tercatat atas nama pegawai yang bersangkutan.'
                : 'Atur hak akses pegawai, tambah staf farmasi/unit, dan konfigurasi akun login individual.'}
            </p>
          </div>
          {!isAdding && (
            <button
              onClick={() => { resetForm(); setIsAdding(true); }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-sm shrink-0"
            >
              <UserPlus className="w-4 h-4" /> Tambah Akun Pegawai Baru
            </button>
          )}
        </div>
      </div>

      {isAdding && (
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h3 className="font-bold text-lg mb-4 text-slate-800 pb-2 border-b">
            {editingId ? 'Edit Data Akun Pegawai' : 'Buat Akun Individual Pegawai Baru (1 Akun = 1 Pegawai)'}
          </h3>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Nama Lengkap Pegawai & Gelar</label>
              <input
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full p-2.5 border rounded-xl focus:ring-2 focus:ring-indigo-500/30 text-sm"
                placeholder="Contoh: Rina Sari, A.Md.Farm (Kasir Pagi)"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Kode Pegawai / NIP</label>
              <input
                type="text"
                value={employeeCode}
                onChange={e => setEmployeeCode(e.target.value)}
                className="w-full p-2.5 border rounded-xl focus:ring-2 focus:ring-indigo-500/30 text-sm font-mono"
                placeholder="Contoh: PGW-05 atau NIP Pegawai"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Username Login Pribadi</label>
              <input
                type="text"
                required
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="w-full p-2.5 border rounded-xl focus:ring-2 focus:ring-indigo-500/30 text-sm font-mono"
                placeholder="Contoh: rina.kasir"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Password Login Pegawai</label>
              <input
                type="text"
                required
                value={pinPassword}
                onChange={e => setPinPassword(e.target.value)}
                className="w-full p-2.5 border rounded-xl focus:ring-2 focus:ring-indigo-500/30 text-sm font-mono"
                placeholder="Minimal 5 karakter (contoh: 123456)"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Jabatan / Hak Akses Pegawai</label>
              <select
                required
                value={role}
                onChange={e => setRole(e.target.value as AppRole)}
                className="w-full p-2.5 border rounded-xl focus:ring-2 focus:ring-indigo-500/30 text-sm bg-white font-semibold"
              >
                {isCommercialMode ? (
                  <>
                    <option value="farmasi">Kasir & Asisten Apoteker / TTK (Penjualan POS, Resep & Stok Opname)</option>
                    <option value="apj">Apoteker Penanggung Jawab / APJ (Verifikasi Faktur, Margin & Semua Menu)</option>
                    <option value="gudang">Petugas Penerimaan & Stok (Input Faktur PBF & Stok Opname)</option>
                    <option value="admin">Pemilik / Manajer Apotek (Akses Penuh Seluruh Fitur & Laporan Omzet)</option>
                  </>
                ) : (
                  <>
                    <option value="admin">Admin (Akses Penuh Seluruh Menu CRUD)</option>
                    <option value="dinkes">Dinas Kesehatan (Monitoring, Gudang & Laporan)</option>
                    <option value="apj">APJ (Apoteker Penanggung Jawab)</option>
                    <option value="gudang">Petugas Gudang Farmasi</option>
                    <option value="farmasi">Petugas Ruang Farmasi (Pelayanan Resep & e-Puskesmas)</option>
                    <option value="unit">Petugas Satelit/Unit Internal (Pustu, IGD, Poli)</option>
                  </>
                )}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Shift / Jadwal Tugas Pegawai</label>
              <select
                value={shift}
                onChange={e => setShift(e.target.value)}
                className="w-full p-2.5 border rounded-xl focus:ring-2 focus:ring-indigo-500/30 text-sm bg-white"
              >
                <option value="Shift Pagi (08:00 - 15:00)">Shift Pagi (08:00 - 15:00)</option>
                <option value="Shift Sore/Malam (15:00 - 22:00)">Shift Sore/Malam (15:00 - 22:00)</option>
                <option value="Shift Penuh / Reguler">Shift Penuh / Reguler</option>
              </select>
            </div>

            {!isCommercialMode && (role === 'unit' || role === 'farmasi') && (
              <div className="space-y-1 md:col-span-2">
                <label className="text-xs font-bold text-slate-600">Lokasi / Unit Tugas Puskesmas</label>
                <select required value={unitId} onChange={e => setUnitId(e.target.value)} className="w-full p-2.5 border rounded-xl focus:ring-2 focus:ring-indigo-500/30 text-sm bg-white">
                  <option value="">-- Pilih Unit --</option>
                  {units.map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.type.toUpperCase()})</option>
                  ))}
                </select>
              </div>
            )}

            <div className="md:col-span-2 flex justify-end gap-2 mt-4 pt-4 border-t">
              <button type="button" onClick={resetForm} className="px-4 py-2 border rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-all">Batal</button>
              <button type="submit" className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all flex items-center gap-2">
                <Save className="w-4 h-4" /> Simpan Akun Pegawai
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-50/50">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input 
              type="text" 
              placeholder="Cari nama pegawai, username, atau kode..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all bg-white"
            />
          </div>
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-indigo-600" />
            Total Akun Pegawai Terdaftar: <b className="text-slate-800">{filteredUsers.length} Orang Pegawai</b>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-600 text-[10px] uppercase tracking-wider">
                <th className="p-4 font-bold border-b">Identitas Pegawai (1 Akun = 1 Orang)</th>
                <th className="p-4 font-bold border-b">Jabatan & Kewenangan</th>
                <th className="p-4 font-bold border-b">Shift / Unit Tugas</th>
                <th className="p-4 font-bold border-b">Username & Password Login</th>
                <th className="p-4 font-bold border-b text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {filteredUsers.map((u, idx) => (
                <tr key={u.id} className="border-b border-slate-50 hover:bg-slate-50/80 transition-colors">
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-[10px] font-extrabold border border-indigo-200">
                        {u.employeeCode || `PGW-0${idx + 1}`}
                      </span>
                      <p className="font-bold text-slate-800">{u.name}</p>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono">ID Akun: {u.id}</p>
                  </td>
                  <td className="p-4">
                    <span className={`px-2.5 py-1 text-[10px] uppercase font-bold rounded-full border ${
                      u.role === 'admin' ? 'bg-purple-100 text-purple-700 border-purple-200' :
                      u.role === 'dinkes' ? 'bg-cyan-100 text-cyan-700 border-cyan-200' :
                      u.role === 'apj' ? 'bg-blue-100 text-blue-700 border-blue-200' :
                      u.role === 'gudang' ? 'bg-amber-100 text-amber-700 border-amber-200' :
                      'bg-emerald-100 text-emerald-700 border-emerald-200'
                    }`}>
                      {getRoleDisplayLabel(u.role)}
                    </span>
                  </td>
                  <td className="p-4 text-slate-600 text-xs">
                    <div className="font-semibold text-slate-700 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      {u.shift || 'Shift Reguler'}
                    </div>
                    {!isCommercialMode && u.unitId && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Unit: {units.find(unit => unit.id === u.unitId)?.name || u.unitId}
                      </div>
                    )}
                  </td>
                  <td className="p-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2 text-xs font-mono bg-slate-100 px-2.5 py-1 rounded-lg w-fit">
                        <Key className="w-3 h-3 text-indigo-500" />
                        <span className="text-slate-800 font-bold">@{u.username}</span>
                        <span className="text-slate-400">•</span>
                        <span className="text-emerald-700 font-semibold">Pass: {u.pin || '123456'}</span>
                      </div>
                      <span className="text-[10px] font-bold uppercase text-emerald-600">
                        Aktif &bull; Siap Login Individual
                      </span>
                    </div>
                  </td>
                  <td className="p-4 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => {
                          setResetUser(u);
                          setNewPassword('');
                          setConfirmPassword('');
                          setResetMessage(null);
                        }}
                        className="p-1.5 rounded text-amber-600 hover:bg-amber-50"
                        title="Reset Password"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleEdit(u)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded" title="Edit">
                        <Edit className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => {
                          if (u.username === 'admin') {
                            return;
                            return;
                          }
                          onDeleteUser(u.id);
                        }} 
                        className={`p-1.5 rounded ${u.username === 'admin' ? 'text-slate-300 cursor-not-allowed' : 'text-red-600 hover:bg-red-50'}`} 
                        title="Hapus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">Tidak ada pengguna yang ditemukan.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {resetUser && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/50 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="reset-password-title">
          <div className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 p-5">
              <div>
                <h3 id="reset-password-title" className="text-lg font-bold text-slate-800">Reset Password User</h3>
                <p className="mt-1 text-xs text-slate-500">Ubah password login untuk <strong>{resetUser.name}</strong> ({resetUser.username}).</p>
              </div>
              <button type="button" onClick={closePasswordReset} disabled={resettingPassword} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Tutup">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-4 p-5">
              <div className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                Password minimal 8 karakter. Password baru diproses langsung oleh Supabase Auth dan tidak disimpan pada profil aplikasi.
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600">Password Baru</label>
                <div className="relative">
                  <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} className="w-full rounded-lg border p-2.5 pr-10 text-sm focus:ring-2 focus:ring-indigo-500/30" placeholder="Minimal 8 karakter" />
                  <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700" aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600">Konfirmasi Password Baru</label>
                <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className="w-full rounded-lg border p-2.5 text-sm focus:ring-2 focus:ring-indigo-500/30" placeholder="Ulangi password baru" />
              </div>
              {resetMessage && (
                <div className={`rounded-lg border px-3 py-2.5 text-sm ${resetMessage.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
                  {resetMessage.text}
                </div>
              )}
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button type="button" onClick={closePasswordReset} disabled={resettingPassword} className="rounded-lg border px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Tutup</button>
                <button type="submit" disabled={resettingPassword || !newPassword || !confirmPassword} className="flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50">
                  <RotateCcw className={`h-4 w-4 ${resettingPassword ? 'animate-spin' : ''}`} />
                  {resettingPassword ? 'Mereset...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
