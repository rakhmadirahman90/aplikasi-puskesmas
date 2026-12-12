import { createClient } from '@supabase/supabase-js';
import {
  INITIAL_MEDICINES,
  INITIAL_UNITS,
  INITIAL_USERS,
  INITIAL_STOCKS,
  INITIAL_RECEIPTS,
  INITIAL_AMPRAS,
  INITIAL_PRESCRIPTIONS,
  INITIAL_USAGES,
  INITIAL_DISPOSALS,
  INITIAL_POS_TRANSACTIONS,
  INITIAL_OPENING_RECONCILIATIONS,
  INITIAL_PATIENT_IMPORTS,
  ensureStockBatchesHydrated
} from './mockData';

// Public browser configuration. Environment variables still take precedence in Vercel/local builds.
const SUPABASE_PUBLIC_URL = 'https://tzlovjdhfapafqclxnvb.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_gmYb2tLg6X-lr0eVTvdwcg_3XtMzWuJ';

function resolveSupabaseUrl(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.includes('YOUR_PROJECT_REF') || trimmed.includes('example.supabase.co')) {
    return SUPABASE_PUBLIC_URL;
  }
  return trimmed;
}

function resolveSupabaseKey(rawPub?: string, rawAnon?: string): string {
  const candidate = (rawPub?.trim() || rawAnon?.trim() || '');
  if (
    !candidate ||
    candidate.includes('YOUR_SUPABASE') ||
    candidate === 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
  ) {
    return SUPABASE_PUBLIC_KEY;
  }
  return candidate;
}

const supabaseUrl = resolveSupabaseUrl(import.meta.env.VITE_SUPABASE_URL);
const supabaseKey = resolveSupabaseKey(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// Clean up any expired Supabase auth tokens in localStorage before createClient runs
// so GoTrueClient._recoverAndRefresh() does not trigger failing refresh token fetches on startup.
function cleanupExpiredAuthTokens() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const raw = localStorage.getItem(k);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            const expiresAt = parsed?.expires_at;
            if (!expiresAt || expiresAt * 1000 < Date.now() + 60_000) {
              keysToRemove.push(k);
            }
          } catch {
            keysToRemove.push(k);
          }
        }
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage access errors
  }
}

cleanupExpiredAuthTokens();

let isSupabaseOffline = (() => {
  try {
    return localStorage.getItem('sifp_offline_mode') === '1';
  } catch {
    return false;
  }
})();

export function setOfflineMode(offline: boolean) {
  isSupabaseOffline = offline;
  try {
    if (offline) localStorage.setItem('sifp_offline_mode', '1');
    else localStorage.removeItem('sifp_offline_mode');
  } catch {
    // ignore
  }
  notifyAllLocalSubscribers();
}

