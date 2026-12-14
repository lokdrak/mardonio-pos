/**
 * Servicio de Finanzas: ingresos por método de pago, gastos, utilidad neta y caja chica/arqueo.
 */
import {
  addRecord,
  deleteRecord,
  getAll,
  getByKey,
  getSettings,
  putRecord,
  toLocalDateKey,
} from './db-service.js';
import { calculateRecipeCost } from './inventory-service.js';

export const EXPENSE_CATEGORIES = [
  { id: 'insumos', label: 'Compra de Insumos' },
  { id: 'proveedores', label: 'Proveedores' },
  { id: 'personal', label: 'Personal / Planilla' },
  { id: 'alquiler', label: 'Alquiler' },
  { id: 'servicios', label: 'Servicios (Luz/Agua/Gas/Net)' },
  { id: 'otros', label: 'Otros Gastos' },
];

export const PAYMENT_METHODS = ['Efectivo', 'Tarjeta', 'Yape', 'Plin', 'Transferencia'];

function roundMoney(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function getExpenseCategoryLabel(catId) {
  const found = EXPENSE_CATEGORIES.find((c) => c.id === catId);
  return found ? found.label : 'Otros Gastos';
}

export function filterByPeriod(records = [], {
  period = 'hoy',
  specificDate = '',
  fromDate = '',
  toDate = '',
} = {}) {
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);
  const weekStartMs = now.getTime() - 7 * 86400000;
  const monthPrefix = todayKey.slice(0, 7);
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthPrefix = toLocalDateKey(prevMonthDate).slice(0, 7);

  return records
    .filter((r) => {
      const key = r.dateKey || toLocalDateKey(new Date(r.fecha));
      if (period === 'hoy') return key === todayKey;
      if (period === 'ayer') return key === yesterdayKey;
      if (period === 'semana') return new Date(r.fecha).getTime() >= weekStartMs;
      if (period === 'mes') return key.startsWith(monthPrefix);
      if (period === 'mes_pasado') return key.startsWith(prevMonthPrefix);
      if (period === 'fecha') return specificDate ? key === specificDate : key === todayKey;
      if (period === 'rango') {
        const min = fromDate || '0000-00-00';
        const max = toDate || '9999-12-31';
        return key >= min && key <= max;
      }
      return true;
    })
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

export function extractSalePaymentSplit(sale) {
  const total = Number(sale?.total) || 0;
  const method = String(sale?.metodo_pago || '').trim();
  const detail = sale?.pago_detalle || {};

  if (method === 'Efectivo') {
    return { efectivo: total, tarjeta: 0, yape: 0, plin: 0, otros: 0 };
  }
  if (method === 'Tarjeta' || method === 'Culqi') {
    return { efectivo: 0, tarjeta: total, yape: 0, plin: 0, otros: 0 };
  }
  if (method === 'Yape') {
    return { efectivo: 0, tarjeta: 0, yape: total, plin: 0, otros: 0 };
  }
  if (method === 'Plin') {
    return { efectivo: 0, tarjeta: 0, yape: 0, plin: total, otros: 0 };
  }
  if (method === 'Mixto') {
    const efectivo = Math.max(0, Number(detail.efectivo) || 0);
    const digital = Math.max(0, Number(detail.digital) || 0);
    const wallet = String(detail.billetera || 'Yape');
    return {
      efectivo,
      tarjeta: wallet === 'Tarjeta' || wallet === 'Culqi' ? digital : 0,
      yape: wallet === 'Yape' ? digital : 0,
      plin: wallet === 'Plin' ? digital : 0,
      otros: !['Tarjeta', 'Culqi', 'Yape', 'Plin'].includes(wallet) ? digital : 0,
    };
  }
  return { efectivo: 0, tarjeta: 0, yape: 0, plin: 0, otros: total };
}

export async function getExpenses({ period = 'hoy', specificDate = '', category = 'todos' } = {}) {
  const all = await getAll('expenses');
  const byPeriod = filterByPeriod(all, { period, specificDate });
  if (!category || category === 'todos') return byPeriod;
  return byPeriod.filter((e) => e.category === category);
}

export async function saveExpense(data) {
  const now = new Date();
  const fecha = data.fecha || now.toISOString();
  const paymentMethod = PAYMENT_METHODS.includes(data.paymentMethod) ? data.paymentMethod : 'Efectivo';
  const record = {
    fecha,
    dateKey: data.dateKey || toLocalDateKey(new Date(fecha)),
    category: String(data.category || 'otros'),
    description: String(data.description || '').trim() || 'Gasto operativo',
    amount: Math.max(0, roundMoney(data.amount)),
    paymentMethod,
    affectsCash: paymentMethod === 'Efectivo' ? data.affectsCash !== false : false,
    ingredientId: data.ingredientId || null,
    qtyBought: data.qtyBought || null,
    note: String(data.note || '').trim(),
  };

  if (data.id) {
    record.id = data.id;
    await putRecord('expenses', record);
    return record;
  }
  const id = await addRecord('expenses', record);
  return { ...record, id };
}

export async function deleteExpense(id) {
  await deleteRecord('expenses', id);
}

function buildTimeSeries(sales = [], expenses = [], { period, fromDate, toDate }) {
  const isSingleDay = period === 'hoy'
    || period === 'ayer'
    || period === 'fecha'
    || (period === 'rango' && fromDate && toDate && fromDate === toDate);

  if (isSingleDay) {
    const hourMap = new Map();
    for (const s of sales) {
      const d = new Date(s.fecha);
      if (Number.isNaN(d.getTime())) continue;
      const h = d.getHours();
      const prev = hourMap.get(h) || { label: `${String(h).padStart(2, '0')}h`, hour: h, sales: 0, expenses: 0, count: 0 };
      prev.sales += Number(s.total) || 0;
      prev.count += 1;
      hourMap.set(h, prev);
    }
    const series = Array.from(hourMap.values())
      .sort((a, b) => a.hour - b.hour)
      .map((x) => ({ ...x, sales: roundMoney(x.sales) }));
    return { isSingleDay: true, timeSeries: series };
  }

  const dayMap = new Map();
  for (const s of sales) {
    const key = s.dateKey || toLocalDateKey(new Date(s.fecha));
    if (!key) continue;
    const prev = dayMap.get(key) || { dateKey: key, label: `${key.slice(8, 10)}/${key.slice(5, 7)}`, sales: 0, expenses: 0, count: 0 };
    prev.sales += Number(s.total) || 0;
    prev.count += 1;
    dayMap.set(key, prev);
  }
  for (const e of expenses) {
    const key = e.dateKey || toLocalDateKey(new Date(e.fecha));
    if (!key) continue;
    const prev = dayMap.get(key) || { dateKey: key, label: `${key.slice(8, 10)}/${key.slice(5, 7)}`, sales: 0, expenses: 0, count: 0 };
    prev.expenses += Number(e.amount) || 0;
    dayMap.set(key, prev);
  }

  const series = Array.from(dayMap.values())
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-31)
    .map((x) => ({ ...x, sales: roundMoney(x.sales), expenses: roundMoney(x.expenses) }));

  return { isSingleDay: false, timeSeries: series };
}

