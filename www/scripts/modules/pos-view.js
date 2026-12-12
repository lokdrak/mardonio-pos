/**
 * Vista POS Split-View: Toma de pedidos, envío de comanda a cocina y cobro.
 */
import { MENU_CATEGORIES, STORE_INFO } from '../data/menu-seed.js';
import { getAll, getByKey, getSettings, putRecord } from '../services/db-service.js';
import { clearAlertCooldown } from '../services/alarm-service.js';
import { buildCustomerReceipt, buildKitchenTicket } from '../services/escpos-builder.js';
import { printEscPosPayload } from '../services/printer-service.js';
import { escapeHtml, formatElapsed, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';
import { openCheckoutModal } from './checkout-modal.js';
import { buildDefaultOptions, openCustomizeModal } from './customize-modal.js';
import { evaluateTableTiming, resetTableToFree } from './tables-view.js';

let activeCategory = 'todos';
let takeawayDraft = null;

function createTakeawayTable() {
  return {
    id: 'takeaway',
    number: 0,
    label: 'Para Llevar',
    status: 'esperando_atencion',
    seatedAt: Date.now(),
    orderSentAt: null,
    servedAt: null,
    items: [],
  };
}

function areOptionsEqual(optsA = [], optsB = []) {
  if (optsA.length !== optsB.length) return false;
  return optsA.every((a, i) => optsB[i] && a.id === optsB[i].id && a.value === optsB[i].value);
}

export async function renderPosView({ container, tableId, onBackToSalon }) {
  const isTakeaway = tableId === 'takeaway';
  if (isTakeaway && !takeawayDraft) {
    takeawayDraft = createTakeawayTable();
  }

  const [menuItems, settings, dbTable] = await Promise.all([
    getAll('menu_items'),
    getSettings(),
    isTakeaway ? Promise.resolve(takeawayDraft) : getByKey('tables', tableId),
  ]);

  let table = dbTable;
  if (!table) {
    showToast('Selecciona una mesa del Salón primero', 'error');
    onBackToSalon();
    return;
  }

  const saveTable = async () => {
    if (isTakeaway) {
      takeawayDraft = table;
    } else {
      await putRecord('tables', table);
    }
  };

  const paint = () => {
    const filteredMenu = activeCategory === 'todos'
      ? menuItems
      : menuItems.filter((m) => m.category === activeCategory);

    const items = Array.isArray(table.items) ? table.items : [];
    const pendingItems = items.filter((it) => !it.sentToKitchen);
    const subtotal = items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
    const timing = evaluateTableTiming(table, settings);
    const timerText = table.status === 'esperando_atencion' || table.status === 'esperando_pedido'
      ? `${table.status === 'esperando_atencion' ? 'Sin atender' : 'En cocina'} · ${formatElapsed(timing.elapsedMs)}`
      : table.status === 'servida'
        ? 'Servida'
        : 'Nueva';

    container.innerHTML = `
      <div class="pos-split">
        <section class="pos-catalog-pane">
          <div class="pos-table-bar">
            <div class="pos-table-info">
              <button type="button" id="pos-btn-back" class="btn-secondary" style="padding:7px 11px;">← Salón</button>
              <span class="pos-table-name">${escapeHtml(table.label)}</span>
              <span id="pos-active-timer-pill" class="pos-timer-pill ${timing.isAlert ? 'is-alert' : ''}"
                data-table-id="${escapeHtml(table.id)}">${escapeHtml(timerText)}</span>
            </div>
            ${!isTakeaway && !items.some((it) => it.sentToKitchen) ? `
              <button type="button" id="pos-btn-free-table" class="btn-secondary" style="padding:7px 11px; color:var(--crimson);">
                ✕ Cancelar mesa
              </button>
            ` : ''}
          </div>

          <div class="category-bar">
            ${MENU_CATEGORIES.map((c) => `
              <button type="button" class="category-chip ${activeCategory === c.id ? 'active' : ''}" data-cat="${escapeHtml(c.id)}">
                ${escapeHtml(c.label)}
              </button>
            `).join('')}
          </div>

          <div class="products-grid">
            ${filteredMenu.map((p) => `
              <div class="prod-card ${p.available === false ? 'unavailable' : ''}" data-add-prod="${escapeHtml(p.id)}">
                <div class="prod-card-name">${escapeHtml(p.name)}</div>
                <div class="prod-card-footer">
                  <span class="prod-card-price">${formatMoney(p.price)}</span>
                  <button type="button" class="prod-custom-btn" data-custom-prod="${escapeHtml(p.id)}">Opciones</button>
                </div>
              </div>
            `).join('')}
          </div>
        </section>

        <aside class="pos-order-pane">
          <div class="order-pane-header">
            <h3>Comanda (${items.reduce((n, it) => n + (Number(it.qty) || 1), 0)})</h3>
            ${pendingItems.length > 0 ? `
              <span class="order-item-tag pending">${pendingItems.length} por enviar</span>
            ` : '<span class="order-item-tag sent">Todo enviado</span>'}
          </div>

          <div class="order-items-scroll">
            ${items.length === 0 ? `
              <p style="text-align:center; color:var(--muted); margin:32px 0;">
                Toca un plato para agregarlo a ${escapeHtml(table.label)}.
              </p>
            ` : items.map((it, idx) => `
              <div class="order-item-card ${it.sentToKitchen ? 'sent' : 'pending'}">
                <div class="order-item-top">
                  <span class="order-item-title">${escapeHtml(it.name)}</span>
                  <span class="order-item-tag ${it.sentToKitchen ? 'sent' : 'pending'}">
                    ${it.sentToKitchen ? 'En cocina' : 'Nuevo'}
                  </span>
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
                    ${!it.sentToKitchen ? `
                      <button type="button" class="prod-custom-btn" data-edit-item="${idx}">Editar</button>
                    ` : ''}
                    <strong>${formatMoney((Number(it.price) || 0) * (Number(it.qty) || 1))}</strong>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="order-pane-footer">
            <div class="order-total-row">
              <span>Total cuenta</span>
              <span>${formatMoney(subtotal)}</span>
            </div>
            <div class="order-actions-grid">
              <button type="button" id="pos-btn-send-kitchen" class="btn-brass full-span"
                ${pendingItems.length === 0 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}>
                Enviar Comanda a Cocina (${pendingItems.length})
              </button>
              ${!isTakeaway && table.status === 'esperando_pedido' ? `
                <button type="button" id="pos-btn-served" class="btn-secondary">Marcar Entregado</button>
              ` : `
                <button type="button" id="pos-btn-precheck" class="btn-secondary" ${items.length === 0 ? 'disabled' : ''}>
                  Pre-cuenta
                </button>
              `}
              <button type="button" id="pos-btn-checkout" class="btn-primary" ${items.length === 0 ? 'disabled' : ''}>
                Cobrar
              </button>
            </div>
          </div>
        </aside>
      </div>
      <button type="button" id="pos-mobile-fab" class="mobile-order-fab">
        Comanda (${items.reduce((n, it) => n + (Number(it.qty) || 1), 0)}) · ${formatMoney(subtotal)}
      </button>
    `;
  };

  paint();

  container.onclick = async (e) => {
    if (e.target.closest('#pos-mobile-fab')) {
      container.querySelector('.pos-order-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (e.target.closest('#pos-btn-back')) {
      onBackToSalon();
      return;
    }

    if (e.target.closest('#pos-btn-free-table')) {
      if (table.items.length > 0) {
        const ok = await showConfirmModal({
          title: `Cancelar ${table.label}`,
          message: 'Hay ítems pendientes sin enviar a cocina. ¿Seguro que deseas cancelar y liberar la mesa?',
          confirmText: 'Sí, liberar',
          danger: true,
        });
        if (!ok) return;
      }
      await resetTableToFree(table.id);
      showToast(`${table.label} liberada`);
      onBackToSalon();
      return;
    }

    const catBtn = e.target.closest('[data-cat]');
    if (catBtn) {
      activeCategory = catBtn.dataset.cat;
      paint();
      return;
    }

    const customProdBtn = e.target.closest('[data-custom-prod]');
    if (customProdBtn) {
      e.stopPropagation();
      const prod = menuItems.find((m) => m.id === customProdBtn.dataset.customProd);
      if (!prod) return;
      const result = await openCustomizeModal({ item: prod });
      if (!result) return;
      table.items.push({
        uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: prod.id,
        name: prod.name,
        price: Number(prod.price) || 0,
        qty: result.qty,
        options: result.options,
        note: result.note,
        sentToKitchen: false,
      });
      await saveTable();
      paint();
      return;
    }

    const addProdCard = e.target.closest('[data-add-prod]');
    if (addProdCard) {
      const prod = menuItems.find((m) => m.id === addProdCard.dataset.addProd);
      if (!prod || prod.available === false) return;
      const defOpts = buildDefaultOptions(prod.optionGroup);
      const existingPending = table.items.find(
        (it) => !it.sentToKitchen && it.productId === prod.id && !it.note && areOptionsEqual(it.options, defOpts),
      );
      if (existingPending) {
        existingPending.qty += 1;
      } else {
        table.items.push({
          uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: prod.id,
          name: prod.name,
          price: Number(prod.price) || 0,
          qty: 1,
          options: defOpts,
          note: '',
          sentToKitchen: false,
        });
      }
      await saveTable();
      paint();
      return;
    }

    const decBtn = e.target.closest('[data-item-dec]');
    if (decBtn) {
      const idx = Number(decBtn.dataset.itemDec);
      const target = table.items[idx];
      if (!target) return;
      if (target.sentToKitchen) {
        const ok = await showConfirmModal({
          title: 'Quitar ítem enviado',
          message: `"${target.name}" ya fue enviado a cocina. ¿Seguro que deseas reducir/quitarlo?`,
          confirmText: 'Sí, quitar',
          danger: true,
        });
        if (!ok) return;
      }
      if (target.qty > 1) {
        target.qty -= 1;
      } else {
        table.items.splice(idx, 1);
      }
      await saveTable();
      paint();
      return;
    }

    const incBtn = e.target.closest('[data-item-inc]');
    if (incBtn) {
      const idx = Number(incBtn.dataset.itemInc);
      const target = table.items[idx];
      if (!target) return;
      if (target.sentToKitchen) {
        table.items.push({
          ...target,
          uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          qty: 1,
          sentToKitchen: false,
        });
      } else {
        target.qty += 1;
      }
      await saveTable();
      paint();
      return;
    }

    const editBtn = e.target.closest('[data-edit-item]');
    if (editBtn) {
      const idx = Number(editBtn.dataset.editItem);
      const orderItem = table.items[idx];
      const baseProd = menuItems.find((m) => m.id === orderItem?.productId);
      if (!orderItem || !baseProd) return;
      const res = await openCustomizeModal({ item: baseProd, existingOrderItem: orderItem });
      if (!res) return;
      orderItem.qty = res.qty;
      orderItem.options = res.options;
      orderItem.note = res.note;
      await saveTable();
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-send-kitchen')) {
      const pending = table.items.filter((it) => !it.sentToKitchen);
      if (pending.length === 0) return;

      const isAddition = table.items.some((it) => it.sentToKitchen);
      const payload = buildKitchenTicket({
        tableLabel: table.label,
        items: pending,
        paperWidth: settings.kitchenPaperWidth,
        isAddition,
        autoCut: settings.autoCut,
      });

      await printEscPosPayload(payload, {
        target: 'kitchen',
        previewTitle: `Comanda · ${table.label}`,
      });
      pending.forEach((it) => {
        it.sentToKitchen = true;
      });
      table.status = 'esperando_pedido';
      table.orderSentAt = Date.now();
      clearAlertCooldown(`wait-${table.id}`);
      clearAlertCooldown(`kitchen-${table.id}`);
      await saveTable();
      showToast(`Comanda enviada · cronómetro de cocina iniciado`);
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-served')) {
      table.status = 'servida';
      table.servedAt = Date.now();
      clearAlertCooldown(`kitchen-${table.id}`);
      await saveTable();
      showToast(`${table.label} servida`);
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-precheck')) {
      if (table.items.length === 0) return;
      const subtotalPre = table.items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
      const payload = buildCustomerReceipt({
        sale: {
          fecha: new Date().toISOString(),
          tableLabel: table.label,
          items: table.items,
          subtotal: subtotalPre,
          descuento: 0,
          total: subtotalPre,
        },
        storeInfo: STORE_INFO,
        paperWidth: settings.receiptPaperWidth,
        isPreCheck: true,
        autoCut: settings.autoCut,
      });
      await printEscPosPayload(payload, {
        target: 'receipt',
        previewTitle: `Pre-cuenta · ${table.label}`,
      });
      return;
    }

    if (e.target.closest('#pos-btn-checkout')) {
      if (table.items.length === 0) return;
      const sale = await openCheckoutModal({ table });
      if (!sale) return;

      if (isTakeaway) {
        takeawayDraft = null;
      } else {
        await resetTableToFree(table.id);
      }
      showToast(`Venta #${sale.id} registrada (${formatMoney(sale.total)})`);
      onBackToSalon();
    }
  };
}
