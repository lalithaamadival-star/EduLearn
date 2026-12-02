const MEMORY_STORAGE = Object.create(null);

/**
 * Safely reads a key from localStorage, falling back to an in-memory map in restricted sandboxes.
 */
export function safeGetStorageItem(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return Object.prototype.hasOwnProperty.call(MEMORY_STORAGE, key) ? MEMORY_STORAGE[key] : null;
  }
}

/**
 * Safely writes a key to localStorage and mirrors into the memory fallback.
 */
export function safeSetStorageItem(key, value) {
  const text = String(value);
  MEMORY_STORAGE[key] = text;
  try {
    window.localStorage.setItem(key, text);
  } catch {
    // Fallback map remains populated when localStorage is blocked
  }
}

/**
 * Safely deletes a key from both localStorage and memory fallback.
 */
export function safeRemoveStorageItem(key) {
  delete MEMORY_STORAGE[key];
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors in restricted frames
  }
}

/**
 * Safely parses JSON with an explicit fallback value.
 */
export function safeJsonParse(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