export async function getFinanceSummary({
  period = 'hoy',
  specificDate = '',
  fromDate = '',
  toDate = '',
} = {}) {
  const [allSales, allExpenses, recipes, ingredients, menuItems, settings] = await Promise.all([
    getAll('sales'),
    getAll('expenses'),
    getAll('recipes'),
    getAll('ingredients'),
    getAll('menu_items'),
    getSettings(),
  ]);

  const filterOpts = { period, specificDate, fromDate, toDate };
  const activeSales = filterByPeriod(
    allSales.filter((s) => s.activo !== false),
    filterOpts,
  );
  const periodExpenses = filterByPeriod(allExpenses, filterOpts);

  const byMethod = { Efectivo: 0, Tarjeta: 0, Yape: 0, Plin: 0, SinEspecificar: 0 };
  let totalSales = 0;
  let totalCogs = 0;

  for (const sale of activeSales) {
    totalSales += Number(sale.total) || 0;
    totalCogs += Number(sale.cogs) || 0;
    const split = extractSalePaymentSplit(sale);
    byMethod.Efectivo += split.efectivo;
    byMethod.Tarjeta += split.tarjeta;
    byMethod.Yape += split.yape;
    byMethod.Plin += split.plin;
    byMethod.SinEspecificar += split.otros;
  }

  let totalExpenses = 0;
  let insumosPurchases = 0;
  let operatingExpenses = 0;
  const expensesByCategoryMap = new Map();

  for (const exp of periodExpenses) {
    const amt = Number(exp.amount) || 0;
    totalExpenses += amt;
    if (exp.category === 'insumos') {
      insumosPurchases += amt;
    } else {
      operatingExpenses += amt;
    }
    const prev = expensesByCategoryMap.get(exp.category) || 0;
    expensesByCategoryMap.set(exp.category, prev + amt);
  }

  const expensesByCategory = Array.from(expensesByCategoryMap.entries())
    .map(([category, amount]) => ({
      category,
      label: getExpenseCategoryLabel(category),
      amount: roundMoney(amount),
    }))
    .sort((a, b) => b.amount - a.amount);

  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const recMap = new Map(recipes.map((r) => [r.productId, r]));
  const prodStats = new Map();

  for (const sale of activeSales) {
    for (const it of sale.items || []) {
      const prodId = it.productId || it.id || it.name;
      const name = String(it.name || 'Producto').trim();
      const qty = Number(it.qty) || 1;
      const revenue = (Number(it.price) || 0) * qty;
      const recipe = recMap.get(prodId);
      const { cost: unitCost } = calculateRecipeCost(recipe, ingMap);
      const costTotal = unitCost * qty;

      const prev = prodStats.get(name) || {
        name,
        qty: 0,
        revenue: 0,
        costTotal: 0,
        hasRecipe: Boolean(recipe),
      };
      prev.qty += qty;
      prev.revenue += revenue;
      prev.costTotal += costTotal;
      if (recipe) prev.hasRecipe = true;
      prodStats.set(name, prev);
    }
  }

  const productsProfitability = Array.from(prodStats.values())
    .map((p) => {
      const profit = roundMoney(p.revenue - p.costTotal);
      const marginPct = p.revenue > 0 ? Math.round(((p.revenue - p.costTotal) / p.revenue) * 1000) / 10 : 0;
      return {
        ...p,
        revenue: roundMoney(p.revenue),
        costTotal: roundMoney(p.costTotal),
        profit,
        marginPct,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const configuredIds = new Set(recipes.map((r) => r.productId));
  const unconfiguredRecipesCount = menuItems.filter((m) => !configuredIds.has(m.id)).length;

  totalSales = roundMoney(totalSales);
  totalCogs = roundMoney(totalCogs);
  totalExpenses = roundMoney(totalExpenses);
  insumosPurchases = roundMoney(insumosPurchases);
  operatingExpenses = roundMoney(operatingExpenses);

  const grossProfit = roundMoney(totalSales - totalCogs);
  const netProfit = roundMoney(totalSales - totalCogs - operatingExpenses);
  const cashFlowNet = roundMoney(totalSales - totalExpenses);
  const netMarginPct = totalSales > 0 ? Math.round((netProfit / totalSales) * 1000) / 10 : 0;
  const avgTicket = activeSales.length > 0 ? roundMoney(totalSales / activeSales.length) : 0;

  const culqiFeePct = Math.max(0, Number(settings?.culqiFeePct) || 0);
  const tarjetaBruto = roundMoney(byMethod.Tarjeta);
  const culqiFeeAmount = roundMoney(tarjetaBruto * (culqiFeePct / 100));
  const culqiNetAmount = roundMoney(tarjetaBruto - culqiFeeAmount);
  const { isSingleDay, timeSeries } = buildTimeSeries(activeSales, periodExpenses, filterOpts);

  return {
    salesCount: activeSales.length,
    totalSales,
    avgTicket,
    byMethod: {
      Efectivo: roundMoney(byMethod.Efectivo),
      Tarjeta: tarjetaBruto,
      Yape: roundMoney(byMethod.Yape),
      Plin: roundMoney(byMethod.Plin),
      SinEspecificar: roundMoney(byMethod.SinEspecificar),
    },
    culqiFeePct,
    culqiFeeAmount,
    culqiNetAmount,
    isSingleDay,
    timeSeries,
    sales: activeSales,
    totalCogs,
    grossProfit,
    totalExpenses,
    insumosPurchases,
    operatingExpenses,
    expensesByCategory,
    netProfit,
    netMarginPct,
    cashFlowNet,
    productsProfitability,
    unconfiguredRecipesCount,
    expenses: periodExpenses,
  };
}

export async function getCashSessions() {
  const list = await getAll('cash_sessions');
  return list.sort((a, b) => new Date(b.openedAt) - new Date(a.openedAt));
}

export async function getActiveCashSession() {
  const sessions = await getCashSessions();
  return sessions.find((s) => s.status === 'abierta') || null;
}

export async function openCashSession({ openingAmount = 0, note = '' }) {
  const existing = await getActiveCashSession();
  if (existing) {
    throw new Error('Ya existe una caja abierta. Ciérrala antes de abrir una nueva.');
  }
  const now = new Date();
  const record = {
    openedAt: now.toISOString(),
    closedAt: null,
    dateKey: toLocalDateKey(now),
    status: 'abierta',
    openingAmount: Math.max(0, roundMoney(openingAmount)),
    movements: [],
    expectedCash: Math.max(0, roundMoney(openingAmount)),
    countedCash: null,
    difference: null,
    note: String(note || '').trim(),
  };
  const id = await addRecord('cash_sessions', record);
  return { ...record, id };
}

export async function addCashMovement({ sessionId, type = 'entrada', amount, reason = '' }) {
  const session = await getByKey('cash_sessions', sessionId);
  if (!session || session.status !== 'abierta') {
    throw new Error('La sesión de caja no está abierta.');
  }
  const amt = Math.max(0, roundMoney(amount));
  if (amt <= 0) throw new Error('El monto debe ser mayor a cero.');

  const movement = {
    id: `mov-${Date.now().toString(36)}`,
    fecha: new Date().toISOString(),
    type: type === 'salida' ? 'salida' : 'entrada',
    amount: amt,
    reason: String(reason || '').trim() || (type === 'salida' ? 'Salida de caja' : 'Ingreso a caja'),
  };

  const updated = {
    ...session,
    movements: [...(session.movements || []), movement],
  };
  await putRecord('cash_sessions', updated);
  return updated;
}

export function computeCashSessionStatus(session, allSales = [], allExpenses = []) {
  if (!session) return null;
  const startMs = new Date(session.openedAt).getTime();
  const endMs = session.closedAt ? new Date(session.closedAt).getTime() : Date.now();

  let cashSales = 0;
  for (const s of allSales) {
    if (s.activo === false) continue;
    const ms = new Date(s.fecha).getTime();
    if (ms >= startMs && ms <= endMs) {
      cashSales += extractSalePaymentSplit(s).efectivo;
    }
  }

  let cashExpenses = 0;
  for (const e of allExpenses) {
    if (e.paymentMethod !== 'Efectivo' || e.affectsCash === false) continue;
    const ms = new Date(e.fecha).getTime();
    if (ms >= startMs && ms <= endMs) {
      cashExpenses += Number(e.amount) || 0;
    }
  }

  let manualIn = 0;
  let manualOut = 0;
  for (const m of session.movements || []) {
    if (m.type === 'entrada') manualIn += Number(m.amount) || 0;
    else if (m.type === 'salida') manualOut += Number(m.amount) || 0;
  }

  const openingAmount = Number(session.openingAmount) || 0;
  const expectedCash = roundMoney(openingAmount + cashSales + manualIn - manualOut - cashExpenses);

  return {
    openingAmount: roundMoney(openingAmount),
    cashSales: roundMoney(cashSales),
    cashExpenses: roundMoney(cashExpenses),
    manualIn: roundMoney(manualIn),
    manualOut: roundMoney(manualOut),
    expectedCash,
  };
}

export async function closeCashSession({ sessionId, countedCash, note = '' }) {
  const session = await getByKey('cash_sessions', sessionId);
  if (!session || session.status !== 'abierta') {
    throw new Error('La caja ya fue cerrada o no existe.');
  }
  const [allSales, allExpenses] = await Promise.all([getAll('sales'), getAll('expenses')]);
  const closedAt = new Date().toISOString();
  const status = computeCashSessionStatus({ ...session, closedAt }, allSales, allExpenses);
  const counted = Math.max(0, roundMoney(countedCash));
  const difference = roundMoney(counted - status.expectedCash);

  const closedSession = {
    ...session,
    status: 'cerrada',
    closedAt,
    expectedCash: status.expectedCash,
    countedCash: counted,
    difference,
    closeNote: String(note || '').trim(),
  };
  await putRecord('cash_sessions', closedSession);
  return closedSession;
}
