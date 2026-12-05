import { VendorModel, WarehouseModel } from '../types';
import { auth } from '../lib/firebase';
import { getVendors } from '../services/cylinderDbService';

// Module-level cache for fast synchronous lookup across UI components
let cachedVendors: VendorModel[] = [];
let hasFetched = false;

// Fallback known vendor mappings
const KNOWN_VENDORS: Record<string, string> = {
  'VND-SAMATOR': 'PT Samator Gas Industri Tbk',
  'SAMATOR': 'PT Samator Gas Industri Tbk',
  'VND-ANEKAGAS': 'PT Aneka Gas Industri',
  'ANEKAGAS': 'PT Aneka Gas Industri',
  'VND-LINDE': 'PT Linde Indonesia',
  'LINDE': 'PT Linde Indonesia',
  'VND-AIRPRODUCTS': 'PT Air Products Indonesia',
  'AIRPRODUCTS': 'PT Air Products Indonesia',
  'VND-AIRLIQUIDE': 'PT Air Liquide Indonesia',
  'AIRLIQUIDE': 'PT Air Liquide Indonesia',
  'VND-MEGAHCYL': 'PT Megah Cylinders Indonesia',
  'MEGAHCYL': 'PT Megah Cylinders Indonesia',
  'VND-INTERNAL': 'Milik Internal (Aset Perusahaan)',
  'INTERNAL': 'Milik Internal (Aset Perusahaan)',
};

/**
 * Prime or update the vendor cache with fresh data
 */
export function setCachedVendors(vendors: VendorModel[]): void {
  if (Array.isArray(vendors) && vendors.length > 0) {
    cachedVendors = vendors;
    hasFetched = true;
  }
}

/**
 * Get current cached vendor list, fetching asynchronously once when authenticated
 */
export async function loadVendorsCache(): Promise<VendorModel[]> {
  const hasSession =
    Boolean(auth.currentUser) ||
    (typeof window !== 'undefined' && sessionStorage.getItem('cylinder_session_active') === 'true');
  if (cachedVendors.length > 0 || !hasSession) return cachedVendors;
  try {
    const list = await getVendors();
    if (list && list.length > 0) {
      cachedVendors = list;
      hasFetched = true;
    }
  } catch (err) {
    console.warn('Failed to load vendors cache:', err);
  }
  return cachedVendors;
}

/**
 * Universally resolves a human-readable Vendor Name.
 * If vendorName is already provided, returns it.
 * If only vendorId or code is provided, matches against:
 * 1. Explicit vendors list passed into function
 * 2. Cached vendors loaded from database
 * 3. Known fallback vendor dictionary
 * 4. Humanized format if VND-XXXX
 */
export function getVendorName(
  vendorId?: string | null,
  vendorName?: string | null,
  customVendors?: VendorModel[]
): string {
  // If vendorName is already a valid non-empty name (and not just raw VND- code)
  if (vendorName && vendorName.trim() && !vendorName.trim().startsWith('VND-')) {
    return vendorName.trim();
  }

  const raw = (vendorId || vendorName || '').trim();
  if (!raw) return 'Milik Internal';

  const rawUpper = raw.toUpperCase();

  // Milik Internal checks
  if (rawUpper === 'INTERNAL' || rawUpper === 'VND-INTERNAL' || rawUpper === 'MILIK INTERNAL') {
    return 'Milik Internal (Aset Perusahaan)';
  }

  // 1. Check custom vendors passed in
  const pool = customVendors && customVendors.length > 0 ? customVendors : cachedVendors;
  if (pool && pool.length > 0) {
    const found = pool.find(
      (v) =>
        v.vendorId?.toUpperCase() === rawUpper ||
        v.vendorCode?.toUpperCase() === rawUpper ||
        v.vendorName?.toUpperCase() === rawUpper ||
        v.vendorId?.replace(/^VND-/, '').toUpperCase() === rawUpper.replace(/^VND-/, '')
    );
    if (found?.vendorName) return found.vendorName;
  }

  // 2. Check known static dictionary
  if (KNOWN_VENDORS[rawUpper]) {
    return KNOWN_VENDORS[rawUpper];
  }
  const stripped = rawUpper.replace(/^VND-/, '');
  if (KNOWN_VENDORS[stripped]) {
    return KNOWN_VENDORS[stripped];
  }

  // 3. Fallback: If it's something like VND-003415 or VND-CUSTOM
  // Return readable title without dropping identity
  return raw;
}

/**
 * Default PIC Warehouse mapping (Supervisor Gudang)
 */
export const DEFAULT_WAREHOUSE_PICS: Record<string, string> = {
  IDMG: 'Bambang Wijaya',
  LBCT: 'Suryadi Pratama',
  SPCT: 'Agus Santoso',
};

/**
 * Resolves the Supervisor name based strictly on the Warehouse PIC (Person In Charge)
 */
export function getWarehousePicName(
  warehouseCode?: string | null,
  warehousesList?: WarehouseModel[],
  explicitSupervisor?: string | null
): string {
  // If an explicit valid non-generic supervisor name was provided
  if (
    explicitSupervisor &&
    explicitSupervisor.trim() &&
    !explicitSupervisor.includes('Supervisor Operational') &&
    explicitSupervisor.trim() !== 'Supervisor'
  ) {
    return explicitSupervisor.trim();
  }

  if (!warehouseCode) return 'Supervisor';
  const cleanCode = warehouseCode.trim().toUpperCase();

  const whObj = warehousesList?.find(
    (w) => w.warehouseCode?.toUpperCase() === cleanCode
  );
  if (whObj?.picName && whObj.picName.trim()) {
    return whObj.picName.trim();
  }

  return DEFAULT_WAREHOUSE_PICS[cleanCode] || 'Supervisor';
}

/**
 * Resolves the Storeman name directly from the logged-in user's credentials / username
 * avoiding raw internal emails like storeman_lbct@cylinder.internal
 */
export function getStoremanLoginName(
  userProfile?: { displayName?: string; username?: string; email?: string } | null,
  fallback?: string | null
): string {
  // 1. If userProfile has displayName and it's not a raw email
  if (userProfile?.displayName && !userProfile.displayName.includes('@')) {
    return userProfile.displayName.trim();
  }

  // 2. If userProfile has a username (the exact login identifier used at login page)
  if (userProfile?.username && userProfile.username.trim()) {
    return userProfile.username.trim();
  }

  // 3. If displayName contains @, extract the username part before @
  if (userProfile?.displayName && userProfile.displayName.includes('@')) {
    return userProfile.displayName.split('@')[0].trim();
  }

  // 4. If fallback was provided (e.g. from document createdByName or senderPIC)
  if (fallback && fallback.trim()) {
    if (!fallback.includes('@')) return fallback.trim();
    return fallback.split('@')[0].trim();
  }

  // 5. If user email exists, extract username part before @
  if (userProfile?.email && userProfile.email.includes('@')) {
    return userProfile.email.split('@')[0].trim();
  }

  return 'Storeman';
}
