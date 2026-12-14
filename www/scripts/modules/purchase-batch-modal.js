/**
 * Modal táctil de Compra Rápida Multi-Ítem (+ importación JSON para futuro agente WhatsApp).
 */
import { PAYMENT_METHODS } from '../services/finance-service.js';
import { INGREDIENT_UNITS } from '../services/inventory-service.js';
import { escapeHtml, formatMoney, showToast } from '../utils/ui-utils.js';

export function openPurchaseBatchModal(ingredients = []) {
  return new Promise((resolve) => {
    const firstIng = ingredients[0] || null;
    const rows = [
      firstIng
        ? { mode: 'existing', ingredientId: firstIng.id, name: firstIng.name, unit: firstIng.unit, qty: '', totalCost: '' }
        : { mode: 'new', ingredientId: '', name: '', unit: 'g', qty: '', totalCost: '' },
    ];

    let supplier = '';
    let paymentMethod = 'Efectivo';
    let recordExpense = true;
    let affectsCash = true;
    let showJsonBox = false;
    let jsonSource = 'manual';

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const card = document.createElement('div');
    card.className = 'modal-card erp-modal-wide';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    backdrop.appendChild(card);

    const calcTotal = () => rows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);

    const paint = () => {
      const total = calcTotal();
      card.innerHTML = `
        <div class="modal-header">
          <div>
            <h3>🛒 Compra Rápida (Multi-ítem)</h3>
            <span style="font-size:0.8rem; color:var(--muted);">Registra toda tu lista del mercado en un solo paso</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="erp-form-grid-2">
          <div class="form-row">
            <label for="batch-supplier">Proveedor / Lugar (opcional)</label>
            <input id="batch-supplier" type="text" class="form-input" placeholder="Ej. Mercado Central" value="${escapeHtml(supplier)}">
          </div>
          <div class="form-row">
            <label for="batch-method">Método de pago</label>
            <select id="batch-method" class="form-select">
              ${PAYMENT_METHODS.map((m) => `<option value="${m}" ${paymentMethod === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="erp-batch-list">
          ${rows.map((r, idx) => {
            const ing = ingredients.find((i) => i.id === r.ingredientId);
            const unitLabel = r.mode === 'new' ? r.unit : (ing?.unit || 'und');
            return `
              <div class="erp-batch-row" data-idx="${idx}">
                <div class="erp-batch-item-col">
                  ${r.mode === 'existing' && ingredients.length > 0 ? `
                    <select class="form-select batch-ing-sel" data-idx="${idx}">
                      ${ingredients.map((i) => `
                        <option value="${escapeHtml(i.id)}" ${i.id === r.ingredientId ? 'selected' : ''}>
                          ${escapeHtml(i.name)} (${escapeHtml(i.unit)})
                        </option>
                      `).join('')}
                      <option value="__new__">+ Crear insumo nuevo...</option>
                    </select>
                  ` : `
                    <div style="display:flex; gap:6px;">
                      <input type="text" class="form-input batch-new-name" data-idx="${idx}" placeholder="Nombre insumo" value="${escapeHtml(r.name)}">
                      <select class="form-select batch-new-unit" data-idx="${idx}" style="width:76px;">
                        ${INGREDIENT_UNITS.map((u) => `<option value="${u}" ${r.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
                      </select>
                    </div>
                  `}
                </div>
                <input type="number" step="0.01" min="0" class="form-input batch-qty" data-idx="${idx}" placeholder="Cant (${escapeHtml(unitLabel)})" value="${escapeHtml(r.qty)}">
                <input type="number" step="0.1" min="0" class="form-input batch-cost" data-idx="${idx}" placeholder="S/ Total" value="${escapeHtml(r.totalCost)}">
                <button type="button" class="prod-custom-btn" data-remove-batch="${idx}" title="Quitar" ${rows.length <= 1 ? 'disabled' : ''}>&times;</button>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:space-between; align-items:center;">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-secondary erp-btn-sm" data-action="add-row">+ Agregar otro ítem</button>
            <button type="button" class="btn-secondary erp-btn-sm" data-action="toggle-json">📋 Pegar lote JSON</button>
          </div>
          <strong id="batch-total-lbl" style="font-size:1.05rem; color:var(--gold-bright);">Total: ${formatMoney(total)}</strong>
        </div>

        ${showJsonBox ? `
          <div class="card-box" style="padding:10px; box-shadow:none;">
            <label style="font-size:0.78rem; color:var(--muted); display:block; margin-bottom:6px;">
              Pega JSON de compra (formato agente WhatsApp: <code>{"supplier":"...","items":[{"name":"Fresa","unit":"g","qty":2000,"totalCost":24}]}</code>)
            </label>
            <textarea id="batch-json-input" class="form-input" rows="3" placeholder='{"supplier":"Mercado","items":[{"name":"Fresa","unit":"g","qty":2000,"totalCost":24}]}'></textarea>
            <div style="display:flex; justify-content:flex-end; margin-top:6px;">
              <button type="button" class="btn-brass erp-btn-sm" data-action="load-json">Cargar lista desde JSON</button>
            </div>
          </div>
        ` : ''}

        <div style="display:flex; flex-wrap:wrap; gap:12px; font-size:0.84rem;">
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
            <input id="batch-record-exp" type="checkbox" ${recordExpense ? 'checked' : ''}>
            <span>Registrar gasto en Finanzas</span>
          </label>
          <label id="batch-cash-wrap" style="display:${paymentMethod === 'Efectivo' ? 'flex' : 'none'}; align-items:center; gap:6px; cursor:pointer;">
            <input id="batch-affects-cash" type="checkbox" ${affectsCash ? 'checked' : ''}>
            <span>Descontar de Caja Chica</span>
          </label>
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Guardar Compra (${formatMoney(total)})</button>
        </div>
      `;
    };
    paint();

    backdrop.addEventListener('input', (e) => {
      if (e.target.id === 'batch-supplier') {
        supplier = e.target.value;
        return;
      }
      const idx = Number(e.target.dataset.idx);
      if (Number.isNaN(idx) || !rows[idx]) return;

      if (e.target.classList.contains('batch-new-name')) {
        rows[idx].name = e.target.value;
      } else if (e.target.classList.contains('batch-qty')) {
        rows[idx].qty = e.target.value;
      } else if (e.target.classList.contains('batch-cost')) {
        rows[idx].totalCost = e.target.value;
        const total = calcTotal();
        const totalLbl = card.querySelector('#batch-total-lbl');
        const saveBtn = card.querySelector('[data-action="save"]');
        if (totalLbl) totalLbl.textContent = `Total: ${formatMoney(total)}`;
        if (saveBtn) saveBtn.textContent = `Guardar Compra (${formatMoney(total)})`;
      }
    });

    backdrop.addEventListener('change', (e) => {
      if (e.target.id === 'batch-method') {
        paymentMethod = e.target.value;
        const cashWrap = card.querySelector('#batch-cash-wrap');
        if (cashWrap) cashWrap.style.display = paymentMethod === 'Efectivo' ? 'flex' : 'none';
        return;
      }
      if (e.target.id === 'batch-record-exp') {
        recordExpense = e.target.checked;
        return;
      }
      if (e.target.id === 'batch-affects-cash') {
        affectsCash = e.target.checked;
        return;
      }
      const idx = Number(e.target.dataset.idx);
      if (Number.isNaN(idx) || !rows[idx]) return;
      if (e.target.classList.contains('batch-ing-sel')) {
        if (e.target.value === '__new__') {
          rows[idx].mode = 'new';
          rows[idx].ingredientId = '';
          rows[idx].name = '';
        } else {
          rows[idx].ingredientId = e.target.value;
        }
        paint();
      } else if (e.target.classList.contains('batch-new-unit')) {
        rows[idx].unit = e.target.value;
        paint();
      }
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      const remBtn = e.target.closest('[data-remove-batch]');
      if (remBtn && rows.length > 1) {
        rows.splice(Number(remBtn.dataset.removeBatch), 1);
        paint();
        return;
      }
      if (e.target.closest('[data-action="add-row"]')) {
        const nextIng = ingredients[rows.length % Math.max(1, ingredients.length)] || null;
        rows.push(
          nextIng
            ? { mode: 'existing', ingredientId: nextIng.id, name: nextIng.name, unit: nextIng.unit, qty: '', totalCost: '' }
            : { mode: 'new', ingredientId: '', name: '', unit: 'g', qty: '', totalCost: '' },
        );
        paint();
        return;
      }
      if (e.target.closest('[data-action="toggle-json"]')) {
        showJsonBox = !showJsonBox;
        paint();
        return;
      }
      if (e.target.closest('[data-action="load-json"]')) {
        const raw = card.querySelector('#batch-json-input')?.value.trim();
        try {
          const parsed = JSON.parse(raw);
          const list = Array.isArray(parsed) ? parsed : parsed.items;
          if (!Array.isArray(list) || list.length === 0) throw new Error('Sin ítems');
          if (!Array.isArray(parsed)) {
            if (parsed.supplier) supplier = String(parsed.supplier);
            if (parsed.paymentMethod && PAYMENT_METHODS.includes(parsed.paymentMethod)) {
              paymentMethod = parsed.paymentMethod;
            }
          }
          rows.splice(0, rows.length, ...list.map((it) => {
            const match = ingredients.find(
              (i) => String(i.name || '').trim().toLowerCase() === String(it.name || '').trim().toLowerCase(),
            );
            return match
              ? { mode: 'existing', ingredientId: match.id, name: match.name, unit: match.unit, qty: it.qty ?? '', totalCost: it.totalCost ?? '' }
              : { mode: 'new', ingredientId: '', name: it.name || '', unit: it.unit || 'und', qty: it.qty ?? '', totalCost: it.totalCost ?? '' };
          }));
          jsonSource = 'whatsapp_agent';
          showJsonBox = false;
          showToast(`Cargados ${rows.length} ítems desde JSON`);
          paint();
        } catch {
          showToast('JSON inválido. Revisa el formato.', 'error');
        }
        return;
      }
      if (e.target.closest('[data-action="save"]')) {
        const clean = rows
          .map((r) => ({
            ingredientId: r.mode === 'existing' ? r.ingredientId : '',
            name: r.mode === 'new' ? r.name.trim() : '',
            unit: r.unit,
            qty: Number(r.qty) || 0,
            totalCost: Math.max(0, Number(r.totalCost) || 0),
          }))
          .filter((r) => r.qty > 0 && (r.ingredientId || r.name));

        if (clean.length === 0) {
          showToast('Ingresa cantidad válida en al menos un insumo', 'error');
          return;
        }
        backdrop.remove();
        resolve({
          supplier: supplier.trim(),
          paymentMethod,
          recordExpense,
          affectsCash: paymentMethod === 'Efectivo' ? affectsCash : false,
          source: jsonSource,
          items: clean,
        });
      }
    });

    document.body.appendChild(backdrop);
  });
}
