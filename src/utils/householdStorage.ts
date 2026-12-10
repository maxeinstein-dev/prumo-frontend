/**
 * Utilities for storing and retrieving household information in localStorage
 */

const HOUSEHOLD_STORAGE_KEY = 'household_id';
const HOUSEHOLD_STORAGE_TIMESTAMP_KEY = 'household_id_timestamp';

export interface HouseholdInfo {
  id: string;
  name?: string;
  role?: string;
  timestamp: number;
}

/**
 * Save household ID to localStorage
 */
export function saveHouseholdToLocalStorage(householdId: string, householdName?: string, role?: string): void {
  try {
    const householdInfo: HouseholdInfo = {
      id: householdId,
      name: householdName,
      role: role,
      timestamp: Date.now(),
    };
    localStorage.setItem(HOUSEHOLD_STORAGE_KEY, JSON.stringify(householdInfo));
    localStorage.setItem(HOUSEHOLD_STORAGE_TIMESTAMP_KEY, Date.now().toString());
    
    // Dispatch custom event to notify listeners in the same tab
    // Storage events only fire in other tabs/windows, not the current tab
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('householdStorageChange', { 
        detail: householdInfo 
      }));
    }
  } catch (error) {
    // Error saving household to localStorage
  }
}

/**
 * Load household ID from localStorage
 * IMPORTANT: We do NOT invalidate based on timestamp anymore
 * The user's selection should always be respected, regardless of age
 * This ensures that when a user refreshes the page, their selection is preserved
 */
export function loadHouseholdFromLocalStorage(): HouseholdInfo | null {
  try {
    const householdData = localStorage.getItem(HOUSEHOLD_STORAGE_KEY);
    if (!householdData) return null;
    
    const householdInfo = JSON.parse(householdData) as HouseholdInfo;
    
    // Validate that we have at least an ID
    if (!householdInfo || !householdInfo.id || typeof householdInfo.id !== 'string' || householdInfo.id.length === 0) {
      return null;
    }
    
    // Always return the household info if it exists and has a valid ID
    // We removed the timestamp validation because user selections should persist
    // regardless of how old they are - this is an explicit user choice
    return householdInfo;
  } catch (error) {
    return null;
  }
}

/**
 * Clear household from localStorage
 */
export function clearHouseholdFromLocalStorage(): void {
  try {
    localStorage.removeItem(HOUSEHOLD_STORAGE_KEY);
    localStorage.removeItem(HOUSEHOLD_STORAGE_TIMESTAMP_KEY);
  } catch (error) {
    // Error clearing household from localStorage
  }
}


export interface UserHousehold {
  id: string;
  createdAt?: string;
  joinedAt?: string;
}

export interface HouseholdPick {
  /** The household to use, or undefined when there is none yet. */
  id: string | undefined;
  /** True when the stored household is not the user's and `id` is the user's first one: save it over the stored one. */
  replacesStored: boolean;
}

/**
 * Which household the signed-in user works in. The stored one is used only when it belongs to the user: once the
 * user's list has settled (loaded, not refetching) and the stored id is not in it, it is a leftover from another
 * session and the user's first (oldest) household takes its place. Until the list settles, or when it is empty, the
 * stored household is kept (a household just created is not in a stale list).
 */
export function pickHousehold(stored: { id: string } | null | undefined, households: readonly UserHousehold[] | undefined, settled: boolean): HouseholdPick {
  const list = households ?? [];
  const oldest = (): string | undefined => [...list].sort((a, b) =>
    new Date(a.createdAt || a.joinedAt || 0).getTime() - new Date(b.createdAt || b.joinedAt || 0).getTime())[0]?.id;
  if (stored?.id) {
    if (settled && list.length > 0 && !list.some((h) => h?.id === stored.id)) return { id: oldest(), replacesStored: true };
    return { id: stored.id, replacesStored: false };
  }
  return { id: oldest(), replacesStored: false };
}
