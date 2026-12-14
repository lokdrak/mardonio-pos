/**
 * Modal táctil para agregar o editar un adicional libre con descripción y precio al momento.
 */
import { escapeHtml, formatMoney, showToast } from '../utils/ui-utils.js';

const QUICK_AMOUNTS = [1, 2, 5, 10];

export function openCustomAddonModal({ existingOrderItem = null } = {}) {
  return new Promise((resolve) => {
    const initialName = existingOrderItem ? String(existingOrderItem.name || '') : '';
    const initialPrice = existingOrderItem ? Math.max(0, Number(existingOrderItem.price) || 0) : 0;
    const initialNote = existingOrderItem ? String(existingOrderItem.note || '') : '';
    let qtyValue = existingOrderItem ? Math.max(1, Number(existingOrderItem.qty) || 1) : 1;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const verb = existingOrderItem ? 'Guardar cambios' : 'Agregar a comanda';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>${existingOrderItem ? 'Editar adicional' : 'Adicional libre'}</h3>
            <span style="font-size:0.82rem; color:var(--muted);">Describe el cobro y define el monto</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="form-row">
          <label for="custom-addon-name">Descripción del adicional</label>
          <input id="custom-addon-name" type="text" class="form-input"
            placeholder="Ej. Porción extra, envase especial, delivery..."
            value="${escapeHtml(initialName)}" autocomplete="off">
        </div>

        <div class="form-row">
          <label for="custom-addon-price">Precio unitario (S/)</label>
          <input id="custom-addon-price" type="number" step="0.5" min="0" class="form-input"
            value="${initialPrice > 0 ? initialPrice.toFixed(2) : ''}" placeholder="0.00">
          <div class="option-chips-wrap custom-addon-quick-row">
            ${QUICK_AMOUNTS.map((amt) => `
              <button type="button" class="option-chip" data-add-amount="${amt}">+S/ ${amt}</button>
            `).join('')}
            <button type="button" class="option-chip" data-clear-amount="1">Limpiar</button>
          </div>
        </div>

        <div class="form-row">
          <label for="custom-addon-note">Nota para cocina (opcional)</label>
          <input id="custom-addon-note" type="text" class="form-input"
            placeholder="Ej. servir aparte, bien caliente..."
            value="${escapeHtml(initialNote)}" autocomplete="off">
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
          <span style="font-weight:700; font-size:0.9rem;">Cantidad</span>
          <div class="qty-stepper">
            <button type="button" class="qty-btn" data-qty="-1">−</button>
            <strong id="custom-addon-qty-val">${qtyValue}</strong>
            <button type="button" class="qty-btn" data-qty="1">+</button>
          </div>
        </div>

        <button type="button" class="btn-primary" data-action="save">
          ${verb} · ${formatMoney(initialPrice * qtyValue)}
        </button>
      </div>
    `;

    const nameInput = backdrop.querySelector('#custom-addon-name');
    const priceInput = backdrop.querySelector('#custom-addon-price');
    const noteInput = backdrop.querySelector('#custom-addon-note');
    const qtyEl = backdrop.querySelector('#custom-addon-qty-val');
    const saveBtn = backdrop.querySelector('[data-action="save"]');

    const getUnitPrice = () => Math.max(0, Number(priceInput.value) || 0);

    const syncTotal = () => {
      saveBtn.textContent = `${verb} · ${formatMoney(getUnitPrice() * qtyValue)}`;
    };

    priceInput.addEventListener('input', syncTotal);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        backdrop.remove();
        resolve(null);
        return;
      }

      const addAmtBtn = e.target.closest('[data-add-amount]');
      if (addAmtBtn) {
        const next = getUnitPrice() + Number(addAmtBtn.dataset.addAmount);
        priceInput.value = next.toFixed(2);
        syncTotal();
        return;
      }

      if (e.target.closest('[data-clear-amount]')) {
        priceInput.value = '0.00';
        syncTotal();
        return;
      }

      const qtyBtn = e.target.closest('[data-qty]');
      if (qtyBtn) {
        qtyValue = Math.max(1, qtyValue + Number(qtyBtn.dataset.qty));
        qtyEl.textContent = String(qtyValue);
        syncTotal();
        return;
      }

      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;

      if (actionBtn.dataset.action === 'cancel') {
        backdrop.remove();
        resolve(null);
      } else if (actionBtn.dataset.action === 'save') {
        const name = nameInput.value.trim();
        const unitPrice = getUnitPrice();
        if (!name || unitPrice <= 0) {
          showToast('Ingresa una descripción y un precio mayor a 0', 'error');
          if (!name) nameInput.focus();
          else priceInput.focus();
          return;
        }
        backdrop.remove();
        resolve({
          name,
          unitPrice,
          qty: qtyValue,
          note: noteInput.value.trim(),
        });
      }
    });

    document.body.appendChild(backdrop);
    setTimeout(() => {
      if (!existingOrderItem) nameInput.focus();
    }, 30);
  });
}
