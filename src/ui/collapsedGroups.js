const STORAGE_KEY = 'leagues-collapsed-v1';
const MAX_IDS = 100;

/**
 * Reads collapsed group ids from localStorage.
 */
export function getCollapsedGroups() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (!val) return [];
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Checks if a group id is collapsed.
 */
export function isGroupCollapsed(groupId, collapsedList) {
  const current = collapsedList !== undefined ? collapsedList : getCollapsedGroups();
  return current.includes(groupId);
}

/**
 * Toggles a group id in localStorage (adding or removing).
 * Caps storage at 100 ids.
 */
export function toggleGroupCollapsed(groupId) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const current = getCollapsedGroups();
    let updated;
    if (current.includes(groupId)) {
      updated = current.filter((id) => id !== groupId);
    } else {
      updated = [...current, groupId].slice(-MAX_IDS);
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}
