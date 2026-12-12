/**
 * Persistencia local en IndexedDB para Mardonio POS.
 */
import { DEFAULT_SETTINGS, MENU_ITEMS } from '../data/menu-seed.js';

const DB_NAME = 'mardonio_pos_db';
const DB_VERSION = 1;

let dbPromise = null;

export function initDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('menu_items')) {
        db.createObjectStore('menu_items', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('tables')) {
        db.createObjectStore('tables', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('sales')) {
        db.createObjectStore('sales', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('cash_shifts')) {
        db.createObjectStore('cash_shifts', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function txStore(storeName, mode, fn) {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function getAll(storeName) {
  return txStore(storeName, 'readonly', (s) => s.getAll());
}

export function getByKey(storeName, key) {
  return txStore(storeName, 'readonly', (s) => s.get(key));
}

export function putRecord(storeName, record) {
  return txStore(storeName, 'readwrite', (s) => s.put(record));
}

export function addRecord(storeName, record) {
  return txStore(storeName, 'readwrite', (s) => s.add(record));
}

export function deleteRecord(storeName, key) {
  return txStore(storeName, 'readwrite', (s) => s.delete(key));
}

export function createEmptyTable(number) {
  return {
    id: `mesa-${number}`,
    number,
    label: `Mesa ${number}`,
    status: 'libre',
    seatedAt: null,
    orderSentAt: null,
    servedAt: null,
    items: [],
    alertAckWait: false,
    alertAckKitchen: false,
  };
}

export async function getSettings() {
  const row = await getByKey('settings', 'app_config');
  const saved = row ? row.value : {};
  const migrated = { ...DEFAULT_SETTINGS, ...saved };
  if (saved.printerHost && !saved.kitchenPrinterHost) {
    migrated.kitchenPrinterHost = saved.printerHost;
    migrated.kitchenPrinterPort = saved.printerPort || 9100;
    migrated.kitchenPaperWidth = saved.paperWidth || 80;
  }
  return migrated;
}

export async function saveSettings(newSettings) {
  const merged = { ...DEFAULT_SETTINGS, ...newSettings };
  await putRecord('settings', { key: 'app_config', value: merged });
  await syncTableCount(merged.tableCount);
  return merged;
}

export async function syncTableCount(targetCount) {
  const count = Math.max(1, Math.min(20, Number(targetCount) || 8));
  const current = await getAll('tables');
  const map = new Map(current.map((t) => [t.id, t]));

  for (let n = 1; n <= count; n++) {
    const id = `mesa-${n}`;
    if (!map.has(id)) {
      await putRecord('tables', createEmptyTable(n));
    }
  }
  for (const t of current) {
    if (t.number > count && t.status === 'libre' && (!t.items || t.items.length === 0)) {
      await deleteRecord('tables', t.id);
    }
  }
}

export async function seedIfNeeded() {
  await initDB();
  const settingsRow = await getByKey('settings', 'app_config');
  if (!settingsRow) {
    await putRecord('settings', { key: 'app_config', value: { ...DEFAULT_SETTINGS } });
  }
  const existingMenu = await getAll('menu_items');
  if (existingMenu.length === 0) {
    for (const item of MENU_ITEMS) {
      await putRecord('menu_items', item);
    }
  }
  const existingTables = await getAll('tables');
  if (existingTables.length === 0) {
    const cfg = await getSettings();
    for (let n = 1; n <= cfg.tableCount; n++) {
      await putRecord('tables', createEmptyTable(n));
    }
  }
}
