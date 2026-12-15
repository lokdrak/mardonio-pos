/**
 * Modal táctil para gestionar múltiples pedidos "Para Llevar / Barra" en paralelo.
 */
import { escapeHtml, formatElapsed, formatMoney } from '../utils/ui-utils.js';

export function openTakeawayQueueModal({ queue = [], activeId = null } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const now = Date.now();

    const rowsHtml = queue.map((order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      const itemCount = items.reduce((n, it) => n + (Number(it.qty) || 1), 0);
      const total = items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
      const elapsed = order.seatedAt ? formatElapsed(now - order.seatedAt) : '00:00';
      const title = order.customerName ? `${order.label} · ${order.customerName}` : order.label;
      const isActive = activeId && activeId === order.id;

      return `
        <button type="button" class="takeaway-queue-row ${isActive ? 'is-active' : ''}" data-open-order="${escapeHtml(order.id)}">
          <div class="takeaway-queue-info">
            <strong>${escapeHtml(title)}</strong>
            <span>${itemCount} ítem(s) · ${escapeHtml(elapsed)}</span>
          </div>
          <div class="takeaway-queue-right">
            <strong>${formatMoney(total)}</strong>
            <span class="order-item-tag ${isActive ? 'sent' : 'pending'}">${isActive ? 'Activo' : 'Abrir'}</span>
          </div>
        </button>
      `;
    }).join('');

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>Pedidos Para Llevar (${queue.length})</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Elige un pedido abierto o crea uno nuevo</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="takeaway-queue-list">
          ${queue.length === 0
            ? '<p style="margin:8px 0; color:var(--muted); text-align:center;">No hay pedidos Para Llevar abiertos.</p>'
            : rowsHtml}
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:4px;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-brass" data-action="new">+ Nuevo Para Llevar</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      if (e.target.closest('[data-action="new"]')) {
        backdrop.remove();
        resolve({ action: 'new' });
        return;
      }
      const orderBtn = e.target.closest('[data-open-order]');
      if (orderBtn) {
        const id = orderBtn.dataset.openOrder;
        backdrop.remove();
        resolve({ action: 'open', id });
      }
    });

    document.body.appendChild(backdrop);
  });
}

export async function runTakeawayQueueFlow({
  activeId,
  getTakeawayQueue,
  createTakeawayOrder,
  saveTakeawayOrder,
  onSwitchTable,
}) {
  const queue = await getTakeawayQueue();
  const res = await openTakeawayQueueModal({ queue, activeId });
  if (!res) return;
  if (res.action === 'new') {
    const nextNum = queue.reduce((max, o) => Math.max(max, Number(o.number) || 0), 0) + 1;
    const created = createTakeawayOrder(nextNum);
    await saveTakeawayOrder(created);
    if (onSwitchTable) await onSwitchTable(created.id);
  } else if (res.action === 'open' && res.id && res.id !== activeId && onSwitchTable) {
    await onSwitchTable(res.id);
  }
}
