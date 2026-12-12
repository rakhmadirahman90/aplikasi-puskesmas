/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// deployment-sync: 2026-10-04T02:15:00+08:00 aplikasi-puskesmas-production
import React, { useState, useEffect } from 'react';
import { Medicine, StockStore, Receipt, Ampra, Prescription, DailyUsage, Disposal, UnitInfo, UserAccount, AppRole, ThemeInfo, THEMES_LIST, SystemConfig, PosTransaction, LiveOpnameRecord } from './types';
import { db, seedDatabaseIfEmpty, onSnapshot, collection, doc, setDoc, deleteDoc, supabase, notifyFacilityModeChanged } from './firebase';

// Subcomponents
import DashboardView from './components/DashboardView';
import PenerimaanGudangView from './components/PenerimaanGudangView';
import AmpraGudangView from './components/AmpraGudangView';
import ApotekPasienView from './components/ApotekPasienView';
import KasirApotekView from './components/KasirApotekView';
import LiveStockOpnameView from './components/LiveStockOpnameView';
import UsageUnitView from './components/UsageUnitView';
import LaporanView from './components/LaporanView';
import LoginView from './components/LoginView';
import UserManagementView from './components/UserManagementView';
import MasterDataView from './components/MasterDataView';
import DisposalCorrectionView from './components/DisposalCorrectionView';
import OpeningReconciliationView from './components/OpeningReconciliationView';
import ModuleErrorBoundary from './components/ModuleErrorBoundary';
import { MobileReceiptsView, MobileAmpraView } from './components/MobileTransactionViews';

import { motion, AnimatePresence } from 'motion/react';

import {
  Activity,
  ArrowRightLeft,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Pill,
  Settings,
  Palette,
  ShieldCheck,
  Truck,
  Users,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  X,
  Menu,
  ChevronRight,
  CircleUserRound,
  Command,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShoppingCart
} from 'lucide-react';

const LOCAL_STORAGE_KEY_STOCKS = 'sifp_stocks_store';
const LOCAL_STORAGE_KEY_RECEIPTS = 'sifp_receipts_store';
const LOCAL_STORAGE_KEY_AMPRAS = 'sifp_ampras_store';
const LOCAL_STORAGE_KEY_PRESCRIPTIONS = 'sifp_prescriptions_store';
const LOCAL_STORAGE_KEY_USAGES = 'sifp_usages_store';
const LOCAL_STORAGE_KEY_ROLE = 'sifp_active_role_store';
const LOCAL_STORAGE_KEY_DATE = 'sifp_system_date_store';
const LOCAL_STORAGE_KEY_THEME = 'sifp_selected_theme_store';

const THEME_VARIABLES_MAP: Record<string, Record<string, string>> = {
  emerald: {
    '--color-emerald-50': '#f0fdf4',
    '--color-emerald-100': '#dcfce7',
    '--color-emerald-200': '#bbf7d0',
    '--color-emerald-300': '#86efac',
    '--color-emerald-400': '#4ade80',
    '--color-emerald-500': '#10b981',
    '--color-emerald-600': '#059669',
    '--color-emerald-700': '#047857',
    '--color-emerald-800': '#065f46',
    '--color-emerald-900': '#064e3b',
    '--color-emerald-950': '#022c22',
  },
  blue: {
    '--color-emerald-50': '#eff6ff',
    '--color-emerald-100': '#dbeafe',
    '--color-emerald-200': '#bfdbfe',
    '--color-emerald-300': '#93c5fd',
    '--color-emerald-400': '#60a5fa',
    '--color-emerald-500': '#3b82f6',
    '--color-emerald-600': '#2563eb',
    '--color-emerald-700': '#1d4ed8',
    '--color-emerald-800': '#1e40af',
    '--color-emerald-900': '#1e3a8a',
    '--color-emerald-950': '#172554',
  },
  teal: {
    '--color-emerald-50': '#f0fdfa',
    '--color-emerald-100': '#ccfbf1',
    '--color-emerald-200': '#99f6e4',
    '--color-emerald-300': '#5eead4',
    '--color-emerald-400': '#2dd4bf',
    '--color-emerald-500': '#14b8a6',
    '--color-emerald-600': '#0d9488',
    '--color-emerald-700': '#0f766e',
    '--color-emerald-800': '#115e59',
    '--color-emerald-900': '#134e4a',
    '--color-emerald-950': '#042f2e',
  },
  violet: {
    '--color-emerald-50': '#f5f3ff',
    '--color-emerald-100': '#ede9fe',
    '--color-emerald-200': '#ddd6fe',
    '--color-emerald-300': '#c4b5fd',
    '--color-emerald-400': '#a78bfa',
    '--color-emerald-500': '#8b5cf6',
    '--color-emerald-600': '#7c3aed',
    '--color-emerald-700': '#6d28d9',
    '--color-emerald-800': '#5b21b6',
    '--color-emerald-900': '#4c1d95',
    '--color-emerald-950': '#2e1065',
  },
  slate: {
    '--color-emerald-50': '#f8fafc',
    '--color-emerald-100': '#f1f5f9',
    '--color-emerald-200': '#e2e8f0',
    '--color-emerald-300': '#cbd5e1',
    '--color-emerald-400': '#94a3b8',
    '--color-emerald-500': '#64748b',
    '--color-emerald-600': '#475569',
    '--color-emerald-700': '#334155',
    '--color-emerald-800': '#1e293b',
    '--color-emerald-900': '#0f172a',
    '--color-emerald-950': '#090d16',
  }
};

