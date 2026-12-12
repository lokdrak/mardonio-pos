/**
 * Modales táctiles auxiliares para el POS: mover mesa y anular ítem en cocina.
 */
import { escapeHtml, formatMoney } from '../utils/ui-utils.js';

export function renderOrderActionsHtml({ isTakeaway, table, items, pendingItems }) {
  const sendBtn = `
    <button type="button" id="pos-btn-send-kitchen" class="btn-brass full-span"
      ${pendingItems.length === 0 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}>
      Enviar Comanda a Cocina (${pendingItems.length})
    </button>
  `;
  const reprintBtn = `
    <button type="button" id="pos-btn-reprint-kitchen" class="btn-secondary full-span"
      ${items.length === 0 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}>
      🖨 Comanda completa
    </button>
  `;

  if (isTakeaway) {
    return `
      ${sendBtn}
      ${reprintBtn}
      <button type="button" id="pos-btn-precheck" class="btn-secondary" ${items.length === 0 ? 'disabled' : ''}>Pre-cuenta</button>
      <button type="button" id="pos-btn-finalize" class="btn-primary" ${items.length === 0 ? 'disabled' : ''}>Finalizar pedido</button>
    `;
  }
  if (table.status === 'esperando_pedido') {
    return `
      ${sendBtn}
      ${reprintBtn}
      <button type="button" id="pos-btn-served" class="btn-secondary">Marcar Entregado</button>
      <button type="button" id="pos-btn-precheck" class="btn-secondary" ${items.length === 0 ? 'disabled' : ''}>Pre-cuenta</button>
    `;
  }
  if (table.status === 'servida') {
    return `
      ${sendBtn}
      ${reprintBtn}
      <button type="button" id="pos-btn-precheck" class="btn-secondary" ${items.length === 0 ? 'disabled' : ''}>Pre-cuenta</button>
      <button type="button" id="pos-btn-finalize" class="btn-primary">Finalizar / Liberar mesa</button>
    `;
  }
  return `
    ${sendBtn}
    ${reprintBtn}
    <button type="button" id="pos-btn-precheck" class="btn-secondary full-span" ${items.length === 0 ? 'disabled' : ''}>Pre-cuenta</button>
  `;
}

export function renderOrderItemCardHtml(it, idx) {
  return `
    <div class="order-item-card ${it.sentToKitchen ? 'sent' : 'pending'}">
      <div class="order-item-top">
        <span class="order-item-title">${escapeHtml(it.name)}</span>
        <span class="order-item-tag ${it.sentToKitchen ? 'sent' : 'pending'}">${it.sentToKitchen ? 'En cocina' : 'Nuevo'}</span>
      </div>
      ${Array.isArray(it.options) && it.options.length > 0 ? `
        <div class="order-item-opts">${escapeHtml(it.options.map((o) => o.value).join(' · '))}</div>
      ` : ''}
      ${it.note ? `<div class="order-item-note">Nota: ${escapeHtml(it.note)}</div>` : ''}
      <div class="order-item-bottom">
        <div class="qty-stepper">
          <button type="button" class="qty-btn" data-item-dec="${idx}">−</button>
          <strong>${it.qty}</strong>
          <button type="button" class="qty-btn" data-item-inc="${idx}">+</button>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          ${!it.sentToKitchen ? `<button type="button" class="prod-custom-btn" data-edit-item="${idx}">Editar</button>` : ''}
          <strong>${formatMoney((Number(it.price) || 0) * (Number(it.qty) || 1))}</strong>
        </div>
      </div>
    </div>
  `;
}

export function openMoveTableModal({ currentTable, freeTables = [] }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const sorted = [...freeTables].sort((a, b) => (a.number || 0) - (b.number || 0));

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>Mover ${escapeHtml(currentTable.label)}</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Elige una mesa libre de destino</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        ${sorted.length === 0 ? `
          <p style="margin:8px 0; color:var(--muted); text-align:center;">
            No hay mesas libres disponibles en este momento.
          </p>
        ` : `
          <div class="move-tables-grid">
            ${sorted.map((t) => `
              <button type="button" class="btn-secondary move-table-btn" data-target-table="${escapeHtml(t.id)}">
                ${escapeHtml(t.label)}
              </button>
            `).join('')}
          </div>
        `}

        <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      const targetBtn = e.target.closest('[data-target-table]');
      if (targetBtn) {
        const chosen = sorted.find((t) => t.id === targetBtn.dataset.targetTable) || null;
        backdrop.remove();
        resolve(chosen);
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openVoidItemModal({ item }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Quitar ítem enviado</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <p style="margin:0; font-size:0.94rem; line-height:1.45;">
          <strong>${escapeHtml(item?.name || 'Producto')}</strong> ya fue enviado a cocina.
          ¿Seguro que deseas reducir/quitar 1 unidad?
        </p>

        <label style="display:flex; align-items:center; gap:8px; font-size:0.88rem; cursor:pointer;">
          <input id="void-print-check" type="checkbox" checked>
          <span>Imprimir aviso <strong>"ANULAR EN COCINA"</strong></span>
        </label>

        <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:4px;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-danger" data-action="confirm">Sí, quitar</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve({ confirmed: false, printVoid: false });
        return;
      }
      if (e.target.closest('[data-action="confirm"]')) {
        const printVoid = Boolean(backdrop.querySelector('#void-print-check')?.checked);
        backdrop.remove();
        resolve({ confirmed: true, printVoid });
      }
    });

    document.body.appendChild(backdrop);
  });
}
