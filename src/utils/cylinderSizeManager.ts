/**
 * Master List of Cylinder Sizes and Capacities
 * Supports custom sizes added by users / storemen with persistence in localStorage and Firestore fallback.
 */

export const DEFAULT_CYLINDER_SIZES: string[] = [
  '6 m³ (40L)',
  '7 m³ (50L)',
  '10 m³',
  '40 L',
  '50 L',
  '25 kg',
  '50 kg',
];

const STORAGE_KEY = 'cylinder_inventory_custom_sizes';

/**
 * Gets the merged list of standard sizes and any custom added sizes.
 * Merges with sizes detected from existing cylinders list if provided.
 */
export function getAvailableCylinderSizes(existingCylinders?: Array<{ cylinderSize?: string; capacity?: string }>): string[] {
  const sizeSet = new Set<string>(DEFAULT_CYLINDER_SIZES);

  // 1. Read custom sizes saved in localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((sz) => {
          if (typeof sz === 'string' && sz.trim()) {
            sizeSet.add(sz.trim());
          }
        });
      }
    }
  } catch (err) {
    console.warn('Failed to parse custom cylinder sizes from localStorage:', err);
  }

  // 2. Add sizes from active database cylinders
  if (existingCylinders && Array.isArray(existingCylinders)) {
    existingCylinders.forEach((cyl) => {
      const sz = cyl.cylinderSize || cyl.capacity;
      if (sz && typeof sz === 'string' && sz.trim()) {
        sizeSet.add(sz.trim());
      }
    });
  }

  return Array.from(sizeSet);
}

/**
 * Registers a new cylinder size so it appears in all dropdowns and selectors.
 */
export function getCustomCylinderSizes(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((sz): sz is string => typeof sz === 'string' && sz.trim().length > 0);
      }
    }
  } catch (err) {
    console.warn('Failed to parse custom cylinder sizes:', err);
  }
  return [];
}

export function saveCustomCylinderSizes(sizes: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sizes));
  } catch (err) {
    console.warn('Failed to save custom cylinder sizes:', err);
  }
}

export function registerNewCylinderSize(newSize: string): string[] {
  const clean = newSize.trim();
  if (!clean) return getAvailableCylinderSizes();

  const custom = getCustomCylinderSizes();
  if (!custom.includes(clean)) {
    custom.push(clean);
    saveCustomCylinderSizes(custom);
  }

  return getAvailableCylinderSizes();
}

export function updateCylinderSize(oldSize: string, newSize: string): string[] {
  const cleanOld = oldSize.trim();
  const cleanNew = newSize.trim();
  if (!cleanNew) return getAvailableCylinderSizes();

  const custom = getCustomCylinderSizes();
  const idx = custom.indexOf(cleanOld);
  if (idx !== -1) {
    custom[idx] = cleanNew;
  } else {
    if (!custom.includes(cleanNew)) {
      custom.push(cleanNew);
    }
  }
  saveCustomCylinderSizes(custom);
  return getAvailableCylinderSizes();
}

export function deleteCylinderSize(sizeToDelete: string): string[] {
  const clean = sizeToDelete.trim();
  const custom = getCustomCylinderSizes().filter((sz) => sz !== clean);
  saveCustomCylinderSizes(custom);
  return getAvailableCylinderSizes();
}

