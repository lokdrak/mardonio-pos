/**
 * Modales táctiles para editar/eliminar productos de la carta y gestionar stock rápido (Agotado).
 */
import { MENU_CATEGORIES, OPTION_PRESETS } from '../data/menu-seed.js';
import { escapeHtml, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';

export function openMenuEditorModal({ item }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const categories = MENU_CATEGORIES.filter((c) => c.id !== 'todos');
    const optionKeys = Object.keys(OPTION_PRESETS);

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>Editar Producto</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Actualiza datos de la carta o elimínalo</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="form-row">
          <label for="edit-prod-name">Nombre del producto</label>
          <input id="edit-prod-name" type="text" class="form-input" value="${escapeHtml(item.name || '')}">
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-row">
            <label for="edit-prod-price">Precio (S/)</label>
            <input id="edit-prod-price" type="number" step="0.5" min="0" class="form-input"
              value="${Number(item.price || 0).toFixed(2)}">
          </div>
          <div class="form-row">
            <label for="edit-prod-cat">Categoría</label>
            <select id="edit-prod-cat" class="form-input">
              ${categories.map((c) => `
                <option value="${escapeHtml(c.id)}" ${item.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>
              `).join('')}
            </select>
          </div>
        </div>

        <div class="form-row">
          <label for="edit-prod-opt">Grupo de opciones</label>
          <select id="edit-prod-opt" class="form-input">
            <option value="" ${!item.optionGroup ? 'selected' : ''}>Sin opciones</option>
            ${optionKeys.map((k) => `
              <option value="${escapeHtml(k)}" ${item.optionGroup === k ? 'selected' : ''}>${escapeHtml(k)}</option>
            `).join('')}
          </select>
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:0.88rem; cursor:pointer;">
          <input id="edit-prod-avail" type="checkbox" ${item.available !== false ? 'checked' : ''}>
          <span>Producto disponible en carta</span>
        </label>

        <div style="display:flex; gap:10px; justify-content:space-between; margin-top:4px;">
          <button type="button" class="btn-danger" data-action="delete">Eliminar</button>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
            <button type="button" class="btn-primary" data-action="save">Guardar</button>
          </div>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', async (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }

      if (e.target.closest('[data-action="delete"]')) {
        const ok = await showConfirmModal({
          title: 'Eliminar producto',
          message: `¿Seguro que deseas eliminar "${item.name}" de la carta?`,
          confirmText: 'Sí, eliminar',
          danger: true,
        });
        if (!ok) return;
        backdrop.remove();
        resolve({ action: 'delete', id: item.id });
        return;
      }

      if (e.target.closest('[data-action="save"]')) {
        const name = backdrop.querySelector('#edit-prod-name').value.trim();
        const price = Number(backdrop.querySelector('#edit-prod-price').value) || 0;
        const category = backdrop.querySelector('#edit-prod-cat').value;
        const optionGroup = backdrop.querySelector('#edit-prod-opt').value;
        const available = backdrop.querySelector('#edit-prod-avail').checked;

        if (!name || price <= 0) {
          showToast('Ingresa nombre y precio mayor a 0', 'error');
          return;
        }
        backdrop.remove();
        resolve({
          action: 'save',
          item: { ...item, name, price, category, optionGroup, available },
        });
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openQuickStockModal({ menuItems = [], onToggle }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    let query = '';

    const normalize = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>Control Rápido de Stock</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Toca un producto para marcar Disponible / Agotado</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="close">&times;</button>
        </div>

        <input id="stock-search-input" type="search" class="form-input" placeholder="Buscar producto..." autocomplete="off">
        <div id="stock-list-wrap" class="stock-items-list"></div>

        <button type="button" class="btn-primary" data-action="close">Listo</button>
      </div>
    `;

    const listWrap = backdrop.querySelector('#stock-list-wrap');
    const searchInput = backdrop.querySelector('#stock-search-input');

    const renderList = () => {
      const q = normalize(query);
      const filtered = q ? menuItems.filter((m) => normalize(m.name).includes(q)) : menuItems;
      listWrap.innerHTML = filtered.map((m) => {
        const isAvail = m.available !== false;
        return `
          <button type="button" class="stock-item-row ${isAvail ? '' : 'is-out'}" data-stock-id="${escapeHtml(m.id)}">
            <div>
              <strong>${escapeHtml(m.name)}</strong>
              <span>${formatMoney(m.price)}</span>
            </div>
            <span class="order-item-tag ${isAvail ? 'sent' : 'pending'}">${isAvail ? 'Disponible' : 'Agotado'}</span>
          </button>
        `;
      }).join('') || '<p style="color:var(--muted); text-align:center;">No hay coincidencias.</p>';
    };

    renderList();

    searchInput.addEventListener('input', (e) => {
      query = e.target.value;
      renderList();
    });

    backdrop.addEventListener('click', async (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="close"]')) {
        backdrop.remove();
        resolve();
        return;
      }

      const rowBtn = e.target.closest('[data-stock-id]');
      if (rowBtn) {
        const target = menuItems.find((m) => m.id === rowBtn.dataset.stockId);
        if (!target) return;
        target.available = target.available === false;
        if (onToggle) await onToggle(target);
        renderList();
      }
    });

    document.body.appendChild(backdrop);
  });
}
