/**
 * Modal táctil de personalización de plato, adicionales con costo y nota para cocina.
 */
import { getPackagingAddonsForCategory, OPTION_PRESETS } from '../data/menu-seed.js';
import { escapeHtml, formatMoney } from '../utils/ui-utils.js';

export function buildDefaultOptions(optionGroup) {
  const groups = OPTION_PRESETS[optionGroup] || [];
  return groups
    .filter((g) => g.type !== 'addon')
    .map((g) => ({
      id: g.id,
      label: g.label,
      value: g.default || g.choices[0],
    }));
}

export function openCustomizeModal({ item, existingOrderItem = null, isTakeaway = false }) {
  return new Promise((resolve) => {
    const groups = [...(OPTION_PRESETS[item.optionGroup] || []), ...getPackagingAddonsForCategory(item.category)];
    const choiceGroups = groups.filter((g) => g.type !== 'addon');
    const addonGroups = groups.filter((g) => g.type === 'addon');

    const currentOpts = existingOrderItem && Array.isArray(existingOrderItem.options)
      ? existingOrderItem.options
      : buildDefaultOptions(item.optionGroup);

    const selectedMap = new Map(currentOpts.map((o) => [o.id, o.value]));
    const selectedAddons = new Set(
      addonGroups
        .filter((g) => currentOpts.some((o) => o.id === g.id)
          || (!existingOrderItem && (g.defaultSelected || (isTakeaway && g.autoSelectOnTakeaway))))
        .map((g) => g.id),
    );

    const basePrice = Number(item.price) || 0;
    const noteValue = existingOrderItem ? (existingOrderItem.note || '') : '';
    let qtyValue = existingOrderItem ? (Number(existingOrderItem.qty) || 1) : 1;

    const getAddonExtraTotal = () => addonGroups.reduce(
      (sum, g) => (selectedAddons.has(g.id) ? sum + (Number(g.extraPrice) || 0) : sum),
      0,
    );

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const renderGroupsHtml = () => {
      const choicesHtml = choiceGroups.map((g) => {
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

      const addonByLabel = new Map();
      for (const g of addonGroups) {
        const list = addonByLabel.get(g.label) || [];
        list.push(g);
        addonByLabel.set(g.label, list);
      }

      const addonsHtml = Array.from(addonByLabel.entries()).map(([label, list]) => {
        const chips = list.map((g) => {
          const isActive = selectedAddons.has(g.id);
          const priceTag = formatMoney(g.extraPrice || 0);
          return `
            <button type="button" class="option-chip addon-chip ${isActive ? 'active' : ''}"
              data-addon-id="${escapeHtml(g.id)}">
              ${isActive ? '✓' : '+'} ${escapeHtml(g.choiceLabel)} (+${escapeHtml(priceTag)})
            </button>
          `;
        }).join('');
        return `
          <div class="option-group-block">
            <div class="option-group-label">${escapeHtml(label)}</div>
            <div class="option-chips-wrap">${chips}</div>
          </div>
        `;
      }).join('');

      return `${choicesHtml}${addonsHtml}`;
    };

    const syncPriceDisplay = () => {
      const unitPrice = basePrice + getAddonExtraTotal();
      const unitEl = backdrop.querySelector('#custom-unit-price');
      const saveBtn = backdrop.querySelector('[data-action="save"]');
      if (unitEl) unitEl.textContent = `${formatMoney(unitPrice)} c/u`;
      if (saveBtn) {
        const verb = existingOrderItem ? 'Guardar cambios' : 'Agregar a comanda';
        saveBtn.textContent = `${verb} · ${formatMoney(unitPrice * qtyValue)}`;
      }
    };

    const initialUnitPrice = basePrice + getAddonExtraTotal();

    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>${escapeHtml(item.name)}</h3>
            <span id="custom-unit-price" style="font-size:0.84rem; font-weight:700; color:var(--gold-bright);">
              ${formatMoney(initialUnitPrice)} c/u
            </span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        <div id="custom-groups-container">${renderGroupsHtml()}</div>

        <div class="form-row">
          <label for="custom-note-input">Nota para cocina (opcional)</label>
          <input id="custom-note-input" type="text" class="form-input"
            placeholder="Ej. pan bien crocante, poco ají..." value="${escapeHtml(noteValue)}">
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
          ${existingOrderItem ? 'Guardar cambios' : 'Agregar a comanda'} · ${formatMoney(initialUnitPrice * qtyValue)}
        </button>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        backdrop.remove();
        resolve(null);
        return;
      }

      const addonChip = e.target.closest('[data-addon-id]');
      if (addonChip) {
        const addonId = addonChip.dataset.addonId;
        if (selectedAddons.has(addonId)) {
          selectedAddons.delete(addonId);
        } else {
          selectedAddons.add(addonId);
        }
        backdrop.querySelector('#custom-groups-container').innerHTML = renderGroupsHtml();
        syncPriceDisplay();
        return;
      }

      const chip = e.target.closest('.option-chip[data-group]');
      if (chip) {
        selectedMap.set(chip.dataset.group, chip.dataset.choice);
        backdrop.querySelector('#custom-groups-container').innerHTML = renderGroupsHtml();
        return;
      }

      const qtyBtn = e.target.closest('[data-qty]');
      if (qtyBtn) {
        qtyValue = Math.max(1, qtyValue + Number(qtyBtn.dataset.qty));
        backdrop.querySelector('#custom-qty-val').textContent = String(qtyValue);
        syncPriceDisplay();
        return;
      }

      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;
      if (actionBtn.dataset.action === 'cancel') {
        backdrop.remove();
        resolve(null);
      } else if (actionBtn.dataset.action === 'save') {
        const noteInput = backdrop.querySelector('#custom-note-input');
        const options = choiceGroups.map((g) => ({
          id: g.id,
          label: g.label,
          value: selectedMap.get(g.id) || g.default || g.choices[0],
        }));

        for (const g of addonGroups) {
          if (selectedAddons.has(g.id)) {
            const extra = Number(g.extraPrice) || 0;
            options.push({
              id: g.id,
              label: 'Adicional',
              value: `${g.choiceLabel} (+${formatMoney(extra)})`,
              extraPrice: extra,
            });
          }
        }

        const extraPrice = getAddonExtraTotal();
        backdrop.remove();
        resolve({
          qty: qtyValue,
          options,
          extraPrice,
          unitPrice: basePrice + extraPrice,
          note: noteInput ? noteInput.value.trim() : '',
        });
      }
    });

    document.body.appendChild(backdrop);
  });
}
