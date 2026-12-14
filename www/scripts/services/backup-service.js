/**
 * Servicio de respaldo completo (JSON) y exportación de ventas a CSV (Excel UTF-8).
 */
import { clearStore, getAll, putRecord, toLocalDateKey } from './db-service.js';

const CORE_STORES = ['settings', 'menu_items', 'tables', 'sales', 'cash_shifts'];
const ERP_STORES = ['ingredients', 'recipes', 'inventory_movements', 'expenses', 'cash_sessions'];
const BACKUP_STORES = [...CORE_STORES, ...ERP_STORES];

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
  const results = await Promise.all(BACKUP_STORES.map((store) => getAll(store)));
  const data = {};
  BACKUP_STORES.forEach((store, i) => {
    data[store] = results[i];
  });
  const payload = {
    app: 'mardonio-pos',
    version: 2,
    exportedAt: new Date().toISOString(),
    data,
  };
  const dateKey = toLocalDateKey(new Date()) || 'backup';
  const filename = `mardonio-pos-backup-${dateKey}.json`;
  triggerDownload(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  return {
    filename,
    salesCount: data.sales.length,
    menuCount: data.menu_items.length,
    cutsCount: data.cash_shifts.length,
  };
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
  for (const store of CORE_STORES) {
    if (!Array.isArray(parsed.data[store])) {
      throw new Error(`Falta la sección "${store}" en el archivo de respaldo.`);
    }
  }
  for (const store of BACKUP_STORES) {
    const records = parsed.data[store];
    if (!Array.isArray(records)) continue;
    await clearStore(store);
    for (const record of records) {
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

export function exportFinanceCsv({ summary, expenses = [], periodLabel = 'resumen' } = {}) {
  const rows = [
    ['Seccion', 'Concepto', 'Categoria_o_Metodo', 'Fecha', 'Monto_PEN'].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Ventas Totales'), escapeCsvCell('Ingresos'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.totalSales || 0).toFixed(2))].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Tarjeta (Culqi)'), escapeCsvCell('Metodo Pago'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.byMethod?.Tarjeta || 0).toFixed(2))].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Efectivo'), escapeCsvCell('Metodo Pago'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.byMethod?.Efectivo || 0).toFixed(2))].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Yape'), escapeCsvCell('Metodo Pago'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.byMethod?.Yape || 0).toFixed(2))].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Plin'), escapeCsvCell('Metodo Pago'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.byMethod?.Plin || 0).toFixed(2))].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Costo Insumos (COGS)'), escapeCsvCell('Recetas'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.totalCogs || 0).toFixed(2))].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Gastos Operativos'), escapeCsvCell('Egresos'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.operatingExpenses || 0).toFixed(2))].join(','),
    [escapeCsvCell('Resumen'), escapeCsvCell('Utilidad Neta'), escapeCsvCell('Resultado'), escapeCsvCell(periodLabel), escapeCsvCell((summary?.netProfit || 0).toFixed(2))].join(','),
  ];

  for (const exp of expenses) {
    const dt = exp.fecha ? new Date(exp.fecha) : null;
    const fechaStr = dt && !Number.isNaN(dt.getTime())
      ? dt.toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';
    rows.push([
      escapeCsvCell('Gasto'),
      escapeCsvCell(exp.description || ''),
      escapeCsvCell(`${exp.category || ''} (${exp.paymentMethod || ''})`),
      escapeCsvCell(fechaStr),
      escapeCsvCell((Number(exp.amount) || 0).toFixed(2)),
    ].join(','));
  }

  const safePeriod = String(periodLabel || 'finanzas').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  const dateKey = toLocalDateKey(new Date()) || 'hoy';
  const filename = `mardonio-finanzas-${safePeriod}-${dateKey}.csv`;
  triggerDownload(filename, `\uFEFF${rows.join('\n')}`, 'text/csv;charset=utf-8');
  return { filename, count: expenses.length };
}
