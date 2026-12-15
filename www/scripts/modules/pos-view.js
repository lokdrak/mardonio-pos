/**
 * Vista POS Split-View: Toma de pedidos, comanda completa, mover mesa y finalización sin caja.
 */
import { MENU_CATEGORIES, STORE_INFO } from '../data/menu-seed.js';
import {
  createTakeawayOrder,
  formatComandaNumber,
  getAll,
  getByKey,
  getNextComandaNumber,
  getSettings,
  getTakeawayQueue,
  putRecord,
  removeTakeawayOrder,
  saveTakeawayOrder,
} from '../services/db-service.js';
import { clearAlertCooldown } from '../services/alarm-service.js';
import { buildCustomerReceipt, buildKitchenTicket, buildVoidKitchenTicket } from '../services/escpos-builder.js';
import { printEscPosPayload } from '../services/printer-service.js';
import { formatElapsed, showConfirmModal, showToast } from '../utils/ui-utils.js';
import { openCheckoutModal } from './checkout-modal.js';
import { openCustomAddonModal } from './custom-addon-modal.js';
import { openCustomizeModal } from './customize-modal.js';
import { openQuickStockModal } from './menu-editor-modal.js';
import { openQrScannerFlow } from './qr-scanner-modal.js';
import {
  applyTableMerge, areOptionsEqual, buildMovedTable, filterMenuItems,
  openMergeTableModal, openMoveTableModal, openVoidItemModal, renderPosLayoutHtml, renderProductsGridHtml,
} from './pos-actions-modal.js';
import { runSplitCheckFlow } from './split-check-modal.js';
import { evaluateTableTiming, resetTableToFree } from './tables-view.js';
import { runTakeawayQueueFlow } from './takeaway-queue-modal.js';

let activeCategory = 'todos';
let searchQuery = '';

