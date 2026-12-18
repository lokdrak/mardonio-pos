/**
 * Vista Ajustes: 2 Impresoras LAN (Cocina + Recepción), cronómetros/alertas y carta rápida.
 */
import { APP_VERSION, MENU_CATEGORIES, OPTION_PRESETS } from '../data/menu-seed.js';
import { playKitchenAlert, playWaitAlert } from '../services/alarm-service.js';
import { exportFullBackupJson, parseAndRestoreBackupJson } from '../services/backup-service.js';
import { deleteRecord, getAll, getSettings, putRecord, saveSettings } from '../services/db-service.js';
import { buildTestTicket } from '../services/escpos-builder.js';
import { printEscPosPayload, testPrinterConnection } from '../services/printer-service.js';
import { checkForAppUpdate } from '../services/update-service.js';
import { escapeHtml, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';
import { openMenuEditorModal } from './menu-editor-modal.js';
import { openTableQrPrintModal } from './table-qr-print-modal.js';

function renderPrinterBox({ idPrefix, title, host, port, paperWidth }) {
  return `
    <div class="card-box">
      <h3>${escapeHtml(title)}</h3>
      <div class="form-row">
        <label for="${idPrefix}-host">IP en la red Wi-Fi / LAN</label>
        <input id="${idPrefix}-host" type="text" class="form-input" value="${escapeHtml(host)}">
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div class="form-row">
          <label for="${idPrefix}-port">Puerto TCP</label>
          <input id="${idPrefix}-port" type="number" class="form-input" value="${Number(port) || 9100}">
        </div>
        <div class="form-row">
          <label for="${idPrefix}-paper">Ancho papel</label>
          <select id="${idPrefix}-paper" class="form-input">
            <option value="80" ${Number(paperWidth) === 80 ? 'selected' : ''}>80 mm (48 cols)</option>
            <option value="58" ${Number(paperWidth) === 58 ? 'selected' : ''}>58 mm (32 cols)</option>
          </select>
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <button type="button" class="btn-secondary" data-test-tcp="${idPrefix}">Probar Conexión</button>
        <button type="button" class="btn-brass" data-test-print="${idPrefix}">Imprimir Prueba</button>
      </div>
    </div>
  `;
}

export async function renderSettingsView({ container, onThemeChange, onSettingsUpdated }) {
  const [settings, menuItems] = await Promise.all([getSettings(), getAll('menu_items')]);

  container.innerHTML = `
    <div class="panel-grid">
      ${renderPrinterBox({
        idPrefix: 'cfg-k',
        title: 'Impresora 1: Cocina (Comandas)',
        host: settings.kitchenPrinterHost,
        port: settings.kitchenPrinterPort,
        paperWidth: settings.kitchenPaperWidth,
      })}

      ${renderPrinterBox({
        idPrefix: 'cfg-r',
        title: 'Impresora 2: Recepción (Boletas)',
        host: settings.receiptPrinterHost,
        port: settings.receiptPrinterPort,
        paperWidth: settings.receiptPaperWidth,
      })}

      <div class="card-box">
        <h3>Salón, Cronómetros e Impresión</h3>
        <div class="form-row">
          <label for="cfg-tables">Cantidad de mesas en salón (por defecto 10)</label>
          <input id="cfg-tables" type="number" min="1" max="20" class="form-input" value="${Number(settings.tableCount) || 10}">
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
        <label style="display:flex; align-items:center; gap:8px; margin-bottom:8px; font-size:0.88rem;">
          <input id="cfg-autocut" type="checkbox" ${settings.autoCut ? 'checked' : ''}>
          <span>Corte automático de papel al finalizar ticket</span>
        </label>
        <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; font-size:0.88rem;">
          <input id="cfg-sound" type="checkbox" ${settings.soundEnabled ? 'checked' : ''}>
          <span>Activar alertas sonoras en tablet/teléfono</span>
        </label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
          <button type="button" id="btn-sound-wait" class="btn-secondary">Probar Alerta Mesa</button>
          <button type="button" id="btn-sound-kitchen" class="btn-secondary">Probar Alerta Cocina</button>
        </div>
        <button type="button" id="btn-save-settings" class="btn-primary" style="width:100%;">Guardar Configuración</button>
      </div>

      <div class="card-box" style="grid-column: 1 / -1;">
        <h3>Carta Rápida (Disponibilidad y Precios)</h3>
        <div class="new-prod-form-grid">
          <input id="new-prod-name" type="text" class="form-input" placeholder="Nuevo plato o bebida">
          <input id="new-prod-price" type="number" step="0.5" min="0" class="form-input" placeholder="Precio S/">
          <select id="new-prod-cat" class="form-input">
            ${MENU_CATEGORIES.filter((c) => c.id !== 'todos').map((c) => `<option value="${c.id}">${c.label}</option>`).join('')}
          </select>
          <select id="new-prod-opt" class="form-input">
            <option value="">Sin opciones</option>
            ${Object.keys(OPTION_PRESETS).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('')}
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
                <button type="button" class="prod-custom-btn" data-edit-prod="${escapeHtml(m.id)}">Editar</button>
                <button type="button" class="prod-custom-btn" data-toggle-avail="${escapeHtml(m.id)}">
                  ${m.available === false ? 'Agotado' : 'Disponible'}
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card-box" style="grid-column: 1 / -1;">
        <h3>QR para Mesas / Servilleteros</h3>
        <p style="margin:0 0 10px; font-size:0.84rem; color:var(--muted);">
          Genera e imprime los códigos QR con el logo de Mardonio para pegar en cada mesa o servilletero (medida ajustable en cm).
        </p>
        <button type="button" id="btn-open-table-qr-gen" class="btn-primary">Generar e Imprimir QR de Mesas</button>
      </div>

      <div class="card-box" style="grid-column: 1 / -1;">
        <h3>Respaldo y Datos Locales</h3>
        <p style="margin:0 0 10px; font-size:0.84rem; color:var(--muted);">
          Descarga una copia completa de tu carta, mesas, ventas y cortes en formato JSON o restaura un respaldo previo.
        </p>
        <div class="backup-actions-row">
          <button type="button" id="btn-export-backup" class="btn-brass">⬇ Exportar Respaldo JSON</button>
          <button type="button" id="btn-import-backup" class="btn-secondary">⬆ Restaurar Respaldo JSON</button>
          <input id="input-import-backup" type="file" accept=".json,application/json" hidden>
        </div>
      </div>

      <div class="card-box" style="grid-column: 1 / -1;">
        <h3>Actualizaciones de la App</h3>
        <p style="margin:0 0 10px; font-size:0.84rem; color:var(--muted);">
          Versión instalada: <strong>v${escapeHtml(APP_VERSION)}</strong>
        </p>
        <button type="button" id="btn-check-app-update" class="btn-secondary">Buscar actualizaciones</button>
      </div>
    </div>
  `;

  const collectSettingsFromForm = () => ({
    ...settings,
    kitchenPrinterHost: container.querySelector('#cfg-k-host').value.trim() || '192.168.1.200',
    kitchenPrinterPort: Number(container.querySelector('#cfg-k-port').value) || 9100,
    kitchenPaperWidth: Number(container.querySelector('#cfg-k-paper').value) || 80,
    receiptPrinterHost: container.querySelector('#cfg-r-host').value.trim() || '192.168.1.201',
    receiptPrinterPort: Number(container.querySelector('#cfg-r-port').value) || 9100,
    receiptPaperWidth: Number(container.querySelector('#cfg-r-paper').value) || 80,
    autoCut: container.querySelector('#cfg-autocut').checked,
    tableCount: Number(container.querySelector('#cfg-tables').value) || 10,
    warnWaitMinutes: Number(container.querySelector('#cfg-wait-min').value) || 3,
    warnKitchenMinutes: Number(container.querySelector('#cfg-kitchen-min').value) || 12,
    soundEnabled: container.querySelector('#cfg-sound').checked,
  });

  container.onchange = async (e) => {
    if (e.target.id === 'input-import-backup') {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const ok = await showConfirmModal({
        title: 'Restaurar respaldo',
        message: 'Se reemplazarán los datos locales actuales (ventas, cortes, mesas y carta) por los del archivo. ¿Deseas continuar?',
        confirmText: 'Sí, restaurar',
        danger: true,
      });
      if (!ok) return;
      try {
        const text = await file.text();
        const stats = await parseAndRestoreBackupJson(text);
        showToast(`Respaldo restaurado (${stats.salesCount} ventas · ${stats.menuCount} productos)`);
        await renderSettingsView({ container, onThemeChange, onSettingsUpdated });
      } catch (err) {
        showToast(err?.message || 'Error al restaurar respaldo', 'error', 3800);
      }
      return;
    }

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

    const tcpBtn = e.target.closest('[data-test-tcp]');
    if (tcpBtn) {
      const updated = await saveSettings(collectSettingsFromForm());
      onSettingsUpdated(updated);
      const isReceipt = tcpBtn.dataset.testTcp === 'cfg-r';
      const host = isReceipt ? updated.receiptPrinterHost : updated.kitchenPrinterHost;
      const port = isReceipt ? updated.receiptPrinterPort : updated.kitchenPrinterPort;
      try {
        const res = await testPrinterConnection(host, port);
        if (res.simulated) {
          showToast(res.message, 'info', 3500);
        } else if (res.reachable) {
          showToast(`${isReceipt ? 'Recepción' : 'Cocina'} conectada (${res.latencyMs || 0} ms)`);
        } else {
          showToast(`No responde ${host}:${port}`, 'error');
        }
      } catch (err) {
        showToast(err?.message || 'Error probando conexión', 'error');
      }
      return;
    }

    const printBtn = e.target.closest('[data-test-print]');
    if (printBtn) {
      const updated = await saveSettings(collectSettingsFromForm());
      onSettingsUpdated(updated);
      const isReceipt = printBtn.dataset.testPrint === 'cfg-r';
      const host = isReceipt ? updated.receiptPrinterHost : updated.kitchenPrinterHost;
      const port = isReceipt ? updated.receiptPrinterPort : updated.kitchenPrinterPort;
      const paperWidth = isReceipt ? updated.receiptPaperWidth : updated.kitchenPaperWidth;
      const payload = buildTestTicket({
        printerHost: host,
        printerPort: port,
        paperWidth,
        autoCut: updated.autoCut,
      });
      await printEscPosPayload(payload, {
        target: isReceipt ? 'receipt' : 'kitchen',
        previewTitle: `Prueba ${isReceipt ? 'Recepción' : 'Cocina'}`,
      });
      return;
    }

    if (e.target.closest('#btn-export-backup')) {
      const res = await exportFullBackupJson();
      showToast(`Respaldo exportado: ${res.filename}`);
      return;
    }

    if (e.target.closest('#btn-import-backup')) {
      container.querySelector('#input-import-backup')?.click();
      return;
    }

    if (e.target.closest('#btn-add-prod')) {
      const name = container.querySelector('#new-prod-name').value.trim();
      const price = Number(container.querySelector('#new-prod-price').value) || 0;
      const category = container.querySelector('#new-prod-cat').value;
      const optionGroup = container.querySelector('#new-prod-opt')?.value || '';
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
        optionGroup,
      };
      await putRecord('menu_items', newProd);
      showToast(`Agregado: ${name}`);
      await renderSettingsView({ container, onThemeChange, onSettingsUpdated });
      return;
    }

    const editProdBtn = e.target.closest('[data-edit-prod]');
    if (editProdBtn) {
      const item = menuItems.find((m) => m.id === editProdBtn.dataset.editProd);
      if (!item) return;
      const res = await openMenuEditorModal({ item });
      if (!res) return;
      if (res.action === 'delete') {
        await deleteRecord('menu_items', res.id);
        showToast(`Eliminado: ${item.name}`);
      } else if (res.action === 'save') {
        await putRecord('menu_items', res.item);
        showToast(`Actualizado: ${res.item.name}`);
      }
      await renderSettingsView({ container, onThemeChange, onSettingsUpdated });
      return;
    }

    if (e.target.closest('#btn-open-table-qr-gen')) {
      openTableQrPrintModal({ settings });
      return;
    }

    const updateBtn = e.target.closest('#btn-check-app-update');
    if (updateBtn) {
      updateBtn.disabled = true;
      updateBtn.textContent = 'Buscando...';
      try {
        await checkForAppUpdate({ silent: false, force: true });
      } finally {
        updateBtn.disabled = false;
        updateBtn.textContent = 'Buscar actualizaciones';
      }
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
