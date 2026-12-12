/**
 * Vista POS Split-View: Toma de pedidos, comanda completa, mover mesa y finalización sin caja.
 */
import { MENU_CATEGORIES, STORE_INFO } from '../data/menu-seed.js';
import {
  formatComandaNumber,
  getAll,
  getByKey,
  getNextComandaNumber,
  getSettings,
  putRecord,
  recordCompletedOrder,
} from '../services/db-service.js';
import { clearAlertCooldown } from '../services/alarm-service.js';
import { buildCustomerReceipt, buildKitchenTicket, buildVoidKitchenTicket } from '../services/escpos-builder.js';
import { printEscPosPayload } from '../services/printer-service.js';
import { escapeHtml, formatElapsed, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';
import { openCustomizeModal } from './customize-modal.js';
import {
  applyTableMerge,
  openMergeTableModal,
  openMoveTableModal,
  openVoidItemModal,
  renderPosLayoutHtml,
} from './pos-actions-modal.js';
import { evaluateTableTiming, resetTableToFree } from './tables-view.js';

let activeCategory = 'todos';
let takeawayDraft = null;

function createTakeawayTable() {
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

function areOptionsEqual(optsA = [], optsB = []) {
  if (optsA.length !== optsB.length) return false;
  return optsA.every((a, i) => optsB[i] && a.id === optsB[i].id && a.value === optsB[i].value);
}

export async function renderPosView({ container, tableId, onBackToSalon, onSwitchTable }) {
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

    container.innerHTML = renderPosLayoutHtml({
      isTakeaway,
      table,
      items,
      pendingItems,
      subtotal,
      timing,
      timerText,
      comandaLabel: table.comandaNumber ? formatComandaNumber(table.comandaNumber) : '',
      categories: MENU_CATEGORIES,
      activeCategory,
      filteredMenu,
    });
  };

  paint();

  container.oninput = (e) => {
    if (e.target.id === 'pos-takeaway-customer') {
      table.customerName = e.target.value;
      takeawayDraft = table;
    }
  };

  container.onclick = async (e) => {
    if (e.target.closest('#pos-mobile-fab')) {
      container.querySelector('.pos-order-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (e.target.closest('#pos-btn-back')) {
      onBackToSalon();
      return;
    }

    if (e.target.closest('#pos-btn-merge-table')) {
      const allTables = await getAll('tables');
      const candidateTables = allTables.filter((t) => t.id !== table.id && t.status !== 'unida');
      const target = await openMergeTableModal({ currentTable: table, candidateTables });
      if (!target) return;

      await applyTableMerge({ table, target, allTables, putRecord });
      showToast(`${table.label} unidas`);
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-move-table')) {
      const allTables = await getAll('tables');
      const freeTables = allTables.filter((t) => t.status === 'libre' && t.id !== table.id);
      const targetTable = await openMoveTableModal({ currentTable: table, freeTables });
      if (!targetTable) return;

      const movedTable = {
        ...targetTable,
        status: table.status,
        seatedAt: table.seatedAt,
        orderSentAt: table.orderSentAt,
        servedAt: table.servedAt,
        comandaNumber: table.comandaNumber || null,
        items: table.items || [],
        alertAckWait: table.alertAckWait || false,
        alertAckKitchen: table.alertAckKitchen || false,
      };
      await putRecord('tables', movedTable);
      await resetTableToFree(table.id);
      showToast(`Pedido movido a ${movedTable.label}`);
      if (onSwitchTable) {
        await onSwitchTable(movedTable.id);
      } else {
        onBackToSalon();
      }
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

    const prodCard = e.target.closest('[data-open-prod]');
    if (prodCard) {
      const prod = menuItems.find((m) => m.id === prodCard.dataset.openProd);
      if (!prod || prod.available === false) return;
      const result = await openCustomizeModal({ item: prod });
      if (!result) return;

      const basePrice = Number(prod.price) || 0;
      const extraPrice = Number(result.extraPrice) || 0;
      const unitPrice = basePrice + extraPrice;
      const existingPending = table.items.find(
        (it) => !it.sentToKitchen
          && it.productId === prod.id
          && Number(it.price) === unitPrice
          && (it.note || '') === (result.note || '')
          && areOptionsEqual(it.options, result.options),
      );

      if (existingPending) {
        existingPending.qty += result.qty;
      } else {
        table.items.push({
          uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: prod.id,
          name: prod.name,
          basePrice,
          extraPrice,
          price: unitPrice,
          qty: result.qty,
          options: result.options,
          note: result.note,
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
        const res = await openVoidItemModal({ item: target, isFullOrder: false });
        if (!res.confirmed) return;
        if (res.printVoid) {
          const voidPayload = buildVoidKitchenTicket({
            tableLabel: table.label,
            customerName: table.customerName || '',
            comandaNumber: table.comandaNumber || null,
            item: target,
            qtyRemoved: 1,
            reason: res.reason,
            paperWidth: settings.kitchenPaperWidth,
            autoCut: settings.autoCut,
          });
          await printEscPosPayload(voidPayload, {
            target: 'kitchen',
            previewTitle: `Anulación · ${table.label}`,
          });
        }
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

    const voidItemBtn = e.target.closest('[data-void-item]');
    if (voidItemBtn) {
      const idx = Number(voidItemBtn.dataset.voidItem);
      const target = table.items[idx];
      if (!target) return;
      const res = await openVoidItemModal({ item: target, isFullOrder: false });
      if (!res.confirmed) return;
      if (res.printVoid) {
        const voidPayload = buildVoidKitchenTicket({
          tableLabel: table.label,
          customerName: table.customerName || '',
          comandaNumber: table.comandaNumber || null,
          item: target,
          qtyRemoved: Number(target.qty) || 1,
          reason: res.reason,
          paperWidth: settings.kitchenPaperWidth,
          autoCut: settings.autoCut,
        });
        await printEscPosPayload(voidPayload, {
          target: 'kitchen',
          previewTitle: `Anular Ítem · ${table.label}`,
        });
      }
      table.items.splice(idx, 1);
      await saveTable();
      showToast('Ítem anulado');
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-void-order')) {
      const sentItems = table.items.filter((it) => it.sentToKitchen);
      const comandaLabel = table.comandaNumber ? formatComandaNumber(table.comandaNumber) : '';
      const res = await openVoidItemModal({ items: sentItems, isFullOrder: true, comandaLabel });
      if (!res.confirmed) return;

      if (res.printVoid && sentItems.length > 0) {
        const voidPayload = buildVoidKitchenTicket({
          tableLabel: table.label,
          customerName: table.customerName || '',
          comandaNumber: table.comandaNumber || null,
          items: sentItems,
          isFullOrder: true,
          reason: res.reason,
          paperWidth: settings.kitchenPaperWidth,
          autoCut: settings.autoCut,
        });
        await printEscPosPayload(voidPayload, {
          target: 'kitchen',
          previewTitle: `Anular Comanda ${comandaLabel} · ${table.label}`,
        });
      }
      if (isTakeaway) {
        takeawayDraft = null;
      } else {
        await resetTableToFree(table.id);
      }
      showToast(`Comanda anulada y ${table.label} liberada`);
      onBackToSalon();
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
      const basePrice = Number(baseProd.price) || 0;
      const extraPrice = Number(res.extraPrice) || 0;
      orderItem.qty = res.qty;
      orderItem.options = res.options;
      orderItem.extraPrice = extraPrice;
      orderItem.price = basePrice + extraPrice;
      orderItem.note = res.note;
      await saveTable();
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-send-kitchen')) {
      const pending = table.items.filter((it) => !it.sentToKitchen);
      if (pending.length === 0) return;

      const isAddition = table.items.some((it) => it.sentToKitchen);
      const comandaNumber = await getNextComandaNumber();
      const payload = buildKitchenTicket({
        tableLabel: table.label,
        customerName: table.customerName || '',
        comandaNumber,
        items: pending,
        paperWidth: settings.kitchenPaperWidth,
        isAddition,
        autoCut: settings.autoCut,
      });

      await printEscPosPayload(payload, {
        target: 'kitchen',
        previewTitle: `Comanda ${formatComandaNumber(comandaNumber)} · ${table.label}`,
      });
      pending.forEach((it) => {
        it.sentToKitchen = true;
      });
      table.comandaNumber = comandaNumber;
      table.status = 'esperando_pedido';
      table.orderSentAt = Date.now();
      clearAlertCooldown(`wait-${table.id}`);
      clearAlertCooldown(`kitchen-${table.id}`);
      await saveTable();
      showToast(`Comanda ${formatComandaNumber(comandaNumber)} enviada · cronómetro de cocina iniciado`);
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-reprint-kitchen')) {
      if (table.items.length === 0) return;
      if (!table.comandaNumber) {
        table.comandaNumber = await getNextComandaNumber();
      }
      const numStr = formatComandaNumber(table.comandaNumber);
      const payload = buildKitchenTicket({
        tableLabel: table.label,
        customerName: table.customerName || '',
        comandaNumber: table.comandaNumber,
        items: table.items,
        paperWidth: settings.kitchenPaperWidth,
        isReprint: true,
        autoCut: settings.autoCut,
      });

      await printEscPosPayload(payload, {
        target: 'kitchen',
        previewTitle: `Comanda Completa ${numStr} · ${table.label}`,
      });

      table.items.forEach((it) => {
        it.sentToKitchen = true;
      });
      if (table.status === 'esperando_atencion') {
        table.status = 'esperando_pedido';
        table.orderSentAt = Date.now();
      }
      clearAlertCooldown(`wait-${table.id}`);
      clearAlertCooldown(`kitchen-${table.id}`);
      await saveTable();
      showToast(`Comanda completa ${numStr} enviada a cocina`);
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
          customerName: table.customerName || '',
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

    if (e.target.closest('#pos-btn-finalize')) {
      if (table.items.length === 0) return;
      const ok = await showConfirmModal({
        title: `Finalizar ${table.label}`,
        message: '¿Confirmar que el pedido terminó para liberar la mesa y sumarlo al conteo diario?',
        confirmText: 'Sí, liberar mesa',
      });
      if (!ok) return;

      await recordCompletedOrder({ table, isTakeaway });
      if (isTakeaway) {
        takeawayDraft = null;
      } else {
        await resetTableToFree(table.id);
      }
      showToast(`${table.label} liberada · registrada en el conteo diario`);
      onBackToSalon();
    }
  };
}
