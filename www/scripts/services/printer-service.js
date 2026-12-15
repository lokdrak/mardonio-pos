/**
 * Servicio puente de impresión ESC/POS por red LAN TCP:9100 (Capacitor).
 */
import { getSettings } from './db-service.js';
import { escapeHtml, showToast } from '../utils/ui-utils.js';

function getNativeLanPlugin() {
  return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LanPrinter
    ? window.Capacitor.Plugins.LanPrinter
    : null;
}

export function uint8ToBase64(bytes) {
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

export function showTicketPreviewModal(title, previewLines, { onRetry = null, onRetrySuccess = null } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const text = (previewLines || []).join('\n');
  const retryBtn = typeof onRetry === 'function'
    ? '<button type="button" class="btn-brass" data-retry-lan="1">Reintentar Impresión LAN</button>'
    : '';
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="modal-close-btn" data-close="1">&times;</button>
      </div>
      <p style="margin:0; font-size:0.8rem; color:var(--muted);">
        Vista previa ESC/POS (LAN TCP:9100). En APK Android se imprime directo a la impresora térmica.
      </p>
      <div class="ticket-paper">${escapeHtml(text)}</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        ${retryBtn}
        <button type="button" class="btn-primary" style="flex:1;" data-close="1">Cerrar vista previa</button>
      </div>
    </div>
  `;
  backdrop.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-retry-lan]');
    if (btn && typeof onRetry === 'function') {
      btn.disabled = true;
      btn.textContent = 'Reintentando...';
      const res = await onRetry();
      if (res && res.printed) {
        if (typeof onRetrySuccess === 'function') await onRetrySuccess(res);
        showToast(`Impresión enviada (${title})`);
        backdrop.remove();
      } else {
        btn.disabled = false;
        btn.textContent = 'Reintentar Impresión LAN';
      }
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
  const host = isReceipt ? settings.receiptPrinterHost : settings.kitchenPrinterHost;
  const port = Number(isReceipt ? settings.receiptPrinterPort : settings.kitchenPrinterPort) || 9100;
  const plugin = getNativeLanPlugin();

  if (!plugin) {
    showTicketPreviewModal(`${opts.previewTitle} (${targetLabel})`, payload.previewLines);
    return { printed: false, simulated: true, via: 'preview' };
  }

  const dataBase64 = uint8ToBase64(payload.bytes);
  const attemptSend = async () => {
    try {
      await plugin.sendRaw({
        host,
        port,
        dataBase64,
        timeoutMs: 3000,
        retries: 3,
      });
      return { printed: true, simulated: false, via: 'lan' };
    } catch (err) {
      const msg = err && err.message ? err.message : `No se pudo conectar a ${targetLabel}`;
      showToast(`Error impresora ${targetLabel}: ${msg}`, 'error', 3800);
      return { printed: false, simulated: false, error: msg };
    }
  };

  const result = await attemptSend();
  if (!result.printed) {
    showTicketPreviewModal(
      `${opts.previewTitle} (${targetLabel} · Respaldo)`,
      payload.previewLines,
      { onRetry: attemptSend, onRetrySuccess: opts.onRetrySuccess || null },
    );
  }
  return result;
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
