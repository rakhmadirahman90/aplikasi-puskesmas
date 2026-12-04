import React, { useState } from 'react';
import { User, Lock, LogIn, ShieldCheck, PackageCheck, ClipboardCheck, Building2, Stethoscope, Eye, EyeOff, Database, FileBarChart, UsersRound } from 'lucide-react';
import { UserAccount, ThemeInfo } from '../types';
import { INITIAL_USERS } from '../mockData';
import { supabase, isOfflineMode } from '../firebase';

interface LoginViewProps {
  usersStore: UserAccount[];
  onLogin: (user: UserAccount) => void;
  currentTheme: string;
  onChangeTheme: (themeId: string) => void;
  themes: ThemeInfo[];
}

export default function LoginView({ usersStore, onLogin }: LoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const availableUsers = usersStore && usersStore.length > 0 ? usersStore : INITIAL_USERS;

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    void (async () => {
      const identifier = username.trim().toLowerCase();
      const plainUsername = identifier.includes('@') ? identifier.split('@')[0] : identifier;

      // 1. Check built-in / local user store first if password matches configured PIN or default '123456'
      const localMatch = availableUsers.find(
        (u) =>
          u.username.toLowerCase() === plainUsername &&
          ((u.pin && u.pin === password) || (!u.pin && password === '123456') || INITIAL_USERS.some((initU) => initU.username.toLowerCase() === plainUsername && initU.pin === password))
      );
      if (localMatch) {
        onLogin(localMatch);
        setIsLoading(false);
        return;
      }

      // 2. Authenticate via Supabase Auth when online
      if (!supabase || isOfflineMode()) {
        setError('Username atau password tidak sesuai.');
        setIsLoading(false);
        return;
      }

      const email = identifier.includes('@') ? identifier : `${identifier}@puskesmas.parepare`;
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email, password });

      if (authError || !authData?.user) {
        setError('Username atau password tidak sesuai.');
        setIsLoading(false);
        return;
      }

      const { data, error: profileError } = await supabase
        .from('app_users')
        .select('id, username, name, role, unit_id')
        .eq('auth_user_id', authData.user.id)
        .maybeSingle();

      if (profileError || !data) {
        const fallbackProfile = availableUsers.find((u) => u.username.toLowerCase() === plainUsername);
        if (fallbackProfile) {
          onLogin(fallbackProfile);
          setIsLoading(false);
          return;
        }
        await supabase.auth.signOut();
        setError('Profil akses belum terhubung. Hubungi administrator.');
        setIsLoading(false);
        return;
      }

      onLogin({ id: data.id, username: data.username, pin: '', role: data.role, name: data.name, unitId: data.unit_id || undefined });
      setIsLoading(false);
    })();
  };

  return (
    <main className="sifp-login min-h-[100dvh]">
      <section className="sifp-login-brand">
        <div className="sifp-login-brand-inner">
          <div className="sifp-agency-mark"><Building2 /><div><b>DINAS KESEHATAN</b><span>KOTA PAREPARE</span></div></div>
          <div>
            <span className="sifp-kicker">SIMF • Sistem Informasi Manajemen Farmasi</span>
            <h1>Farmasi Puskesmas<br/><strong>terintegrasi dalam satu sistem.</strong></h1>
            <p>Kelola persediaan dan pelayanan farmasi dari penerimaan gudang hingga pelaporan dengan alur kerja yang ringkas, konsisten, dan berbasis hak akses.</p>
          </div>
          <div className="sifp-login-flow">
            <div><PackageCheck/><span><b>Persediaan</b><small>Stok, batch, kedaluwarsa dan mutasi antar unit</small></span></div>
            <div><ClipboardCheck/><span><b>Transaksi</b><small>Penerimaan, ampra, resep dan pemakaian harian</small></span></div>
            <div><FileBarChart/><span><b>Pelaporan</b><small>Rekap farmasi dan laporan operasional terintegrasi</small></span></div>
          </div>
          <div className="sifp-login-flow">
            <div><Database/><span><b>Data terpusat</b><small>Master obat dan unit pelayanan tersinkron</small></span></div>
            <div><UsersRound/><span><b>Akses berbasis role</b><small>Admin, APJ, Gudang, Farmasi dan Unit/Pustu</small></span></div>
            <div><Stethoscope/><span><b>Pelayanan pasien</b><small>Resep terhubung dengan stok ruang farmasi</small></span></div>
          </div>
          <p className="sifp-login-footnote">Sistem Informasi Farmasi Puskesmas • Kota Parepare, Sulawesi Selatan</p>
        </div>
      </section>

      <section className="sifp-login-panel">
        <div className="sifp-login-card">
          <div className="sifp-login-mobile-brand"><Building2/><div><b>SIMF PUSKESMAS</b><span>Dinas Kesehatan Kota Parepare</span></div></div>
          <div className="sifp-login-heading">
            <span className="sifp-login-icon"><ShieldCheck/></span>
            <div><h2>Selamat Datang</h2><p>Masuk menggunakan akun yang telah diberikan administrator.</p></div>
          </div>

          <form onSubmit={handleLogin} className="sifp-login-form">
            {error && <div className="sifp-login-error" role="alert"><ShieldCheck/><span>{error}</span></div>}
            <label><span>Username</span><div className="sifp-field"><User/><input autoComplete="username" autoCapitalize="none" required value={username} disabled={isLoading} onChange={e=>setUsername(e.target.value)} placeholder="Masukkan username"/></div></label>
            <label><span>Password</span><div className="sifp-field"><Lock/><input type={showPassword?'text':'password'} autoComplete="current-password" required value={password} disabled={isLoading} onChange={e=>setPassword(e.target.value)} placeholder="Masukkan password"/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Sembunyikan password':'Tampilkan password'}>{showPassword?<EyeOff/>:<Eye/>}</button></div></label>
            <button type="submit" disabled={isLoading} className="sifp-login-submit">{isLoading?<><span className="sifp-spinner"/>Memverifikasi...</>:<><LogIn/>Masuk ke SIMF</>}</button>
          </form>

          <div className="sifp-role-note"><b>Akses aman sesuai kewenangan</b><span>Administrator • APJ/Apoteker • Gudang Farmasi • Ruang Farmasi • Pustu/Unit</span></div>
          <p className="sifp-login-security">Akses dan data operasional mengikuti akun pengguna. Jangan membagikan kredensial login kepada pengguna lain.</p>
        </div>
      </section>
    </main>
  );
}
