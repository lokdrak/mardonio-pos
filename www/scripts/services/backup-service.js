/**
 * Servicio de respaldo completo (JSON) y exportación de ventas a CSV (Excel UTF-8).
 */
import { clearStore, getAll, putRecord, toLocalDateKey } from './db-service.js';

const BACKUP_STORES = ['settings', 'menu_items', 'tables', 'sales', 'cash_shifts'];

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  return `"${str.replaceAll('"', '""')}"`;
}

export async function exportFullBackupJson() {
  const [settings, menu_items, tables, sales, cash_shifts] = await Promise.all(
    BACKUP_STORES.map((store) => getAll(store)),
  );
  const payload = {
    app: 'mardonio-pos',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { settings, menu_items, tables, sales, cash_shifts },
  };
  const dateKey = toLocalDateKey(new Date()) || 'backup';
  const filename = `mardonio-pos-backup-${dateKey}.json`;
  triggerDownload(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  return { filename, salesCount: sales.length, menuCount: menu_items.length, cutsCount: cash_shifts.length };
}

export async function parseAndRestoreBackupJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text || ''));
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  if (!parsed || parsed.app !== 'mardonio-pos' || typeof parsed.data !== 'object' || !parsed.data) {
    throw new Error('El archivo no corresponde a un respaldo de Mardonio POS.');
  }
  for (const store of BACKUP_STORES) {
    if (!Array.isArray(parsed.data[store])) {
      throw new Error(`Falta la sección "${store}" en el archivo de respaldo.`);
    }
  }
  for (const store of BACKUP_STORES) {
    await clearStore(store);
    for (const record of parsed.data[store]) {
      await putRecord(store, record);
    }
  }
  return {
    salesCount: parsed.data.sales.length,
    menuCount: parsed.data.menu_items.length,
    cutsCount: parsed.data.cash_shifts.length,
  };
}

export function exportOrdersCsv({ orders = [], periodLabel = 'resumen' } = {}) {
  const headers = ['Fecha', 'Mesa_Cliente', 'Tipo', 'Cantidad_Items', 'Detalle_Items', 'Total_PEN'];
  const rows = [headers.join(',')];

  for (const order of orders) {
    const dt = order.fecha ? new Date(order.fecha) : null;
    const fechaStr = dt && !Number.isNaN(dt.getTime())
      ? dt.toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';
    const tipo = order.isTable === false || order.tableId === 'takeaway' || String(order.tableLabel || '').startsWith('Para Llevar')
      ? 'Para Llevar'
      : 'Salon';
    const qty = Number(order.itemCount) || (order.items || []).reduce((n, i) => n + (Number(i.qty) || 1), 0);
    const detail = (order.items || []).map((it) => `${Number(it.qty) || 1}x ${it.name}`).join(' | ');
    const total = (Number(order.total) || 0).toFixed(2);

    rows.push([
      escapeCsvCell(fechaStr),
      escapeCsvCell(order.tableLabel || 'Mesa'),
      escapeCsvCell(tipo),
      escapeCsvCell(qty),
      escapeCsvCell(detail),
      escapeCsvCell(total),
    ].join(','));
  }

  const safePeriod = String(periodLabel || 'resumen').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  const dateKey = toLocalDateKey(new Date()) || 'hoy';
  const filename = `mardonio-ventas-${safePeriod}-${dateKey}.csv`;
  triggerDownload(filename, `\uFEFF${rows.join('\n')}`, 'text/csv;charset=utf-8');
  return { filename, count: orders.length };
}
