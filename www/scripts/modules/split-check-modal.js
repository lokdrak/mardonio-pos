/**
 * Modal táctil para dividir la cuenta de una mesa por ítems/unidades.
 */
import { escapeHtml, formatMoney } from '../utils/ui-utils.js';
import { openCheckoutModal } from './checkout-modal.js';

export function openSplitCheckModal({ table }) {
  return new Promise((resolve) => {
    const items = Array.isArray(table?.items) ? table.items : [];
    const selectedQty = items.map(() => 0);

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    backdrop.appendChild(card);

    const computeSelection = () => {
      const selectedItems = [];
      const remainingItems = [];
      let subtotal = 0;
      let totalSelectedCount = 0;

      items.forEach((it, idx) => {
        const totalQty = Math.max(1, Number(it.qty) || 1);
        const selQty = Math.min(totalQty, Math.max(0, selectedQty[idx] || 0));
        const remQty = totalQty - selQty;
        const unitPrice = Number(it.price) || 0;

        if (selQty > 0) {
          selectedItems.push({ ...it, qty: selQty });
          subtotal += unitPrice * selQty;
          totalSelectedCount += selQty;
        }
        if (remQty > 0) {
          remainingItems.push({ ...it, qty: remQty });
        }
      });

      return { selectedItems, remainingItems, subtotal, totalSelectedCount };
    };

    const paint = () => {
      const { subtotal, totalSelectedCount } = computeSelection();
      const disabledAttr = totalSelectedCount === 0 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : '';

      card.innerHTML = `
        <div class="modal-header">
          <div>
            <h3>Dividir Cuenta · ${escapeHtml(table.label)}</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Selecciona los ítems de esta subcuenta</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div style="display:flex; gap:8px; justify-content:flex-end;">
          <button type="button" class="option-chip" data-quick="all">Seleccionar todo</button>
          <button type="button" class="option-chip" data-quick="none">Limpiar</button>
        </div>

        <div class="split-items-list">
          ${items.map((it, idx) => {
            const maxQty = Math.max(1, Number(it.qty) || 1);
            const sel = selectedQty[idx];
            const lineTotal = (Number(it.price) || 0) * sel;
            return `
              <div class="split-item-row ${sel > 0 ? 'is-selected' : ''}">
                <div class="split-item-info">
                  <strong>${escapeHtml(it.name)}</strong>
                  <span>${formatMoney(it.price)} c/u · Máx ${maxQty}</span>
                </div>
                <div class="split-item-controls">
                  <div class="qty-stepper">
                    <button type="button" class="qty-btn" data-split-idx="${idx}" data-delta="-1">−</button>
                    <strong>${sel} / ${maxQty}</strong>
                    <button type="button" class="qty-btn" data-split-idx="${idx}" data-delta="1">+</button>
                  </div>
                  <strong class="split-line-total">${formatMoney(lineTotal)}</strong>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="order-total-row" style="padding:10px 12px; border-radius:12px; background:var(--tint-soft);">
          <span>Subtotal seleccionado (${totalSelectedCount})</span>
          <strong style="color:var(--gold-bright);">${formatMoney(subtotal)}</strong>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <button type="button" class="btn-secondary" data-action="precheck" ${disabledAttr}>
            Pre-cuenta parcial
          </button>
          <button type="button" class="btn-primary" data-action="settle" ${disabledAttr}>
            Cobrar / Separar
          </button>
        </div>
      `;
    };

    paint();

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }

      const quickBtn = e.target.closest('[data-quick]');
      if (quickBtn) {
        const selectAll = quickBtn.dataset.quick === 'all';
        items.forEach((it, idx) => {
          selectedQty[idx] = selectAll ? Math.max(1, Number(it.qty) || 1) : 0;
        });
        paint();
        return;
      }

      const stepBtn = e.target.closest('[data-split-idx]');
      if (stepBtn) {
        const idx = Number(stepBtn.dataset.splitIdx);
        const delta = Number(stepBtn.dataset.delta);
        const maxQty = Math.max(1, Number(items[idx]?.qty) || 1);
        selectedQty[idx] = Math.min(maxQty, Math.max(0, selectedQty[idx] + delta));
        paint();
        return;
      }

      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.action;
      if (action === 'precheck' || action === 'settle') {
        const selection = computeSelection();
        if (selection.totalSelectedCount === 0) return;
        backdrop.remove();
        resolve({ action, ...selection });
      }
    });

    document.body.appendChild(backdrop);
  });
}

export async function runSplitCheckFlow({
  table,
  isTakeaway,
  printPrecheckTicket,
  closeCurrentOrder,
  saveTable,
  showToast,
  onBackToSalon,
  paint,
}) {
  if (!table.items || table.items.length === 0) return;
  const res = await openSplitCheckModal({ table });
  if (!res) return;
  if (res.action === 'precheck') {
    await printPrecheckTicket(res.selectedItems, '(Parcial)');
    return;
  }
  if (res.action === 'settle') {
    const sale = await openCheckoutModal({
      table: { ...table, label: `${table.label} (Parcial)`, items: res.selectedItems },
      isTakeaway,
    });
    if (!sale) return;
    if (res.remainingItems.length === 0) {
      await closeCurrentOrder();
      showToast(`${table.label} finalizada (${sale.metodo_pago})`);
      onBackToSalon();
      return;
    }
    table.items = res.remainingItems;
    await saveTable();
    showToast(`Subcuenta cobrada (${sale.metodo_pago})`);
    paint();
  }
}
