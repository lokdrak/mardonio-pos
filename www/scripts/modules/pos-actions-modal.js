/**
 * Modales táctiles auxiliares y plantillas de cabecera/ítems para el POS.
 */
import { escapeHtml, formatMoney } from '../utils/ui-utils.js';

const VOID_REASONS = ['Error mesera', 'Cliente cambió', 'Cliente se retiró', 'Sin stock'];

export function createTakeawayTable() {
  return {
    id: 'takeaway',
    number: 0,
    label: 'Para Llevar',
    customerName: '',
    status: 'esperando_atencion',
    seatedAt: Date.now(),
    orderSentAt: null,
    servedAt: null,
    comandaNumber: null,
    items: [],
  };
}

export function areOptionsEqual(optsA = [], optsB = []) {
  if (optsA.length !== optsB.length) return false;
  return optsA.every((a, i) => optsB[i] && a.id === optsB[i].id && a.value === optsB[i].value);
}

function normalizeSearchText(text = '') {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function filterMenuItems(menuItems = [], activeCategory = 'todos', searchQuery = '') {
  const q = normalizeSearchText(searchQuery);
  if (q) {
    return menuItems.filter((m) => normalizeSearchText(m.name).includes(q));
  }
  return activeCategory === 'todos' ? menuItems : menuItems.filter((m) => m.category === activeCategory);
}

export function renderProductsGridHtml(filteredMenu = [], searchQuery = '') {
  if (filteredMenu.length === 0) {
    const q = String(searchQuery || '').trim();
    return `<p class="products-empty-msg">${q ? `No se encontraron productos para «${escapeHtml(q)}».` : 'No hay productos en esta categoría.'}</p>`;
  }
  return filteredMenu.map((p) => `
    <button type="button" class="prod-card ${p.available === false ? 'unavailable' : ''}" data-open-prod="${escapeHtml(p.id)}">
      <div class="prod-card-name">${escapeHtml(p.name)}</div>
      <div class="prod-card-footer">
        <span class="prod-card-price">${formatMoney(p.price)}</span>
        <span class="prod-card-plus" aria-hidden="true">+</span>
      </div>
    </button>
  `).join('');
}

export function buildMovedTable(table, targetTable) {
  const mergedIds = Array.isArray(table.mergedTableIds) ? [...table.mergedTableIds] : [];
  let label = targetTable.label;
  if (mergedIds.length > 0) {
    const allNums = [targetTable.number, ...mergedIds.map((id) => Number(String(id).replace('mesa-', '')) || 0)]
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
    label = `Mesa ${allNums.join(' + ')}`;
  }
  return {
    ...targetTable,
    label,
    mergedTableIds: mergedIds,
    status: table.status,
    seatedAt: table.seatedAt,
    orderSentAt: table.orderSentAt,
    servedAt: table.servedAt,
    comandaNumber: table.comandaNumber || null,
    items: table.items || [],
    alertAckWait: table.alertAckWait || false,
    alertAckKitchen: table.alertAckKitchen || false,
  };
}

export async function applyTableMerge({ table, target, allTables, putRecord }) {
  const mergedSet = new Set([
    ...(table.mergedTableIds || []),
    target.id,
    ...(target.mergedTableIds || []),
  ]);
  mergedSet.delete(table.id);
  table.mergedTableIds = Array.from(mergedSet);

  const allNums = [table.number, ...table.mergedTableIds.map((id) => Number(String(id).replace('mesa-', '')) || 0)]
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  table.label = `Mesa ${allNums.join(' + ')}`;

  if (Array.isArray(target.items) && target.items.length > 0) {
    table.items = [...(table.items || []), ...target.items];
  }
  if (target.seatedAt && (!table.seatedAt || target.seatedAt < table.seatedAt)) {
    table.seatedAt = target.seatedAt;
  }
  if (target.orderSentAt && (!table.orderSentAt || target.orderSentAt < table.orderSentAt)) {
    table.orderSentAt = target.orderSentAt;
  }
  if (table.status === 'esperando_atencion' && target.status === 'esperando_pedido') {
    table.status = 'esperando_pedido';
  }

  await putRecord('tables', table);
  await putRecord('tables', {
    ...target,
    status: 'unida',
    mergedInto: table.id,
    mergedTableIds: [],
    items: [],
    seatedAt: null,
    orderSentAt: null,
    servedAt: null,
  });
  for (const childId of target.mergedTableIds || []) {
    const child = allTables.find((t) => t.id === childId);
    if (child) {
      await putRecord('tables', { ...child, status: 'unida', mergedInto: table.id });
    }
  }
}

export function renderPosLayoutHtml({
  isTakeaway,
  table,
  items,
  pendingItems,
  subtotal,
  timing,
  timerText,
  comandaLabel,
  categories,
  activeCategory,
  filteredMenu,
  searchQuery = '',
}) {
  const totalCount = items.reduce((n, it) => n + (Number(it.qty) || 1), 0);
  return `
    <div class="pos-split">
      <section class="pos-catalog-pane">
        ${renderPosTableBarHtml({ isTakeaway, table, items, timing, timerText, comandaLabel })}
        <div class="pos-search-row">
          <div class="pos-search-bar">
            <input id="pos-product-search" type="search" class="form-input pos-search-input"
              placeholder="Buscar producto..." value="${escapeHtml(searchQuery)}" autocomplete="off">
            <button type="button" id="pos-search-clear" class="pos-search-clear ${searchQuery ? '' : 'is-hidden'}" aria-label="Limpiar búsqueda">✕</button>
          </div>
          <button type="button" id="pos-btn-custom-addon" class="btn-brass pos-custom-addon-btn">+ Adicional</button>
        </div>
        <div class="category-bar">
          ${categories.map((c) => `
            <button type="button" class="category-chip ${activeCategory === c.id ? 'active' : ''}" data-cat="${escapeHtml(c.id)}">
              ${escapeHtml(c.label)}
            </button>
          `).join('')}
        </div>
        <div class="products-grid">
          ${renderProductsGridHtml(filteredMenu, searchQuery)}
        </div>
      </section>
      <div id="pos-sheet-backdrop" class="pos-sheet-backdrop" hidden></div>
      <aside class="pos-order-pane">
        <div class="order-pane-header">
          <h3>Comanda (${totalCount})</h3>
          <div class="order-pane-header-right">
            ${pendingItems.length > 0 ? `
              <span class="order-item-tag pending">${pendingItems.length} por enviar</span>
            ` : '<span class="order-item-tag sent">Todo enviado</span>'}
            <button type="button" id="pos-sheet-close" class="modal-close-btn pos-sheet-close" aria-label="Cerrar comanda">&times;</button>
          </div>
        </div>
        <div class="order-items-scroll">
          ${items.length === 0 ? `
            <p style="text-align:center; color:var(--muted); margin:32px 0;">
              Toca un plato para elegir opciones y agregarlo a ${escapeHtml(table.label)}.
            </p>
          ` : items.map((it, idx) => renderOrderItemCardHtml(it, idx)).join('')}
        </div>
        <div class="order-pane-footer">
          <div class="order-total-row">
            <span>Total pedido</span>
            <span>${formatMoney(subtotal)}</span>
          </div>
          <div class="order-actions-grid">
            ${renderOrderActionsHtml({ isTakeaway, table, items, pendingItems })}
          </div>
        </div>
      </aside>
    </div>
    <button type="button" id="pos-mobile-fab" class="mobile-order-fab">
      <span class="mobile-order-fab-left">Ver comanda (${totalCount})</span>
      <span class="mobile-order-fab-total">${formatMoney(subtotal)}</span>
    </button>
  `;
}

export function renderPosTableBarHtml({ isTakeaway, table, items, timing, timerText, comandaLabel }) {
  const hasSentItems = items.some((it) => it.sentToKitchen);
  return `
    <div class="pos-table-bar">
      <div class="pos-table-info">
        <button type="button" id="pos-btn-back" class="btn-secondary" style="padding:7px 11px;">← Salón</button>
        <span class="pos-table-name">${escapeHtml(table.label)}</span>
        ${comandaLabel ? `<span class="pos-timer-pill">Comanda ${escapeHtml(comandaLabel)}</span>` : ''}
        <span id="pos-active-timer-pill" class="pos-timer-pill ${timing.isAlert ? 'is-alert' : ''}"
          data-table-id="${escapeHtml(table.id)}">${escapeHtml(timerText)}</span>
      </div>
      <div class="pos-table-tools">
        <button type="button" id="pos-btn-quick-stock" class="btn-secondary" style="padding:7px 11px;">
          Stock
        </button>
        ${items.length > 0 ? `
          <button type="button" id="pos-btn-split-check" class="btn-secondary" style="padding:7px 11px;">
            ÷ Dividir
          </button>
        ` : ''}
        ${isTakeaway ? `
          <button type="button" id="pos-btn-takeaway-queue" class="btn-secondary" style="padding:7px 11px;">
            ⇄ Cola
          </button>
          <input id="pos-takeaway-customer" type="text" class="form-input takeaway-name-input"
            placeholder="Nombre del cliente (opcional)" value="${escapeHtml(table.customerName || '')}">
        ` : `
          <button type="button" id="pos-btn-scan-qr" class="btn-secondary" style="padding:7px 11px;">
            QR
          </button>
          <button type="button" id="pos-btn-merge-table" class="btn-secondary" style="padding:7px 11px;">
            ⊕ Juntar
          </button>
          <button type="button" id="pos-btn-move-table" class="btn-secondary" style="padding:7px 11px;">
            ⇄ Mover
          </button>
        `}
        ${hasSentItems ? `
          <button type="button" id="pos-btn-void-order" class="btn-secondary" style="padding:7px 11px; color:var(--crimson);">
            ✕ Anular comanda
          </button>
        ` : (!isTakeaway ? `
          <button type="button" id="pos-btn-free-table" class="btn-secondary" style="padding:7px 11px; color:var(--crimson);">
            ✕ Cancelar mesa
          </button>
        ` : '')}
      </div>
    </div>
  `;
}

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
        <div style="display:flex; align-items:center; gap:6px;">
          ${it.sentToKitchen ? `
            <button type="button" class="prod-custom-btn" style="color:var(--crimson);" data-void-item="${idx}">Anular</button>
          ` : `
            <button type="button" class="prod-custom-btn" data-edit-item="${idx}">Editar</button>
          `}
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
          <p style="margin:8px 0; color:var(--muted); text-align:center;">No hay mesas libres disponibles.</p>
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

export function openMergeTableModal({ currentTable, candidateTables = [] }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const sorted = [...candidateTables].sort((a, b) => (a.number || 0) - (b.number || 0));

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>Juntar con ${escapeHtml(currentTable.label)}</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Elige una mesa libre u ocupada para unirla</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>
        ${sorted.length === 0 ? `
          <p style="margin:8px 0; color:var(--muted); text-align:center;">No hay mesas disponibles para juntar.</p>
        ` : `
          <div class="move-tables-grid">
            ${sorted.map((t) => {
              const count = (t.items || []).reduce((n, it) => n + (Number(it.qty) || 1), 0);
              const sub = t.status === 'libre' ? 'Libre' : `Ocupada · ${count} ítems`;
              return `
                <button type="button" class="btn-secondary move-table-btn" data-merge-table="${escapeHtml(t.id)}">
                  <div>${escapeHtml(t.label)}</div>
                  <div style="font-size:0.72rem; color:var(--muted); font-weight:600;">${escapeHtml(sub)}</div>
                </button>
              `;
            }).join('')}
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
      const btn = e.target.closest('[data-merge-table]');
      if (btn) {
        const chosen = sorted.find((t) => t.id === btn.dataset.mergeTable) || null;
        backdrop.remove();
        resolve(chosen);
      }
    });
    document.body.appendChild(backdrop);
  });
}

export function openVoidItemModal({ item = null, items = [], isFullOrder = false, comandaLabel = '' }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    let selectedReason = '';

    const title = isFullOrder
      ? `Anular Comanda ${comandaLabel || ''}`.trim()
      : 'Anular ítem enviado';
    const desc = isFullOrder
      ? `Se anularán ${items.length} ítem(s) enviados a cocina y se liberará la mesa sin contarse como atendida.`
      : `<strong>${escapeHtml(item?.name || 'Producto')}</strong> ya fue enviado a cocina.`;

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>
        <p style="margin:0; font-size:0.9rem; line-height:1.4;">${desc}</p>
        <div class="option-group-block">
          <div class="option-group-label">Motivo rápido (opcional)</div>
          <div class="option-chips-wrap" id="void-reason-chips">
            ${VOID_REASONS.map((r) => `
              <button type="button" class="option-chip" data-reason="${escapeHtml(r)}">${escapeHtml(r)}</button>
            `).join('')}
          </div>
        </div>
        <div class="form-row" style="margin-bottom:4px;">
          <input id="void-reason-input" type="text" class="form-input" placeholder="Otro motivo (opcional)">
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:0.88rem; cursor:pointer;">
          <input id="void-print-check" type="checkbox" checked>
          <span>Imprimir aviso de anulación en cocina</span>
        </label>
        <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:4px;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-danger" data-action="confirm">Confirmar anulación</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve({ confirmed: false, printVoid: false, reason: '' });
        return;
      }
      const chip = e.target.closest('[data-reason]');
      if (chip) {
        selectedReason = selectedReason === chip.dataset.reason ? '' : chip.dataset.reason;
        backdrop.querySelectorAll('[data-reason]').forEach((b) => {
          b.classList.toggle('active', b.dataset.reason === selectedReason);
        });
        return;
      }
      if (e.target.closest('[data-action="confirm"]')) {
        const printVoid = Boolean(backdrop.querySelector('#void-print-check')?.checked);
        const customText = backdrop.querySelector('#void-reason-input')?.value.trim() || '';
        const reason = customText || selectedReason;
        backdrop.remove();
        resolve({ confirmed: true, printVoid, reason });
      }
    });
    document.body.appendChild(backdrop);
  });
}
