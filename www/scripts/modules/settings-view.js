/**
 * Vista Ajustes: Impresora LAN, cronómetros/alertas de salón y edición rápida de carta.
 */
import { MENU_CATEGORIES } from '../data/menu-seed.js';
import { playKitchenAlert, playWaitAlert } from '../services/alarm-service.js';
import { getAll, getSettings, putRecord, saveSettings } from '../services/db-service.js';
import { buildTestTicket } from '../services/escpos-builder.js';
import { printEscPosPayload, testPrinterConnection } from '../services/printer-service.js';
import { escapeHtml, formatMoney, showToast } from '../utils/ui-utils.js';

export async function renderSettingsView({ container, onThemeChange, onSettingsUpdated }) {
  const [settings, menuItems] = await Promise.all([getSettings(), getAll('menu_items')]);

  container.innerHTML = `
    <div class="panel-grid">
      <div class="card-box">
        <h3>Impresora Térmica LAN</h3>
        <div class="form-row">
          <label for="cfg-host">IP de la impresora en la red Wi-Fi / LAN</label>
          <input id="cfg-host" type="text" class="form-input" value="${escapeHtml(settings.printerHost)}">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-row">
            <label for="cfg-port">Puerto TCP</label>
            <input id="cfg-port" type="number" class="form-input" value="${Number(settings.printerPort) || 9100}">
          </div>
          <div class="form-row">
            <label for="cfg-paper">Ancho de papel</label>
            <select id="cfg-paper" class="form-input">
              <option value="80" ${Number(settings.paperWidth) === 80 ? 'selected' : ''}>80 mm (48 cols)</option>
              <option value="58" ${Number(settings.paperWidth) === 58 ? 'selected' : ''}>58 mm (32 cols)</option>
            </select>
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; margin-bottom:12px; font-size:0.88rem;">
          <input id="cfg-autocut" type="checkbox" ${settings.autoCut ? 'checked' : ''}>
          <span>Corte automático de papel al finalizar ticket</span>
        </label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <button type="button" id="btn-test-tcp" class="btn-secondary">Probar Conexión</button>
          <button type="button" id="btn-test-print" class="btn-brass">Imprimir Prueba</button>
        </div>
      </div>

      <div class="card-box">
        <h3>Salón, Cronómetros y Alertas</h3>
        <div class="form-row">
          <label for="cfg-tables">Cantidad de mesas en salón (1–20)</label>
          <input id="cfg-tables" type="number" min="1" max="20" class="form-input" value="${Number(settings.tableCount) || 8}">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-row">
            <label for="cfg-wait-min">Alerta sin atender (min)</label>
            <input id="cfg-wait-min" type="number" min="1" max="60" class="form-input" value="${Number(settings.warnWaitMinutes) || 3}">
          </div>
          <div class="form-row">
            <label for="cfg-kitchen-min">Alerta demora cocina (min)</label>
            <input id="cfg-kitchen-min" type="number" min="1" max="90" class="form-input" value="${Number(settings.warnKitchenMinutes) || 12}">
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; font-size:0.88rem;">
          <input id="cfg-sound" type="checkbox" ${settings.soundEnabled ? 'checked' : ''}>
          <span>Activar alertas sonoras en tablet</span>
        </label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
          <button type="button" id="btn-sound-wait" class="btn-secondary">Probar Alerta Mesa</button>
          <button type="button" id="btn-sound-kitchen" class="btn-secondary">Probar Alerta Cocina</button>
        </div>
        <button type="button" id="btn-save-settings" class="btn-primary" style="width:100%;">Guardar Configuración</button>
      </div>

      <div class="card-box" style="grid-column: 1 / -1;">
        <h3>Carta Rápida (Disponibilidad y Precios)</h3>
        <div style="display:grid; grid-template-columns:2fr 1fr 1fr auto; gap:8px; margin-bottom:12px;">
          <input id="new-prod-name" type="text" class="form-input" placeholder="Nuevo plato o bebida">
          <input id="new-prod-price" type="number" step="0.5" min="0" class="form-input" placeholder="Precio S/">
          <select id="new-prod-cat" class="form-input">
            ${MENU_CATEGORIES.filter((c) => c.id !== 'todos').map((c) => `<option value="${c.id}">${c.label}</option>`).join('')}
          </select>
          <button type="button" id="btn-add-prod" class="btn-primary">Agregar</button>
        </div>

        <div class="sales-list">
          ${menuItems.map((m) => `
            <div class="menu-admin-row">
              <div>
                <strong>${escapeHtml(m.name)}</strong>
                <span style="font-size:0.78rem; color:var(--muted); margin-left:6px;">${formatMoney(m.price)}</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <input type="number" step="0.5" min="0" class="form-input" style="width:88px; padding:6px 8px;"
                  value="${Number(m.price).toFixed(2)}" data-edit-price="${escapeHtml(m.id)}">
                <button type="button" class="prod-custom-btn" data-toggle-avail="${escapeHtml(m.id)}">
                  ${m.available === false ? 'Agotado' : 'Disponible'}
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  const collectSettingsFromForm = () => ({
    ...settings,
    printerHost: container.querySelector('#cfg-host').value.trim() || '192.168.1.200',
    printerPort: Number(container.querySelector('#cfg-port').value) || 9100,
    paperWidth: Number(container.querySelector('#cfg-paper').value) || 80,
    autoCut: container.querySelector('#cfg-autocut').checked,
    tableCount: Number(container.querySelector('#cfg-tables').value) || 8,
    warnWaitMinutes: Number(container.querySelector('#cfg-wait-min').value) || 3,
    warnKitchenMinutes: Number(container.querySelector('#cfg-kitchen-min').value) || 12,
    soundEnabled: container.querySelector('#cfg-sound').checked,
  });

  container.onchange = async (e) => {
    const priceInput = e.target.closest('[data-edit-price]');
    if (priceInput) {
      const item = menuItems.find((m) => m.id === priceInput.dataset.editPrice);
      if (!item) return;
      item.price = Math.max(0, Number(priceInput.value) || 0);
      await putRecord('menu_items', item);
      showToast(`Precio actualizado: ${item.name}`);
    }
  };

  container.onclick = async (e) => {
    if (e.target.closest('#btn-sound-wait')) {
      playWaitAlert();
      return;
    }
    if (e.target.closest('#btn-sound-kitchen')) {
      playKitchenAlert();
      return;
    }

    if (e.target.closest('#btn-save-settings')) {
      const updated = await saveSettings(collectSettingsFromForm());
      onSettingsUpdated(updated);
      showToast('Configuración guardada');
      return;
    }

    if (e.target.closest('#btn-test-tcp')) {
      const updated = await saveSettings(collectSettingsFromForm());
      onSettingsUpdated(updated);
      try {
        const res = await testPrinterConnection(updated.printerHost, updated.printerPort);
        if (res.simulated) {
          showToast(res.message, 'info', 3500);
        } else if (res.reachable) {
          showToast(`Impresora conectada (${res.latencyMs || 0} ms)`);
        } else {
          showToast('Impresora no responde en esa IP/puerto', 'error');
        }
      } catch (err) {
        showToast(err?.message || 'Error probando conexión', 'error');
      }
      return;
    }

    if (e.target.closest('#btn-test-print')) {
      const updated = await saveSettings(collectSettingsFromForm());
      onSettingsUpdated(updated);
      const payload = buildTestTicket({
        printerHost: updated.printerHost,
        printerPort: updated.printerPort,
        paperWidth: updated.paperWidth,
        autoCut: updated.autoCut,
      });
      await printEscPosPayload(payload, 'Ticket de Prueba LAN');
      return;
    }

    if (e.target.closest('#btn-add-prod')) {
      const name = container.querySelector('#new-prod-name').value.trim();
      const price = Number(container.querySelector('#new-prod-price').value) || 0;
      const category = container.querySelector('#new-prod-cat').value;
      if (!name || price <= 0) {
        showToast('Ingresa nombre y precio mayor a 0', 'error');
        return;
      }
      const newProd = {
        id: `custom-${Date.now()}`,
        name,
        price,
        category,
        available: true,
        optionGroup: '',
      };
      await putRecord('menu_items', newProd);
      showToast(`Agregado: ${name}`);
      await renderSettingsView({ container, onThemeChange, onSettingsUpdated });
      return;
    }

    const toggleBtn = e.target.closest('[data-toggle-avail]');
    if (toggleBtn) {
      const item = menuItems.find((m) => m.id === toggleBtn.dataset.toggleAvail);
      if (!item) return;
      item.available = item.available === false;
      await putRecord('menu_items', item);
      showToast(`${item.name}: ${item.available ? 'Disponible' : 'Agotado'}`);
      await renderSettingsView({ container, onThemeChange, onSettingsUpdated });
    }
  };
}
