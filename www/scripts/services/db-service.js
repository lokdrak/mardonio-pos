/**
 * Persistencia local en IndexedDB para Mardonio POS.
 */
import { DEFAULT_SETTINGS, MENU_ITEMS } from '../data/menu-seed.js';

const DB_NAME = 'mardonio_pos_db';
const DB_VERSION = 2;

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
      if (!db.objectStoreNames.contains('ingredients')) {
        db.createObjectStore('ingredients', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('recipes')) {
        db.createObjectStore('recipes', { keyPath: 'productId' });
      }
      if (!db.objectStoreNames.contains('inventory_movements')) {
        db.createObjectStore('inventory_movements', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('expenses')) {
        db.createObjectStore('expenses', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('cash_sessions')) {
        db.createObjectStore('cash_sessions', { keyPath: 'id', autoIncrement: true });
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

export function clearStore(storeName) {
  return txStore(storeName, 'readwrite', (s) => s.clear());
}

export function createTakeawayOrder(seqNum = 1) {
  return {
    id: `takeaway-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    number: 0,
    isTakeaway: true,
    label: `Para Llevar #${seqNum}`,
    customerName: '',
    status: 'esperando_atencion',
    seatedAt: Date.now(),
    orderSentAt: null,
    servedAt: null,
    comandaNumber: null,
    items: [],
  };
}

export async function getTakeawayQueue() {
  const row = await getByKey('settings', 'takeaway_queue');
  return Array.isArray(row?.value) ? row.value : [];
}

export async function saveTakeawayOrder(order) {
  const queue = await getTakeawayQueue();
  const idx = queue.findIndex((o) => o.id === order.id);
  const next = idx >= 0
    ? queue.map((o, i) => (i === idx ? order : o))
    : [...queue, order];
  await putRecord('settings', { key: 'takeaway_queue', value: next });
  return next;
}

export async function removeTakeawayOrder(orderId) {
  const queue = await getTakeawayQueue();
  const next = queue.filter((o) => o.id !== orderId);
  await putRecord('settings', { key: 'takeaway_queue', value: next });
  return next;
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
    comandaNumber: null,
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
  const count = Math.max(1, Math.min(20, Number(targetCount) || 10));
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
  let savedSettings = settingsRow ? { ...settingsRow.value } : null;

  if (!savedSettings) {
    savedSettings = { ...DEFAULT_SETTINGS };
    await putRecord('settings', { key: 'app_config', value: savedSettings });
  }

  const existingMenu = await getAll('menu_items');
  if (existingMenu.length === 0) {
    for (const item of MENU_ITEMS) {
      await putRecord('menu_items', item);
    }
    savedSettings.catalogVersion = DEFAULT_SETTINGS.catalogVersion;
    await putRecord('settings', { key: 'app_config', value: { ...DEFAULT_SETTINGS, ...savedSettings } });
  } else if ((savedSettings.catalogVersion || 1) < 3) {
    const existingMap = new Map(existingMenu.map((m) => [m.id, m]));
    for (const item of MENU_ITEMS) {
      const prev = existingMap.get(item.id);
      await putRecord('menu_items', {
        ...item,
        available: prev ? prev.available !== false : item.available,
      });
    }
    savedSettings.catalogVersion = DEFAULT_SETTINGS.catalogVersion;
    await putRecord('settings', { key: 'app_config', value: { ...DEFAULT_SETTINGS, ...savedSettings } });
  } else if ((savedSettings.catalogVersion || 1) < DEFAULT_SETTINGS.catalogVersion) {
    const prevVersion = savedSettings.catalogVersion || 1;
    const existingMap = new Map(existingMenu.map((m) => [m.id, m]));
    for (const item of MENU_ITEMS) {
      if (!existingMap.has(item.id)) {
        await putRecord('menu_items', item);
      } else if (prevVersion < 10) {
        const existing = existingMap.get(item.id);
        await putRecord('menu_items', {
          ...existing,
          name: item.name,
          price: item.price,
          category: item.category,
          optionGroup: item.optionGroup,
        });
      } else if (
        (prevVersion < 13 && item.id === 'frappe-cafe-comercial') ||
        (prevVersion < 14 && item.id === 'frappe-cafe')
      ) {
        const existing = existingMap.get(item.id);
        await putRecord('menu_items', {
          ...existing,
          price: item.price,
        });
      }
    }
    if (prevVersion < 15) {
      const removedIds = [
        'te-frozen',
        'frozen-maracuya-medio-litro',
        'frozen-maracuya-1l',
        'pan-jamon-casa',
        'jamon-casa-1kg',
        'jamon-casa-medio-kg',
        'jamon-casa-cuarto-kg',
        'maracuya-1l',
      ];
      for (const id of removedIds) {
        if (existingMap.has(id)) {
          await deleteRecord('menu_items', id);
        }
      }
    }
    savedSettings.catalogVersion = DEFAULT_SETTINGS.catalogVersion;
    await putRecord('settings', { key: 'app_config', value: { ...DEFAULT_SETTINGS, ...savedSettings } });
  }

  const existingTables = await getAll('tables');
  if (existingTables.length === 0) {
    const cfg = await getSettings();
    for (let n = 1; n <= cfg.tableCount; n++) {
      await putRecord('tables', createEmptyTable(n));
    }
  } else if ((savedSettings.salonVersion || 1) < 2) {
    savedSettings.tableCount = 10;
    savedSettings.salonVersion = 2;
    await putRecord('settings', { key: 'app_config', value: { ...DEFAULT_SETTINGS, ...savedSettings } });
    await syncTableCount(10);
  }
}

export function toLocalDateKey(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function recordCompletedOrder({ table, isTakeaway = false, payment = null }) {
  const items = Array.isArray(table?.items) ? table.items.map((it) => ({ ...it })) : [];
  const subtotal = items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
  const descuento = Math.max(0, Number(payment?.descuento) || 0);
  const total = payment?.total != null ? Math.max(0, Number(payment.total)) : Math.max(0, subtotal - descuento);
  const itemCount = items.reduce((n, it) => n + (Number(it.qty) || 1), 0);
  const customerName = String(table?.customerName || '').trim();
  const baseLabel = table?.label || (isTakeaway ? 'Para Llevar' : 'Mesa');
  const tableLabel = isTakeaway && customerName ? `${baseLabel} · ${customerName}` : baseLabel;
  const now = new Date();
  const record = {
    fecha: now.toISOString(),
    dateKey: toLocalDateKey(now),
    tableId: table?.id || (isTakeaway ? 'takeaway' : 'mesa'),
    tableLabel,
    customerName,
    isTable: !isTakeaway,
    items,
    itemCount,
    subtotal,
    descuento,
    total,
    metodo_pago: payment?.metodo_pago || 'Sin especificar',
    pago_detalle: payment?.pago_detalle || null,
    cogs: 0,
    tipo: 'finalizado',
    activo: true,
  };
  const id = await addRecord('sales', record);
  const savedRecord = { ...record, id };

  let cogs = 0;
  let lowStockAlerts = [];
  try {
    const { consumeInventoryForSale } = await import('./inventory-service.js');
    const invResult = await consumeInventoryForSale(savedRecord);
    cogs = Number(invResult?.cogs) || 0;
    lowStockAlerts = Array.isArray(invResult?.lowStockAlerts) ? invResult.lowStockAlerts : [];
    if (cogs > 0) {
      savedRecord.cogs = cogs;
      await putRecord('sales', savedRecord);
    }
  } catch (err) {
    console.error('Error descontando inventario en venta:', err);
  }

  return { ...savedRecord, cogs, lowStockAlerts };
}

export async function getTodayDailyStats() {
  const summary = await getOrdersSummaryByPeriod({ period: 'hoy' });
  return {
    orders: summary.orders,
    totalOrders: summary.totalOrders,
    totalTables: summary.totalTables,
    totalItems: summary.totalItems,
  };
}

export function aggregateProductsFromOrders(orders = []) {
  const map = new Map();
  for (const order of orders) {
    for (const it of order.items || []) {
      const name = String(it.name || 'Producto').trim();
      const qty = Number(it.qty) || 1;
      const lineTotal = (Number(it.price) || 0) * qty;
      const prev = map.get(name) || { name, qty: 0, total: 0 };
      prev.qty += qty;
      prev.total += lineTotal;
      map.set(name, prev);
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.qty - a.qty) || (b.total - a.total));
}

export async function getJornadaCuts() {
  const shifts = await getAll('cash_shifts');
  return shifts
    .filter((c) => c.tipo === 'corte_jornada')
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

export function formatComandaNumber(num) {
  return `#${String(Number(num) || 0).padStart(3, '0')}`;
}

export async function getNextComandaNumber() {
  const settings = await getSettings();
  const next = (Number(settings.kitchenTicketSeq) || 0) + 1;
  await putRecord('settings', {
    key: 'app_config',
    value: { ...settings, kitchenTicketSeq: next },
  });
  return next;
}

export async function createJornadaCut({ label = '', orders = [], sinceIso = null }) {
  const now = new Date();
  const settings = await getSettings();
  const comandasCount = Number(settings.kitchenTicketSeq) || 0;
  const totalOrders = orders.length;
  const totalTables = orders.filter(
    (s) => s.isTable !== false && s.tableId !== 'takeaway' && !String(s.tableLabel || '').startsWith('Para Llevar'),
  ).length;
  const totalItems = orders.reduce(
    (acc, s) => acc + (Number(s.itemCount) || (s.items || []).reduce((n, i) => n + (Number(i.qty) || 1), 0)),
    0,
  );
  const totalAmount = orders.reduce((acc, s) => acc + (Number(s.total) || 0), 0);
  const productsBreakdown = aggregateProductsFromOrders(orders);

  const cut = {
    tipo: 'corte_jornada',
    label: String(label || '').trim() || 'Corte de jornada',
    fecha: now.toISOString(),
    dateKey: toLocalDateKey(now),
    sinceIso,
    comandasCount,
    totalOrders,
    totalTables,
    totalItems,
    totalAmount,
    productsBreakdown,
  };
  const id = await addRecord('cash_shifts', cut);
  await putRecord('settings', {
    key: 'app_config',
    value: { ...settings, kitchenTicketSeq: 0 },
  });
  return { ...cut, id };
}

export async function getOrdersSummaryByPeriod({ period = 'jornada', specificDate = '' } = {}) {
  const [allSales, cuts, settings] = await Promise.all([
    getAll('sales'),
    getJornadaCuts(),
    getSettings(),
  ]);
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const lastCut = cuts[0] || null;
  const weekStartMs = now.getTime() - 7 * 86400000;
  const monthPrefix = todayKey.slice(0, 7);

  const orders = allSales
    .filter((s) => {
      if (s.activo === false) return false;
      const key = s.dateKey || toLocalDateKey(new Date(s.fecha));
      if (period === 'jornada') {
        if (lastCut && lastCut.dateKey === todayKey) {
          return new Date(s.fecha) > new Date(lastCut.fecha);
        }
        return key === todayKey;
      }
      if (period === 'hoy') return key === todayKey;
      if (period === 'semana') return new Date(s.fecha).getTime() >= weekStartMs;
      if (period === 'mes') return key.startsWith(monthPrefix);
      if (period === 'fecha') return specificDate ? key === specificDate : key === todayKey;
      return true;
    })
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

  const totalTables = orders.filter(
    (s) => s.isTable !== false && s.tableId !== 'takeaway' && !String(s.tableLabel || '').startsWith('Para Llevar'),
  ).length;
  const totalItems = orders.reduce(
    (acc, s) => acc + (Number(s.itemCount) || (s.items || []).reduce((n, i) => n + (Number(i.qty) || 1), 0)),
    0,
  );
  const totalAmount = orders.reduce((acc, s) => acc + (Number(s.total) || 0), 0);

  return {
    orders,
    totalOrders: orders.length,
    totalTables,
    totalItems,
    totalAmount,
    productsBreakdown: aggregateProductsFromOrders(orders),
    cuts,
    lastCut,
    currentComandasCount: Number(settings.kitchenTicketSeq) || 0,
  };
}