export async function renderPosView({ container, tableId, onBackToSalon, onSwitchTable }) {
  const isTakeaway = String(tableId || '').startsWith('takeaway');
  const [menuItems, settings, dbTable, takeawayQueue] = await Promise.all([
    getAll('menu_items'),
    getSettings(),
    isTakeaway ? Promise.resolve(null) : getByKey('tables', tableId),
    isTakeaway ? getTakeawayQueue() : Promise.resolve([]),
  ]);

  let table = dbTable;
  if (isTakeaway) {
    table = takeawayQueue.find((o) => o.id === tableId) || takeawayQueue[0] || null;
    if (!table) {
      table = createTakeawayOrder(1);
      await saveTakeawayOrder(table);
    }
  }
  if (!table) {
    showToast('Selecciona una mesa del Salón primero', 'error');
    onBackToSalon();
    return;
  }

  const saveTable = () => (isTakeaway ? saveTakeawayOrder(table) : putRecord('tables', table));
  const ensureTableOccupied = () => {
    if (!isTakeaway && table.status === 'libre') {
      table.status = 'esperando_atencion';
      table.seatedAt = Date.now();
    }
  };
  const closeCurrentOrder = () => (isTakeaway ? removeTakeawayOrder(table.id) : resetTableToFree(table.id));

  const printVoidNotice = async (voidOpts, previewTitle) => {
    const voidPayload = buildVoidKitchenTicket({
      tableLabel: table.label,
      customerName: table.customerName || '',
      comandaNumber: table.comandaNumber || null,
      paperWidth: settings.kitchenPaperWidth,
      autoCut: settings.autoCut,
      ...voidOpts,
    });
    await printEscPosPayload(voidPayload, { target: 'kitchen', previewTitle });
  };

  const printPrecheckTicket = async (itemsList, suffix = '') => {
    const sub = itemsList.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
    const label = suffix ? `${table.label} ${suffix}` : table.label;
    const payload = buildCustomerReceipt({
      sale: {
        fecha: new Date().toISOString(), tableLabel: label, customerName: table.customerName || '',
        items: itemsList, subtotal: sub, descuento: 0, total: sub,
      },
      storeInfo: STORE_INFO, paperWidth: settings.receiptPaperWidth, isPreCheck: true, autoCut: settings.autoCut,
    });
    await printEscPosPayload(payload, { target: 'receipt', previewTitle: `Pre-cuenta · ${label}` });
  };

  const handleEmptySentOrder = async () => {
    if (table.items.length > 0 || (table.status !== 'esperando_pedido' && table.status !== 'servida')) return false;
    const ok = await showConfirmModal({
      title: `Sin ítems en ${table.label}`,
      message: 'Todos los ítems fueron anulados. ¿Deseas liberar la mesa?',
      confirmText: 'Sí, liberar mesa',
      cancelText: 'Mantener abierta',
    });
    if (ok) {
      await closeCurrentOrder();
      showToast(`${table.label} liberada`);
      onBackToSalon();
      return true;
    }
    if (!isTakeaway) {
      table.status = 'esperando_atencion';
      table.orderSentAt = null;
      table.servedAt = null;
      clearAlertCooldown(`kitchen-${table.id}`);
      await saveTable();
    }
    return false;
  };

  let isMobileSheetOpen = false;
  const syncMobileSheet = () => {
    container.querySelector('.pos-order-pane')?.classList.toggle('is-sheet-open', isMobileSheetOpen);
    const bd = container.querySelector('#pos-sheet-backdrop');
    if (bd) bd.hidden = !isMobileSheetOpen;
  };

  const paint = () => {
    const filteredMenu = filterMenuItems(menuItems, activeCategory, searchQuery);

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
      searchQuery,
    });
    syncMobileSheet();
  };

  paint();

  container.oninput = (e) => {
    if (e.target.id === 'pos-takeaway-customer') {
      table.customerName = e.target.value;
      saveTable();
      return;
    }
    if (e.target.id === 'pos-product-search') {
      searchQuery = e.target.value;
      const grid = container.querySelector('.products-grid');
      if (grid) {
        grid.innerHTML = renderProductsGridHtml(filterMenuItems(menuItems, activeCategory, searchQuery), searchQuery);
      }
      container.querySelector('#pos-search-clear')?.classList.toggle('is-hidden', !searchQuery);
    }
  };

  container.onclick = async (e) => {
    if (e.target.closest('#pos-search-clear')) {
      searchQuery = '';
      const input = container.querySelector('#pos-product-search');
      if (input) {
        input.value = '';
        input.focus();
      }
      const grid = container.querySelector('.products-grid');
      if (grid) {
        grid.innerHTML = renderProductsGridHtml(filterMenuItems(menuItems, activeCategory, searchQuery), searchQuery);
      }
      container.querySelector('#pos-search-clear')?.classList.add('is-hidden');
      return;
    }
    if (e.target.closest('#pos-mobile-fab') || e.target.closest('#pos-sheet-close') || e.target.closest('#pos-sheet-backdrop')) {
      isMobileSheetOpen = Boolean(e.target.closest('#pos-mobile-fab'));
      syncMobileSheet();
      return;
    }

    if (e.target.closest('#pos-btn-back')) {
      onBackToSalon();
      return;
    }

    if (e.target.closest('#pos-btn-scan-qr')) {
      await openQrScannerFlow({
        defaultTableId: table.id,
        onLoaded: (id) => (onSwitchTable ? onSwitchTable(id) : paint()),
      });
      return;
    }

    if (e.target.closest('#pos-btn-quick-stock')) {
      await openQuickStockModal({
        menuItems,
        onToggle: async (item) => {
          await putRecord('menu_items', item);
          showToast(`${item.name}: ${item.available ? 'Disponible' : 'Agotado'}`);
        },
      });
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-takeaway-queue')) {
      await runTakeawayQueueFlow({
        activeId: table.id,
        getTakeawayQueue,
        createTakeawayOrder,
        saveTakeawayOrder,
        onSwitchTable,
      });
      return;
    }

    if (e.target.closest('#pos-btn-split-check')) {
      await runSplitCheckFlow({
        table, isTakeaway, printPrecheckTicket,
        closeCurrentOrder, saveTable, showToast, onBackToSalon, paint,
      });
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

      const movedTable = buildMovedTable(table, targetTable);
      await putRecord('tables', movedTable);
      for (const childId of movedTable.mergedTableIds || []) {
        const child = allTables.find((t) => t.id === childId);
        if (child) await putRecord('tables', { ...child, mergedInto: movedTable.id });
      }
      await resetTableToFree(table.id, { keepMergedChildren: true });
      showToast(`Pedido movido a ${movedTable.label}`);
      if (onSwitchTable) await onSwitchTable(movedTable.id);
      else onBackToSalon();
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

    if (e.target.closest('#pos-btn-custom-addon')) {
      const res = await openCustomAddonModal();
      if (!res) return;
      ensureTableOccupied();
      table.items.push({
        uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: 'custom-addon', isCustom: true, name: res.name,
        basePrice: res.unitPrice, extraPrice: 0, price: res.unitPrice,
        qty: res.qty, options: [], note: res.note, sentToKitchen: false,
      });
      await saveTable();
      paint();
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
      const result = await openCustomizeModal({ item: prod, isTakeaway });
      if (!result) return;
      ensureTableOccupied();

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

      if (existingPending) existingPending.qty += result.qty;
      else {
        table.items.push({
          uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: prod.id, name: prod.name, basePrice, extraPrice, price: unitPrice,
          qty: result.qty, options: result.options, note: result.note, sentToKitchen: false,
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
        if (res.printVoid) await printVoidNotice({ item: target, qtyRemoved: 1, reason: res.reason }, `Anulación · ${table.label}`);
      }
      if (target.qty > 1) target.qty -= 1;
      else table.items.splice(idx, 1);
      await saveTable();
      if (await handleEmptySentOrder()) return;
      paint();
      return;
    }

    const incBtn = e.target.closest('[data-item-inc]');
    if (incBtn) {
      const target = table.items[Number(incBtn.dataset.itemInc)];
      if (!target) return;
      if (target.sentToKitchen) {
        table.items.push({ ...target, uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, qty: 1, sentToKitchen: false });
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
      if (res.printVoid) await printVoidNotice({ item: target, qtyRemoved: Number(target.qty) || 1, reason: res.reason }, `Anular Ítem · ${table.label}`);
      table.items.splice(idx, 1);
      await saveTable();
      showToast('Ítem anulado');
      if (await handleEmptySentOrder()) return;
      paint();
      return;
    }

    if (e.target.closest('#pos-btn-void-order')) {
      const sentItems = table.items.filter((it) => it.sentToKitchen);
      const comandaLabel = table.comandaNumber ? formatComandaNumber(table.comandaNumber) : '';
      const res = await openVoidItemModal({ items: sentItems, isFullOrder: true, comandaLabel });
      if (!res.confirmed) return;
      if (res.printVoid && sentItems.length > 0) {
        await printVoidNotice({ items: sentItems, isFullOrder: true, reason: res.reason }, `Anular Comanda ${comandaLabel} · ${table.label}`);
      }
      await closeCurrentOrder();
      showToast(`Comanda anulada y ${table.label} liberada`);
      onBackToSalon();
      return;
    }

    const editBtn = e.target.closest('[data-edit-item]');
    if (editBtn) {
      const orderItem = table.items[Number(editBtn.dataset.editItem)];
      if (!orderItem) return;
      if (orderItem.isCustom) {
        const res = await openCustomAddonModal({ existingOrderItem: orderItem });
        if (!res) return;
        Object.assign(orderItem, { name: res.name, basePrice: res.unitPrice, price: res.unitPrice, qty: res.qty, note: res.note });
      } else {
        const baseProd = menuItems.find((m) => m.id === orderItem.productId);
        if (!baseProd) return;
        const res = await openCustomizeModal({ item: baseProd, existingOrderItem: orderItem, isTakeaway });
        if (!res) return;
        const extraPrice = Number(res.extraPrice) || 0;
        Object.assign(orderItem, {
          qty: res.qty, options: res.options, extraPrice, price: (Number(baseProd.price) || 0) + extraPrice, note: res.note,
        });
      }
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
        tableLabel: table.label, customerName: table.customerName || '', comandaNumber,
        items: pending, paperWidth: settings.kitchenPaperWidth, isAddition, autoCut: settings.autoCut,
      });

      const printRes = await printEscPosPayload(payload, { target: 'kitchen', previewTitle: `Comanda ${formatComandaNumber(comandaNumber)} · ${table.label}` });
      if (!printRes.printed && !printRes.simulated) {
        return;
      }
      pending.forEach((it) => { it.sentToKitchen = true; });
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
      if (!table.comandaNumber) table.comandaNumber = await getNextComandaNumber();
      const numStr = formatComandaNumber(table.comandaNumber);
      const payload = buildKitchenTicket({
        tableLabel: table.label, customerName: table.customerName || '', comandaNumber: table.comandaNumber,
        items: table.items, paperWidth: settings.kitchenPaperWidth, isReprint: true, autoCut: settings.autoCut,
      });
      await printEscPosPayload(payload, { target: 'kitchen', previewTitle: `Comanda Completa ${numStr} · ${table.label}` });

      table.items.forEach((it) => { it.sentToKitchen = true; });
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
      if (table.items.length > 0) await printPrecheckTicket(table.items);
      return;
    }

    if (e.target.closest('#pos-btn-finalize')) {
      if (table.items.length === 0) return;
      const pendingKitchenCount = table.items.filter((it) => !it.sentToKitchen).length;
      const sale = await openCheckoutModal({ table, isTakeaway, pendingKitchenCount });
      if (!sale) return;
      await closeCurrentOrder();
      showToast(`${table.label} cobrada (${sale.metodo_pago}) · registrada en inventario y finanzas`);
      onBackToSalon();
    }
  };
}
