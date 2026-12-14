/**
 * Vista principal de Finanzas: Gráficos SVG, Culqi/Tarjeta, Rango de fechas, Ventas, Gastos y Caja Chica.
 */
import { exportFinanceCsv } from '../services/backup-service.js';
import { getAll, getSettings, saveSettings, toLocalDateKey } from '../services/db-service.js';
import {
  addCashMovement,
  closeCashSession,
  computeCashSessionStatus,
  deleteExpense,
  EXPENSE_CATEGORIES,
  getActiveCashSession,
  getCashSessions,
  getExpenseCategoryLabel,
  getFinanceSummary,
  openCashSession,
  saveExpense,
} from '../services/finance-service.js';
import { escapeHtml, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';
import { renderPaymentDonutSvg, renderTrendChartSvg } from './finance-charts.js';
import {
  openCashCloseModal,
  openCashMovementModal,
  openCashOpenModal,
  openExpenseModal,
} from './finance-modals.js';

let activeSubtab = 'resumen';
let activePeriod = 'hoy';
let selectedDate = toLocalDateKey();
let rangeFrom = toLocalDateKey();
let rangeTo = toLocalDateKey();
let expenseCategoryFilter = 'todos';

const PERIOD_TABS = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ayer', label: 'Ayer' },
  { id: 'semana', label: '7 días' },
  { id: 'mes', label: 'Este mes' },
  { id: 'mes_pasado', label: 'Mes pasado' },
  { id: 'todo', label: 'Todo' },
];

function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function getPeriodLabel() {
  if (activePeriod === 'fecha') return selectedDate;
  if (activePeriod === 'rango') return `${rangeFrom}_a_${rangeTo}`;
  return activePeriod;
}

