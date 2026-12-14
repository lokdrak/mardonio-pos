/**
 * Vista Resumen: Conteo por jornada/día, productos salidos, cortes e historial multi-fecha.
 */
import { STORE_INFO } from '../data/menu-seed.js';
import { exportOrdersCsv } from '../services/backup-service.js';
import {
  createJornadaCut,
  getOrdersSummaryByPeriod,
  getSettings,
  putRecord,
  toLocalDateKey,
} from '../services/db-service.js';
import { buildJornadaCutTicket } from '../services/escpos-builder.js';
import { revertInventoryForSale } from '../services/inventory-service.js';
import { printEscPosPayload } from '../services/printer-service.js';
import { escapeHtml, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';

let activePeriod = 'jornada';
let selectedDate = toLocalDateKey();

const PERIOD_TABS = [
  { id: 'jornada', label: 'Jornada actual' },
  { id: 'hoy', label: 'Hoy' },
  { id: 'semana', label: '7 días' },
  { id: 'mes', label: 'Este mes' },
  { id: 'todo', label: 'Todo' },
];

function openCreateCutModal({ comandasCount, totalOrders, totalItems, totalAmount }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const now = new Date();
    const defaultLabel = now.getHours() < 15 ? 'Corte Mañana / Turno 1' : 'Cierre del Día';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Hacer Corte de Jornada</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <p style="margin:0; font-size:0.88rem; color:var(--muted);">
          Se guardará el corte con <strong>${comandasCount} comandas</strong>, <strong>${totalOrders} pedidos</strong> (${totalItems} ítems · ${formatMoney(totalAmount)}) y el correlativo volverá a <strong>#001</strong>.
        </p>

        <div class="form-row">
          <label for="cut-label-input">Nombre del corte (opcional)</label>
          <input id="cut-label-input" type="text" class="form-input" value="${escapeHtml(defaultLabel)}" placeholder="Ej. Corte Turno Mañana">
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:0.88rem; cursor:pointer;">
          <input id="cut-print-check" type="checkbox" checked>
          <span>Imprimir ticket de corte</span>
        </label>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Guardar Corte</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      if (e.target.closest('[data-action="save"]')) {
        const label = backdrop.querySelector('#cut-label-input')?.value.trim() || defaultLabel;
        const shouldPrint = Boolean(backdrop.querySelector('#cut-print-check')?.checked);
        backdrop.remove();
        resolve({ label, shouldPrint });
      }
    });

    document.body.appendChild(backdrop);
  });
}

function formatDateTimeShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function renderDailySummaryView({ container }) {
  const summary = await getOrdersSummaryByPeriod({
    period: activePeriod,
    specificDate: selectedDate,
  });
  const {
    orders,
    totalOrders,
    totalTables,
    totalItems,
    totalAmount,
    productsBreakdown,
    cuts,
    lastCut,
    currentComandasCount,
  } = summary;

  container.innerHTML = `
    <div class="panel-grid">
      <div class="card-box" style="grid-column: 1 / -1;">
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px;">
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
            ${PERIOD_TABS.map((t) => `
              <button type="button" class="category-chip ${activePeriod === t.id ? 'active' : ''}" data-period="${t.id}">
                ${escapeHtml(t.label)}
              </button>
            `).join('')}
            <input id="summary-date-picker" type="date" class="form-input"
              style="width:auto; padding:6px 10px; font-size:0.84rem;"
              value="${escapeHtml(selectedDate)}" title="Buscar por fecha exacta">
          </div>

          <div style="display:flex; align-items:center; gap:8px;">
            <button type="button" id="btn-export-csv" class="btn-secondary">
              ⬇ CSV
            </button>
            <button type="button" id="btn-create-cut" class="btn-brass">
              ✂ Hacer Corte
            </button>
          </div>
        </div>

        <div class="kpi-row">
          ${activePeriod === 'jornada' ? `
            <div class="kpi-card">
              <div class="kpi-label">Comandas emitidas</div>
              <div class="kpi-val">${currentComandasCount}</div>
            </div>
          ` : ''}
          <div class="kpi-card">
            <div class="kpi-label">Mesas atendidas</div>
            <div class="kpi-val">${totalTables}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Pedidos</div>
            <div class="kpi-val">${totalOrders}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Ítems servidos</div>
            <div class="kpi-val">${totalItems}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total referencia</div>
            <div class="kpi-val">${formatMoney(totalAmount)}</div>
          </div>
        </div>

        ${activePeriod === 'jornada' && lastCut && lastCut.dateKey === toLocalDateKey() ? `
          <p style="margin:0; font-size:0.8rem; color:var(--muted);">
            Mostrando pedidos posteriores al último corte: <strong>${escapeHtml(lastCut.label)}</strong> (${escapeHtml(formatDateTimeShort(lastCut.fecha))}).
          </p>
        ` : ''}
      </div>

      <div class="card-box">
        <h3>Productos Salidos (${productsBreakdown.length})</h3>
        <div class="sales-list">
          ${productsBreakdown.length === 0 ? '<p style="color:var(--muted);">No hay productos registrados en este periodo.</p>' : productsBreakdown.map((p) => `
            <div class="sale-row">
              <div>
                <strong>${p.qty}x ${escapeHtml(p.name)}</strong>
              </div>
              <strong>${formatMoney(p.total)}</strong>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card-box">
        <h3>Cortes de Jornada / Día (${cuts.length})</h3>
        <div class="sales-list">
          ${cuts.length === 0 ? '<p style="color:var(--muted);">Aún no has realizado cortes. Usa "✂ Hacer Corte" al cerrar turno o día.</p>' : cuts.slice(0, 20).map((c) => {
            const topProds = (c.productsBreakdown || [])
              .slice(0, 4)
              .map((p) => `${p.qty}x ${p.name}`)
              .join(', ');
            return `
              <div class="sale-row">
                <div style="min-width:0; flex:1;">
                  <strong>${escapeHtml(c.label || 'Corte')}</strong>
                  <div style="font-size:0.76rem; color:var(--muted);">
                    ${escapeHtml(formatDateTimeShort(c.fecha))} · ${c.comandasCount || 0} comandas · ${c.totalTables || 0} mesas · ${c.totalOrders || 0} pedidos · ${c.totalItems || 0} ítems
                  </div>
                  ${topProds ? `<div style="font-size:0.74rem; color:var(--muted); margin-top:2px;">${escapeHtml(topProds)}</div>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <strong>${formatMoney(c.totalAmount || 0)}</strong>
                  <button type="button" class="prod-custom-btn" data-print-cut="${c.id}" title="Imprimir corte">🖨</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card-box" style="grid-column: 1 / -1;">
        <h3>Historial de Pedidos (${orders.length})</h3>
        <div class="sales-list">
          ${orders.length === 0 ? '<p style="color:var(--muted);">No hay pedidos en este periodo.</p>' : orders.slice(0, 80).map((o) => {
            const count = Number(o.itemCount) || (o.items || []).reduce((n, i) => n + (Number(i.qty) || 1), 0);
            const itemsSummary = (o.items || [])
              .map((it) => `${Number(it.qty) || 1}x ${it.name}`)
              .join(', ');
            return `
              <div class="sale-row">
                <div style="min-width:0; flex:1;">
                  <strong>${escapeHtml(o.tableLabel || 'Mesa')}</strong>
                  ${o.metodo_pago && o.metodo_pago !== 'Sin especificar' ? `<span class="erp-tag" style="margin-left:6px;">${escapeHtml(o.metodo_pago)}</span>` : ''}
                  <div style="font-size:0.76rem; color:var(--muted);">
                    ${escapeHtml(formatDateTimeShort(o.fecha))} · ${count} ítems${itemsSummary ? ` · ${escapeHtml(itemsSummary)}` : ''}
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <strong>${formatMoney(o.total || 0)}</strong>
                  <button type="button" class="prod-custom-btn" style="color:var(--crimson);" data-void-order="${o.id}">
                    Quitar
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;

  container.onchange = async (e) => {
    if (e.target.id === 'summary-date-picker' && e.target.value) {
      selectedDate = e.target.value;
      activePeriod = 'fecha';
      await renderDailySummaryView({ container });
    }
  };

  container.onclick = async (e) => {
    const periodBtn = e.target.closest('[data-period]');
    if (periodBtn) {
      activePeriod = periodBtn.dataset.period;
      await renderDailySummaryView({ container });
      return;
    }

    if (e.target.closest('#btn-export-csv')) {
      const { filename, count } = exportOrdersCsv({ orders, periodLabel: activePeriod });
      showToast(`Exportado ${filename} (${count} pedidos)`);
      return;
    }

    if (e.target.closest('#btn-create-cut')) {
      const jornadaSummary = await getOrdersSummaryByPeriod({ period: 'jornada' });
      const res = await openCreateCutModal({
        comandasCount: jornadaSummary.currentComandasCount,
        totalOrders: jornadaSummary.totalOrders,
        totalItems: jornadaSummary.totalItems,
        totalAmount: jornadaSummary.totalAmount,
      });
      if (!res) return;
      const cut = await createJornadaCut({
        label: res.label,
        orders: jornadaSummary.orders,
        sinceIso: jornadaSummary.lastCut ? jornadaSummary.lastCut.fecha : null,
      });
      showToast(`Corte "${res.label}" guardado`);
      if (res.shouldPrint) {
        const settings = await getSettings();
        const payload = buildJornadaCutTicket({
          cut,
          storeInfo: STORE_INFO,
          paperWidth: settings.receiptPaperWidth,
          autoCut: settings.autoCut,
        });
        await printEscPosPayload(payload, { target: 'receipt', previewTitle: `Corte · ${cut.label}` });
      }
      activePeriod = 'jornada';
      await renderDailySummaryView({ container });
      return;
    }

    const printCutBtn = e.target.closest('[data-print-cut]');
    if (printCutBtn) {
      const cut = cuts.find((c) => c.id === Number(printCutBtn.dataset.printCut));
      if (!cut) return;
      const settings = await getSettings();
      const payload = buildJornadaCutTicket({
        cut,
        storeInfo: STORE_INFO,
        paperWidth: settings.receiptPaperWidth,
        autoCut: settings.autoCut,
      });
      await printEscPosPayload(payload, { target: 'receipt', previewTitle: `Corte · ${cut.label}` });
      return;
    }

    const voidBtn = e.target.closest('[data-void-order]');
    if (voidBtn) {
      const order = orders.find((o) => o.id === Number(voidBtn.dataset.voidOrder));
      if (!order) return;

      const ok = await showConfirmModal({
        title: 'Quitar del historial',
        message: `¿Quitar el registro de ${order.tableLabel || 'este pedido'}?`,
        confirmText: 'Sí, quitar',
        danger: true,
      });
      if (!ok) return;

      order.activo = false;
      await putRecord('sales', order);
      const rev = await revertInventoryForSale(order);
      showToast(
        rev.revertedCount > 0
          ? `Registro quitado y stock devuelto (${rev.revertedCount} insumo(s))`
          : 'Registro quitado del historial',
      );
      await renderDailySummaryView({ container });
    }
  };
}
