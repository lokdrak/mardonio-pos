/**
 * Modal táctil de personalización de plato y nota para cocina.
 */
import { OPTION_PRESETS } from '../data/menu-seed.js';
import { escapeHtml, formatMoney } from '../utils/ui-utils.js';

export function buildDefaultOptions(optionGroup) {
  const groups = OPTION_PRESETS[optionGroup] || [];
  return groups.map((g) => ({
    id: g.id,
    label: g.label,
    value: g.default || g.choices[0],
  }));
}

export function openCustomizeModal({ item, existingOrderItem = null }) {
  return new Promise((resolve) => {
    const groups = OPTION_PRESETS[item.optionGroup] || [];
    const currentOpts = existingOrderItem && Array.isArray(existingOrderItem.options)
      ? existingOrderItem.options
      : buildDefaultOptions(item.optionGroup);

    const selectedMap = new Map(currentOpts.map((o) => [o.id, o.value]));
    let noteValue = existingOrderItem ? (existingOrderItem.note || '') : '';
    let qtyValue = existingOrderItem ? (Number(existingOrderItem.qty) || 1) : 1;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const renderGroupsHtml = () => groups.map((g) => {
      const currentVal = selectedMap.get(g.id) || g.default || g.choices[0];
      const chips = g.choices.map((c) => `
        <button type="button" class="option-chip ${c === currentVal ? 'active' : ''}"
          data-group="${escapeHtml(g.id)}" data-choice="${escapeHtml(c)}">
          ${escapeHtml(c)}
        </button>
      `).join('');
      return `
        <div class="option-group-block">
          <div class="option-group-label">${escapeHtml(g.label)}</div>
          <div class="option-chips-wrap">${chips}</div>
        </div>
      `;
    }).join('');

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>${escapeHtml(item.name)}</h3>
            <span style="font-size:0.82rem; color:var(--muted);">${formatMoney(item.price)} c/u</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div id="custom-groups-container">${renderGroupsHtml()}</div>

        <div class="form-row">
          <label for="custom-note-input">Nota para cocina (opcional)</label>
          <input id="custom-note-input" type="text" class="form-input"
            placeholder="Ej. sin cebolla, pan bien crocante..." value="${escapeHtml(noteValue)}">
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
          <span style="font-weight:700; font-size:0.9rem;">Cantidad</span>
          <div class="qty-stepper">
            <button type="button" class="qty-btn" data-qty="-1">−</button>
            <strong id="custom-qty-val">${qtyValue}</strong>
            <button type="button" class="qty-btn" data-qty="1">+</button>
          </div>
        </div>

        <button type="button" class="btn-primary" data-action="save">
          ${existingOrderItem ? 'Guardar cambios' : 'Agregar a comanda'}
        </button>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        backdrop.remove();
        resolve(null);
        return;
      }
      const chip = e.target.closest('.option-chip');
      if (chip) {
        selectedMap.set(chip.dataset.group, chip.dataset.choice);
        backdrop.querySelector('#custom-groups-container').innerHTML = renderGroupsHtml();
        return;
      }
      const qtyBtn = e.target.closest('[data-qty]');
      if (qtyBtn) {
        qtyValue = Math.max(1, qtyValue + Number(qtyBtn.dataset.qty));
        backdrop.querySelector('#custom-qty-val').textContent = String(qtyValue);
        return;
      }
      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;
      if (actionBtn.dataset.action === 'cancel') {
        backdrop.remove();
        resolve(null);
      } else if (actionBtn.dataset.action === 'save') {
        const noteInput = backdrop.querySelector('#custom-note-input');
        const options = groups.map((g) => ({
          id: g.id,
          label: g.label,
          value: selectedMap.get(g.id) || g.default || g.choices[0],
        }));
        backdrop.remove();
        resolve({
          qty: qtyValue,
          options,
          note: noteInput ? noteInput.value.trim() : '',
        });
      }
    });

    document.body.appendChild(backdrop);
  });
}
