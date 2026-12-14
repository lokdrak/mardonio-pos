/**
 * Vista principal de Inventario: Insumos, Recetas por producto y Kardex de movimientos.
 */
import { getAll } from '../services/db-service.js';
import {
  deleteIngredient,
  getIngredients,
  getInventoryMovements,
  getLowStockIngredients,
  getMenuWithCosts,
  getRecipes,
  INGREDIENT_CATEGORIES,
  registerPurchase,
  registerPurchaseBatch,
  registerStockAdjustment,
  saveIngredient,
  saveRecipe,
} from '../services/inventory-service.js';
import { escapeHtml, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';
import {
  openAdjustmentModal,
  openIngredientModal,
  openPurchaseModal,
  openRecipeModal,
} from './inventory-modals.js';
import { openPurchaseBatchModal } from './purchase-batch-modal.js';

let activeSubtab = 'insumos';
let searchQuery = '';
let selectedCategory = 'todas';
let onlyLowStock = false;
let kardexTypeFilter = 'todos';

function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStockBadge(ing) {
  const stock = Number(ing.stock) || 0;
  const min = Number(ing.minStock) || 0;
  if (stock <= 0) return '<span class="erp-badge badge-out">Agotado</span>';
  if (stock <= min) return '<span class="erp-badge badge-low">Stock bajo</span>';
  return '<span class="erp-badge badge-ok">OK</span>';
}

function renderInsumosListHtml(ingredients) {
  const q = searchQuery.trim().toLowerCase();
  const filtered = ingredients.filter((ing) => {
    if (selectedCategory !== 'todas' && ing.category !== selectedCategory) return false;
    if (onlyLowStock && (Number(ing.stock) || 0) > (Number(ing.minStock) || 0)) return false;
    if (q && !String(ing.name || '').toLowerCase().includes(q)) return false;
    return true;
  });

  if (filtered.length === 0) {
    return '<p style="color:var(--muted); margin:12px 0;">No hay insumos que coincidan. Usa "+ Nuevo Insumo" o "🛒 Compra Rápida" para comenzar.</p>';
  }

  return `
    <div class="erp-list">
      ${filtered.map((ing) => {
        const stockVal = (Number(ing.stock) || 0) * (Number(ing.unitCost) || 0);
        return `
          <div class="erp-row-card">
            <div class="erp-row-main">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong>${escapeHtml(ing.name)}</strong>
                ${getStockBadge(ing)}
                <span class="erp-tag">${escapeHtml(ing.category)}</span>
              </div>
              <div class="erp-row-sub">
                Stock: <strong>${ing.stock} ${escapeHtml(ing.unit)}</strong> · Mín: ${ing.minStock} ${escapeHtml(ing.unit)} · Costo: S/ ${Number(ing.unitCost || 0).toFixed(4)}/${escapeHtml(ing.unit)} · Valor: ${formatMoney(stockVal)}
                ${ing.supplier ? ` · Prov: ${escapeHtml(ing.supplier)}` : ''}
              </div>
            </div>
            <div class="erp-row-actions">
              <button type="button" class="btn-secondary erp-btn-sm" data-buy-ing="${escapeHtml(ing.id)}">+ Compra</button>
              <button type="button" class="btn-secondary erp-btn-sm" data-adj-ing="${escapeHtml(ing.id)}">Merma</button>
              <button type="button" class="prod-custom-btn" data-edit-ing="${escapeHtml(ing.id)}" title="Editar">✎</button>
              <button type="button" class="prod-custom-btn" data-del-ing="${escapeHtml(ing.id)}" title="Eliminar">🗑</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderInsumosTab(ingredients) {
  return `
    <div class="card-box">
      <div class="erp-filter-bar">
        <input id="inv-search" type="search" class="form-input" placeholder="Buscar insumo..." value="${escapeHtml(searchQuery)}" style="max-width:240px;">
        <select id="inv-cat-filter" class="form-select" style="width:auto;">
          <option value="todas">Todas las categorías</option>
          ${INGREDIENT_CATEGORIES.map((c) => `
            <option value="${escapeHtml(c)}" ${selectedCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>
          `).join('')}
        </select>
        <label style="display:flex; align-items:center; gap:6px; font-size:0.86rem; cursor:pointer;">
          <input id="inv-low-only" type="checkbox" ${onlyLowStock ? 'checked' : ''}>
          <span>Solo stock bajo</span>
        </label>
      </div>
      <div id="inv-list-container">${renderInsumosListHtml(ingredients)}</div>
    </div>
  `;
}

function renderRecetasListHtml(menuWithCosts) {
  const q = searchQuery.trim().toLowerCase();
  const filtered = menuWithCosts.filter((p) => !q || String(p.name || '').toLowerCase().includes(q));
  return `
    <div class="erp-list">
      ${filtered.map((p) => `
        <div class="erp-row-card">
          <div class="erp-row-main">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong>${escapeHtml(p.name)}</strong>
              ${p.hasRecipe
                ? `<span class="erp-badge badge-ok">${p.recipe.items.length} insumo(s)</span>`
                : '<span class="erp-badge badge-low">Sin receta</span>'}
            </div>
            <div class="erp-row-sub">
              Precio: <strong>${formatMoney(p.price)}</strong>
              ${p.hasRecipe
                ? ` · Costo: <strong>${formatMoney(p.recipeCost)}</strong> · Margen: <strong style="color:${p.marginAmount >= 0 ? 'var(--table-served-accent)' : 'var(--table-alert)'};">${formatMoney(p.marginAmount)} (${p.marginPct}%)</strong>`
                : ' · Configura su receta para calcular costo y descontar stock.'}
            </div>
          </div>
          <div class="erp-row-actions">
            <button type="button" class="btn-brass erp-btn-sm" data-edit-recipe="${escapeHtml(p.id)}">
              ${p.hasRecipe ? 'Editar Receta' : '+ Armar Receta'}
            </button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderRecetasTab(menuWithCosts, ingredients) {
  return `
    <div class="card-box">
      <div class="erp-filter-bar">
        <input id="inv-search" type="search" class="form-input" placeholder="Buscar producto del menú..." value="${escapeHtml(searchQuery)}" style="max-width:280px;">
        <span style="font-size:0.84rem; color:var(--muted);">
          Cada venta descontará automáticamente los insumos de la receta configurada.
        </span>
      </div>

      ${ingredients.length === 0 ? `
        <p style="color:var(--muted); margin:10px 0;">Primero registra tus insumos en la pestaña "Insumos" para armar las recetas.</p>
      ` : ''}

      <div id="inv-list-container">${renderRecetasListHtml(menuWithCosts)}</div>
    </div>
  `;
}

function renderKardexTab(movements) {
  const typeLabels = {
    venta: 'Venta POS',
    compra: 'Compra',
    merma: 'Merma',
    ajuste: 'Ajuste',
    reversion: 'Reversión',
  };

  return `
    <div class="card-box">
      <div class="erp-filter-bar">
        ${['todos', 'venta', 'compra', 'merma', 'ajuste', 'reversion'].map((t) => `
          <button type="button" class="category-chip ${kardexTypeFilter === t ? 'active' : ''}" data-kardex-type="${t}">
            ${t === 'todos' ? 'Todos' : typeLabels[t]}
          </button>
        `).join('')}
      </div>

      ${movements.length === 0 ? '<p style="color:var(--muted); margin:12px 0;">No hay movimientos registrados todavía.</p>' : `
        <div class="erp-list">
          ${movements.map((m) => {
            const isPositive = Number(m.qtyDelta) > 0;
            return `
              <div class="erp-row-card">
                <div class="erp-row-main">
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong>${escapeHtml(m.ingredientName)}</strong>
                    <span class="erp-tag">${escapeHtml(typeLabels[m.type] || m.type)}</span>
                  </div>
                  <div class="erp-row-sub">
                    ${escapeHtml(formatDateTime(m.fecha))} · ${escapeHtml(m.note || '')}
                  </div>
                </div>
                <div style="text-align:right;">
                  <strong style="color:${isPositive ? 'var(--table-served-accent)' : 'var(--table-alert)'};">
                    ${isPositive ? '+' : ''}${m.qtyDelta} ${escapeHtml(m.unit)}
                  </strong>
                  <div style="font-size:0.78rem; color:var(--muted);">${formatMoney(m.totalCost || 0)}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;
}

export async function renderInventoryView({ container }) {
  const [ingredients, recipes, menuItems, movements] = await Promise.all([
    getIngredients(),
    getRecipes(),
    getAll('menu_items'),
    getInventoryMovements({ limit: 150, type: kardexTypeFilter }),
  ]);

  const lowStock = getLowStockIngredients(ingredients);
  const totalStockValue = ingredients.reduce(
    (sum, i) => sum + Math.max(0, Number(i.stock) || 0) * (Number(i.unitCost) || 0),
    0,
  );
  const menuWithCosts = getMenuWithCosts(menuItems, recipes, ingredients);
  const recipesCount = menuWithCosts.filter((m) => m.hasRecipe).length;

  container.innerHTML = `
    <div class="erp-shell">
      <div class="card-box">
        <div class="erp-header-bar">
          <div class="erp-subtabs">
            <button type="button" class="category-chip ${activeSubtab === 'insumos' ? 'active' : ''}" data-inv-tab="insumos">Insumos (${ingredients.length})</button>
            <button type="button" class="category-chip ${activeSubtab === 'recetas' ? 'active' : ''}" data-inv-tab="recetas">Recetas (${recipesCount}/${menuItems.length})</button>
            <button type="button" class="category-chip ${activeSubtab === 'kardex' ? 'active' : ''}" data-inv-tab="kardex">Kardex</button>
          </div>
          <div class="erp-action-group">
            <button type="button" id="btn-inv-buy-batch" class="btn-primary erp-btn-sm">🛒 Compra Rápida</button>
            <button type="button" id="btn-inv-new" class="btn-brass erp-btn-sm">+ Nuevo Insumo</button>
            <button type="button" id="btn-inv-adj" class="btn-secondary erp-btn-sm">⚠ Merma / Ajuste</button>
          </div>
        </div>

        <div class="kpi-row">
          <div class="kpi-card">
            <div class="kpi-label">Insumos registrados</div>
            <div class="kpi-val">${ingredients.length}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Alertas stock bajo</div>
            <div class="kpi-val" style="color:${lowStock.length > 0 ? 'var(--table-alert)' : 'var(--table-served-accent)'};">${lowStock.length}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Valorizado en stock</div>
            <div class="kpi-val">${formatMoney(totalStockValue)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Recetas configuradas</div>
            <div class="kpi-val">${recipesCount} / ${menuItems.length}</div>
          </div>
        </div>
      </div>

      ${activeSubtab === 'insumos' ? renderInsumosTab(ingredients) : ''}
      ${activeSubtab === 'recetas' ? renderRecetasTab(menuWithCosts, ingredients) : ''}
      ${activeSubtab === 'kardex' ? renderKardexTab(movements) : ''}
    </div>
  `;

  const repaint = () => renderInventoryView({ container });

  container.oninput = (e) => {
    if (e.target.id === 'inv-search') {
      searchQuery = e.target.value;
      const listHost = container.querySelector('#inv-list-container');
      if (listHost) {
        listHost.innerHTML = activeSubtab === 'recetas'
          ? renderRecetasListHtml(menuWithCosts)
          : renderInsumosListHtml(ingredients);
      }
    }
  };

  container.onchange = (e) => {
    if (e.target.id === 'inv-cat-filter') {
      selectedCategory = e.target.value;
      repaint();
    } else if (e.target.id === 'inv-low-only') {
      onlyLowStock = e.target.checked;
      repaint();
    }
  };

  container.onclick = async (e) => {
    const tabBtn = e.target.closest('[data-inv-tab]');
    if (tabBtn) {
      activeSubtab = tabBtn.dataset.invTab;
      repaint();
      return;
    }

    const kardexBtn = e.target.closest('[data-kardex-type]');
    if (kardexBtn) {
      kardexTypeFilter = kardexBtn.dataset.kardexType;
      repaint();
      return;
    }

    if (e.target.closest('#btn-inv-new')) {
      const data = await openIngredientModal(null);
      if (!data) return;
      await saveIngredient(data);
      showToast(`Insumo "${data.name}" creado`);
      repaint();
      return;
    }

    if (e.target.closest('#btn-inv-buy-batch')) {
      const data = await openPurchaseBatchModal(ingredients);
      if (!data) return;
      const res = await registerPurchaseBatch(data);
      showToast(`Compra registrada (${res.count} ítems · ${formatMoney(res.totalCost)})`);
      repaint();
      return;
    }

    if (e.target.closest('#btn-inv-adj')) {
      const data = await openAdjustmentModal(ingredients);
      if (!data) return;
      await registerStockAdjustment(data);
      showToast('Stock actualizado');
      repaint();
      return;
    }

    const buyBtn = e.target.closest('[data-buy-ing]');
    if (buyBtn) {
      const data = await openPurchaseModal(ingredients, buyBtn.dataset.buyIng);
      if (!data) return;
      await registerPurchase(data);
      showToast('Compra registrada');
      repaint();
      return;
    }

    const adjBtn = e.target.closest('[data-adj-ing]');
    if (adjBtn) {
      const data = await openAdjustmentModal(ingredients, adjBtn.dataset.adjIng);
      if (!data) return;
      await registerStockAdjustment(data);
      showToast('Movimiento registrado');
      repaint();
      return;
    }

    const editBtn = e.target.closest('[data-edit-ing]');
    if (editBtn) {
      const ing = ingredients.find((i) => i.id === editBtn.dataset.editIng);
      if (!ing) return;
      const data = await openIngredientModal(ing);
      if (!data) return;
      await saveIngredient(data);
      showToast('Insumo actualizado');
      repaint();
      return;
    }

    const delBtn = e.target.closest('[data-del-ing]');
    if (delBtn) {
      const ing = ingredients.find((i) => i.id === delBtn.dataset.delIng);
      if (!ing) return;
      const ok = await showConfirmModal({
        title: `Eliminar ${ing.name}`,
        message: 'Se eliminará este insumo y se quitará de las recetas donde aparezca.',
        confirmText: 'Sí, eliminar',
        danger: true,
      });
      if (!ok) return;
      await deleteIngredient(ing.id);
      showToast('Insumo eliminado');
      repaint();
      return;
    }

    const recBtn = e.target.closest('[data-edit-recipe]');
    if (recBtn) {
      const prod = menuWithCosts.find((m) => m.id === recBtn.dataset.editRecipe);
      if (!prod) return;
      const items = await openRecipeModal({ product: prod, recipe: prod.recipe, ingredients });
      if (!items) return;
      await saveRecipe(prod.id, items);
      showToast(`Receta de "${prod.name}" guardada`);
      repaint();
    }
  };
}