const INDONESIAN_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const INDONESIAN_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export default function App() {
  const isSupabaseConfigured = Boolean(import.meta.env.VITE_SUPABASE_URL && (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY));

  // Navigation
  const [activeTab, setActiveTab] = useState<string>('dashboard');

  // Theme selection
  const [theme, setTheme] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY_THEME);
      return saved || 'emerald';
    } catch (_) {
      return 'emerald';
    }
  });

  // Clock dynamic time
  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  // Effect to apply theme variable configuration
  useEffect(() => {
    try {
      const activeThemeVars = THEME_VARIABLES_MAP[theme] || THEME_VARIABLES_MAP.emerald;
      Object.entries(activeThemeVars).forEach(([key, val]) => {
        document.documentElement.style.setProperty(key, val);
      });
      localStorage.setItem(LOCAL_STORAGE_KEY_THEME, theme);
    } catch (e) {
      console.error("Gagal menerapkan tema pada root element", e);
    }
  }, [theme]);

  // Effect to interval clock
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  // Custom Toast Notifications Center
  const [notifications, setNotifications] = useState<Array<{
    id: string;
    type: 'success' | 'error' | 'warning' | 'info';
    message: string;
  }>>([]);

  const addNotification = (type: 'success' | 'error' | 'warning' | 'info', message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    setNotifications(prev => [...prev, { id, type, message }]);
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== id));
    }, 5000);
  };

  const removeNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };
  type ConfirmState = { title:string; message:string; confirmLabel:string; tone:'danger'|'warning'|'info'; resolve:(value:boolean)=>void };
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const requestConfirm = (title:string, message:string, confirmLabel='Lanjutkan', tone:'danger'|'warning'|'info'='warning') =>
    new Promise<boolean>((resolve) => setConfirmState({title,message,confirmLabel,tone,resolve}));
  const closeConfirm = (result:boolean) => {
    setConfirmState(prev => { prev?.resolve(result); return null; });
  };

  // Core SIFP State
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [units, setUnits] = useState<UnitInfo[]>([]);
  
  // Reactive state loaded from Firestore in real-time
  const [stocks, setStocks] = useState<StockStore>({});
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [ampras, setAmpras] = useState<Ampra[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [usages, setUsages] = useState<DailyUsage[]>([]);
  const [disposals, setDisposals] = useState<Disposal[]>([]);
  const [posTransactions, setPosTransactions] = useState<PosTransaction[]>([]);
  const [reversedTransactionKeys, setReversedTransactionKeys] = useState<Set<string>>(new Set());

  // Expiration calibrators
  const [systemDate, setSystemDate] = useState<string>(new Date().toISOString().slice(0,10));
  
  // Dynamic UI Config
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(() => {
    let savedMode: 'puskesmas' | 'apotek_komersil' = 'puskesmas';
    try {
      const m = localStorage.getItem('sifp_facility_mode_v1') || localStorage.getItem('sifp_facility_mode');
      if (m === 'apotek_komersil' || m === 'puskesmas') savedMode = m;
    } catch {
      // ignore
    }
    return {
      headerTitle: "Sistem Informasi Farmasi Puskesmas",
      headerSubtitle: "Dinas Kesehatan Kota Parepare • Persediaan & Pelayanan Terintegrasi",
      footerText: "Sistem Informasi Farmasi Puskesmas • Dinas Kesehatan Kota Parepare",
      sidebarVisible: true,
      facilityMode: savedMode
    };
  });

  const facilityMode = systemConfig.facilityMode || 'puskesmas';
  const isCommercialMode = facilityMode === 'apotek_komersil';

  const displayHeaderTitle = isCommercialMode
    ? (!systemConfig.headerTitle || systemConfig.headerTitle.toLowerCase().includes('puskesmas')
        ? 'SIM-APOTEK • Sistem Informasi Manajemen & Kasir Apotek'
        : systemConfig.headerTitle)
    : systemConfig.headerTitle || 'Sistem Informasi Farmasi Puskesmas';

  const displayHeaderSubtitle = isCommercialMode
    ? (!systemConfig.headerSubtitle ||
      systemConfig.headerSubtitle.toLowerCase().includes('puskesmas') ||
      systemConfig.headerSubtitle.toLowerCase().includes('dinas kesehatan')
        ? 'Manajemen Persediaan Obat, Penetapan Margin Harga, Kasir POS & Laporan Omzet Apotek'
        : systemConfig.headerSubtitle)
    : systemConfig.headerSubtitle || 'Dinas Kesehatan Kota Parepare • Persediaan & Pelayanan Terintegrasi';

  const displayFooterText = isCommercialMode
    ? '© 2026 SIM-APOTEK • Sistem Informasi Manajemen & Kasir Apotek Komersil'
    : `© 2026 ${systemConfig.footerText || 'Sistem Informasi Farmasi Puskesmas • Dinas Kesehatan Kota Parepare'}`;

  useEffect(() => {
    document.title = displayHeaderTitle;
    document.documentElement.setAttribute('data-facility-mode', facilityMode);
  }, [displayHeaderTitle, facilityMode]);

  const handleToggleFacilityMode = async (mode: 'puskesmas' | 'apotek_komersil') => {
    try {
      localStorage.setItem('sifp_facility_mode', mode);
      localStorage.setItem('sifp_facility_mode_v1', mode);
    } catch {
      // ignore
    }
    setSystemConfig(prev => ({ ...prev, facilityMode: mode }));
    notifyFacilityModeChanged();
    try {
      await setDoc(doc(db, 'system', 'config'), { facilityMode: mode });
    } catch {
      // ignore
    }
    addNotification(
      'info',
      mode === 'apotek_komersil'
        ? 'Mode Apotek Komersil aktif: Stok Apotek mandiri (terpisah dari Puskesmas), Margin Harga per Item, Kasir Penjualan, Stok Opname Tanpa Tutup Toko, & Laporan Omzet.'
        : 'Mode Farmasi Puskesmas aktif: Menu penjualan dihilangkan (Puskesmas tidak menjual obat) dan tersedia Akumulasi Pengeluaran dari aplikasi e-Puskesmas.'
    );
  };

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);

  // Authenticated Role Accessors
  const activeRole = currentUser?.role || 'unit';
  const authenticatedUnitId = currentUser?.unitId || (activeRole === 'farmasi' ? 'ruang_farmasi' : '');
  const [adminViewUnitId, setAdminViewUnitId] = useState('pustu');
  const activeUnitId = isCommercialMode
    ? 'ruang_farmasi'
    : activeRole === 'unit' || activeRole === 'farmasi'
      ? authenticatedUnitId
      : adminViewUnitId;
  const userName = currentUser?.name || 'Guest User';

  // Role-based navigation:
  // Mode Puskesmas: Hilangkan penjualan ('kasir') karena Puskesmas tidak menjual obat; pengeluaran terakumulasi dari e-Puskesmas.
  const PUSKESMAS_ROLE_TAB_ACCESS: Record<AppRole, string[]> = {
    admin: ['dashboard', 'receipts', 'sp-pbf', 'disposals', 'ampra', 'apotek', 'satellites', 'reports', 'master', 'opening-reconciliation', 'users'],
    dinkes: ['dashboard', 'receipts', 'disposals', 'ampra', 'reports'],
    apj: ['dashboard', 'receipts', 'sp-pbf', 'disposals', 'ampra', 'apotek', 'satellites', 'reports', 'master', 'opening-reconciliation', 'users'],
    gudang: ['dashboard', 'receipts', 'sp-pbf', 'disposals', 'ampra', 'satellites', 'reports'],
    farmasi: ['dashboard', 'sp-pbf', 'ampra', 'apotek', 'satellites', 'reports'],
    unit: ['dashboard', 'ampra', 'satellites', 'reports']
  };

  // Mode Apotek Komersil:
  // - APJ (Apoteker Penanggung Jawab) & Admin: Kewenangan penuh seluruh 10 menu (termasuk Master Obat, Kelola Pegawai, Verifikasi Faktur, TTD SP, Retur PBF & Laporan Omzet).
  // - Pegawai Apotek 1 (role 'farmasi'): Kewenangan operasional harian 6 menu (Dashboard, Kasir Penjualan POS, Layanan Resep, Input Faktur Penerimaan, Draft SP & Stok Opname).
  const COMMERCIAL_ROLE_TAB_ACCESS: Record<AppRole, string[]> = {
    admin: ['dashboard', 'receipts', 'sp-pbf', 'kasir', 'apotek', 'live-opname', 'disposals', 'reports', 'master', 'users'],
    dinkes: ['dashboard', 'receipts', 'reports'],
    apj: ['dashboard', 'receipts', 'sp-pbf', 'kasir', 'apotek', 'live-opname', 'disposals', 'reports', 'master', 'users'],
    gudang: ['dashboard', 'receipts', 'sp-pbf', 'live-opname', 'disposals', 'reports'],
    farmasi: ['dashboard', 'kasir', 'apotek', 'receipts', 'sp-pbf', 'live-opname'],
    unit: ['dashboard', 'kasir']
  };

  const ROLE_TAB_ACCESS = isCommercialMode ? COMMERCIAL_ROLE_TAB_ACCESS : PUSKESMAS_ROLE_TAB_ACCESS;

  const canAccessTab = (tab: string) => ROLE_TAB_ACCESS[activeRole]?.includes(tab) ?? false;

  const navigateToTab = (tab: string) => {
    if (!canAccessTab(tab)) {
      addNotification('warning', 'Menu tersebut tidak tersedia pada mode atau kewenangan akun saat ini.');
      return;
    }
    setActiveTab(tab);
    setMobileNavOpen(false);
    window.requestAnimationFrame(() => {
      document.getElementById('scrollable-content-area')?.scrollTo({ top: 0, behavior: 'auto' });
      document.getElementById('main-content-pane')?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  };

  useEffect(() => {
    const pane = document.getElementById('scrollable-content-area');
    if (pane) pane.scrollTop = 0;
  }, [activeTab]);

  // Never leave the content pane blank when the authenticated role or facility mode cannot access a stale tab.
  useEffect(() => {
    if (!ROLE_TAB_ACCESS[activeRole]?.includes(activeTab)) {
      setActiveTab(ROLE_TAB_ACCESS[activeRole]?.[0] || 'dashboard');
    }
  }, [activeRole, activeTab, isCommercialMode]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const NAV_ITEMS: Array<{ id: string; label: string; short: string; icon: React.ElementType; section?: string }> = isCommercialMode
    ? [
        { id: 'dashboard', label: 'Dashboard Apotek', short: 'Home', icon: LayoutDashboard, section: 'Ringkasan' },
        { id: 'receipts', label: 'Penerimaan & Margin Harga', short: 'Terima', icon: Truck, section: 'Penerimaan & Stok' },
        { id: 'sp-pbf', label: 'Surat Pesanan (SP) ke PBF', short: 'SP PBF', icon: ClipboardList, section: 'Penerimaan & Stok' },
        { id: 'live-opname', label: 'Stok Opname (Tanpa Tutup Toko)', short: 'Opname', icon: ClipboardCheck, section: 'Penerimaan & Stok' },
        { id: 'kasir', label: 'Aplikasi Kasir Penjualan', short: 'Kasir', icon: ShoppingCart, section: 'Penjualan Apotek' },
        { id: 'apotek', label: 'Layanan Resep Dokter', short: 'Resep', icon: Pill, section: 'Penjualan Apotek' },
        { id: 'disposals', label: 'Retur PBF & Koreksi Stok', short: 'Retur', icon: AlertTriangle, section: 'Penerimaan & Stok' },
        { id: 'reports', label: 'Laporan Penjualan & Omzet', short: 'Omzet', icon: FileText, section: 'Pelaporan' },
        { id: 'master', label: 'Master Obat & BMHP', short: 'Master', icon: Database, section: 'Pengaturan' },
        { id: 'users', label: 'Pegawai (1 Akun = 1 Orang)', short: 'Pegawai', icon: ShieldCheck, section: 'Pengaturan' }
      ]
    : [
        { id: 'dashboard', label: 'Dashboard Puskesmas', short: 'Home', icon: LayoutDashboard, section: 'Ringkasan' },
        { id: 'receipts', label: 'Penerimaan BAP / PBF', short: 'Terima', icon: Truck, section: 'Transaksi Gudang' },
        { id: 'sp-pbf', label: 'Surat Pesanan (SP) ke PBF', short: 'SP PBF', icon: ClipboardList, section: 'Transaksi Gudang' },
        { id: 'disposals', label: 'Retur, Rusak & Koreksi', short: 'Koreksi', icon: AlertTriangle, section: 'Transaksi Gudang' },
        { id: 'ampra', label: 'Distribusi (Ampra Unit)', short: 'Ampra', icon: ArrowRightLeft, section: 'Transaksi Gudang' },
        { id: 'apotek', label: 'Pelayanan & Akumulasi e-Puskesmas', short: 'e-Pusk', icon: Pill, section: 'Pelayanan & Pemakaian' },
        { id: 'satellites', label: 'Pemakaian Harian Unit', short: 'Unit', icon: Database, section: 'Pelayanan & Pemakaian' },
        { id: 'reports', label: 'Laporan Terpadu Puskesmas', short: 'Laporan', icon: FileText, section: 'Pelaporan' },
        { id: 'master', label: 'Master Obat, BMHP & Unit', short: 'Master', icon: Database, section: 'Master Data' },
        { id: 'opening-reconciliation', label: 'Rekonsiliasi Opening Stock', short: 'Opening', icon: ShieldCheck, section: 'Pengaturan' },
        { id: 'users', label: 'Pengguna & Hak Akses', short: 'User', icon: ShieldCheck, section: 'Pengaturan' }
      ];

  const visibleNavItems = NAV_ITEMS.filter(item => canAccessTab(item.id));
  const activeNavItem = visibleNavItems.find(item => item.id === activeTab) || visibleNavItems[0];
  // Mobile navigation uses the exact same authorized menu source/order as the desktop sidebar.
  const mobileMoreActive = activeTab !== 'dashboard';
  const roleLabel = isCommercialMode
    ? activeRole === 'apj'
      ? 'APJ (Apoteker Penanggung Jawab)'
      : activeRole === 'farmasi'
        ? 'Pegawai Apotek (Kasir & TTK)'
        : activeRole === 'unit'
          ? 'Kasir POS Apotek'
          : activeRole === 'gudang'
            ? 'Staf Penerimaan & Stok'
            : 'Pemilik / Admin Apotek'
    : activeRole === 'dinkes'
      ? 'Dinas Kesehatan'
      : activeRole === 'apj'
        ? 'APJ (Apoteker Penanggung Jawab)'
        : activeRole === 'unit'
          ? 'Unit • ' + activeUnitId
          : activeRole.charAt(0).toUpperCase() + activeRole.slice(1);

  // Keep navigation inside the authenticated user's role scope.
  useEffect(() => {
    if (currentUser && !canAccessTab(activeTab)) {
      setActiveTab('dashboard');
    }
  }, [currentUser, activeTab]);

  // Restore authenticated identity from local session or Supabase Auth session.
  useEffect(() => {
    try {
      const saved = localStorage.getItem('sifp_current_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.id && parsed?.username) {
          setCurrentUser(parsed);
        }
      }
    } catch {
      // ignore parse errors
    }
    if (!supabase) return;
    let mounted = true;
    const loadSessionUser = async (sessionUser?: { id: string } | null) => {
      try {
        let user = sessionUser;
        if (user === undefined) {
          const { data: { session } } = await supabase.auth.getSession();
          user = session?.user ?? null;
        }
        if (!mounted || !user) return;
        const { data } = await supabase
          .from('app_users')
          .select('id, username, name, role, unit_id')
          .eq('auth_user_id', user.id)
          .maybeSingle();
        if (mounted && data) {
          const acc = { id:data.id, username:data.username, pin:'', role:data.role, name:data.name, unitId:data.unit_id || undefined };
          setCurrentUser(acc);
          localStorage.setItem('sifp_current_user', JSON.stringify(acc));
        }
      } catch {
        // Ignore offline session check
      }
    };
    void loadSessionUser();
    const { data: listener } = supabase.auth.onAuthStateChange((_event: string, session: any) => {
      void loadSessionUser(session?.user ?? null);
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  const refreshReversalRegistry = async () => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc('list_transaction_reversals');
    if (error) return;
    const rows = Array.isArray(data) ? data : [];
    setReversedTransactionKeys(new Set(rows.map((r: any) => `${r.transaction_kind}:${r.transaction_id}`)));
  };

  useEffect(() => {
    if (currentUser?.id) void refreshReversalRegistry();
    else setReversedTransactionKeys(new Set());
  }, [currentUser?.id]);

  const handleLogin = (user: UserAccount) => {
    setCurrentUser(user);
    try {
      localStorage.setItem('sifp_current_user', JSON.stringify(user));
    } catch {
      // ignore storage errors
    }
    setActiveTab('dashboard');
    addNotification('success', `Berhasil login sebagai ${user.name}`);
  };

  const handleLogout = async () => {
    const ok = await requestConfirm('Keluar dari aplikasi?', 'Sesi akun Anda akan diakhiri. Pastikan transaksi yang sedang diisi sudah disimpan.', 'Ya, Logout', 'warning');
    if (!ok) { addNotification('info', 'Logout dibatalkan. Anda tetap masuk ke aplikasi.'); return; }
    try {
      localStorage.removeItem('sifp_current_user');
      if (supabase) {
        await supabase.auth.signOut().catch(() => {});
      }
      addNotification('success', 'Logout berhasil. Sesi aplikasi telah ditutup dengan aman.');
      setCurrentUser(null);
      setActiveTab('dashboard');
    } catch (e:any) {
      addNotification('error', e?.message || 'Logout gagal. Silakan coba kembali.');
    }
  };

  // Set up Supabase Real-Time Subscriptions once authenticated
  useEffect(() => {
    if (!currentUser?.id) return;
    let unsubscribes: Array<() => void> = [];

    const setupDatabaseSubscription = async () => {
      // Database is authoritative in Supabase; never reseed from mockData.ts.
      await seedDatabaseIfEmpty();

      // 1. Real-time system config
      const unsubConfig = onSnapshot(doc(db, 'system', 'config'), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.systemDate) setSystemDate(data.systemDate);
          
          if (data.facilityMode === 'puskesmas' || data.facilityMode === 'apotek_komersil') {
            try {
              localStorage.setItem('sifp_facility_mode', data.facilityMode);
              localStorage.setItem('sifp_facility_mode_v1', data.facilityMode);
            } catch { /* ignore */ }
          }
          setSystemConfig(prev => ({
            ...prev,
            headerTitle: data.headerTitle || prev.headerTitle,
            headerSubtitle: data.headerSubtitle || prev.headerSubtitle,
            footerText: data.footerText || prev.footerText,
            sidebarVisible: data.sidebarVisible !== undefined ? data.sidebarVisible : prev.sidebarVisible,
            facilityMode: data.facilityMode || prev.facilityMode
          }));
        }
      }, (error) => addNotification('error', `Konfigurasi sistem gagal dimuat: ${error?.message || 'koneksi ditolak'}`));
      unsubscribes.push(unsubConfig);

      // 2. Real-time stocks store
      const unsubStocks = onSnapshot(collection(db, 'stocks'), (qSnap) => {
        const updatedStocks: StockStore = {};
        qSnap.forEach((docSnap) => {
          updatedStocks[docSnap.id] = docSnap.data() as any;
        });
        setStocks(updatedStocks);
      }, (error) => addNotification('error', `Stok & batch gagal dimuat: ${error?.message || 'koneksi ditolak'}`));
      unsubscribes.push(unsubStocks);

      // 3. Real-time receipts
      const unsubReceipts = onSnapshot(collection(db, 'receipts'), (qSnap) => {
        const updatedReceipts: Receipt[] = [];
        qSnap.forEach((docSnap) => {
          updatedReceipts.push(docSnap.data() as Receipt);
        });
        updatedReceipts.sort((a, b) => new Date(b.timestamp || b.date).getTime() - new Date(a.timestamp || a.date).getTime());
        setReceipts(updatedReceipts);
      }, (error) => addNotification('error', `Penerimaan BAP/PBF gagal dimuat: ${error?.message || 'akses database ditolak'}`));
      unsubscribes.push(unsubReceipts);

      // 4. Real-time ampras
      const unsubAmpras = onSnapshot(collection(db, 'ampras'), (qSnap) => {
        const updatedAmpras: Ampra[] = [];
        qSnap.forEach((docSnap) => {
          updatedAmpras.push(docSnap.data() as Ampra);
        });
        updatedAmpras.sort((a, b) => new Date(b.timestamp || b.date).getTime() - new Date(a.timestamp || a.date).getTime());
        setAmpras(updatedAmpras);
      }, (error) => addNotification('error', `Data Ampra gagal dimuat: ${error?.message || 'akses database ditolak'}`));
      unsubscribes.push(unsubAmpras);

      // 5. Real-time prescriptions
      const unsubPrescriptions = onSnapshot(collection(db, 'prescriptions'), (qSnap) => {
        const updatedPrescriptions: Prescription[] = [];
        qSnap.forEach((docSnap) => {
          updatedPrescriptions.push(docSnap.data() as Prescription);
        });
        updatedPrescriptions.sort((a, b) => new Date(b.timestamp || b.date).getTime() - new Date(a.timestamp || a.date).getTime());
        setPrescriptions(updatedPrescriptions);
      }, (error) => addNotification('error', `Data resep gagal dimuat: ${error?.message || 'akses database ditolak'}`));
      unsubscribes.push(unsubPrescriptions);

      // 6. Real-time usages
      const unsubUsages = onSnapshot(collection(db, 'usages'), (qSnap) => {
        const updatedUsages: DailyUsage[] = [];
        qSnap.forEach((docSnap) => {
          updatedUsages.push(docSnap.data() as DailyUsage);
        });
        updatedUsages.sort((a, b) => new Date(b.timestamp || b.date).getTime() - new Date(a.timestamp || a.date).getTime());
        setUsages(updatedUsages);
      }, (error) => addNotification('error', `Pemakaian harian gagal dimuat: ${error?.message || 'akses database ditolak'}`));
      unsubscribes.push(unsubUsages);

      // 7. Real-time retur/kadaluarsa
      const unsubDisposals = onSnapshot(collection(db, 'disposals'), (qSnap) => {
        const rows: Disposal[] = [];
        qSnap.forEach((docSnap) => rows.push(docSnap.data() as Disposal));
        rows.sort((a,b) => new Date(b.timestamp || b.date).getTime() - new Date(a.timestamp || a.date).getTime());
        setDisposals(rows);
      }, (error) => addNotification('error', `Retur/Rusak/Koreksi gagal dimuat: ${error?.message || 'akses database ditolak'}`));
      unsubscribes.push(unsubDisposals);

      // 7. Real-time users
      const unsubUsers = onSnapshot(collection(db, 'users'), (qSnap) => {
        const updatedUsers: UserAccount[] = [];
        qSnap.forEach((docSnap) => {
          updatedUsers.push(docSnap.data() as UserAccount);
        });
        setUsers(updatedUsers);
      }, (error) => {
        if (activeRole === 'admin') addNotification('error', `Data Pengguna gagal dimuat: ${error?.message || 'akses database ditolak'}`);
      });
      unsubscribes.push(unsubUsers);

      // 8. Real-time medicines
      const unsubMedicines = onSnapshot(collection(db, 'medicines'), (qSnap) => {
        const updatedMedicines: Medicine[] = [];
        qSnap.forEach((docSnap) => {
          updatedMedicines.push(docSnap.data() as Medicine);
        });
        updatedMedicines.sort((a, b) =>
          String(a?.name || '').localeCompare(String(b?.name || ''), 'id', { sensitivity: 'base' })
        );
        setMedicines(updatedMedicines);
      }, (error) => addNotification('error', `Katalog obat gagal dimuat: ${error?.message || 'akses database ditolak'}`));
      unsubscribes.push(unsubMedicines);

      // 9. Real-time units
      const unsubUnits = onSnapshot(collection(db, 'units'), (qSnap) => {
        const updatedUnits: UnitInfo[] = [];
        qSnap.forEach((docSnap) => {
          updatedUnits.push(docSnap.data() as UnitInfo);
        });
        setUnits(updatedUnits);
      }, (error) => addNotification('error', `Data unit/jejaring gagal dimuat: ${error?.message || 'akses database ditolak'}`));
      unsubscribes.push(unsubUnits);

      // 10. Real-time POS sales (Kasir Apotek)
      const unsubPos = onSnapshot(collection(db, 'pos_sales'), (qSnap) => {
        const updatedPos: PosTransaction[] = [];
        qSnap.forEach((docSnap) => {
          updatedPos.push(docSnap.data() as PosTransaction);
        });
        updatedPos.sort((a, b) => new Date(b.timestamp || b.date).getTime() - new Date(a.timestamp || a.date).getTime());
        setPosTransactions(updatedPos);
      });
      unsubscribes.push(unsubPos);
    };

    setupDatabaseSubscription().catch(e => {
      console.error("Supabase database synchronization failure:", e);
      addNotification('error', 'Gagal menyinkronkan database Supabase.');
    });

    return () => {
      unsubscribes.forEach(unsub => unsub());
    };
  }, [currentUser?.id]);

  const handleAddUser = async (user: UserAccount) => {
    try {
      await setDoc(doc(db, 'users', user.id), user);
      addNotification('success', `User ${user.username} berhasil dibuat.`);
    } catch {
      addNotification('error', "Gagal menambah user.");
    }
  };

  const handleUpdateUser = async (id: string, updates: Partial<UserAccount>) => {
    try {
      const u = users.find(x => x.id === id);
      if (!u) return;
      await setDoc(doc(db, 'users', id), { ...u, ...updates });
      addNotification('success', "User berhasil diupdate.");
    } catch {
      addNotification('error', "Gagal update user.");
    }
  };

  const handleDeleteUser = async (id: string) => {
    if (!(await requestConfirm('Hapus pengguna?', 'Akun pengguna akan dihapus dan aksesnya ke aplikasi dihentikan.', 'Hapus Pengguna', 'danger'))) { addNotification('info','Penghapusan pengguna dibatalkan.'); return; }
    try {
      await deleteDoc(doc(db, 'users', id));
      addNotification('success', "User berhasil dihapus.");
    } catch {
      addNotification('error', "Gagal hapus user.");
    }
  };

  // Date changes helper
  const handleSetSystemDate = async (date: string) => {
    try {
      await setDoc(doc(db, 'system', 'config'), { systemDate: date });
      addNotification('success', `Tanggal sistem disinkronkan ke ${date}`);
    } catch (e) {
      console.error(e);
      addNotification('error', "Gagal memperbarui tanggal sistem.");
    }
  };

  // MASTER DATA EVENTS
  const handleAddMedicine = async (m: Medicine) => {
    try { await setDoc(doc(db, 'medicines', m.id), m); addNotification('success', 'Obat baru berhasil ditambahkan.'); } 
    catch { addNotification('error', 'Gagal menambahkan obat.'); }
  };
  const handleUpdateMedicine = async (id: string, m: Partial<Medicine>) => {
    try { const old = medicines.find(x=>x.id===id); if(!old) return; await setDoc(doc(db, 'medicines', id), {...old, ...m}); addNotification('success', 'Obat berhasil diupdate.'); }
    catch { addNotification('error', 'Gagal update obat.'); }
  };
  const handleDeleteMedicine = async (id: string) => {
    if (!(await requestConfirm('Hapus obat?', 'Data master obat akan dihapus. Pastikan obat tidak sedang dibutuhkan transaksi aktif.', 'Hapus Obat', 'danger'))) { addNotification('info','Penghapusan obat dibatalkan.'); return; }
    try { await deleteDoc(doc(db, 'medicines', id)); addNotification('success', 'Obat berhasil dihapus.'); }
    catch { addNotification('error', 'Gagal hapus obat.'); }
  };

  const handleAddUnit = async (u: UnitInfo) => {
    try { await setDoc(doc(db, 'units', u.id), u); addNotification('success', 'Unit baru berhasil ditambahkan.'); } 
    catch { addNotification('error', 'Gagal menambahkan unit.'); }
  };
  const handleUpdateUnit = async (id: string, u: Partial<UnitInfo>) => {
    try { const old = units.find(x=>x.id===id); if(!old) return; await setDoc(doc(db, 'units', id), {...old, ...u}); addNotification('success', 'Unit berhasil diupdate.'); }
    catch { addNotification('error', 'Gagal update unit.'); }
  };
  const handleDeleteUnit = async (id: string) => {
    if (!(await requestConfirm('Hapus unit?', 'Unit/jejaring akan dihapus dari master data aplikasi.', 'Hapus Unit', 'danger'))) { addNotification('info','Penghapusan unit dibatalkan.'); return; }
    try { await deleteDoc(doc(db, 'units', id)); addNotification('success', 'Unit berhasil dihapus.'); }
    catch { addNotification('error', 'Gagal hapus unit.'); }
  };

  // RECEIPT EVENTS
  const handleAddReceipt = async (newReceipt: Receipt) => {
    try {
      const isApjOrAdmin = activeRole === 'apj' || activeRole === 'admin';
      const receiptToSave: Receipt = {
        ...newReceipt,
        verifiedByAPJ: isCommercialMode ? isApjOrAdmin : Boolean(newReceipt.verifiedByAPJ),
        apjName:
          isCommercialMode && isApjOrAdmin
            ? newReceipt.apjName || userName || 'apt. Hj. Asmawati, S.Farm'
            : newReceipt.apjName || ''
      };
      await setDoc(doc(db, 'receipts', receiptToSave.id), receiptToSave);
      if (isCommercialMode && supabase) {
        await supabase.rpc('verify_receipt_atomic', {
          p_receipt_id: receiptToSave.id,
          p_apj_name: receiptToSave.apjName || userName || 'apt. Hj. Asmawati, S.Farm',
          p_verify_apj: isApjOrAdmin
        });
      }
      addNotification(
        'success',
        isCommercialMode
          ? isApjOrAdmin
            ? `Penerimaan faktur ${receiptToSave.id} berhasil disimpan, terverifikasi APJ, dan langsung masuk ke Stok Apotek & Kasir POS!`
            : `Penerimaan faktur ${receiptToSave.id} diinput oleh ${userName}. Stok & harga jual telah masuk ke Kasir POS (Menunggu Verifikasi APJ).`
          : `Penerimaan barang ${receiptToSave.id} berhasil ditambahkan secara real-time!`
      );
    } catch (e) {
      console.error(e);
      addNotification('error', "Gagal menambahkan penerimaan.");
    }
  };

  const handleUpdateReceipt = async (receiptId: string, updatedReceipt: Receipt) => {
    try {
      const originalReceipt = receipts.find(r => r.id === receiptId);
      if (!originalReceipt) return;
      await setDoc(doc(db, 'receipts', receiptId), updatedReceipt);
      addNotification('success', `Faktur penerimaan ${updatedReceipt.documentNo || receiptId} berhasil diperbarui.`);
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || "Gagal memperbarui dokumen penerimaan.");
    }
  };

  const handleDeleteReceipt = async (receiptId: string) => {
    if (!(await requestConfirm('Hapus draft penerimaan?', `Draft ${receiptId} akan dihapus. Dokumen yang sudah final tidak boleh diubah.`, 'Hapus Draft', 'danger'))) { addNotification('info','Penghapusan draft penerimaan dibatalkan.'); return; }
    try {
      if (!supabase) throw new Error('Supabase belum tersedia.');
      const { error } = await supabase.rpc('delete_draft_transaction', { p_kind: 'receipt', p_id: receiptId });
      if (error) throw error;
      addNotification('success', `Draft penerimaan ${receiptId} berhasil dihapus.`);
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || 'Gagal menghapus draft penerimaan.');
    }
  };

  // APJ verification posts receipt and Gudang stock in one PostgreSQL transaction

  const handleVerifyReceipt = async (receiptId: string, apjName: string) => {
    try {
      if (!supabase) throw new Error('Supabase belum tersedia.');
      const { error } = await supabase.rpc('verify_receipt_atomic', { p_receipt_id: receiptId, p_apj_name: apjName });
      if (error) throw error;
      addNotification('success', `Penerimaan ${receiptId} diverifikasi APJ; dokumen, saldo Gudang, dan batch diposting atomik.`);
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || "Gagal memverifikasi penerimaan.");
    }
  };

  const handleUpdateSystemConfig = async (configUpdate: Partial<SystemConfig>) => {
    try {
      if (configUpdate.facilityMode) {
        try {
          localStorage.setItem('sifp_facility_mode', configUpdate.facilityMode);
          localStorage.setItem('sifp_facility_mode_v1', configUpdate.facilityMode);
        } catch { /* ignore */ }
      }
      const mergedConfig = { ...systemConfig, ...configUpdate };
      setSystemConfig(mergedConfig);
      if (configUpdate.facilityMode) {
        notifyFacilityModeChanged();
      }
      await setDoc(doc(db, 'system', 'config'), mergedConfig);
      addNotification('success', 'Konfigurasi Sistem (UI & Mode Sasaran) berhasil diperbarui secara real-time!');
    } catch (e) {
      console.error(e);
      addNotification('error', "Gagal memperbarui struktur Konfigurasi Sistem!");
    }
  };

  // AMPRA EVENTS
  const handleCreateAmpra = async (newAmpra: Ampra) => {
    try {
      await setDoc(doc(db, 'ampras', newAmpra.id), newAmpra);
      addNotification('success', `Permintaan (Ampra) ${newAmpra.id} dikirim ke Gudang secara real-time!`);
    } catch (e) {
      console.error(e);
      addNotification('error', "Gagal memproses permintaan ampra.");
    }
  };

  // Life Cycle Updater for Ampra (Gudang allocating or APJ final approval)
  const handleUpdateAmpraStatus = async (ampraId: string, updates: Partial<Ampra>) => {
    try {
      const targetAmpra = ampras.find(a => a.id === ampraId);
      if (!targetAmpra) return;

      const updatedAmpra = { ...targetAmpra, ...updates };
      if (updates.status === 'Selesai' && targetAmpra.status !== 'Selesai') {
        if (!supabase) throw new Error('Supabase belum tersedia.');
        const { error } = await supabase.rpc('complete_ampra', { p_ampra_id: ampraId, p_updates: updates });
        if (error) throw error;
        addNotification('success', `Ampra ${ampraId} selesai secara atomik. Stok Gudang dan unit tujuan telah disinkronkan dengan batch FEFO.`);
      } else {
        await setDoc(doc(db, 'ampras', ampraId), updatedAmpra);
        addNotification('success', `Permintaan (Ampra) ${ampraId} berhasil diperbarui.`);
      }
    } catch (e) {
      console.error(e);
      addNotification('error', "Gagal memperbarui status permintaan.");
    }
  };

  const handleDeleteAmpra = async (ampraId: string) => {
    if (!(await requestConfirm('Hapus draft Ampra?', `Draft ${ampraId} akan dihapus dari daftar transaksi.`, 'Hapus Draft', 'danger'))) { addNotification('info','Penghapusan draft Ampra dibatalkan.'); return; }
    try {
      if (!supabase) throw new Error('Supabase belum tersedia.');
      const { error } = await supabase.rpc('delete_draft_transaction', { p_kind: 'ampra', p_id: ampraId });
      if (error) throw error;
      addNotification('success', `Draft Ampra ${ampraId} berhasil dihapus.`);
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || 'Gagal menghapus draft Ampra.');
    }
  };

  const handleProcessDisposal = async (payload: Disposal): Promise<boolean> => {
    try {
      if (!supabase) throw new Error('Supabase belum tersedia.');
      const { error } = await supabase.rpc('process_disposal_atomic', { p_payload: payload });
      if (error) throw error;
      addNotification('success', `${payload.type} ${payload.documentNo} diproses atomik dan ledger batch tersimpan.`);
      return true;
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || 'Gagal memproses Retur/Kadaluarsa.');
      return false;
    }
  };

  const handleReverseTransaction = async (kind: string, id: string, reason: string): Promise<boolean> => {
    try {
      if (!supabase) throw new Error('Supabase belum tersedia.');
      const { error } = await supabase.rpc('reverse_transaction_atomic', { p_kind: kind, p_id: id, p_reason: reason });
      if (error) throw error;
      await refreshReversalRegistry();
      addNotification('success', `Reversal ${id} selesai atomik. Dokumen asli tetap tersimpan untuk audit.`);
      return true;
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || 'Reversal transaksi gagal.');
      return false;
    }
  };

  // PRESCRIPTION CHECKOUT IN APOTEK
  const handleAddPrescription = async (newRx: Prescription) => {
    try {
      if (!supabase) throw new Error('Supabase belum tersedia.');
      const { error } = await supabase.rpc('process_prescription', { p_payload: newRx });
      if (error) throw error;
      addNotification('success', `Resep untuk ${newRx.patientName} direkam dan stok Ruang Farmasi dikurangi secara atomik.`);
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || "Gagal memproses resep obat.");
    }
  };

  const handleUpdatePrescription = async (rxId: string, _updatedRx: Prescription) => {
    addNotification('warning', `Resep final ${rxId} tidak dapat ditimpa. Gunakan menu Retur, Rusak & Koreksi untuk reversal, lalu buat resep pengganti.`);
  };

  const handleDeletePrescription = async (rxId: string) => {
    const reason = window.prompt(`Alasan reversal resep ${rxId} (dokumen asli tidak akan dihapus):`);
    if (!reason) return;
    await handleReverseTransaction('prescription', rxId, reason);
  };

  const handleAddUsage = async (newUsage: DailyUsage) => {
    try {
      if (!supabase) throw new Error('Supabase belum tersedia.');
      const { error } = await supabase.rpc('process_daily_usage', { p_payload: newUsage });
      if (error) throw error;
      addNotification('success', 'Pemakaian harian dan pengurangan stok unit berhasil diproses secara atomik.');
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || "Gagal merekam pemakaian harian.");
    }
  };

  const handleUpdateUsage = async (usageId: string, _updatedUsage: DailyUsage) => {
    addNotification('warning', `Pemakaian final ${usageId} tidak dapat ditimpa. Gunakan menu Retur, Rusak & Koreksi untuk reversal, lalu buat catatan pengganti.`);
  };

  const handleDeleteUsage = async (usageId: string) => {
    const reason = window.prompt(`Alasan reversal pemakaian ${usageId} (dokumen asli tidak akan dihapus):`);
    if (!reason) return;
    await handleReverseTransaction('usage', usageId, reason);
  };

  const handleCheckoutPos = async (tx: PosTransaction): Promise<boolean> => {
    try {
      if (!supabase) throw new Error('Sistem database belum tersedia.');
      const { error } = await supabase.rpc('process_pos_sale', { p_payload: tx });
      if (error) throw error;
      addNotification('success', `Pembayaran Kasir ${tx.id} berhasil disimpan${tx.deductStock ? ' dan stok dipotong otomatis' : ''}.`);
      return true;
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || 'Gagal menyimpan transaksi kasir.');
      return false;
    }
  };

  const handleVoidPos = async (txId: string, reason: string): Promise<boolean> => {
    try {
      if (!supabase) throw new Error('Sistem database belum tersedia.');
      const { error } = await supabase.rpc('void_pos_sale', { p_id: txId, p_reason: reason });
      if (error) throw error;
      addNotification('info', `Nota ${txId} telah dibatalkan (Void) dan stok telah dikembalikan.`);
      return true;
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || 'Gagal membatalkan nota kasir.');
      return false;
    }
  };

  const handleApplyLiveStockAdjustment = async (
    unitId: string,
    medicineId: string,
    newPhysicalQty: number,
    record: LiveOpnameRecord
  ): Promise<void> => {
    try {
      const targetQty = Math.max(0, Math.round(Number(newPhysicalQty || 0)));
      const currentUnitStocks = { ...(stocks[unitId] || {}) };
      const existingMedStock = currentUnitStocks[medicineId] || { total: 0, batches: [] };
      const currentTotal = Number(existingMedStock.total || 0);
      const diff = targetQty - currentTotal;

      let nextBatches = Array.isArray(existingMedStock.batches)
        ? existingMedStock.batches.map(b => ({ ...b }))
        : [];
      nextBatches.sort((a, b) => new Date(a.expDate).getTime() - new Date(b.expDate).getTime());

      if (diff < 0) {
        let toReduce = Math.abs(diff);
        for (const batch of nextBatches) {
          if (toReduce <= 0) break;
          const deduct = Math.min(batch.quantity, toReduce);
          batch.quantity -= deduct;
          toReduce -= deduct;
        }
        nextBatches = nextBatches.filter(b => b.quantity > 0);
      } else if (diff > 0) {
        if (nextBatches.length > 0) {
          nextBatches[nextBatches.length - 1].quantity += diff;
        } else {
          nextBatches.push({
            batchNo: `OPNAME-${systemDate.replace(/-/g, '')}`,
            expDate: `${Number(systemDate.slice(0, 4)) + 2}-${systemDate.slice(5, 10)}`,
            quantity: diff
          });
        }
      }

      const recomputedTotal = nextBatches.reduce((s, b) => s + Number(b.quantity || 0), 0);
      currentUnitStocks[medicineId] = {
        total: recomputedTotal,
        batches: nextBatches
      };

      setStocks(prev => ({ ...prev, [unitId]: currentUnitStocks }));
      await setDoc(doc(db, 'stocks', unitId), currentUnitStocks);

      // Catat juga ke disposals sebagai berita acara koreksi opname live bila ada selisih
      if (record.varianceQty !== 0) {
        const userReasonNote = record.reason ? ` • Keterangan Selisih: ${record.reason}` : '';
        const reasonDetail = `Stok Opname Live Tanpa Tutup Toko (${record.rackLocation}) • Snapshot: ${record.systemStockAtSnapshot}, Terjual saat hitung: ${record.soldDuringOpnameQty}, Fisik: ${record.physicalCountedQty}, Selisih: ${record.varianceQty > 0 ? `+${record.varianceQty}` : record.varianceQty}${userReasonNote}`;
        const opnameAuditDoc: Disposal = {
          id: `BA-OPNAME-${record.id}`,
          documentNo: `BA-LIVE-OPNAME/${systemDate.replace(/-/g, '')}/${record.medicineId}`,
          date: systemDate,
          timestamp: new Date().toISOString(),
          type: 'Retur',
          isApprovedAPJ: true,
          officerName: userName,
          recipientName: `Stok Opname Live (${unitId})`,
          items: [
            {
              medicineId: record.medicineId,
              batchNo: nextBatches[0]?.batchNo || 'OPNAME-LIVE',
              qty: Math.abs(record.varianceQty),
              reason: reasonDetail
            }
          ]
        };
        await setDoc(doc(db, 'disposals', opnameAuditDoc.id), opnameAuditDoc).catch(() => {});
      }
    } catch (e: any) {
      console.error(e);
      addNotification('error', e?.message || 'Gagal memposting penyesuaian Stok Opname Live.');
    }
  };

  if (!currentUser) {
    return (
      <>
        <LoginView
          usersStore={users}
          onLogin={handleLogin}
          currentTheme={theme}
          onChangeTheme={setTheme}
          themes={THEMES_LIST}
          facilityMode={facilityMode}
          onSwitchFacilityMode={handleToggleFacilityMode}
        />
      </>
    );
  }

  return (
    <div
      data-facility-mode={facilityMode}
      className={`min-h-[100dvh] h-[100dvh] flex flex-col font-sans text-slate-900 overflow-hidden relative ${
        isCommercialMode ? 'bg-[#f4f6fb]' : 'bg-[#f3f8f6]'
      }`}
      id="main-app"
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className={`absolute -top-48 -right-40 h-[34rem] w-[34rem] rounded-full blur-3xl ${
            isCommercialMode ? 'bg-indigo-500/10' : 'bg-emerald-500/10'
          }`}
        />
        <div
          className={`absolute -bottom-56 -left-40 h-[30rem] w-[30rem] rounded-full blur-3xl ${
            isCommercialMode ? 'bg-sky-500/10' : 'bg-cyan-500/10'
          }`}
        />
        <div className="absolute inset-0 opacity-[0.025] futuristic-grid" />
      </div>
      <header
        className={`relative z-40 shrink-0 border-b backdrop-blur-xl shadow-xs ${
          isCommercialMode
            ? 'border-indigo-100 bg-white/95'
            : 'border-emerald-100/80 bg-white/95'
        }`}
      >
        <div className="h-16 px-3 sm:px-5 lg:px-7 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(v => !v)}
            className={`hidden md:inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition focus-visible:outline-none focus-visible:ring-2 ${
              isCommercialMode
                ? 'hover:text-indigo-700 hover:bg-indigo-50 focus-visible:ring-indigo-400/70'
                : 'hover:text-emerald-700 hover:bg-emerald-50 focus-visible:ring-emerald-400/70'
            }`}
            aria-label={sidebarCollapsed ? 'Buka sidebar' : 'Ciutkan sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(v => !v)}
            className={`md:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 focus-visible:outline-none focus-visible:ring-2 ${
              isCommercialMode
                ? 'hover:text-indigo-700 focus-visible:ring-indigo-400/70'
                : 'hover:text-emerald-700 focus-visible:ring-emerald-400/70'
            }`}
            aria-label="Buka navigasi"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`relative h-10 w-10 shrink-0 rounded-xl p-px shadow-md ${
                isCommercialMode
                  ? 'bg-gradient-to-br from-indigo-500 via-indigo-600 to-sky-500 shadow-indigo-500/20'
                  : 'bg-gradient-to-br from-emerald-400 via-emerald-500 to-cyan-500 shadow-emerald-500/20'
              }`}
            >
              <div
                className={`h-full w-full rounded-[11px] flex items-center justify-center ${
                  isCommercialMode ? 'bg-indigo-700' : 'bg-emerald-700'
                }`}
              >
                <HeartPulse className="w-5 h-5 text-white" />
              </div>
              <span
                className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white animate-pulse ${
                  isCommercialMode ? 'bg-sky-400' : 'bg-emerald-400'
                }`}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate">
                  {displayHeaderTitle}
                </h1>
                <span
                  className={`hidden sm:inline-flex rounded-md border px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider ${
                    isCommercialMode
                      ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {isCommercialMode ? 'APOTEK POS' : 'PKM LIVE'}
                </span>
              </div>
              <p className="hidden sm:block text-[10px] text-slate-500 truncate">{displayHeaderSubtitle}</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden lg:flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 h-10">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[10px] font-medium text-slate-500">Ruang kerja</span>
              <kbd
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                  isCommercialMode
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                {isCommercialMode ? 'SIM-APOTEK' : 'SIFP-PKM'}
              </kbd>
            </div>
            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 h-10">
              <Calendar className={`w-3.5 h-3.5 ${isCommercialMode ? 'text-indigo-600' : 'text-emerald-600'}`} />
              <span className="text-[10px] font-mono font-bold text-slate-700">
                {currentTime.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
            <div className="hidden md:flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-2.5 h-10">
              <div
                className={`h-7 w-7 rounded-lg border flex items-center justify-center ${
                  isCommercialMode
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                <CircleUserRound className="w-4 h-4" />
              </div>
              <div className="leading-tight max-w-36">
                <span className="block text-[10px] font-bold text-slate-800 truncate">{userName}</span>
                <span
                  className={`block text-[8px] font-bold uppercase tracking-wider truncate ${
                    isCommercialMode ? 'text-indigo-600' : 'text-emerald-700'
                  }`}
                >
                  {roleLabel}
                </span>
              </div>
            </div>
            <button
              onClick={handleLogout}
              type="button"
              title="Keluar"
              className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60 transition"
              aria-label="Keluar dari aplikasi"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div
          className={`min-h-9 py-1.5 border-t px-3 sm:px-6 lg:px-7 flex flex-wrap items-center justify-between gap-2 text-[10px] ${
            isCommercialMode
              ? 'border-indigo-100/80 bg-indigo-50/50'
              : 'border-emerald-100/80 bg-emerald-50/40'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-semibold">{isCommercialMode ? 'APOTEK POS' : 'FARMASI PKM'}</span>
            <ChevronRight className="w-3 h-3 text-slate-300" />
            <span className={`font-bold ${isCommercialMode ? 'text-indigo-700' : 'text-emerald-700'}`}>
              {activeNavItem?.label || 'Dashboard'}
            </span>
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[10px] font-bold ${
                isCommercialMode
                  ? 'border-indigo-200 bg-white text-indigo-700'
                  : 'border-emerald-200 bg-white text-emerald-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isCommercialMode ? 'bg-indigo-500' : 'bg-emerald-500'
                }`}
              />
              {isCommercialMode ? 'Mode Login: Apotek Komersil' : 'Mode Login: Farmasi Puskesmas'}
            </span>
            <span className="hidden lg:inline-flex items-center gap-1.5 text-slate-600">
              <span
                className={`h-1.5 w-1.5 rounded-full animate-pulse ${
                  isCommercialMode ? 'bg-indigo-500' : 'bg-emerald-500'
                }`}
              />
              Data real-time
            </span>
          </div>
        </div>
      </header>
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden" id="app-workspace">
        <aside
          className={`hidden md:flex shrink-0 flex-col border-r text-white shadow-xl transition-[width] duration-300 ${
            isCommercialMode
              ? 'border-indigo-900/70 bg-gradient-to-b from-[#1e1b4b] via-[#282466] to-[#151336]'
              : 'border-teal-700/70 bg-gradient-to-b from-[#116b63] to-[#0b4f49]'
          } ${sidebarCollapsed ? 'w-[76px]' : 'w-[270px]'}`}
        >
          <div className="flex-1 overflow-y-auto px-3 py-4">
            {!sidebarCollapsed && (
              <div
                className={`mb-4 border-b px-3 pb-4 ${
                  isCommercialMode ? 'border-indigo-400/25' : 'border-teal-400/25'
                }`}
              >
                <div className="flex items-center gap-2 text-base font-black tracking-[0.08em] text-white">
                  <HeartPulse className={`h-6 w-6 ${isCommercialMode ? 'text-indigo-200' : 'text-teal-200'}`} />
                  {isCommercialMode ? 'SIM-APOTEK' : 'SIMF PKM'}
                </div>
                <p className={`mt-1 pl-8 text-xs font-medium ${isCommercialMode ? 'text-indigo-200' : 'text-teal-200'}`}>
                  {isCommercialMode ? 'Apotek Komersil & POS' : 'Puskesmas Terpadu'}
                </p>
                <div className="mt-2.5 pl-8">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase tracking-wider ${
                      isCommercialMode
                        ? 'bg-indigo-500/30 text-indigo-100 border border-indigo-300/30'
                        : 'bg-emerald-500/30 text-emerald-100 border border-emerald-300/30'
                    }`}
                  >
                    {isCommercialMode ? 'Stok & Kasir Apotek' : 'Puskesmas & Sub-Unit'}
                  </span>
                </div>
              </div>
            )}
            <nav className="space-y-1" aria-label="Navigasi utama">
              {visibleNavItems.map((item, index) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const sectionChanged = index === 0 || visibleNavItems[index - 1].section !== item.section;
                return (
                  <React.Fragment key={item.id}>
                    {!sidebarCollapsed && sectionChanged && (
                      <div
                        className={`px-3 pb-1 pt-4 text-[10px] font-black uppercase tracking-[0.15em] ${
                          isCommercialMode ? 'text-indigo-300' : 'text-teal-300'
                        }`}
                      >
                        {item.section}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => navigateToTab(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`group relative w-full flex items-center ${
                        sidebarCollapsed ? 'justify-center' : 'gap-3'
                      } rounded-xl px-3 py-2.5 text-left text-[12px] font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 ${
                        isCommercialMode
                          ? active
                            ? 'bg-indigo-600/90 text-white shadow-md ring-1 ring-indigo-300/30 focus-visible:ring-indigo-200'
                            : 'text-indigo-100 hover:bg-indigo-800/70 hover:text-white focus-visible:ring-indigo-200'
                          : active
                            ? 'bg-[#0b554f] text-white shadow-md ring-1 ring-teal-400/20 focus-visible:ring-teal-200'
                            : 'text-teal-50 hover:bg-teal-700/70 hover:text-white focus-visible:ring-teal-200'
                      }`}
                    >
                      {active && (
                        <span
                          className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${
                            isCommercialMode ? 'bg-sky-300' : 'bg-teal-300'
                          }`}
                        />
                      )}
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          isCommercialMode
                            ? active
                              ? 'text-white'
                              : 'text-indigo-300 group-hover:text-indigo-100'
                            : active
                              ? 'text-teal-200'
                              : 'text-teal-300 group-hover:text-teal-100'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>
          {!sidebarCollapsed && (
            <div
              className={`border-t p-3 ${
                isCommercialMode
                  ? 'border-indigo-400/20 bg-[#151336]'
                  : 'border-teal-400/20 bg-[#0d5d56]'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-full font-black ${
                    isCommercialMode ? 'bg-indigo-200 text-indigo-900' : 'bg-teal-200 text-teal-800'
                  }`}
                >
                  {userName.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{userName}</p>
                  <p className={`truncate text-[10px] ${isCommercialMode ? 'text-indigo-200' : 'text-teal-200'}`}>
                    {roleLabel} • {isCommercialMode ? 'Apotek Komersil' : 'Puskesmas'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </aside>
        {mobileNavOpen && (
          <div
            className="md:hidden fixed inset-0 z-[80] bg-slate-950/45 backdrop-blur-[3px] p-2.5"
            onClick={() => setMobileNavOpen(false)}
          >
            <aside
              className={`flex h-[calc(100dvh-1.25rem)] w-[88%] max-w-[340px] flex-col overflow-hidden rounded-[28px] border border-white/15 text-white shadow-[0_24px_70px_rgba(15,23,42,.42)] ${
                isCommercialMode ? 'bg-[#1e1b4b]' : 'bg-[#0c625a]'
              }`}
              onClick={e => e.stopPropagation()}
            >
              <div
                className={`shrink-0 border-b border-white/10 px-4 pb-4 pt-4 bg-gradient-to-br ${
                  isCommercialMode ? 'from-[#312e81] to-[#1e1b4b]' : 'from-[#0f766e] to-[#0b5b54]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/12 ring-1 ring-white/15">
                      <HeartPulse className={`h-6 w-6 ${isCommercialMode ? 'text-indigo-200' : 'text-emerald-200'}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-black text-white">
                        {isCommercialMode ? 'SIM Apotek Komersil' : 'SIMF Puskesmas'}
                      </p>
                      <p className={`truncate text-[10px] font-semibold ${isCommercialMode ? 'text-indigo-100' : 'text-teal-100'}`}>
                        {isCommercialMode ? 'Penerimaan • Penjualan • Laporan' : `Farmasi terpadu • ${roleLabel}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white ring-1 ring-white/15 active:scale-95"
                    aria-label="Tutup navigasi"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div
                  className={`mt-4 flex items-center gap-3 rounded-2xl p-3 ring-1 ring-white/10 ${
                    isCommercialMode ? 'bg-[#151336]/75' : 'bg-[#094f49]/65'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-black ${
                      isCommercialMode ? 'bg-indigo-100 text-indigo-900' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {userName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{userName}</p>
                    <p className={`truncate text-[10px] ${isCommercialMode ? 'text-indigo-100' : 'text-teal-100'}`}>
                      {roleLabel} • {isCommercialMode ? 'Apotek Komersil' : 'Puskesmas'}
                    </p>
                  </div>
                  <span
                    className={`h-2.5 w-2.5 rounded-full ring-4 ${
                      isCommercialMode
                        ? 'bg-sky-300 ring-sky-300/15'
                        : 'bg-emerald-300 ring-emerald-300/15'
                    }`}
                  />
                </div>
              </div>
              <nav className="mobile-app-drawer flex-1 overflow-y-auto overscroll-contain px-3 py-2.5" aria-label="Navigasi mobile">
                {visibleNavItems.map((item, index) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const sectionChanged = index === 0 || visibleNavItems[index - 1].section !== item.section;
                  return (
                    <React.Fragment key={item.id}>
                      {sectionChanged && (
                        <div
                          className={`px-2 pb-1.5 pt-3 text-[9px] font-black uppercase tracking-[0.18em] ${
                            isCommercialMode ? 'text-indigo-200/90' : 'text-teal-200/90'
                          }`}
                        >
                          {item.section}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => navigateToTab(item.id)}
                        className={`relative mb-1 flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left text-[12px] font-semibold transition-all active:scale-[.985] ${
                          active
                            ? isCommercialMode
                              ? 'bg-white text-indigo-950 shadow-[0_8px_22px_rgba(15,23,42,.24)]'
                              : 'bg-white text-[#0b554f] shadow-[0_8px_22px_rgba(3,50,46,.18)]'
                            : isCommercialMode
                              ? 'text-indigo-50 hover:bg-white/10'
                              : 'text-teal-50 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            active
                              ? isCommercialMode
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-emerald-50 text-emerald-700'
                              : isCommercialMode
                                ? 'bg-white/8 text-indigo-200'
                                : 'bg-white/8 text-teal-200'
                          }`}
                        >
                          <Icon className="h-[19px] w-[19px]" />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {active && (
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              isCommercialMode ? 'bg-indigo-600' : 'bg-emerald-500'
                            }`}
                          />
                        )}
                      </button>
                    </React.Fragment>
                  );
                })}
              </nav>
              <div
                className={`shrink-0 border-t border-white/10 p-3 ${
                  isCommercialMode ? 'bg-[#151336]' : 'bg-[#0a574f]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white/10 text-xs font-bold text-white ring-1 ring-white/10 active:scale-[.985]"
                >
                  <X className="h-4 w-4" />
                  Tutup Menu
                </button>
              </div>
            </aside>
          </div>
        )}
        <section
          className={`flex-1 min-w-0 min-h-0 overflow-y-auto overscroll-contain ${
            isCommercialMode ? 'bg-[#f4f6fb]' : 'bg-[#f0fdf4]'
          }`}
          id="scrollable-content-area"
        >
          <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-5 lg:px-7 py-4 sm:py-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isCommercialMode
                        ? 'bg-indigo-600 shadow-[0_0_10px_rgba(79,70,229,.65)]'
                        : 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,.65)]'
                    }`}
                  />
                  <span className="text-[9px] font-mono uppercase tracking-[0.2em] text-slate-400">
                    Modul aktif • {isCommercialMode ? 'Mode Apotek Komersil' : 'Mode Farmasi Puskesmas'}
                  </span>
                </div>
                <h2 className="mt-1 font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 break-words">
                  {activeNavItem?.label || 'Dashboard'}
                </h2>
              </div>
              <div className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
                <CircleUserRound className={`w-3.5 h-3.5 ${isCommercialMode ? 'text-indigo-600' : 'text-emerald-600'}`} />
                <span className="text-[10px] font-semibold text-slate-600">{roleLabel}</span>
              </div>
            </div>
            <main className="min-w-0 w-full pb-20 space-y-6" id="main-content-pane">
          <ModuleErrorBoundary key={activeTab} moduleName={activeNavItem?.label || activeTab} onError={(message)=>addNotification('error',message)} onRetry={()=>window.location.reload()} onHome={()=>setActiveTab('dashboard')}>
          <div
            className={`mb-3 rounded-xl border bg-white px-3.5 py-2.5 text-[11px] text-slate-600 shadow-xs flex flex-wrap items-center justify-between gap-2 ${
              isCommercialMode ? 'border-indigo-100' : 'border-emerald-100'
            }`}
            id="module-render-status"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                  activeRole === 'apj' || activeRole === 'admin'
                    ? isCommercialMode
                      ? 'bg-indigo-600 text-white'
                      : 'bg-emerald-700 text-white'
                    : 'bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {userName} ({roleLabel})
              </span>
              <span className="text-slate-500">
                {activeRole === 'apj' || activeRole === 'admin'
                  ? 'Kewenangan Penuh APJ: Verifikasi Faktur, TTD SP, Master Obat, Harga Jual, Void Kasir, Laporan Omzet & Kelola Pegawai.'
                  : 'Kewenangan Operasional Pegawai Apotek: Kasir Penjualan POS, Layanan Resep, Input Faktur Masuk, Draft SP & Stok Opname.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold text-slate-500">
                Menu tersedia: <b>{visibleNavItems.length} Menu</b>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-700 transition"
                title="Keluar untuk berganti akun antara APJ dan Pegawai Apotek 1"
              >
                <LogOut className="w-3 h-3 text-rose-600" />
                Ganti Akun
              </button>
            </div>
          </div>
          
          {activeTab === 'dashboard' && (
            <DashboardView
              medicines={medicines}
              stocks={stocks}
              receipts={receipts}
              ampras={ampras}
              prescriptions={prescriptions}
              usages={usages}
              posTransactions={posTransactions}
              facilityMode={facilityMode}
              onSwitchFacilityMode={handleToggleFacilityMode}
              systemDate={systemDate}
              onSetSystemDate={handleSetSystemDate}
              onNavigateChange={(view) => navigateToTab(view)}
            />
          )}

          {activeTab === 'opening-reconciliation' && canAccessTab('opening-reconciliation') && (
            <OpeningReconciliationView onNotify={addNotification} />
          )}

          {activeTab === 'users' && canAccessTab('users') && (
            <UserManagementView
              users={users}
              units={units}
              facilityMode={facilityMode}
              onAddUser={handleAddUser}
              onUpdateUser={handleUpdateUser}
              onDeleteUser={handleDeleteUser}
            />
          )}

          {activeTab === 'master' && canAccessTab('master') && (
            <MasterDataView
              medicines={medicines}
              units={units}
              systemConfig={{ ...systemConfig, facilityMode }}
              onAddMedicine={handleAddMedicine}
              onUpdateMedicine={handleUpdateMedicine}
              onDeleteMedicine={handleDeleteMedicine}
              onAddUnit={handleAddUnit}
              onUpdateUnit={handleUpdateUnit}
              onDeleteUnit={handleDeleteUnit}
              onUpdateSystemConfig={handleUpdateSystemConfig}
            />
          )}

          {(activeTab === 'receipts' || activeTab === 'sp-pbf') && canAccessTab(activeTab) && (
            <PenerimaanGudangView
              medicines={medicines}
              receipts={receipts}
              stocks={stocks}
              activeRole={activeRole as any}
              userName={userName}
              facilityMode={facilityMode}
              initialSubTab={activeTab === 'sp-pbf' ? 'sp_pbf' : 'faktur'}
              onAddReceipt={handleAddReceipt}
              onVerifyReceipt={handleVerifyReceipt}
              onDeleteReceipt={handleDeleteReceipt}
              onUpdateReceipt={handleUpdateReceipt}
              systemDate={systemDate}
              onNotify={addNotification}
              onNavigateChange={(view) => navigateToTab(view)}
            />
          )}

          {activeTab === 'live-opname' && canAccessTab('live-opname') && (
            <LiveStockOpnameView
              medicines={medicines}
              stocks={stocks}
              posTransactions={posTransactions}
              prescriptions={prescriptions}
              userName={userName}
              systemDate={systemDate}
              onApplyStockAdjustment={handleApplyLiveStockAdjustment}
              onNotify={addNotification}
            />
          )}

          {activeTab === 'disposals' && canAccessTab('disposals') && (
            <DisposalCorrectionView
              medicines={medicines}
              stocks={stocks}
              disposals={disposals}
              receipts={receipts}
              ampras={ampras}
              prescriptions={prescriptions}
              usages={usages}
              activeRole={activeRole}
              userName={userName}
              systemDate={systemDate}
              facilityMode={facilityMode}
              onProcessDisposal={handleProcessDisposal}
              onReverse={handleReverseTransaction}
              onNotify={addNotification}
            />
          )}

          {activeTab === 'ampra' && canAccessTab('ampra') && (
            <>
            <MobileAmpraView ampras={ampras} medicines={medicines} units={units} />
            <div className="hidden md:block"><AmpraGudangView
              medicines={medicines}
              units={units}
              ampras={ampras}
              stocks={stocks}
              activeRole={activeRole as any}
              activeUnitId={activeUnitId}
              userName={userName}
              onCreateAmpra={handleCreateAmpra}
              onUpdateAmpraStatus={handleUpdateAmpraStatus}
              onDeleteAmpra={handleDeleteAmpra}
              systemDate={systemDate}
              onNotify={addNotification}
              onNavigateChange={(view) => navigateToTab(view)}
            /></div>
            </>
          )}

          {activeTab === 'apotek' && canAccessTab('apotek') && (
            <ApotekPasienView
              medicines={medicines}
              prescriptions={prescriptions}
              stocks={stocks}
              facilityMode={facilityMode}
              onAddPrescription={handleAddPrescription}
              onDeletePrescription={handleDeletePrescription}
              onUpdatePrescription={handleUpdatePrescription}
              activeRole={activeRole as any}
              systemDate={systemDate}
              onNotify={addNotification}
              onNavigateChange={(view) => navigateToTab(view)}
            />
          )}

          {activeTab === 'kasir' && canAccessTab('kasir') && (
            <KasirApotekView
              medicines={medicines}
              stocks={stocks}
              prescriptions={prescriptions}
              receipts={receipts}
              units={units}
              posTransactions={posTransactions}
              activeRole={activeRole}
              activeUnitId="ruang_farmasi"
              userName={userName}
              systemDate={systemDate}
              facilityTitle={displayHeaderTitle}
              onCheckoutPos={handleCheckoutPos}
              onVoidPos={handleVoidPos}
              onNotify={addNotification}
            />
          )}

          {activeTab === 'satellites' && canAccessTab('satellites') && (
            <UsageUnitView
              medicines={medicines}
              units={units}
              stocks={stocks}
              usages={usages}
              activeRole={activeRole as any}
              activeUnitId={activeUnitId}
              onSetSimulationUnit={(unitId) => { if (activeRole === 'admin' || activeRole === 'apj' || activeRole === 'gudang') setAdminViewUnitId(unitId); }}
              onAddUsage={handleAddUsage}
              onDeleteUsage={handleDeleteUsage}
              onUpdateUsage={handleUpdateUsage}
              systemDate={systemDate}
              onNotify={addNotification}
              onNavigateChange={(view) => navigateToTab(view)}
            />
          )}

          {activeTab === 'reports' && canAccessTab('reports') && (
            <LaporanView
              medicines={medicines}
              units={units}
              stocks={stocks}
              receipts={receipts.filter(x => !reversedTransactionKeys.has(`receipt:${x.id}`))}
              ampras={ampras.filter(x => !reversedTransactionKeys.has(`ampra:${x.id}`))}
              prescriptions={prescriptions.filter(x => !reversedTransactionKeys.has(`prescription:${x.id}`))}
              usages={usages.filter(x => !reversedTransactionKeys.has(`usage:${x.id}`))}
              disposals={disposals.filter(x => !reversedTransactionKeys.has(`disposal:${x.id}`))}
              posTransactions={posTransactions}
              facilityMode={facilityMode}
              userName={userName}
              onNotify={addNotification}
              onNavigateChange={(view) => navigateToTab(view)}
            />
          )}

          </ModuleErrorBoundary>
            </main>
          </div>
        </section>
      </div>

      <nav className="md:hidden relative z-40 shrink-0 border-t border-slate-200/80 bg-white/95 px-3 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(15,23,42,.08)] backdrop-blur-xl" aria-label="Navigasi mobile">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => navigateToTab('dashboard')}
            className={`h-12 rounded-2xl flex items-center justify-center gap-2 text-[12px] font-bold transition-all active:scale-[.98] ${
              activeTab === 'dashboard'
                ? isCommercialMode
                  ? 'bg-[#312e81] text-white shadow-md'
                  : 'bg-[#0f625b] text-white shadow-md'
                : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span>Dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className={`h-12 rounded-2xl flex items-center justify-center gap-2 text-[12px] font-bold transition-all active:scale-[.98] ${
              mobileMoreActive
                ? isCommercialMode
                  ? 'bg-[#312e81] text-white shadow-md'
                  : 'bg-[#0f625b] text-white shadow-md'
                : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="truncate">{mobileMoreActive ? (activeNavItem?.short || 'Menu') : 'Semua Menu'}</span>
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {confirmState && <motion.div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>closeConfirm(false)}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-sm overflow-hidden rounded-[24px] border border-white/70 bg-white shadow-[0_28px_80px_rgba(15,23,42,.28)]" initial={{opacity:0,scale:.94,y:18}} animate={{opacity:1,scale:1,y:0}} exit={{opacity:0,scale:.96,y:12}} onClick={e=>e.stopPropagation()}>
            <div className="p-5"><div className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl ${confirmState.tone==='danger'?'bg-rose-50 text-rose-600':confirmState.tone==='warning'?'bg-amber-50 text-amber-600':'bg-blue-50 text-blue-600'}`}><AlertTriangle className="h-6 w-6"/></div><h3 id="confirm-title" className="text-lg font-black text-slate-900">{confirmState.title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{confirmState.message}</p></div>
            <div className="grid grid-cols-2 gap-2 border-t border-slate-100 bg-slate-50 p-3"><button type="button" onClick={()=>closeConfirm(false)} className="h-11 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 active:scale-[.98]">Batal</button><button type="button" onClick={()=>closeConfirm(true)} className={`h-11 rounded-xl text-sm font-bold text-white shadow-sm active:scale-[.98] ${confirmState.tone==='danger'?'bg-rose-600':'bg-[#0f766e]'}`}>{confirmState.confirmLabel}</button></div>
          </motion.div>
        </motion.div>}
      </AnimatePresence>
      {/* Premium Toast Notifications Container */}
      <div className="fixed top-3 right-3 sm:top-4 sm:right-4 z-[9999] flex flex-col gap-3 w-[calc(100vw-1.5rem)] sm:w-full max-w-sm pointer-events-none" id="toast-container">
        <AnimatePresence>
          {notifications.map(n => {
            const isSuccess = n.type === 'success';
            const isError = n.type === 'error';
            const isWarning = n.type === 'warning';
            
            let bgClass = "bg-blue-50 border-blue-200 text-blue-800";
            let iconCode = <Info className="w-5 h-5 text-blue-500 shrink-0" />;
            if (isSuccess) {
              bgClass = "bg-emerald-50 border-emerald-200 text-emerald-800";
              iconCode = <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />;
            } else if (isError) {
              bgClass = "bg-rose-50 border-rose-200 text-rose-800";
              iconCode = <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />;
            } else if (isWarning) {
              bgClass = "bg-amber-50 border-amber-200 text-amber-900";
              iconCode = <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />;
            }

            return (
              <motion.div
                key={n.id}
                initial={{ opacity: 0, y: -20, scale: 0.9, x: 15 }}
                animate={{ opacity: 1, y: 0, scale: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.15 }, x: 10 }}
                className={`flex items-start gap-3 p-4 rounded-xl border shadow-lg pointer-events-auto transition-all ${bgClass}`}
                id={`toast-item-${n.id}`}
              >
                {iconCode}
                <div className="flex-1 text-xs font-semibold leading-relaxed">
                  {n.message}
                </div>
                <button
                  onClick={() => removeNotification(n.id)}
                  className="text-slate-400 hover:text-slate-600 transition-colors shrink-0 p-0.5 rounded-full hover:bg-black/5"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      {/* Application footer */}
      <footer className="hidden md:block bg-slate-900 border-t border-slate-950 text-slate-500 py-3 text-center text-xs shrink-0" id="sifp-footer">
        <p>{displayFooterText}</p>
      </footer>
    </div>
  );
}
