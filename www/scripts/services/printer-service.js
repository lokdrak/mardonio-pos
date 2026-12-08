/**
 * Servicio puente de impresión LAN TCP:9100 (Capacitor nativo + simulación web).
 */
import { getSettings } from './db-service.js';
import { escapeHtml, showToast } from '../utils/ui-utils.js';

function getNativeLanPlugin() {
  return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LanPrinter
    ? window.Capacitor.Plugins.LanPrinter
    : null;
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function isNativePrinterAvailable() {
  return Boolean(getNativeLanPlugin());
}

export function showTicketPreviewModal(title, previewLines) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const text = (previewLines || []).join('\n');
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="modal-close-btn" data-close="1">&times;</button>
      </div>
      <p style="margin:0; font-size:0.8rem; color:var(--muted);">
        Modo navegador web: en la tablet Lenovo Tab One (APK) esto se enviará directo a la impresora térmica por LAN.
      </p>
      <div class="ticket-paper">${escapeHtml(text)}</div>
      <button type="button" class="btn-primary" data-close="1">Cerrar vista previa</button>
    </div>
  `;
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-close]')) {
      backdrop.remove();
    }
  });
  document.body.appendChild(backdrop);
}

export async function printEscPosPayload(payload, previewTitle = 'Vista previa de ticket') {
  const settings = await getSettings();
  const plugin = getNativeLanPlugin();

  if (!plugin) {
    showTicketPreviewModal(previewTitle, payload.previewLines);
    return { printed: false, simulated: true };
  }

  try {
    const dataBase64 = uint8ToBase64(payload.bytes);
    await plugin.sendRaw({
      host: settings.printerHost,
      port: Number(settings.printerPort) || 9100,
      dataBase64,
      timeoutMs: 4500,
    });
    return { printed: true, simulated: false };
  } catch (err) {
    const msg = err && err.message ? err.message : 'No se pudo conectar a la impresora LAN';
    showToast(`Error impresora: ${msg}`, 'error', 3800);
    showTicketPreviewModal(`${previewTitle} (Respaldo)`, payload.previewLines);
    return { printed: false, simulated: false, error: msg };
  }
}

export async function testPrinterConnection(host, port) {
  const plugin = getNativeLanPlugin();
  if (!plugin) {
    return {
      reachable: false,
      simulated: true,
      message: 'En navegador web no hay socket TCP; prueba desde el APK en la tablet.',
    };
  }
  const res = await plugin.testConnection({
    host,
    port: Number(port) || 9100,
    timeoutMs: 3000,
  });
  return res;
}
