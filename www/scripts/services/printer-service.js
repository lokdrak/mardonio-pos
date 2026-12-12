/**
 * Servicio puente de impresión ESC/POS: RawBT (Base64 URI) y LAN TCP:9100 (Capacitor).
 */
import { getSettings } from './db-service.js';
import { escapeHtml, showToast } from '../utils/ui-utils.js';

function getNativeLanPlugin() {
  return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LanPrinter
    ? window.Capacitor.Plugins.LanPrinter
    : null;
}

function isAndroidDevice() {
  return /android/i.test(navigator.userAgent || '');
}

export function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function sendViaRawBT(bytes) {
  const dataBase64 = uint8ToBase64(bytes);
  window.location.href = `rawbt:base64,${dataBase64}`;
  return dataBase64;
}

export function isNativePrinterAvailable() {
  return Boolean(getNativeLanPlugin());
}

export function showTicketPreviewModal(title, previewLines, bytes = null) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const text = (previewLines || []).join('\n');
  const rawbtBtn = bytes
    ? '<button type="button" class="btn-brass" data-send-rawbt="1">Enviar a RawBT</button>'
    : '';
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="modal-close-btn" data-close="1">&times;</button>
      </div>
      <p style="margin:0; font-size:0.8rem; color:var(--muted);">
        Vista previa ESC/POS. En tablet Android con RawBT instalado se imprime automáticamente.
      </p>
      <div class="ticket-paper">${escapeHtml(text)}</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        ${rawbtBtn}
        <button type="button" class="btn-primary" style="flex:1;" data-close="1">Cerrar vista previa</button>
      </div>
    </div>
  `;
  backdrop.addEventListener('click', (e) => {
    if (e.target.closest('[data-send-rawbt]') && bytes) {
      sendViaRawBT(bytes);
      showToast('Enviado a RawBT');
      backdrop.remove();
      return;
    }
    if (e.target === backdrop || e.target.closest('[data-close]')) {
      backdrop.remove();
    }
  });
  document.body.appendChild(backdrop);
}

export async function printEscPosPayload(payload, options = 'Vista previa') {
  const settings = await getSettings();
  const opts = typeof options === 'string'
    ? { target: 'kitchen', previewTitle: options }
    : { target: 'kitchen', previewTitle: 'Vista previa', ...options };

  const isReceipt = opts.target === 'receipt';
  const targetLabel = isReceipt ? 'Recepción' : 'Cocina';
  const mode = opts.mode || settings.printerMode || 'rawbt';

  if (mode === 'rawbt') {
    if (isAndroidDevice() || Boolean(window.Capacitor)) {
      sendViaRawBT(payload.bytes);
      showToast(`Imprimiendo vía RawBT (${targetLabel})`);
      return { printed: true, simulated: false, via: 'rawbt' };
    }
    showTicketPreviewModal(`${opts.previewTitle} (${targetLabel} · RawBT)`, payload.previewLines, payload.bytes);
    return { printed: false, simulated: true, via: 'preview' };
  }

  const host = isReceipt ? settings.receiptPrinterHost : settings.kitchenPrinterHost;
  const port = Number(isReceipt ? settings.receiptPrinterPort : settings.kitchenPrinterPort) || 9100;
  const plugin = getNativeLanPlugin();
  if (!plugin) {
    showTicketPreviewModal(`${opts.previewTitle} (${targetLabel})`, payload.previewLines, payload.bytes);
    return { printed: false, simulated: true, via: 'preview' };
  }

  try {
    const dataBase64 = uint8ToBase64(payload.bytes);
    await plugin.sendRaw({
      host,
      port,
      dataBase64,
      timeoutMs: 4500,
    });
    return { printed: true, simulated: false, via: 'lan' };
  } catch (err) {
    const msg = err && err.message ? err.message : `No se pudo conectar a ${targetLabel}`;
    showToast(`Error impresora ${targetLabel}: ${msg}`, 'error', 3800);
    showTicketPreviewModal(`${opts.previewTitle} (${targetLabel} · Respaldo)`, payload.previewLines, payload.bytes);
    return { printed: false, simulated: false, error: msg };
  }
}

export async function testPrinterConnection(host, port) {
  const plugin = getNativeLanPlugin();
  if (!plugin) {
    return {
      reachable: false,
      simulated: true,
      message: 'En navegador web no hay socket TCP; prueba desde el APK en la tablet/teléfono.',
    };
  }
  return plugin.testConnection({
    host,
    port: Number(port) || 9100,
    timeoutMs: 3000,
  });
}