// Custom fetch wrapper that catches network failures (TypeError: Failed to fetch)
// and returns a clean synthetic JSON response so @supabase/auth-js and postgrest-js
// never throw uncaught fetch TypeErrors or enter infinite retry loops.
const safeSupabaseFetch: typeof fetch = async (input, init) => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const method = (init?.method || 'GET').toUpperCase();

  const makeOfflineResponse = () => {
    if (urlStr.includes('official_monthly_inventory_reports')) {
      return new Response('[]', {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (urlStr.includes('patient_service_imports')) {
      try {
        const currentPatients = getLocalCollection<any[]>('patient_imports', INITIAL_PATIENT_IMPORTS);
        if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
          const bodyStr = typeof init?.body === 'string' ? init.body : '';
          const incoming = bodyStr ? JSON.parse(bodyStr) : [];
          const rows = Array.isArray(incoming) ? incoming : [incoming];
          const merged = [...currentPatients];
          for (const row of rows) {
            const idx = merged.findIndex(
              (x) =>
                (x.source_file && x.source_file === row.source_file && x.source_row === row.source_row) ||
                (x.erm_no && row.erm_no && x.erm_no === row.erm_no && x.visit_date === row.visit_date)
            );
            if (idx >= 0) merged[idx] = { ...merged[idx], ...row };
            else merged.unshift(row);
          }
          setLocalCollection('patient_imports', merged);
          return new Response(JSON.stringify(rows), {
            status: 201,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        // GET query filtering for patient_name, nik, erm_no
        const decoded = decodeURIComponent(urlStr);
        const match = decoded.match(/ilike\.%([^%]+)%/i);
        const term = match?.[1]?.trim().toLowerCase() || '';
        const filtered = term
          ? currentPatients.filter(
              (p) =>
                String(p.patient_name || '').toLowerCase().includes(term) ||
                String(p.nik || '').toLowerCase().includes(term) ||
                String(p.erm_no || '').toLowerCase().includes(term)
            )
          : currentPatients;
        return new Response(JSON.stringify(filtered.slice(0, 12)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch {
        return new Response(JSON.stringify(INITIAL_PATIENT_IMPORTS), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }
    const body = JSON.stringify({
      message: 'Supabase unreachable (offline fallback active)',
      error: 'offline',
      error_description: 'Supabase unreachable (offline fallback active)',
      code: 'OFFLINE'
    });
    return new Response(body, {
      status: 400,
      statusText: 'Bad Request',
      headers: { 'Content-Type': 'application/json' }
    });
  };

  if (isSupabaseOffline) {
    return makeOfflineResponse();
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const response = await window.fetch(input, {
      ...init,
      signal: init?.signal || controller.signal
    });
    clearTimeout(timeoutId);
    return response;
  } catch {
    isSupabaseOffline = true;
    notifyAllLocalSubscribers();
    return makeOfflineResponse();
  }
};

const rawSupabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: safeSupabaseFetch }
      })
    : null;

export function isOfflineMode(): boolean {
  return isSupabaseOffline || !rawSupabase;
}

export type CollRef = { type: 'collection'; name: string };
export type DocRef = { type: 'document'; collection: string; id: string };
export const db = {};

export function collection(_db: any, name: string): CollRef {
  return { type: 'collection', name };
}
export function doc(_db: any, collectionName: string, id: string): DocRef {
  return { type: 'document', collection: collectionName, id };
}

// Local Fallback Persistence Engine (used automatically when Supabase is unreachable)
const LOCAL_PREFIX = 'sifp_local_v2_';
const localSubscribers = new Map<string, Set<() => void>>();

function asArray<T = any>(val: any): T[] {
  if (Array.isArray(val)) return val;
  if (Array.isArray(val?.rows)) return val.rows;
  if (Array.isArray(val?.items)) return val.items;
  if (Array.isArray(val?.data)) return val.data;
  return [];
}

function getLocalCollection<T = any>(name: string, defaultData: T): T {
  try {
    const raw = localStorage.getItem(LOCAL_PREFIX + name);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(defaultData) && !Array.isArray(parsed)) {
        return defaultData;
      }
      return parsed as T;
    }
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(LOCAL_PREFIX + name, JSON.stringify(defaultData));
  } catch {
    // ignore
  }
  return defaultData;
}

function setLocalCollection(name: string, value: any) {
  try {
    localStorage.setItem(LOCAL_PREFIX + name, JSON.stringify(value));
  } catch {
    // ignore
  }
  notifyLocalSubscribers(name);
}

function notifyLocalSubscribers(name: string) {
  const subs = localSubscribers.get(name);
  if (subs) {
    subs.forEach((cb) => {
      try {
        cb();
      } catch {
        // ignore
      }
    });
  }
}

function notifyAllLocalSubscribers() {
  localSubscribers.forEach((subs) => {
    subs.forEach((cb) => {
      try {
        cb();
      } catch {
        // ignore
      }
    });
  });
}

export function isCommercialFacilityMode(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const mode =
      window.localStorage.getItem('sifp_facility_mode_v1') ||
      window.localStorage.getItem('sifp_facility_mode');
    if (mode === 'apotek_komersil') return true;
    if (mode === 'puskesmas') return false;
    const rawSystem = window.localStorage.getItem(LOCAL_PREFIX + 'system');
    if (rawSystem) {
      const parsed = JSON.parse(rawSystem);
      if (parsed?.facilityMode === 'apotek_komersil') return true;
    }
  } catch {
    // ignore
  }
  return false;
}

const COMMERCIAL_ISOLATED_COLLECTIONS = new Set([
  'units',
  'stocks',
  'receipts',
  'ampras',
  'prescriptions',
  'usages',
  'disposals'
]);

function resolveStorageCollectionName(collectionName: string): string {
  if (isCommercialFacilityMode() && COMMERCIAL_ISOLATED_COLLECTIONS.has(collectionName)) {
    return `${collectionName}_apotek_komersil`;
  }
  return collectionName;
}

const INITIAL_APOTEK_UNITS = [
  {
    id: 'ruang_farmasi',
    name: 'Stok Apotek (Etalase & Penyimpanan)',
    type: 'apotek',
    description: 'Stok Utama Apotek Komersil (Kasir POS, Layanan Resep & Stok Opname)',
    manager: 'apt. Penanggung Jawab Apotek, S.Farm'
  }
];

function buildInitialCommercialStocks(): Record<string, any> {
  const baseHydrated = ensureStockBatchesHydrated(INITIAL_STOCKS);
  const apotekStock: Record<string, any> = JSON.parse(
    JSON.stringify(baseHydrated.ruang_farmasi || {})
  );
  return {
    ruang_farmasi: apotekStock
  };
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const base = new Date((isoDate || new Date().toISOString().slice(0, 10)) + 'T00:00:00');
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

function normalizeReceiptRecord(r: any, idx = 0): any {
  const items = Array.isArray(r?.items) ? r.items : [];
  let computedDiscountTotal = 0;
  const computedTotal = items.reduce((sum: number, it: any) => {
    const gross = Number(it?.quantity || 0) * Number(it?.price || 1000);
    const discPct = Math.min(100, Math.max(0, Number(it?.discountPct || 0)));
    const discAmt =
      Number(it?.discountAmount || 0) > 0
        ? Number(it.discountAmount)
        : Math.round(gross * (discPct / 100));
    computedDiscountTotal += discAmt;
    return sum + Math.max(0, gross - discAmt);
  }, 0);
  const samplePbfs = [
    'PT Kimia Farma Trading & Distribution',
    'PT Anugrah Argon Medica (AAM)',
    'PT Enseval Putera Megatrading',
    'PT Mensa Bina Sukses (MBS)'
  ];
  return {
    ...r,
    pbfName: r.pbfName || r.pbf_name || samplePbfs[idx % samplePbfs.length],
    discountTotalAmount:
      r.discountTotalAmount != null ? Number(r.discountTotalAmount) : computedDiscountTotal,
    invoiceTotalAmount:
      r.invoiceTotalAmount != null && Number(r.invoiceTotalAmount) > 0
        ? Number(r.invoiceTotalAmount)
        : computedTotal,
    dueDate: r.dueDate || r.due_date || addDaysToIsoDate(r.date || '2026-06-15', 30),
    paymentStatus: r.paymentStatus || r.payment_status || (idx % 2 === 0 ? 'Lunas' : 'Belum Lunas')
  };
}

function buildInitialCommercialReceipts(): any[] {
  return INITIAL_RECEIPTS.map((r: any, idx: number) =>
    normalizeReceiptRecord(
      {
        ...r,
        sourceType: 'PBF',
        documentType: 'Faktur',
        verifiedByGudang: true,
        verifiedByAPJ: true
      },
      idx
    )
  );
}

function buildInitialCommercialPrescriptions(): any[] {
  return INITIAL_PRESCRIPTIONS.map((rx: any) => ({
    ...rx,
    type: 'Resep Dokter Apotek',
    paymentType: 'Umum'
  }));
}

function buildInitialCommercialDisposals(): any[] {
  return INITIAL_DISPOSALS.map((d: any) => ({
    ...d,
    recipientName:
      d.recipientName && d.recipientName.toLowerCase().includes('dinkes')
        ? 'Distributor PBF Resmi'
        : d.recipientName
  }));
}

export function notifyFacilityModeChanged() {
  ensureIntegratedSeedData();
  notifyAllLocalSubscribers();
}

// Ensure initial demo data & hydrated batches are present on first upgrade
function ensureIntegratedSeedData() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const seededKey = LOCAL_PREFIX + 'integrated_seed_v3';
    if (localStorage.getItem(seededKey) !== '1') {
      const currentStocks = getLocalCollection('stocks', INITIAL_STOCKS);
      const hydratedStocks = ensureStockBatchesHydrated(currentStocks);
      localStorage.setItem(LOCAL_PREFIX + 'stocks', JSON.stringify(hydratedStocks));

      const currentDisposals = getLocalCollection<any[]>('disposals', INITIAL_DISPOSALS);
      if (!currentDisposals || currentDisposals.length === 0) {
        localStorage.setItem(LOCAL_PREFIX + 'disposals', JSON.stringify(INITIAL_DISPOSALS));
      }

      const currentPosSales = getLocalCollection<any[]>('pos_sales', INITIAL_POS_TRANSACTIONS);
      if (!currentPosSales || currentPosSales.length === 0) {
        localStorage.setItem(LOCAL_PREFIX + 'pos_sales', JSON.stringify(INITIAL_POS_TRANSACTIONS));
      }

      const currentOpening = getLocalCollection<any[]>('opening_reconciliations', INITIAL_OPENING_RECONCILIATIONS);
      if (!currentOpening || currentOpening.length === 0) {
        localStorage.setItem(LOCAL_PREFIX + 'opening_reconciliations', JSON.stringify(INITIAL_OPENING_RECONCILIATIONS));
      }

      const currentPatients = getLocalCollection<any[]>('patient_imports', INITIAL_PATIENT_IMPORTS);
      if (!currentPatients || currentPatients.length === 0) {
        localStorage.setItem(LOCAL_PREFIX + 'patient_imports', JSON.stringify(INITIAL_PATIENT_IMPORTS));
      }

      localStorage.setItem(seededKey, '1');
    }

    // Seed isolated Apotek Komersil store so Apotek stock never mixes with Puskesmas units (Pustu, IGD, Pos PTM, etc.)
    const commercialSeedKey = LOCAL_PREFIX + 'commercial_isolated_seed_v2';
    if (localStorage.getItem(commercialSeedKey) !== '1') {
      localStorage.setItem(LOCAL_PREFIX + 'units_apotek_komersil', JSON.stringify(INITIAL_APOTEK_UNITS));

      const initialApotekStocks = buildInitialCommercialStocks();
      const existingReceipts = getLocalCollection<any[]>('receipts', INITIAL_RECEIPTS);
      const initialReceiptIds = new Set(INITIAL_RECEIPTS.map((r: any) => r.id));
      const userAddedReceipts = existingReceipts.filter((r: any) => r && !initialReceiptIds.has(r.id));

      for (const rec of userAddedReceipts) {
        for (const item of rec.items || []) {
          restoreUnitStock(
            initialApotekStocks,
            'ruang_farmasi',
            item.medicineId,
            Number(item.quantity || 0),
            {
              batchNo: item.batchNo,
              expDate: item.expDate,
              source: item.source || 'PBF',
              price: item.price != null ? Number(item.price) : undefined,
              marginPct: item.marginPct != null ? Number(item.marginPct) : undefined,
              sellPrice: item.sellPrice != null ? Number(item.sellPrice) : undefined,
              marginProfile: item.marginProfile
            }
          );
        }
      }

      localStorage.setItem(LOCAL_PREFIX + 'stocks_apotek_komersil', JSON.stringify(initialApotekStocks));

      const migratedCommercialReceipts = [
        ...userAddedReceipts.map((r: any) => ({
          ...r,
          verifiedByGudang: true,
          verifiedByAPJ: true,
          apjName: r.apjName || r.gudangOfficer || 'apt. Penanggung Jawab Apotek, S.Farm'
        })),
        ...buildInitialCommercialReceipts()
      ];
      localStorage.setItem(LOCAL_PREFIX + 'receipts_apotek_komersil', JSON.stringify(migratedCommercialReceipts));
      localStorage.setItem(LOCAL_PREFIX + 'ampras_apotek_komersil', JSON.stringify([]));
      localStorage.setItem(LOCAL_PREFIX + 'usages_apotek_komersil', JSON.stringify([]));
      localStorage.setItem(
        LOCAL_PREFIX + 'prescriptions_apotek_komersil',
        JSON.stringify(buildInitialCommercialPrescriptions())
      );
      localStorage.setItem(
        LOCAL_PREFIX + 'disposals_apotek_komersil',
        JSON.stringify(buildInitialCommercialDisposals())
      );
      localStorage.setItem(commercialSeedKey, '1');
    }
  } catch {
    // ignore storage errors
  }
}

ensureIntegratedSeedData();

function getModeAwareCollection<T>(logicalName: string, puskesmasFallback: T, commercialFallback?: T): T {
  const commercial = isCommercialFacilityMode();
  const storageKey = resolveStorageCollectionName(logicalName);
  const fallback = commercial && commercialFallback !== undefined ? commercialFallback : puskesmasFallback;
  return getLocalCollection<T>(storageKey, fallback);
}

function setModeAwareCollection(logicalName: string, value: any) {
  const storageKey = resolveStorageCollectionName(logicalName);
  try {
    localStorage.setItem(LOCAL_PREFIX + storageKey, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
  notifyLocalSubscribers(logicalName);
}

function loadLocal(name: string): Array<{ id: string; data: () => any }> {
  const commercial = isCommercialFacilityMode();
  if (name === 'units') {
    if (commercial) {
      return INITIAL_APOTEK_UNITS.map((r: any) => ({ id: r.id, data: () => r }));
    }
    const rows = getLocalCollection('units', INITIAL_UNITS);
    return rows.map((r: any) => ({ id: r.id, data: () => r }));
  }
  if (name === 'medicines') {
    const rows = [...getLocalCollection('medicines', INITIAL_MEDICINES)].sort((a: any, b: any) =>
      String(a?.name || '').localeCompare(String(b?.name || ''), 'id', { sensitivity: 'base' })
    );
    return rows.map((r: any) => ({
      id: r.id,
      data: () => ({
        ...r,
        itemKind: r.itemKind || r.item_kind || 'obat',
        isNarkotikaPsikotropika: Boolean(r.isNarkotikaPsikotropika ?? r.is_narkotika_psikotropika)
      })
    }));
  }
  if (name === 'users') {
    const storedUsers = getLocalCollection<any[]>('users', INITIAL_USERS);
    const mergedUsers = [...storedUsers];
    let updated = false;
    for (const requiredUser of INITIAL_USERS) {
      if (
        (requiredUser.username === 'apj' || requiredUser.username === 'pegawai1') &&
        !mergedUsers.some((u: any) => String(u?.username || '').toLowerCase() === requiredUser.username)
      ) {
        mergedUsers.unshift(requiredUser);
        updated = true;
      }
    }
    if (updated) {
      try {
        localStorage.setItem(LOCAL_PREFIX + 'users', JSON.stringify(mergedUsers));
      } catch {
        // ignore
      }
    }
    return mergedUsers.map((r: any) => ({ id: r.id, data: () => r }));
  }
  if (name === 'stocks') {
    if (commercial) {
      const rawCommercial = getModeAwareCollection('stocks', INITIAL_STOCKS, buildInitialCommercialStocks());
      const apotekOnlyStore = ensureStockBatchesHydrated({
        ruang_farmasi: rawCommercial?.ruang_farmasi || buildInitialCommercialStocks().ruang_farmasi
      });
      return [{ id: 'ruang_farmasi', data: () => apotekOnlyStore.ruang_farmasi }];
    }
    const rawStore = getLocalCollection('stocks', INITIAL_STOCKS);
    const store = ensureStockBatchesHydrated(rawStore);
    return Object.entries(store).map(([id, data]) => ({ id, data: () => data }));
  }
  if (name === 'receipts') {
    const rows = getModeAwareCollection('receipts', INITIAL_RECEIPTS, buildInitialCommercialReceipts());
    return rows.map((r: any, idx: number) => ({ id: r.id, data: () => normalizeReceiptRecord(r, idx) }));
  }
  if (name === 'ampras') {
    if (commercial) return [];
    const rows = getLocalCollection('ampras', INITIAL_AMPRAS);
    return rows.map((r: any) => ({ id: r.id, data: () => r }));
  }
  if (name === 'prescriptions') {
    const rows = getModeAwareCollection('prescriptions', INITIAL_PRESCRIPTIONS, buildInitialCommercialPrescriptions());
    return rows.map((r: any) => ({
      id: r.id,
      data: () => ({
        ...r,
        paymentType: r.paymentType || r.payment_type || (commercial ? 'Umum' : 'JKN'),
        counseling: Boolean(r.counseling),
        drugInformation: r.drugInformation !== false
      })
    }));
  }
  if (name === 'usages') {
    if (commercial) return [];
    const rows = getLocalCollection('usages', INITIAL_USAGES);
    return rows.map((r: any) => ({ id: r.id, data: () => r }));
  }
  if (name === 'disposals') {
    const rows = getModeAwareCollection('disposals', INITIAL_DISPOSALS, buildInitialCommercialDisposals());
    return rows.map((r: any) => ({ id: r.id, data: () => r }));
  }
  if (name === 'pos_sales') {
    const rows = getLocalCollection('pos_sales', INITIAL_POS_TRANSACTIONS);
    return rows.map((r: any) => ({ id: r.id, data: () => r }));
  }
  if (name === 'system') {
    const cfg = getLocalCollection('system', {
      headerTitle: 'Sistem Informasi Farmasi Puskesmas',
      headerSubtitle: 'Dinas Kesehatan Kota Parepare • Persediaan & Pelayanan Terintegrasi',
      footerText: 'Sistem Informasi Farmasi Puskesmas • Dinas Kesehatan Kota Parepare',
      sidebarVisible: true
    });
    return [{ id: 'config', data: () => cfg }];
  }
  return [];
}

function saveLocalDoc(ref: DocRef, data: any) {
  const commercial = isCommercialFacilityMode();
  if (ref.collection === 'system') {
    const current = getLocalCollection('system', {});
    setLocalCollection('system', { ...current, ...(data || {}) });
    return;
  }
  if (ref.collection === 'stocks') {
    if (commercial) {
      const current = ensureStockBatchesHydrated(
        getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
      );
      const targetUnitId = 'ruang_farmasi';
      current[targetUnitId] = data;
      setModeAwareCollection('stocks', { ruang_farmasi: current[targetUnitId] });
      return;
    }
    const current = ensureStockBatchesHydrated(getLocalCollection<Record<string, any>>('stocks', INITIAL_STOCKS));
    current[ref.id] = data;
    setLocalCollection('stocks', ensureStockBatchesHydrated({ ...current }));
    return;
  }
  const defaultsMap: Record<string, any[]> = {
    units: commercial ? INITIAL_APOTEK_UNITS : INITIAL_UNITS,
    medicines: INITIAL_MEDICINES,
    users: INITIAL_USERS,
    receipts: commercial ? buildInitialCommercialReceipts() : INITIAL_RECEIPTS,
    ampras: commercial ? [] : INITIAL_AMPRAS,
    prescriptions: commercial ? buildInitialCommercialPrescriptions() : INITIAL_PRESCRIPTIONS,
    usages: commercial ? [] : INITIAL_USAGES,
    disposals: commercial ? buildInitialCommercialDisposals() : INITIAL_DISPOSALS,
    pos_sales: INITIAL_POS_TRANSACTIONS
  };
  const list = [...getModeAwareCollection<any[]>(ref.collection, defaultsMap[ref.collection] || [], defaultsMap[ref.collection] || [])];
  const idx = list.findIndex((x: any) => x.id === ref.id);
  const record = { ...data, id: ref.id };
  if (idx >= 0) list[idx] = record;
  else list.unshift(record);
  if (ref.collection === 'medicines') {
    list.sort((a: any, b: any) =>
      String(a?.name || '').localeCompare(String(b?.name || ''), 'id', { sensitivity: 'base' })
    );
  }
  setModeAwareCollection(ref.collection, list);
}

function deleteLocalDoc(ref: DocRef) {
  const commercial = isCommercialFacilityMode();
  if (ref.collection === 'stocks') {
    const current = {
      ...getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
    };
    delete current[ref.id];
    setModeAwareCollection('stocks', current);
    return;
  }
  const defaultsMap: Record<string, any[]> = {
    units: commercial ? INITIAL_APOTEK_UNITS : INITIAL_UNITS,
    medicines: INITIAL_MEDICINES,
    users: INITIAL_USERS,
    receipts: commercial ? buildInitialCommercialReceipts() : INITIAL_RECEIPTS,
    ampras: commercial ? [] : INITIAL_AMPRAS,
    prescriptions: commercial ? buildInitialCommercialPrescriptions() : INITIAL_PRESCRIPTIONS,
    usages: commercial ? [] : INITIAL_USAGES,
    disposals: commercial ? buildInitialCommercialDisposals() : INITIAL_DISPOSALS,
    pos_sales: INITIAL_POS_TRANSACTIONS
  };
  const list = getModeAwareCollection<any[]>(
    ref.collection,
    defaultsMap[ref.collection] || [],
    defaultsMap[ref.collection] || []
  ).filter((x: any) => x.id !== ref.id);
  setModeAwareCollection(ref.collection, list);
}

// Helper for FEFO deduction from a unit's medicine stock
function deductUnitStockFefo(stocks: Record<string, any>, unitId: string, medicineId: string, qtyToDeduct: number, preferredBatchNo?: string) {
  const qty = Number(qtyToDeduct || 0);
  if (qty <= 0) return;
  stocks[unitId] = { ...(stocks[unitId] || {}) };
  const cur = stocks[unitId][medicineId] || { total: 0, batches: [] };
  let rem = qty;
  const batches = [...(cur.batches || [])]
    .map((b: any) => ({ ...b }))
    .sort((a, b) => {
      if (preferredBatchNo) {
        if (a.batchNo === preferredBatchNo && b.batchNo !== preferredBatchNo) return -1;
        if (b.batchNo === preferredBatchNo && a.batchNo !== preferredBatchNo) return 1;
      }
      return String(a.expDate).localeCompare(String(b.expDate));
    });

  for (const b of batches) {
    if (rem <= 0) break;
    const take = Math.min(rem, Number(b.quantity || 0));
    if (take > 0) {
      b.quantity -= take;
      rem -= take;
    }
  }
  stocks[unitId][medicineId] = {
    ...cur,
    total: Math.max(0, Number(cur.total || 0) - qty),
    batches: batches.filter((b) => Number(b.quantity) > 0)
  };
}

// Helper to restore stock back to a unit's medicine stock
function restoreUnitStock(
  stocks: Record<string, any>,
  unitId: string,
  medicineId: string,
  qtyToAdd: number,
  batchInfo?: {
    batchNo?: string;
    expDate?: string;
    source?: string;
    price?: number;
    marginPct?: number;
    sellPrice?: number;
    marginProfile?: string;
  }
) {
  const qty = Number(qtyToAdd || 0);
  if (qty <= 0) return;
  stocks[unitId] = { ...(stocks[unitId] || {}) };
  const cur = stocks[unitId][medicineId] || { total: 0, batches: [] };
  const batches = [...(cur.batches || [])].map((b: any) => ({ ...b }));
  if (batchInfo?.batchNo) {
    const idx = batches.findIndex((b) => b.batchNo === batchInfo.batchNo);
    if (idx >= 0) {
      batches[idx].quantity = Number(batches[idx].quantity || 0) + qty;
      if (batchInfo.price != null) batches[idx].price = Number(batchInfo.price);
      if (batchInfo.marginPct != null) batches[idx].marginPct = Number(batchInfo.marginPct);
      if (batchInfo.sellPrice != null) batches[idx].sellPrice = Number(batchInfo.sellPrice);
      if (batchInfo.marginProfile) batches[idx].marginProfile = batchInfo.marginProfile;
    } else {
      batches.push({
        batchNo: batchInfo.batchNo,
        expDate: batchInfo.expDate || '2027-08-15',
        quantity: qty,
        source: batchInfo.source || 'DAK',
        ...(batchInfo.price != null ? { price: Number(batchInfo.price) } : {}),
        ...(batchInfo.marginPct != null ? { marginPct: Number(batchInfo.marginPct) } : {}),
        ...(batchInfo.sellPrice != null ? { sellPrice: Number(batchInfo.sellPrice) } : {}),
        ...(batchInfo.marginProfile ? { marginProfile: batchInfo.marginProfile } : {})
      });
    }
  } else if (batches.length > 0) {
    batches[0].quantity = Number(batches[0].quantity || 0) + qty;
  }
  stocks[unitId][medicineId] = {
    total: Number(cur.total || 0) + qty,
    batches
  };
}

// Local RPC handler for offline atomic operations
async function handleLocalRpc(fnName: string, args: any = {}): Promise<{ data: any; error: any }> {
  try {
    const commercial = isCommercialFacilityMode();
    if (fnName === 'list_transaction_reversals') {
      const reversals = getLocalCollection<any[]>('reversals', []);
      return { data: reversals, error: null };
    }
    if (fnName === 'list_legacy_opening_reconciliations') {
      const rows = getLocalCollection<any[]>('opening_reconciliations', INITIAL_OPENING_RECONCILIATIONS);
      return { data: rows, error: null };
    }
    if (fnName === 'save_legacy_opening_documentation') {
      const rows = [...getLocalCollection<any[]>('opening_reconciliations', INITIAL_OPENING_RECONCILIATIONS)];
      const idx = rows.findIndex((r) => Number(r.id) === Number(args.p_reconciliation_id));
      if (idx >= 0) {
        const lines = Array.isArray(args.p_lines) ? args.p_lines : [];
        rows[idx] = {
          ...rows[idx],
          provenance_status: 'documented',
          evidence_note: lines.map((l: any) => l.evidenceNote).filter(Boolean).join('; ') || rows[idx].evidence_note,
          lines
        };
        setLocalCollection('opening_reconciliations', rows);
      }
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'verify_legacy_opening_atomic') {
      const rows = [...getLocalCollection<any[]>('opening_reconciliations', INITIAL_OPENING_RECONCILIATIONS)];
      const idx = rows.findIndex((r) => Number(r.id) === Number(args.p_reconciliation_id));
      if (idx >= 0) {
        const target = {
          ...rows[idx],
          provenance_status: 'verified'
        };
        rows[idx] = target;
        setLocalCollection('opening_reconciliations', rows);

        // Apply verified opening batch provenance to unit stock without altering total balance
        if (Array.isArray(target.lines) && target.lines.length > 0) {
          const stocks = ensureStockBatchesHydrated({
            ...getLocalCollection<Record<string, any>>('stocks', INITIAL_STOCKS)
          });
          const uId = target.unit_id;
          const medId = target.medicine_id;
          stocks[uId] = { ...(stocks[uId] || {}) };
          const cur = stocks[uId][medId] || { total: Number(target.quantity || 0), batches: [] };
          const verifiedBatches = target.lines.map((l: any) => ({
            batchNo: l.batchNo || target.opening_batch_no,
            expDate: l.expDate || '2027-08-15',
            quantity: Number(l.quantity || 0),
            source: l.source || 'DAK',
            ...(l.price != null ? { price: Number(l.price) } : {})
          }));
          stocks[uId][medId] = {
            total: Number(cur.total || target.quantity || 0),
            batches: verifiedBatches
          };
          setLocalCollection('stocks', stocks);
        }
      }
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'delete_draft_transaction') {
      const kindMap: Record<string, string> = {
        receipt: 'receipts',
        ampra: 'ampras',
        prescription: 'prescriptions',
        usage: 'usages',
        disposal: 'disposals'
      };
      const coll = kindMap[args.p_kind] || args.p_kind;
      deleteLocalDoc({ type: 'document', collection: coll, id: args.p_id });
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'verify_receipt_atomic') {
      const receipts = [
        ...getModeAwareCollection<any[]>('receipts', INITIAL_RECEIPTS, buildInitialCommercialReceipts())
      ];
      const idx = receipts.findIndex((r) => r.id === args.p_receipt_id);
      if (idx >= 0) {
        const existing = receipts[idx];
        const shouldMarkVerifiedApj = args.p_verify_apj !== false;
        const alreadyPostedStock = Boolean(existing.stockPosted || existing.verifiedByAPJ);
        const target = {
          ...existing,
          stockPosted: true,
          verifiedByAPJ: shouldMarkVerifiedApj ? true : Boolean(existing.verifiedByAPJ),
          apjName: shouldMarkVerifiedApj
            ? args.p_apj_name || 'apt. Hj. Asmawati, S.Farm'
            : existing.apjName || ''
        };
        receipts[idx] = target;
        setModeAwareCollection('receipts', receipts);

        if (!alreadyPostedStock) {
          const stocks = ensureStockBatchesHydrated({
            ...getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
          });
          const targetUnit = commercial ? 'ruang_farmasi' : 'gudang';
          stocks[targetUnit] = { ...(stocks[targetUnit] || {}) };

          for (const item of target.items || []) {
            const batchPayload = {
              batchNo: item.batchNo,
              expDate: item.expDate,
              source: item.source || (commercial ? 'PBF' : 'DAK'),
              price: item.price != null ? Number(item.price) : undefined,
              marginPct: item.marginPct != null ? Number(item.marginPct) : undefined,
              sellPrice: item.sellPrice != null ? Number(item.sellPrice) : undefined,
              marginProfile: item.marginProfile
            };
            restoreUnitStock(stocks, targetUnit, item.medicineId, Number(item.quantity || 0), batchPayload);
          }
          setModeAwareCollection('stocks', commercial ? { ruang_farmasi: stocks.ruang_farmasi } : stocks);
        }
      }
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'complete_ampra') {
      const ampras = [...getLocalCollection<any[]>('ampras', INITIAL_AMPRAS)];
      const idx = ampras.findIndex((a) => a.id === args.p_ampra_id);
      if (idx >= 0) {
        const updated = { ...ampras[idx], ...(args.p_updates || {}), status: 'Selesai' };
        ampras[idx] = updated;
        setLocalCollection('ampras', ampras);

        const stocks = ensureStockBatchesHydrated({
          ...getLocalCollection<Record<string, any>>('stocks', INITIAL_STOCKS)
        });
        const destUnit = updated.sourceUnitId;
        stocks.gudang = { ...(stocks.gudang || {}) };
        stocks[destUnit] = { ...(stocks[destUnit] || {}) };

        for (const item of updated.items || []) {
          const qty = Number(item.approvedQty || 0);
          if (qty <= 0) continue;
          const gMed = stocks.gudang[item.medicineId] || { total: 0, batches: [] };
          const uMed = stocks[destUnit][item.medicineId] || { total: 0, batches: [] };
          let rem = qty;
          const gBatches = [...(gMed.batches || [])]
            .map((b: any) => ({ ...b }))
            .sort((a, b) => String(a.expDate).localeCompare(String(b.expDate)));
          const uBatches = [...(uMed.batches || [])].map((b: any) => ({ ...b }));

          for (const b of gBatches) {
            if (rem <= 0) break;
            const take = Math.min(rem, Number(b.quantity || 0));
            if (take > 0) {
              b.quantity -= take;
              rem -= take;
              const uIdx = uBatches.findIndex((ub) => ub.batchNo === b.batchNo);
              if (uIdx >= 0) uBatches[uIdx].quantity += take;
              else uBatches.push({ ...b, quantity: take });
            }
          }
          stocks.gudang[item.medicineId] = {
            total: Math.max(0, Number(gMed.total || 0) - qty),
            batches: gBatches.filter((b) => b.quantity > 0)
          };
          stocks[destUnit][item.medicineId] = {
            total: Number(uMed.total || 0) + qty,
            batches: uBatches
          };
        }
        setLocalCollection('stocks', stocks);
      }
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'process_prescription') {
      const rx = args.p_payload;
      saveLocalDoc({ type: 'document', collection: 'prescriptions', id: rx.id }, rx);
      const stocks = ensureStockBatchesHydrated({
        ...getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
      });
      for (const item of rx.items || []) {
        deductUnitStockFefo(stocks, 'ruang_farmasi', item.medicineId, Number(item.qty || 0));
      }
      setModeAwareCollection('stocks', commercial ? { ruang_farmasi: stocks.ruang_farmasi } : stocks);
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'process_daily_usage') {
      const usage = args.p_payload;
      saveLocalDoc({ type: 'document', collection: 'usages', id: usage.id }, usage);
      const stocks = ensureStockBatchesHydrated({
        ...getLocalCollection<Record<string, any>>('stocks', INITIAL_STOCKS)
      });
      const uId = usage.unitId;
      for (const item of usage.items || []) {
        deductUnitStockFefo(stocks, uId, item.medicineId, Number(item.qtyUsed || 0));
      }
      setLocalCollection('stocks', stocks);
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'process_disposal_atomic') {
      const disp = args.p_payload;
      saveLocalDoc({ type: 'document', collection: 'disposals', id: disp.id }, disp);
      if (disp.isApprovedAPJ) {
        const stocks = ensureStockBatchesHydrated({
          ...getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
        });
        const targetUnit = commercial ? 'ruang_farmasi' : 'gudang';
        for (const item of disp.items || []) {
          deductUnitStockFefo(stocks, targetUnit, item.medicineId, Number(item.qty || 0), item.batchNo);
        }
        setModeAwareCollection('stocks', commercial ? { ruang_farmasi: stocks.ruang_farmasi } : stocks);
      }
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'process_pos_sale') {
      const tx = args.p_payload;
      saveLocalDoc({ type: 'document', collection: 'pos_sales', id: tx.id }, tx);
      if (tx.deductStock) {
        const stocks = ensureStockBatchesHydrated({
          ...getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
        });
        const uId = commercial ? 'ruang_farmasi' : tx.unitId || 'ruang_farmasi';
        for (const item of tx.items || []) {
          deductUnitStockFefo(stocks, uId, item.medicineId, Number(item.qty || 0));
        }
        setModeAwareCollection('stocks', commercial ? { ruang_farmasi: stocks.ruang_farmasi } : stocks);
      }
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'void_pos_sale') {
      const sales = [...getLocalCollection<any[]>('pos_sales', INITIAL_POS_TRANSACTIONS)];
      const idx = sales.findIndex((s) => s.id === args.p_id);
      if (idx >= 0 && sales[idx].status !== 'Void') {
        const target = {
          ...sales[idx],
          status: 'Void',
          notes: `${sales[idx].notes ? sales[idx].notes + ' | ' : ''}VOID: ${args.p_reason || ''}`
        };
        sales[idx] = target;
        setLocalCollection('pos_sales', sales);

        if (target.deductStock) {
          const stocks = ensureStockBatchesHydrated({
            ...getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
          });
          const uId = commercial ? 'ruang_farmasi' : target.unitId || 'ruang_farmasi';
          for (const item of target.items || []) {
            restoreUnitStock(stocks, uId, item.medicineId, Number(item.qty || 0));
          }
          setModeAwareCollection('stocks', commercial ? { ruang_farmasi: stocks.ruang_farmasi } : stocks);
        }
      }
      return { data: { ok: true }, error: null };
    }
    if (fnName === 'reverse_transaction_atomic') {
      const kind = args.p_kind;
      const txId = args.p_id;
      const reversals = [...getLocalCollection<any[]>('reversals', [])];
      const alreadyReversed = reversals.some(
        (r) => r.transaction_kind === kind && r.transaction_id === txId
      );
      if (!alreadyReversed) {
        reversals.push({
          transaction_kind: kind,
          transaction_id: txId,
          reason: args.p_reason,
          created_at: new Date().toISOString()
        });
        setLocalCollection('reversals', reversals);

        const stocks = ensureStockBatchesHydrated({
          ...getModeAwareCollection<Record<string, any>>('stocks', INITIAL_STOCKS, buildInitialCommercialStocks())
        });
        const primaryStockUnit = commercial ? 'ruang_farmasi' : 'gudang';
        if (kind === 'receipt') {
          const rec = getModeAwareCollection<any[]>(
            'receipts',
            INITIAL_RECEIPTS,
            buildInitialCommercialReceipts()
          ).find((x) => x.id === txId);
          if (rec?.verifiedByAPJ) {
            for (const item of rec.items || []) {
              deductUnitStockFefo(stocks, primaryStockUnit, item.medicineId, Number(item.quantity || 0), item.batchNo);
            }
          }
        } else if (kind === 'ampra' && !commercial) {
          const amp = getLocalCollection<any[]>('ampras', INITIAL_AMPRAS).find((x) => x.id === txId);
          if (amp?.status === 'Selesai') {
            for (const item of amp.items || []) {
              const q = Number(item.approvedQty || 0);
              deductUnitStockFefo(stocks, amp.sourceUnitId, item.medicineId, q);
              restoreUnitStock(stocks, 'gudang', item.medicineId, q);
            }
          }
        } else if (kind === 'prescription') {
          const rx = getModeAwareCollection<any[]>(
            'prescriptions',
            INITIAL_PRESCRIPTIONS,
            buildInitialCommercialPrescriptions()
          ).find((x) => x.id === txId);
          if (rx) {
            for (const item of rx.items || []) {
              restoreUnitStock(stocks, 'ruang_farmasi', item.medicineId, Number(item.qty || 0));
            }
          }
        } else if (kind === 'usage' && !commercial) {
          const usg = getLocalCollection<any[]>('usages', INITIAL_USAGES).find((x) => x.id === txId);
          if (usg) {
            for (const item of usg.items || []) {
              restoreUnitStock(stocks, usg.unitId, item.medicineId, Number(item.qtyUsed || 0));
            }
          }
        } else if (kind === 'disposal') {
          const dsp = getModeAwareCollection<any[]>(
            'disposals',
            INITIAL_DISPOSALS,
            buildInitialCommercialDisposals()
          ).find((x) => x.id === txId);
          if (dsp?.isApprovedAPJ) {
            for (const item of dsp.items || []) {
              restoreUnitStock(stocks, primaryStockUnit, item.medicineId, Number(item.qty || 0), {
                batchNo: item.batchNo
              });
            }
          }
        }
        setModeAwareCollection('stocks', commercial ? { ruang_farmasi: stocks.ruang_farmasi } : stocks);
      }
      return { data: { ok: true }, error: null };
    }
    return { data: null, error: null };
  } catch (e: any) {
    return { data: null, error: e };
  }
}

// Wrap supabase client so `.rpc()` automatically falls back to local storage when offline or in Apotek Komersil mode
export const supabase = rawSupabase
  ? new Proxy(rawSupabase, {
      get(target, prop, receiver) {
        if (prop === 'rpc') {
          return async (fnName: string, args?: any) => {
            if (
              isSupabaseOffline ||
              isCommercialFacilityMode() ||
              fnName === 'process_pos_sale' ||
              fnName === 'void_pos_sale'
            ) {
              return handleLocalRpc(fnName, args);
            }
            try {
              const res = await (target.rpc as any).call(target, fnName, args);
              if (res?.error && (res.error.code === 'OFFLINE' || isSupabaseOffline)) {
                isSupabaseOffline = true;
                return handleLocalRpc(fnName, args);
              }
              if (fnName.startsWith('list_') && !res?.error) {
                return { ...res, data: asArray(res?.data) };
              }
              return res;
            } catch {
              isSupabaseOffline = true;
              return handleLocalRpc(fnName, args);
            }
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    })
  : null;

const client = (): any => {
  if (!rawSupabase) throw new Error('Supabase belum dikonfigurasi.');
  return rawSupabase;
};

function unwrapData(value: any) {
  return typeof value === 'function' ? value() : value;
}

function snapshot(rows: any[]) {
  const docs = asArray(rows).map((r: any) => ({
    id: r.id,
    data: () => unwrapData(r.data),
    exists: () => true
  }));
  return { empty: docs.length === 0, docs, forEach: (cb: (d: any) => void) => docs.forEach(cb) };
}

function stockStore(balances: any[], batches: any[]) {
  const out: any = {};
  for (const r of asArray(balances)) {
    out[r.unit_id] ??= {};
    out[r.unit_id][r.medicine_id] = { total: Number(r.total), batches: [] };
  }
  for (const r of asArray(batches)) {
    out[r.unit_id] ??= {};
    out[r.unit_id][r.medicine_id] ??= { total: 0, batches: [] };
    out[r.unit_id][r.medicine_id].batches ??= [];
    out[r.unit_id][r.medicine_id].batches.push({
      batchNo: r.batch_no,
      expDate: r.exp_date,
      quantity: Number(r.quantity),
      source: r.source,
      ...(r.price == null ? {} : { price: Number(r.price) })
    });
  }
  return out;
}

async function load(name: string) {
  if (isSupabaseOffline || !rawSupabase || (isCommercialFacilityMode() && COMMERCIAL_ISOLATED_COLLECTIONS.has(name))) {
    return loadLocal(name);
  }
  try {
    const s = client();
    if (name === 'units') {
      const { data, error } = await s.from('units').select('*').order('name');
      if (error) throw error;
      const rows = asArray(data);
      if (rows.length === 0) return loadLocal(name);
      return rows.map((r: any) => ({
        id: r.id,
        data: () => ({ id: r.id, name: r.name, type: r.type, description: r.description, manager: r.manager })
      }));
    }
    if (name === 'medicines') {
      const { data, error } = await s.from('medicines').select('*').order('name');
      if (error) throw error;
      const rows = asArray(data);
      if (rows.length === 0) return loadLocal(name);
      return rows.map((r: any) => ({
        id: r.id,
        data: () => ({
          id: r.id,
          name: r.name,
          type: r.type,
          itemKind: r.item_kind || 'obat',
          isNarkotikaPsikotropika: Boolean(r.is_narkotika_psikotropika),
          group: r.medicine_group,
          unit: r.unit,
          compoundType: r.compound_type,
          description: r.description
        })
      }));
    }
    if (name === 'users') {
      const { data, error } = await s.from('app_users').select('*').order('username');
      if (error) throw error;
      const rows = asArray(data);
      if (rows.length === 0) return loadLocal(name);
      return rows.map((r: any) => ({
        id: r.id,
        data: () => ({
          id: r.id,
          username: r.username,
          pin: '',
          role: r.role,
          name: r.name,
          unitId: r.unit_id || undefined,
          authUserId: r.auth_user_id || undefined,
          migrationStatus: r.migration_status || undefined
        })
      }));
    }
    if (name === 'stocks') {
      const [b, bt] = await Promise.all([
        s.from('stock_balances').select('*'),
        s.from('stock_batches').select('*').order('exp_date')
      ]);
      if (b.error) throw b.error;
      if (bt.error) throw bt.error;
      const grouped = stockStore(asArray(b.data), asArray(bt.data));
      return Object.entries(grouped).map(([id, data]) => ({ id, data: () => data }));
    }
    const compound: Record<string, { head: string; item: string }> = {
      receipts: { head: 'receipts', item: 'receipt_items' },
      ampras: { head: 'ampras', item: 'ampra_items' },
      prescriptions: { head: 'prescriptions', item: 'prescription_items' },
      usages: { head: 'daily_usages', item: 'daily_usage_items' },
      disposals: { head: 'disposals', item: 'disposal_items' }
    };
    if (compound[name]) {
      const c = compound[name];
      const h = await s.from(c.head).select('*').order('event_timestamp', { ascending: false });
      if (h.error) throw h.error;
      const i = await s.from(c.item).select('*');
      const itemRows = i.error ? [] : asArray(i.data);
      return asArray(h.data).map((r: any) => ({ id: r.id, data: () => convertCompound(name, r, itemRows) }));
    }
    if (name === 'pos_sales') {
      return loadLocal('pos_sales');
    }
    if (name === 'system') {
      const { data, error } = await s.from('system_config').select('config').eq('id', 'config').maybeSingle();
      if (error) throw error;
      return [{ id: 'config', data: () => data?.config || {} }];
    }
    return [];
  } catch {
    isSupabaseOffline = true;
    return loadLocal(name);
  }
}

function convertCompound(name: string, r: any, items: any[]) {
  if (name === 'receipts')
    return {
      id: r.id,
      date: r.date,
      sourceType: r.source_type,
      documentType: r.document_type,
      documentNo: r.document_no,
      items: items
        .filter((x) => x.receipt_id === r.id)
        .map((x) => ({
          medicineId: x.medicine_id,
          quantity: Number(x.quantity),
          batchNo: x.batch_no,
          expDate: x.exp_date,
          source: x.source,
          condition: x.condition,
          price: x.price == null ? undefined : Number(x.price)
        })),
      verifiedByGudang: r.verified_by_gudang,
      verifiedByAPJ: r.verified_by_apj,
      gudangOfficer: r.gudang_officer,
      apjName: r.apj_name,
      timestamp: r.event_timestamp
    };
  if (name === 'ampras')
    return {
      id: r.id,
      date: r.date,
      sourceUnitId: r.source_unit_id,
      cycleType: r.cycle_type,
      status: r.status,
      items: items
        .filter((x) => x.ampra_id === r.id)
        .map((x) => ({
          medicineId: x.medicine_id,
          requestedQty: Number(x.requested_qty),
          approvedQty: Number(x.approved_qty)
        })),
      verifiedGudang: r.verified_gudang,
      verifiedAPJ: r.verified_apj,
      verifiedUnit: r.verified_unit,
      gudangOfficer: r.gudang_officer,
      unitOfficer: r.unit_officer,
      apjName: r.apj_name,
      noBAP: r.no_bap,
      timestamp: r.event_timestamp
    };
  if (name === 'prescriptions')
    return {
      id: r.id,
      date: r.date,
      patientName: r.patient_name,
      drName: r.doctor_name,
      age: r.age,
      type: r.prescription_type,
      paymentType: r.payment_type || 'JKN',
      counseling: Boolean(r.counseling),
      drugInformation: r.drug_information !== false,
      items: items
        .filter((x) => x.prescription_id === r.id)
        .map((x) => ({
          medicineId: x.medicine_id,
          qty: Number(x.qty),
          dosage: x.dosage,
          isCompound: x.is_compound
        })),
      timestamp: r.event_timestamp
    };
  if (name === 'usages')
    return {
      id: r.id,
      date: r.date,
      unitId: r.unit_id,
      items: items
        .filter((x) => x.usage_id === r.id)
        .map((x) => ({ medicineId: x.medicine_id, qtyUsed: Number(x.qty_used) })),
      officerName: r.officer_name,
      timestamp: r.event_timestamp
    };
  return {
    id: r.id,
    date: r.date,
    type: r.type,
    documentNo: r.document_no,
    items: items
      .filter((x) => x.disposal_id === r.id)
      .map((x) => ({
        medicineId: x.medicine_id,
        qty: Number(x.qty),
        batchNo: x.batch_no,
        reason: x.reason
      })),
    isApprovedAPJ: r.is_approved_apj,
    officerName: r.officer_name,
    recipientName: r.recipient_name,
    timestamp: r.event_timestamp
  };
}

export async function getDoc(ref: DocRef) {
  const rows = await load(ref.collection);
  const row = rows.find((x: any) => x.id === ref.id);
  return row
    ? { exists: () => true, data: () => unwrapData(row.data), id: ref.id }
    : { exists: () => false, data: () => null, id: ref.id };
}
export async function getDocs(ref: CollRef) {
  return snapshot(await load(ref.name));
}

async function saveCompound(name: string, id: string, data: any) {
  const s = client();
  const defs: any = {
    receipts: {
      table: 'receipts',
      items: 'receipt_items',
      header: {
        id,
        date: 'date',
        source_type: 'sourceType',
        document_type: 'documentType',
        document_no: 'documentNo',
        verified_by_gudang: 'verifiedByGudang',
        verified_by_apj: 'verifiedByAPJ',
        gudang_officer: 'gudangOfficer',
        apj_name: 'apjName',
        event_timestamp: 'timestamp'
      },
      fk: 'receipt_id',
      map: (i: any) => ({
        medicine_id: i.medicineId,
        quantity: i.quantity,
        batch_no: i.batchNo,
        exp_date: i.expDate,
        source: i.source,
        condition: i.condition,
        price: i.price ?? null
      })
    },
    ampras: {
      table: 'ampras',
      items: 'ampra_items',
      header: {
        id,
        date: 'date',
        source_unit_id: 'sourceUnitId',
        cycle_type: 'cycleType',
        status: 'status',
        verified_gudang: 'verifiedGudang',
        verified_apj: 'verifiedAPJ',
        verified_unit: 'verifiedUnit',
        gudang_officer: 'gudangOfficer',
        unit_officer: 'unitOfficer',
        apj_name: 'apjName',
        no_bap: 'noBAP',
        event_timestamp: 'timestamp'
      },
      fk: 'ampra_id',
      map: (i: any) => ({
        medicine_id: i.medicineId,
        requested_qty: i.requestedQty,
        approved_qty: i.approvedQty
      })
    },
    prescriptions: {
      table: 'prescriptions',
      items: 'prescription_items',
      header: {
        id,
        date: 'date',
        patient_name: 'patientName',
        doctor_name: 'drName',
        age: 'age',
        prescription_type: 'type',
        payment_type: 'paymentType',
        counseling: 'counseling',
        drug_information: 'drugInformation',
        event_timestamp: 'timestamp'
      },
      fk: 'prescription_id',
      map: (i: any) => ({
        medicine_id: i.medicineId,
        qty: i.qty,
        dosage: i.dosage,
        is_compound: i.isCompound
      })
    },
    usages: {
      table: 'daily_usages',
      items: 'daily_usage_items',
      header: {
        id,
        date: 'date',
        unit_id: 'unitId',
        officer_name: 'officerName',
        event_timestamp: 'timestamp'
      },
      fk: 'usage_id',
      map: (i: any) => ({ medicine_id: i.medicineId, qty_used: i.qtyUsed })
    },
    disposals: {
      table: 'disposals',
      items: 'disposal_items',
      header: {
        id,
        date: 'date',
        type: 'type',
        document_no: 'documentNo',
        is_approved_apj: 'isApprovedAPJ',
        officer_name: 'officerName',
        recipient_name: 'recipientName',
        event_timestamp: 'timestamp'
      },
      fk: 'disposal_id',
      map: (i: any) => ({
        medicine_id: i.medicineId,
        qty: i.qty,
        batch_no: i.batchNo,
        reason: i.reason
      })
    }
  };
  const d = defs[name];
  const header: any = {};
  for (const [k, v] of Object.entries(d.header))
    header[k] =
      k === 'id'
        ? id
        : data[v as string] ??
          (['gudang_officer', 'apj_name', 'unit_officer', 'no_bap', 'recipient_name'].includes(k)
            ? null
            : new Date().toISOString());
  const { error } = await s.from(d.table).upsert(header);
  if (error) throw error;
  const { error: de } = await s.from(d.items).delete().eq(d.fk, id);
  if (de) throw de;
  if (data.items?.length) {
    const { error: ie } = await s.from(d.items).insert(data.items.map((i: any) => ({ [d.fk]: id, ...d.map(i) })));
    if (ie) throw ie;
  }
}

export async function setDoc(ref: DocRef, data: any) {
  if (isSupabaseOffline || !rawSupabase || (isCommercialFacilityMode() && COMMERCIAL_ISOLATED_COLLECTIONS.has(ref.collection))) {
    saveLocalDoc(ref, data);
    return;
  }
  try {
    const s = client();
    if (ref.collection === 'units') {
      const { error } = await s
        .from('units')
        .upsert({ id: ref.id, name: data.name, type: data.type, description: data.description, manager: data.manager });
      if (error) throw error;
      saveLocalDoc(ref, data);
      return;
    }
    if (ref.collection === 'medicines') {
      const { error } = await s.from('medicines').upsert({
        id: ref.id,
        name: data.name,
        type: data.type,
        item_kind: data.itemKind || 'obat',
        is_narkotika_psikotropika: Boolean(data.isNarkotikaPsikotropika),
        medicine_group: data.group,
        unit: data.unit,
        compound_type: data.compoundType,
        description: data.description ?? null
      });
      if (error) throw error;
      saveLocalDoc(ref, data);
      return;
    }
    if (ref.collection === 'users') {
      const { error } = await s
        .from('app_users')
        .upsert({ id: ref.id, username: data.username, name: data.name, role: data.role, unit_id: data.unitId ?? null });
      if (error) throw error;
      saveLocalDoc(ref, data);
      return;
    }
    if (ref.collection === 'stocks') {
      const { error: bd } = await s.from('stock_batches').delete().eq('unit_id', ref.id);
      if (bd) throw bd;
      const { error: bl } = await s.from('stock_balances').delete().eq('unit_id', ref.id);
      if (bl) throw bl;
      const balances: any[] = [],
        batches: any[] = [];
      for (const [medicineId, v0] of Object.entries(data || {})) {
        const v: any = v0;
        balances.push({ unit_id: ref.id, medicine_id: medicineId, total: v.total || 0 });
        for (const b of v.batches || [])
          batches.push({
            unit_id: ref.id,
            medicine_id: medicineId,
            batch_no: b.batchNo,
            exp_date: b.expDate,
            quantity: b.quantity,
            source: b.source,
            price: b.price ?? null
          });
      }
      if (balances.length) {
        const { error } = await s.from('stock_balances').insert(balances);
        if (error) throw error;
      }
      if (batches.length) {
        const { error } = await s.from('stock_batches').insert(batches);
        if (error) throw error;
      }
      saveLocalDoc(ref, data);
      return;
    }
    if (ref.collection === 'system') {
      const { data: old, error: re } = await s.from('system_config').select('config').eq('id', 'config').maybeSingle();
      if (re) throw re;
      const { error } = await s
        .from('system_config')
        .upsert({ id: 'config', config: { ...(old?.config || {}), ...(data || {}) } });
      if (error) throw error;
      saveLocalDoc(ref, data);
      return;
    }
    if (['receipts', 'ampras', 'prescriptions', 'usages', 'disposals'].includes(ref.collection)) {
      await saveCompound(ref.collection, ref.id, data);
      saveLocalDoc(ref, data);
    }
  } catch {
    isSupabaseOffline = true;
    saveLocalDoc(ref, data);
  }
}

export async function deleteDoc(ref: DocRef) {
  if (isSupabaseOffline || !rawSupabase || (isCommercialFacilityMode() && COMMERCIAL_ISOLATED_COLLECTIONS.has(ref.collection))) {
    deleteLocalDoc(ref);
    return;
  }
  try {
    const s = client();
    if (ref.collection === 'stocks') {
      const a = await s.from('stock_batches').delete().eq('unit_id', ref.id);
      if (a.error) throw a.error;
      const b = await s.from('stock_balances').delete().eq('unit_id', ref.id);
      if (b.error) throw b.error;
      deleteLocalDoc(ref);
      return;
    }
    const table: string | undefined = {
      units: 'units',
      medicines: 'medicines',
      users: 'app_users',
      receipts: 'receipts',
      ampras: 'ampras',
      prescriptions: 'prescriptions',
      usages: 'daily_usages',
      disposals: 'disposals'
    }[ref.collection];
    if (table) {
      const { error } = await (s.from as any)(table).delete().eq('id', ref.id);
      if (error) throw error;
    }
    deleteLocalDoc(ref);
  } catch {
    isSupabaseOffline = true;
    deleteLocalDoc(ref);
  }
}

function tables(name: string) {
  return (
    (
      {
        system: ['system_config'],
        stocks: ['stock_balances', 'stock_batches'],
        users: ['app_users'],
        units: ['units'],
        medicines: ['medicines'],
        receipts: ['receipts', 'receipt_items'],
        ampras: ['ampras', 'ampra_items'],
        prescriptions: ['prescriptions', 'prescription_items'],
        usages: ['daily_usages', 'daily_usage_items'],
        disposals: ['disposals', 'disposal_items']
      } as Record<string, string[]>
    )[name] || []
  );
}

export function onSnapshot(ref: CollRef | DocRef, callback: (snap: any) => void, onError?: (error: any) => void) {
  const collName = ref.type === 'document' ? ref.collection : ref.name;
  const refresh = () =>
    void (ref.type === 'document' ? getDoc(ref) : getDocs(ref))
      .then(callback)
      .catch((error) => {
        onError?.(error);
      });

  if (!localSubscribers.has(collName)) {
    localSubscribers.set(collName, new Set());
  }
  localSubscribers.get(collName)!.add(refresh);

  refresh();

  if (!rawSupabase || isSupabaseOffline) {
    return () => {
      localSubscribers.get(collName)?.delete(refresh);
    };
  }

  const channel: any = rawSupabase.channel(
    'sifp:' + ref.type + ':' + (ref.type === 'document' ? ref.collection + ':' + ref.id : ref.name)
  );
  for (const table of tables(collName)) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
  }
  channel.subscribe();
  return () => {
    localSubscribers.get(collName)?.delete(refresh);
    void rawSupabase?.removeChannel(channel);
  };
}

export async function resetDatabaseFirestore() {
  [
    'units',
    'units_apotek_komersil',
    'medicines',
    'users',
    'stocks',
    'stocks_apotek_komersil',
    'receipts',
    'receipts_apotek_komersil',
    'ampras',
    'ampras_apotek_komersil',
    'prescriptions',
    'prescriptions_apotek_komersil',
    'usages',
    'usages_apotek_komersil',
    'disposals',
    'disposals_apotek_komersil',
    'pos_sales',
    'opening_reconciliations',
    'patient_imports',
    'system',
    'reversals',
    'integrated_seed_v3',
    'commercial_isolated_seed_v2'
  ].forEach((k) => {
    try {
      localStorage.removeItem(LOCAL_PREFIX + k);
    } catch {
      // ignore
    }
  });
  ensureIntegratedSeedData();
  notifyAllLocalSubscribers();
}

export async function seedDatabaseIfEmpty() {
  return;
}
