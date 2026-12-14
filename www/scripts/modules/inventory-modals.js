/**
 * Modales táctiles de Inventario: Insumos, Compras, Mermas/Ajustes y Editor de Recetas.
 */
import { INGREDIENT_CATEGORIES, INGREDIENT_UNITS } from '../services/inventory-service.js';
import { PAYMENT_METHODS } from '../services/finance-service.js';
import { escapeHtml, formatMoney, showToast } from '../utils/ui-utils.js';

export function openIngredientModal(ingredient = null) {
  return new Promise((resolve) => {
    const isEdit = Boolean(ingredient?.id);
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${isEdit ? 'Editar Insumo' : 'Nuevo Insumo'}</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="form-row">
          <label for="ing-name">Nombre del insumo</label>
          <input id="ing-name" type="text" class="form-input" placeholder="Ej. Panceta de cerdo, Pan francés, Café molido" value="${escapeHtml(ingredient?.name || '')}">
        </div>

        <div class="erp-form-grid-2">
          <div class="form-row">
            <label for="ing-cat">Categoría</label>
            <select id="ing-cat" class="form-select">
              ${INGREDIENT_CATEGORIES.map((c) => `
                <option value="${escapeHtml(c)}" ${(ingredient?.category || 'Otros') === c ? 'selected' : ''}>${escapeHtml(c)}</option>
              `).join('')}
            </select>
          </div>
          <div class="form-row">
            <label for="ing-unit">Unidad base</label>
            <select id="ing-unit" class="form-select">
              ${INGREDIENT_UNITS.map((u) => `
                <option value="${u}" ${(ingredient?.unit || 'g') === u ? 'selected' : ''}>
                  ${u === 'g' ? 'Gramos (g)' : u === 'ml' ? 'Mililitros (ml)' : 'Unidades (und)'}
                </option>
              `).join('')}
            </select>
          </div>
        </div>

        <div class="erp-form-grid-3">
          <div class="form-row">
            <label for="ing-stock">Stock actual</label>
            <input id="ing-stock" type="number" step="0.01" class="form-input" value="${Number(ingredient?.stock ?? 0)}">
          </div>
          <div class="form-row">
            <label for="ing-min">Stock mínimo</label>
            <input id="ing-min" type="number" step="0.01" min="0" class="form-input" value="${Number(ingredient?.minStock ?? 0)}">
          </div>
          <div class="form-row">
            <label for="ing-cost">Costo x unidad (S/)</label>
            <input id="ing-cost" type="number" step="0.0001" min="0" class="form-input" value="${Number(ingredient?.unitCost ?? 0)}">
          </div>
        </div>

        <div class="form-row">
          <label for="ing-supplier">Proveedor habitual (opcional)</label>
          <input id="ing-supplier" type="text" class="form-input" placeholder="Ej. Mercado Central / Distribuidora" value="${escapeHtml(ingredient?.supplier || '')}">
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">${isEdit ? 'Guardar cambios' : 'Crear Insumo'}</button>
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
        const name = backdrop.querySelector('#ing-name')?.value.trim();
        if (!name) {
          showToast('Ingresa el nombre del insumo', 'error');
          return;
        }
        const data = {
          id: ingredient?.id || null,
          name,
          category: backdrop.querySelector('#ing-cat')?.value || 'Otros',
          unit: backdrop.querySelector('#ing-unit')?.value || 'g',
          stock: Number(backdrop.querySelector('#ing-stock')?.value) || 0,
          minStock: Math.max(0, Number(backdrop.querySelector('#ing-min')?.value) || 0),
          unitCost: Math.max(0, Number(backdrop.querySelector('#ing-cost')?.value) || 0),
          supplier: backdrop.querySelector('#ing-supplier')?.value.trim() || '',
        };
        backdrop.remove();
        resolve(data);
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openPurchaseModal(ingredients = [], preselectedId = '') {
  return new Promise((resolve) => {
    if (ingredients.length === 0) {
      showToast('Primero crea al menos un insumo', 'error');
      resolve(null);
      return;
    }
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const initialId = preselectedId || ingredients[0].id;

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Registrar Compra de Insumo</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="form-row">
          <label for="pur-ing">Insumo</label>
          <select id="pur-ing" class="form-select">
            ${ingredients.map((i) => `
              <option value="${escapeHtml(i.id)}" data-unit="${escapeHtml(i.unit)}" ${i.id === initialId ? 'selected' : ''}>
                ${escapeHtml(i.name)} (Stock: ${i.stock} ${escapeHtml(i.unit)})
              </option>
            `).join('')}
          </select>
        </div>

        <div class="erp-form-grid-2">
          <div class="form-row">
            <label for="pur-qty">Cantidad comprada (<span id="pur-unit-lbl"></span>)</label>
            <input id="pur-qty" type="number" step="0.01" min="0.01" class="form-input" placeholder="Ej. 1000">
          </div>
          <div class="form-row">
            <label for="pur-cost">Costo total pagado (S/)</label>
            <input id="pur-cost" type="number" step="0.1" min="0" class="form-input" placeholder="Ej. 28.00">
          </div>
        </div>

        <div id="pur-unit-cost-preview" style="font-size:0.82rem; color:var(--muted);">
          Costo unitario de esta compra: S/ 0.0000
        </div>

        <div class="erp-form-grid-2">
          <div class="form-row">
            <label for="pur-method">Método de pago</label>
            <select id="pur-method" class="form-select">
              ${PAYMENT_METHODS.map((m) => `<option value="${m}">${m}</option>`).join('')}
            </select>
          </div>
          <div class="form-row">
            <label for="pur-supplier">Proveedor (opcional)</label>
            <input id="pur-supplier" type="text" class="form-input" placeholder="Ej. Mercado / Bodega">
          </div>
        </div>

        <div class="form-row">
          <label for="pur-note">Nota (opcional)</label>
          <input id="pur-note" type="text" class="form-input" placeholder="Ej. Boleta #123 / saco 5kg">
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:0.86rem; cursor:pointer;">
          <input id="pur-record-expense" type="checkbox" checked>
          <span>Registrar automáticamente como gasto en Finanzas</span>
        </label>

        <label id="pur-cash-wrap" style="display:flex; align-items:center; gap:8px; font-size:0.86rem; cursor:pointer;">
          <input id="pur-affects-cash" type="checkbox" checked>
          <span>Descontar de Caja Chica (si se pagó en Efectivo)</span>
        </label>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Registrar Compra</button>
        </div>
      </div>
    `;

    const ingSelect = backdrop.querySelector('#pur-ing');
    const unitLbl = backdrop.querySelector('#pur-unit-lbl');
    const qtyInput = backdrop.querySelector('#pur-qty');
    const costInput = backdrop.querySelector('#pur-cost');
    const previewEl = backdrop.querySelector('#pur-unit-cost-preview');
    const methodSelect = backdrop.querySelector('#pur-method');
    const cashWrap = backdrop.querySelector('#pur-cash-wrap');

    const updatePreview = () => {
      const opt = ingSelect?.selectedOptions?.[0];
      const unit = opt?.dataset?.unit || 'und';
      if (unitLbl) unitLbl.textContent = unit;
      const q = Number(qtyInput?.value) || 0;
      const c = Number(costInput?.value) || 0;
      const unitCost = q > 0 ? c / q : 0;
      if (previewEl) {
        previewEl.textContent = `Costo unitario de esta compra: S/ ${unitCost.toFixed(4)} / ${unit}`;
      }
      if (cashWrap) {
        cashWrap.style.display = methodSelect?.value === 'Efectivo' ? 'flex' : 'none';
      }
    };
    updatePreview();

    backdrop.addEventListener('input', updatePreview);
    backdrop.addEventListener('change', updatePreview);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      if (e.target.closest('[data-action="save"]')) {
        const qty = Number(qtyInput?.value) || 0;
        const totalCost = Number(costInput?.value) || 0;
        if (qty <= 0) {
          showToast('Ingresa una cantidad mayor a cero', 'error');
          return;
        }
        const result = {
          ingredientId: ingSelect?.value,
          qty,
          totalCost: Math.max(0, totalCost),
          paymentMethod: methodSelect?.value || 'Efectivo',
          supplier: backdrop.querySelector('#pur-supplier')?.value.trim() || '',
          note: backdrop.querySelector('#pur-note')?.value.trim() || '',
          recordExpense: Boolean(backdrop.querySelector('#pur-record-expense')?.checked),
          affectsCash: Boolean(backdrop.querySelector('#pur-affects-cash')?.checked),
        };
        backdrop.remove();
        resolve(result);
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openAdjustmentModal(ingredients = [], preselectedId = '') {
  return new Promise((resolve) => {
    if (ingredients.length === 0) {
      showToast('No hay insumos registrados', 'error');
      resolve(null);
      return;
    }
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const initialId = preselectedId || ingredients[0].id;

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Merma / Ajuste de Stock</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="form-row">
          <label for="adj-ing">Insumo</label>
          <select id="adj-ing" class="form-select">
            ${ingredients.map((i) => `
              <option value="${escapeHtml(i.id)}" data-stock="${i.stock}" data-unit="${escapeHtml(i.unit)}" ${i.id === initialId ? 'selected' : ''}>
                ${escapeHtml(i.name)} (Actual: ${i.stock} ${escapeHtml(i.unit)})
              </option>
            `).join('')}
          </select>
        </div>

        <div class="erp-form-grid-2">
          <div class="form-row">
            <label for="adj-type">Tipo</label>
            <select id="adj-type" class="form-select">
              <option value="merma">Merma / Desperdicio (-)</option>
              <option value="ajuste">Ajuste por conteo físico (=)</option>
            </select>
          </div>
          <div class="form-row">
            <label id="adj-val-lbl" for="adj-val">Cantidad a descontar</label>
            <input id="adj-val" type="number" step="0.01" class="form-input" placeholder="Ej. 150">
          </div>
        </div>

        <div class="form-row">
          <label for="adj-note">Motivo / Nota</label>
          <input id="adj-note" type="text" class="form-input" placeholder="Ej. Vencido, derrame, conteo de cierre">
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Aplicar</button>
        </div>
      </div>
    `;

    const typeSel = backdrop.querySelector('#adj-type');
    const ingSel = backdrop.querySelector('#adj-ing');
    const lbl = backdrop.querySelector('#adj-val-lbl');
    const valInput = backdrop.querySelector('#adj-val');

    const syncLabel = () => {
      const opt = ingSel?.selectedOptions?.[0];
      const unit = opt?.dataset?.unit || 'und';
      if (typeSel?.value === 'ajuste') {
        if (lbl) lbl.textContent = `Stock real contado (${unit})`;
        if (valInput && !valInput.value) valInput.value = opt?.dataset?.stock || '0';
      } else {
        if (lbl) lbl.textContent = `Cantidad de merma (${unit})`;
      }
    };
    syncLabel();
    typeSel?.addEventListener('change', syncLabel);
    ingSel?.addEventListener('change', syncLabel);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      if (e.target.closest('[data-action="save"]')) {
        const type = typeSel?.value || 'merma';
        const val = Number(valInput?.value);
        if (Number.isNaN(val) || (type === 'merma' && val <= 0) || (type === 'ajuste' && val < 0)) {
          showToast('Ingresa un valor válido', 'error');
          return;
        }
        const payload = type === 'ajuste'
          ? { ingredientId: ingSel?.value, type: 'ajuste', newStock: val, note: backdrop.querySelector('#adj-note')?.value.trim() || '' }
          : { ingredientId: ingSel?.value, type: 'merma', qtyDelta: -Math.abs(val), note: backdrop.querySelector('#adj-note')?.value.trim() || '' };
        backdrop.remove();
        resolve(payload);
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openRecipeModal({ product, recipe = null, ingredients = [] }) {
  return new Promise((resolve) => {
    const ingMap = new Map(ingredients.map((i) => [i.id, i]));
    const rows = Array.isArray(recipe?.items) && recipe.items.length > 0
      ? recipe.items.map((it) => ({ ingredientId: it.ingredientId, qty: Number(it.qty) || 0 }))
      : [];

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const card = document.createElement('div');
    card.className = 'modal-card erp-modal-wide';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    backdrop.appendChild(card);

    const calcTotals = () => {
      let cost = 0;
      for (const r of rows) {
        const ing = ingMap.get(r.ingredientId);
        if (ing) cost += (Number(r.qty) || 0) * (Number(ing.unitCost) || 0);
      }
      const price = Number(product.price) || 0;
      const margin = price - cost;
      const pct = price > 0 ? (margin / price) * 100 : 0;
      return { cost, price, margin, pct };
    };

    const paint = () => {
      const { cost, price, margin, pct } = calcTotals();
      card.innerHTML = `
        <div class="modal-header">
          <div>
            <h3>Receta · ${escapeHtml(product.name)}</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Precio de venta: ${formatMoney(price)}</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="erp-recipe-summary">
          <div><span>Costo receta</span><strong>${formatMoney(cost)}</strong></div>
          <div><span>Margen bruto</span><strong style="color:${margin >= 0 ? 'var(--table-served-accent)' : 'var(--table-alert)'};">${formatMoney(margin)}</strong></div>
          <div><span>Rentabilidad</span><strong>${pct.toFixed(1)}%</strong></div>
        </div>

        <div class="erp-recipe-list">
          ${rows.length === 0 ? '<p style="color:var(--muted); margin:8px 0;">Aún no agregas insumos a esta receta.</p>' : rows.map((r, idx) => {
            const ing = ingMap.get(r.ingredientId);
            const subCost = ing ? (Number(r.qty) || 0) * (Number(ing.unitCost) || 0) : 0;
            return `
              <div class="erp-recipe-row" data-idx="${idx}">
                <select class="form-select rec-ing-sel" data-idx="${idx}">
                  ${ingredients.map((i) => `
                    <option value="${escapeHtml(i.id)}" ${i.id === r.ingredientId ? 'selected' : ''}>
                      ${escapeHtml(i.name)} (${escapeHtml(i.unit)})
                    </option>
                  `).join('')}
                </select>
                <input type="number" step="0.01" min="0" class="form-input rec-qty-inp" data-idx="${idx}" value="${r.qty}" placeholder="Cant.">
                <span class="erp-recipe-cost">${formatMoney(subCost)}</span>
                <button type="button" class="prod-custom-btn" data-remove-row="${idx}" title="Quitar">&times;</button>
              </div>
            `;
          }).join('')}
        </div>

        <button type="button" class="btn-secondary" data-action="add-row" ${ingredients.length === 0 ? 'disabled' : ''}>
          + Agregar insumo a receta
        </button>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Guardar Receta</button>
        </div>
      `;
    };
    paint();

    backdrop.addEventListener('change', (e) => {
      const sel = e.target.closest('.rec-ing-sel');
      if (sel) {
        const idx = Number(sel.dataset.idx);
        rows[idx].ingredientId = sel.value;
        paint();
      }
    });

    backdrop.addEventListener('input', (e) => {
      const inp = e.target.closest('.rec-qty-inp');
      if (inp) {
        const idx = Number(inp.dataset.idx);
        rows[idx].qty = Math.max(0, Number(inp.value) || 0);
        const { cost, margin, pct } = calcTotals();
        const summary = card.querySelector('.erp-recipe-summary');
        const rowCostEl = inp.closest('.erp-recipe-row')?.querySelector('.erp-recipe-cost');
        const ing = ingMap.get(rows[idx].ingredientId);
        if (rowCostEl && ing) {
          rowCostEl.textContent = formatMoney(rows[idx].qty * (Number(ing.unitCost) || 0));
        }
        if (summary) {
          const strongs = summary.querySelectorAll('strong');
          if (strongs[0]) strongs[0].textContent = formatMoney(cost);
          if (strongs[1]) strongs[1].textContent = formatMoney(margin);
          if (strongs[2]) strongs[2].textContent = `${pct.toFixed(1)}%`;
        }
      }
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      const removeBtn = e.target.closest('[data-remove-row]');
      if (removeBtn) {
        rows.splice(Number(removeBtn.dataset.removeRow), 1);
        paint();
        return;
      }
      if (e.target.closest('[data-action="add-row"]')) {
        if (ingredients.length === 0) return;
        const usedIds = new Set(rows.map((r) => r.ingredientId));
        const nextIng = ingredients.find((i) => !usedIds.has(i.id)) || ingredients[0];
        rows.push({ ingredientId: nextIng.id, qty: 1 });
        paint();
        return;
      }
      if (e.target.closest('[data-action="save"]')) {
        backdrop.remove();
        resolve(rows.filter((r) => r.ingredientId && r.qty > 0));
      }
    });

    document.body.appendChild(backdrop);
  });
}