function renderResumenTab(summary) {
  const {
    totalSales, salesCount, avgTicket, byMethod, culqiFeePct, culqiFeeAmount, culqiNetAmount,
    isSingleDay, timeSeries, totalCogs, grossProfit, operatingExpenses, insumosPurchases,
    netProfit, netMarginPct, cashFlowNet, expensesByCategory, productsProfitability, unconfiguredRecipesCount,
  } = summary;

  return `
    ${unconfiguredRecipesCount > 0 ? `
      <div class="erp-info-banner">
        ℹ Hay <strong>${unconfiguredRecipesCount}</strong> producto(s) sin receta configurada en Inventario. Configúralas para calcular el Costo de Insumos (COGS) con precisión.
      </div>
    ` : ''}

    <div class="kpi-row">
      <div class="kpi-card">
        <div class="kpi-label">Ventas (${salesCount} pedidos)</div>
        <div class="kpi-val tabular-nums">${formatMoney(totalSales)}</div>
        <div style="font-size:0.75rem; color:var(--muted);">Ticket prom: ${formatMoney(avgTicket)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">💳 Tarjeta Culqi</div>
        <div class="kpi-val tabular-nums">${formatMoney(byMethod.Tarjeta)}</div>
        <div style="font-size:0.75rem; color:var(--muted);">
          ${culqiFeePct > 0 ? `Neto (${culqiFeePct}% com.): ${formatMoney(culqiNetAmount)}` : 'Comisión Culqi: 0%'}
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Costo Insumos + Gastos</div>
        <div class="kpi-val tabular-nums">${formatMoney(totalCogs + operatingExpenses)}</div>
        <div style="font-size:0.75rem; color:var(--muted);">Recetas: ${formatMoney(totalCogs)} · Op: ${formatMoney(operatingExpenses)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Utilidad Neta (${netMarginPct}%)</div>
        <div class="kpi-val tabular-nums" style="color:${netProfit >= 0 ? 'var(--table-served-accent)' : 'var(--table-alert)'};">${formatMoney(netProfit)}</div>
        <div style="font-size:0.75rem; color:var(--muted);">Flujo caja: ${formatMoney(cashFlowNet)} · Bruta: ${formatMoney(grossProfit)}</div>
      </div>
    </div>

    <div class="panel-grid">
      <div class="card-box">
        <h3>${isSingleDay ? 'Ventas por Hora' : 'Tendencia Ventas vs. Gastos'}</h3>
        ${renderTrendChartSvg(timeSeries, { isSingleDay })}
      </div>

      <div class="card-box">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
          <h3 style="margin:0;">Cobros por Canal</h3>
          <label style="display:flex; align-items:center; gap:6px; font-size:0.78rem; color:var(--muted);">
            <span>Comisión Culqi %:</span>
            <input id="fin-culqi-fee" type="number" step="0.01" min="0" max="20" class="form-input"
              style="width:70px; padding:4px 6px; font-size:0.8rem;" value="${culqiFeePct}">
          </label>
        </div>
        ${renderPaymentDonutSvg(byMethod, totalSales)}
        ${culqiFeePct > 0 && byMethod.Tarjeta > 0 ? `
          <div style="margin-top:8px; font-size:0.78rem; color:var(--muted);">
            Culqi Bruto: <strong>${formatMoney(byMethod.Tarjeta)}</strong> − Comisión (${culqiFeePct}%): <strong>${formatMoney(culqiFeeAmount)}</strong> = Neto: <strong>${formatMoney(culqiNetAmount)}</strong>
          </div>
        ` : ''}
      </div>
    </div>

    <div class="panel-grid">
      <div class="card-box">
        <h3>Gastos por Categoría (Compras insumos: ${formatMoney(insumosPurchases)})</h3>
        ${expensesByCategory.length === 0 ? '<p style="color:var(--muted);">Sin gastos registrados en este periodo.</p>' : `
          <div class="sales-list">
            ${expensesByCategory.map((c) => `
              <div class="sale-row">
                <span>${escapeHtml(c.label)}</span>
                <strong class="tabular-nums">${formatMoney(c.amount)}</strong>
              </div>
            `).join('')}
          </div>
        `}
      </div>

      <div class="card-box">
        <h3>Rentabilidad por Producto (Top vendidos)</h3>
        ${productsProfitability.length === 0 ? '<p style="color:var(--muted);">No hay ventas registradas en este periodo.</p>' : `
          <div class="sales-list">
            ${productsProfitability.slice(0, 15).map((p) => `
              <div class="sale-row">
                <div>
                  <strong>${p.qty}x ${escapeHtml(p.name)}</strong>
                  <div style="font-size:0.76rem; color:var(--muted);">
                    Venta: ${formatMoney(p.revenue)} · Costo: ${p.hasRecipe ? formatMoney(p.costTotal) : 'Sin receta'}
                  </div>
                </div>
                <div style="text-align:right;">
                  <strong class="tabular-nums" style="color:${p.profit >= 0 ? 'var(--table-served-accent)' : 'var(--table-alert)'};">${formatMoney(p.profit)}</strong>
                  <div style="font-size:0.75rem; color:var(--muted);">${p.marginPct}%</div>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>
  `;
}

function renderVentasTab(sales = []) {
  return `
    <div class="card-box">
      <h3>Detalle de Ventas del Periodo (${sales.length})</h3>
      ${sales.length === 0 ? '<p style="color:var(--muted);">No hay ventas en la fecha o rango seleccionado.</p>' : `
        <div class="erp-list">
          ${sales.slice(0, 120).map((s) => {
            const itemsSummary = (s.items || []).map((it) => `${Number(it.qty) || 1}x ${it.name}`).join(', ');
            const method = s.metodo_pago || 'Sin especificar';
            return `
              <div class="erp-row-card">
                <div class="erp-row-main">
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong>${escapeHtml(s.tableLabel || 'Pedido')}</strong>
                    <span class="erp-tag">${escapeHtml(method)}</span>
                  </div>
                  <div class="erp-row-sub">
                    ${escapeHtml(formatDateTime(s.fecha))} · ${escapeHtml(itemsSummary)}
                  </div>
                </div>
                <div style="text-align:right;">
                  <strong class="tabular-nums">${formatMoney(s.total || 0)}</strong>
                  ${Number(s.cogs) > 0 ? `<div style="font-size:0.74rem; color:var(--muted);">Costo: ${formatMoney(s.cogs)}</div>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;
}

function renderGastosTab(expenses) {
  const filtered = expenseCategoryFilter === 'todos'
    ? expenses
    : expenses.filter((e) => e.category === expenseCategoryFilter);
  const totalFiltered = filtered.reduce((s, e) => s + (Number(e.amount) || 0), 0);

  return `
    <div class="card-box">
      <div class="erp-filter-bar" style="justify-content:space-between;">
        <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
          <select id="fin-exp-cat" class="form-select" style="width:auto;">
            <option value="todos">Todas las categorías</option>
            ${EXPENSE_CATEGORIES.map((c) => `
              <option value="${c.id}" ${expenseCategoryFilter === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>
            `).join('')}
          </select>
          <span style="font-size:0.86rem; color:var(--muted);">
            Total mostrado: <strong class="tabular-nums">${formatMoney(totalFiltered)}</strong>
          </span>
        </div>
      </div>

      ${filtered.length === 0 ? '<p style="color:var(--muted); margin:12px 0;">No hay gastos registrados en este periodo.</p>' : `
        <div class="erp-list">
          ${filtered.map((exp) => `
            <div class="erp-row-card">
              <div class="erp-row-main">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <strong>${escapeHtml(exp.description)}</strong>
                  <span class="erp-tag">${escapeHtml(getExpenseCategoryLabel(exp.category))}</span>
                  <span class="erp-tag">${escapeHtml(exp.paymentMethod)}</span>
                </div>
                <div class="erp-row-sub">
                  ${escapeHtml(formatDateTime(exp.fecha))}
                  ${exp.note ? ` · ${escapeHtml(exp.note)}` : ''}
                  ${exp.paymentMethod === 'Efectivo' && exp.affectsCash !== false ? ' · Descuenta de Caja Chica' : ''}
                </div>
              </div>
              <div class="erp-row-actions">
                <strong class="tabular-nums">${formatMoney(exp.amount)}</strong>
                <button type="button" class="prod-custom-btn" data-edit-exp="${exp.id}" title="Editar">✎</button>
                <button type="button" class="prod-custom-btn" data-del-exp="${exp.id}" title="Eliminar">🗑</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;
}

function renderCajaTab({ activeSession, activeStatus, sessions }) {
  const closedSessions = sessions.filter((s) => s.status === 'cerrada').slice(0, 15);

  return `
    <div class="panel-grid">
      <div class="card-box">
        <h3>Caja Chica Actual</h3>
        ${!activeSession ? `
          <p style="color:var(--muted);">No hay una caja abierta en este momento. Abre caja para controlar el efectivo y hacer arqueo al cierre.</p>
          <button type="button" id="btn-cash-open" class="btn-primary">Abrir Caja Chica</button>
        ` : `
          <p style="font-size:0.82rem; color:var(--muted); margin:0 0 10px;">
            Abierta el ${escapeHtml(formatDateTime(activeSession.openedAt))}
            ${activeSession.note ? ` · ${escapeHtml(activeSession.note)}` : ''}
          </p>
          <div class="erp-arqueo-breakdown tabular-nums">
            <div><span>Apertura</span><strong>${formatMoney(activeStatus.openingAmount)}</strong></div>
            <div><span>+ Ventas en Efectivo</span><strong>${formatMoney(activeStatus.cashSales)}</strong></div>
            <div><span>+ Entradas manuales</span><strong>${formatMoney(activeStatus.manualIn)}</strong></div>
            <div><span>- Salidas manuales</span><strong>${formatMoney(activeStatus.manualOut)}</strong></div>
            <div><span>- Gastos en Efectivo</span><strong>${formatMoney(activeStatus.cashExpenses)}</strong></div>
            <div class="erp-arqueo-total"><span>Efectivo esperado en caja</span><strong>${formatMoney(activeStatus.expectedCash)}</strong></div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:12px;">
            <button type="button" id="btn-cash-mov" class="btn-secondary">+ Movimiento (Entrada/Salida)</button>
            <button type="button" id="btn-cash-close" class="btn-brass">🔒 Arqueo / Cerrar Caja</button>
          </div>

          ${(activeSession.movements || []).length > 0 ? `
            <div style="margin-top:14px;">
              <strong style="font-size:0.86rem;">Movimientos de esta sesión</strong>
              <div class="sales-list" style="margin-top:6px;">
                ${activeSession.movements.slice().reverse().map((m) => `
                  <div class="sale-row">
                    <span>${m.type === 'entrada' ? '➕' : '➖'} ${escapeHtml(m.reason)} <small style="color:var(--muted);">(${escapeHtml(formatDateTime(m.fecha))})</small></span>
                    <strong class="tabular-nums" style="color:${m.type === 'entrada' ? 'var(--table-served-accent)' : 'var(--table-alert)'};">
                      ${m.type === 'entrada' ? '+' : '-'}${formatMoney(m.amount)}
                    </strong>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        `}
      </div>

      <div class="card-box">
        <h3>Historial de Arqueos y Cierres (${closedSessions.length})</h3>
        ${closedSessions.length === 0 ? '<p style="color:var(--muted);">Aún no hay cierres de caja registrados.</p>' : `
          <div class="sales-list">
            ${closedSessions.map((c) => {
              const diff = Number(c.difference) || 0;
              const diffColor = Math.abs(diff) < 0.01 ? 'var(--table-served-accent)' : diff > 0 ? 'var(--gold-bright)' : 'var(--table-alert)';
              const diffText = Math.abs(diff) < 0.01 ? 'Cuadrado' : diff > 0 ? `Sobrante +${formatMoney(diff)}` : `Faltante -${formatMoney(Math.abs(diff))}`;
              return `
                <div class="sale-row">
                  <div>
                    <strong>${escapeHtml(formatDateTime(c.openedAt))} → ${escapeHtml(formatDateTime(c.closedAt))}</strong>
                    <div style="font-size:0.76rem; color:var(--muted);">
                      Esperado: ${formatMoney(c.expectedCash)} · Contado: ${formatMoney(c.countedCash)}
                      ${c.closeNote ? ` · ${escapeHtml(c.closeNote)}` : ''}
                    </div>
                  </div>
                  <strong class="tabular-nums" style="color:${diffColor};">${diffText}</strong>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    </div>
  `;
}

export async function renderFinanceView({ container }) {
  const [summary, activeSession, sessions, allSales, allExpenses] = await Promise.all([
    getFinanceSummary({ period: activePeriod, specificDate: selectedDate, fromDate: rangeFrom, toDate: rangeTo }),
    getActiveCashSession(),
    getCashSessions(),
    getAll('sales'),
    getAll('expenses'),
  ]);

  const activeStatus = activeSession
    ? computeCashSessionStatus(activeSession, allSales, allExpenses)
    : null;

  container.innerHTML = `
    <div class="erp-shell">
      <div class="card-box">
        <div class="erp-header-bar">
          <div class="erp-subtabs">
            <button type="button" class="category-chip ${activeSubtab === 'resumen' ? 'active' : ''}" data-fin-tab="resumen">Resumen y Gráficos</button>
            <button type="button" class="category-chip ${activeSubtab === 'ventas' ? 'active' : ''}" data-fin-tab="ventas">Ventas (${summary.salesCount})</button>
            <button type="button" class="category-chip ${activeSubtab === 'gastos' ? 'active' : ''}" data-fin-tab="gastos">Gastos (${summary.expenses.length})</button>
            <button type="button" class="category-chip ${activeSubtab === 'caja' ? 'active' : ''}" data-fin-tab="caja">Caja Chica ${activeSession ? '🟢' : ''}</button>
          </div>
          <div class="erp-action-group">
            <button type="button" id="btn-fin-csv" class="btn-secondary erp-btn-sm">⬇ CSV Finanzas</button>
            <button type="button" id="btn-fin-new-exp" class="btn-primary erp-btn-sm">+ Registrar Gasto</button>
          </div>
        </div>

        ${activeSubtab !== 'caja' ? `
          <div class="erp-filter-bar" style="margin-top:8px; margin-bottom:6px;">
            ${PERIOD_TABS.map((t) => `
              <button type="button" class="category-chip ${activePeriod === t.id ? 'active' : ''}" data-fin-period="${t.id}">
                ${escapeHtml(t.label)}
              </button>
            `).join('')}
            <label style="display:flex; align-items:center; gap:4px; font-size:0.8rem; color:var(--muted);">
              <span>Día exacto:</span>
              <input id="fin-date-picker" type="date" class="form-input erp-date-input ${activePeriod === 'fecha' ? 'active' : ''}" value="${escapeHtml(selectedDate)}">
            </label>
          </div>
          <div class="erp-range-bar">
            <span style="font-size:0.8rem; color:var(--muted);">Rango personalizado:</span>
            <input id="fin-range-from" type="date" class="form-input erp-date-input" value="${escapeHtml(rangeFrom)}">
            <span style="font-size:0.8rem; color:var(--muted);">a</span>
            <input id="fin-range-to" type="date" class="form-input erp-date-input" value="${escapeHtml(rangeTo)}">
            <button type="button" id="btn-fin-apply-range" class="btn-secondary erp-btn-sm ${activePeriod === 'rango' ? 'active' : ''}">Aplicar rango</button>
          </div>
        ` : ''}
      </div>

      ${activeSubtab === 'resumen' ? renderResumenTab(summary) : ''}
      ${activeSubtab === 'ventas' ? renderVentasTab(summary.sales) : ''}
      ${activeSubtab === 'gastos' ? renderGastosTab(summary.expenses) : ''}
      ${activeSubtab === 'caja' ? renderCajaTab({ activeSession, activeStatus, sessions }) : ''}
    </div>
  `;

  const repaint = () => renderFinanceView({ container });

  container.onchange = async (e) => {
    if (e.target.id === 'fin-date-picker') {
      selectedDate = e.target.value || toLocalDateKey();
      activePeriod = 'fecha';
      repaint();
    } else if (e.target.id === 'fin-exp-cat') {
      expenseCategoryFilter = e.target.value;
      repaint();
    } else if (e.target.id === 'fin-culqi-fee') {
      const fee = Math.max(0, Math.min(20, Number(e.target.value) || 0));
      const curr = await getSettings();
      await saveSettings({ ...curr, culqiFeePct: fee });
      showToast(`Comisión Culqi actualizada a ${fee}%`);
      repaint();
    }
  };

  container.onclick = async (e) => {
    const tabBtn = e.target.closest('[data-fin-tab]');
    if (tabBtn) {
      activeSubtab = tabBtn.dataset.finTab;
      repaint();
      return;
    }

    const periodBtn = e.target.closest('[data-fin-period]');
    if (periodBtn) {
      activePeriod = periodBtn.dataset.finPeriod;
      repaint();
      return;
    }

    if (e.target.closest('#btn-fin-apply-range')) {
      const fromVal = container.querySelector('#fin-range-from')?.value || toLocalDateKey();
      const toVal = container.querySelector('#fin-range-to')?.value || fromVal;
      rangeFrom = fromVal <= toVal ? fromVal : toVal;
      rangeTo = fromVal <= toVal ? toVal : fromVal;
      activePeriod = 'rango';
      repaint();
      return;
    }

    if (e.target.closest('#btn-fin-csv')) {
      const res = exportFinanceCsv({
        summary,
        expenses: summary.expenses,
        periodLabel: getPeriodLabel(),
      });
      showToast(`CSV exportado: ${res.filename}`);
      return;
    }

    if (e.target.closest('#btn-fin-new-exp')) {
      const data = await openExpenseModal(null);
      if (!data) return;
      await saveExpense(data);
      showToast('Gasto registrado');
      repaint();
      return;
    }

    const editExpBtn = e.target.closest('[data-edit-exp]');
    if (editExpBtn) {
      const exp = summary.expenses.find((x) => x.id === Number(editExpBtn.dataset.editExp));
      if (!exp) return;
      const data = await openExpenseModal(exp);
      if (!data) return;
      await saveExpense(data);
      showToast('Gasto actualizado');
      repaint();
      return;
    }

    const delExpBtn = e.target.closest('[data-del-exp]');
    if (delExpBtn) {
      const expId = Number(delExpBtn.dataset.delExp);
      const ok = await showConfirmModal({
        title: 'Eliminar gasto',
        message: '¿Seguro que deseas eliminar este gasto registrado?',
        confirmText: 'Sí, eliminar',
        danger: true,
      });
      if (!ok) return;
      await deleteExpense(expId);
      showToast('Gasto eliminado');
      repaint();
      return;
    }

    if (e.target.closest('#btn-cash-open')) {
      const data = await openCashOpenModal();
      if (!data) return;
      await openCashSession(data);
      showToast('Caja chica abierta');
      repaint();
      return;
    }

    if (e.target.closest('#btn-cash-mov')) {
      if (!activeSession) return;
      const data = await openCashMovementModal();
      if (!data) return;
      await addCashMovement({ sessionId: activeSession.id, ...data });
      showToast('Movimiento de caja registrado');
      repaint();
      return;
    }

    if (e.target.closest('#btn-cash-close')) {
      if (!activeSession || !activeStatus) return;
      const data = await openCashCloseModal(activeStatus);
      if (!data) return;
      await closeCashSession({ sessionId: activeSession.id, ...data });
      showToast('Caja cerrada y arqueo guardado');
      repaint();
    }
  };
}
