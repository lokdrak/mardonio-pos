/**
 * Modales táctiles de Finanzas: Gastos, Apertura/Cierre de Caja Chica y Movimientos.
 */
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../services/finance-service.js';
import { escapeHtml, formatMoney, showToast } from '../utils/ui-utils.js';

export function openExpenseModal(expense = null) {
  return new Promise((resolve) => {
    const isEdit = Boolean(expense?.id);
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${isEdit ? 'Editar Gasto' : 'Registrar Gasto / Egreso'}</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="erp-form-grid-2">
          <div class="form-row">
            <label for="exp-cat">Categoría</label>
            <select id="exp-cat" class="form-select">
              ${EXPENSE_CATEGORIES.map((c) => `
                <option value="${c.id}" ${(expense?.category || 'otros') === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>
              `).join('')}
            </select>
          </div>
          <div class="form-row">
            <label for="exp-method">Método de pago</label>
            <select id="exp-method" class="form-select">
              ${PAYMENT_METHODS.map((m) => `
                <option value="${m}" ${(expense?.paymentMethod || 'Efectivo') === m ? 'selected' : ''}>${escapeHtml(m)}</option>
              `).join('')}
            </select>
          </div>
        </div>

        <div class="form-row">
          <label for="exp-desc">Descripción</label>
          <input id="exp-desc" type="text" class="form-input" placeholder="Ej. Balón de gas, Pago turno tarde, Alquiler" value="${escapeHtml(expense?.description || '')}">
        </div>

        <div class="form-row">
          <label for="exp-amount">Monto (S/)</label>
          <input id="exp-amount" type="number" step="0.1" min="0.1" class="form-input" value="${expense ? Number(expense.amount || 0) : ''}" placeholder="0.00">
        </div>

        <div class="form-row">
          <label for="exp-note">Nota / Comprobante (opcional)</label>
          <input id="exp-note" type="text" class="form-input" placeholder="Ej. Recibo #45 / Yape a Juan" value="${escapeHtml(expense?.note || '')}">
        </div>

        <label id="exp-cash-wrap" style="display:flex; align-items:center; gap:8px; font-size:0.86rem; cursor:pointer;">
          <input id="exp-affects-cash" type="checkbox" ${expense?.affectsCash !== false ? 'checked' : ''}>
          <span>Descontar de Caja Chica (pago en Efectivo)</span>
        </label>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">${isEdit ? 'Guardar cambios' : 'Registrar Gasto'}</button>
        </div>
      </div>
    `;

    const methodSel = backdrop.querySelector('#exp-method');
    const cashWrap = backdrop.querySelector('#exp-cash-wrap');
    const syncCashVisibility = () => {
      if (cashWrap) {
        cashWrap.style.display = methodSel?.value === 'Efectivo' ? 'flex' : 'none';
      }
    };
    syncCashVisibility();
    methodSel?.addEventListener('change', syncCashVisibility);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      if (e.target.closest('[data-action="save"]')) {
        const description = backdrop.querySelector('#exp-desc')?.value.trim();
        const amount = Number(backdrop.querySelector('#exp-amount')?.value) || 0;
        if (!description) {
          showToast('Ingresa una descripción para el gasto', 'error');
          return;
        }
        if (amount <= 0) {
          showToast('El monto debe ser mayor a cero', 'error');
          return;
        }
        const paymentMethod = methodSel?.value || 'Efectivo';
        const payload = {
          ...(expense || {}),
          category: backdrop.querySelector('#exp-cat')?.value || 'otros',
          paymentMethod,
          description,
          amount,
          note: backdrop.querySelector('#exp-note')?.value.trim() || '',
          affectsCash: paymentMethod === 'Efectivo'
            ? Boolean(backdrop.querySelector('#exp-affects-cash')?.checked)
            : false,
        };
        backdrop.remove();
        resolve(payload);
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openCashOpenModal() {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Abrir Caja Chica</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="form-row">
          <label for="cash-open-amount">Monto inicial / sencillo en caja (S/)</label>
          <input id="cash-open-amount" type="number" step="0.5" min="0" class="form-input" value="100.00">
        </div>

        <div class="form-row">
          <label for="cash-open-note">Nota de apertura (opcional)</label>
          <input id="cash-open-note" type="text" class="form-input" placeholder="Ej. Turno mañana / Responsable">
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Abrir Caja</button>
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
        const openingAmount = Math.max(0, Number(backdrop.querySelector('#cash-open-amount')?.value) || 0);
        const note = backdrop.querySelector('#cash-open-note')?.value.trim() || '';
        backdrop.remove();
        resolve({ openingAmount, note });
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openCashMovementModal() {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Movimiento de Caja Chica</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="erp-form-grid-2">
          <div class="form-row">
            <label for="cmov-type">Tipo</label>
            <select id="cmov-type" class="form-select">
              <option value="entrada">Entrada de efectivo (+)</option>
              <option value="salida">Salida / Retiro (-)</option>
            </select>
          </div>
          <div class="form-row">
            <label for="cmov-amount">Monto (S/)</label>
            <input id="cmov-amount" type="number" step="0.5" min="0.1" class="form-input" placeholder="0.00">
          </div>
        </div>

        <div class="form-row">
          <label for="cmov-reason">Motivo</label>
          <input id="cmov-reason" type="text" class="form-input" placeholder="Ej. Cambio sencillo, Retiro del jefe, Pago taxi">
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Registrar</button>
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
        const amount = Number(backdrop.querySelector('#cmov-amount')?.value) || 0;
        const reason = backdrop.querySelector('#cmov-reason')?.value.trim() || '';
        if (amount <= 0) {
          showToast('Ingresa un monto mayor a cero', 'error');
          return;
        }
        backdrop.remove();
        resolve({
          type: backdrop.querySelector('#cmov-type')?.value || 'entrada',
          amount,
          reason,
        });
      }
    });

    document.body.appendChild(backdrop);
  });
}

export function openCashCloseModal(status) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Arqueo y Cierre de Caja</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div class="erp-arqueo-breakdown">
          <div><span>Apertura</span><strong>${formatMoney(status.openingAmount)}</strong></div>
          <div><span>+ Ventas en Efectivo</span><strong>${formatMoney(status.cashSales)}</strong></div>
          <div><span>+ Entradas manuales</span><strong>${formatMoney(status.manualIn)}</strong></div>
          <div><span>- Salidas manuales</span><strong>${formatMoney(status.manualOut)}</strong></div>
          <div><span>- Gastos en Efectivo</span><strong>${formatMoney(status.cashExpenses)}</strong></div>
          <div class="erp-arqueo-total"><span>Efectivo esperado</span><strong>${formatMoney(status.expectedCash)}</strong></div>
        </div>

        <div class="form-row">
          <label for="cash-counted">Efectivo real contado en caja (S/)</label>
          <input id="cash-counted" type="number" step="0.1" min="0" class="form-input" value="${status.expectedCash.toFixed(2)}">
        </div>

        <div id="cash-diff-banner" class="cash-change-banner" style="color:var(--table-served-accent);">
          Cuadre exacto: S/ 0.00
        </div>

        <div class="form-row">
          <label for="cash-close-note">Observación de cierre (opcional)</label>
          <input id="cash-close-note" type="text" class="form-input" placeholder="Ej. Todo conforme / faltó sencillo">
        </div>

        <div style="display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" class="btn-secondary" data-action="cancel">Cancelar</button>
          <button type="button" class="btn-primary" data-action="save">Cerrar Caja</button>
        </div>
      </div>
    `;

    const countedInput = backdrop.querySelector('#cash-counted');
    const diffBanner = backdrop.querySelector('#cash-diff-banner');

    countedInput?.addEventListener('input', () => {
      const counted = Number(countedInput.value) || 0;
      const diff = counted - status.expectedCash;
      if (!diffBanner) return;
      if (Math.abs(diff) < 0.01) {
        diffBanner.style.color = 'var(--table-served-accent)';
        diffBanner.textContent = 'Cuadre exacto: S/ 0.00';
      } else if (diff > 0) {
        diffBanner.style.color = 'var(--gold-bright)';
        diffBanner.textContent = `Sobrante: +${formatMoney(diff)}`;
      } else {
        diffBanner.style.color = 'var(--table-alert)';
        diffBanner.textContent = `Faltante: -${formatMoney(Math.abs(diff))}`;
      }
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      if (e.target.closest('[data-action="save"]')) {
        const countedCash = Math.max(0, Number(countedInput?.value) || 0);
        const note = backdrop.querySelector('#cash-close-note')?.value.trim() || '';
        backdrop.remove();
        resolve({ countedCash, note });
      }
    });

    document.body.appendChild(backdrop);
  });
}
