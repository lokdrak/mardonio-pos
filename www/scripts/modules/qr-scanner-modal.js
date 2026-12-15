/**
 * Modal de escaneo QR offline (cámara trasera + respaldo manual) y confirmación de carga a mesa.
 */
import { getAll, putRecord } from '../services/db-service.js';
import {
  decodeQrOrderPayload,
  getDuplicateScanInfo,
  mapQrOrderToPosItems,
  markQrScanned,
} from '../services/qr-order-codec.js';
import { escapeHtml, formatMoney, showToast } from '../utils/ui-utils.js';

let cachedJsQr = null;

async function getJsQrDecoder() {
  if (!cachedJsQr) {
    const mod = await import('../vendor/jsqr.js');
    cachedJsQr = mod.default;
  }
  return cachedJsQr;
}

function resolveTargetTable(tables, preferredId) {
  const byId = new Map(tables.map((t) => [t.id, t]));
  let candidate = byId.get(preferredId) || tables.find((t) => t.status !== 'unida') || tables[0];
  if (candidate && candidate.status === 'unida' && candidate.mergedInto) {
    candidate = byId.get(candidate.mergedInto) || candidate;
  }
  return candidate;
}

function openCameraScanModal({ initialError = '' } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card qr-scanner-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div>
            <h3>Escanear QR del cliente</h3>
            <span style="font-size:0.8rem; color:var(--muted);">Apunta al código QR en la pantalla del cliente</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="close">&times;</button>
        </div>
        <div class="qr-video-wrap">
          <video id="qr-scan-video" class="qr-video" playsinline muted autoplay></video>
          <div class="qr-scan-frame" aria-hidden="true"></div>
        </div>
        <p id="qr-scan-status" class="qr-scan-status">${escapeHtml(initialError || 'Iniciando cámara...')}</p>
        <div id="qr-manual-box" hidden>
          <div class="form-row">
            <label for="qr-manual-input">Pegar código QR (MRD1|...)</label>
            <input id="qr-manual-input" type="text" class="form-input" placeholder="MRD1|{...}">
          </div>
          <button type="button" id="qr-manual-submit" class="btn-primary" style="width:100%;">Leer código pegado</button>
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" id="qr-toggle-manual" class="btn-secondary" style="flex:1;">Pegar código</button>
          <button type="button" class="btn-secondary" data-action="close" style="flex:1;">Cancelar</button>
        </div>
      </div>
    `;

    const videoEl = backdrop.querySelector('#qr-scan-video');
    const statusEl = backdrop.querySelector('#qr-scan-status');
    const manualBoxEl = backdrop.querySelector('#qr-manual-box');
    const manualInputEl = backdrop.querySelector('#qr-manual-input');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    let stream = null;
    let timerId = null;
    let closed = false;

    const cleanup = (result) => {
      if (closed) return;
      closed = true;
      if (timerId) clearTimeout(timerId);
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
      backdrop.remove();
      resolve(result);
    };

    const startScanning = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        statusEl.textContent = 'Cámara no disponible en este navegador. Usa "Pegar código".';
        manualBoxEl.hidden = false;
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        videoEl.srcObject = stream;
        await videoEl.play();
        statusEl.textContent = 'Buscando código QR...';
      } catch {
        statusEl.textContent = 'Sin acceso a cámara. Verifica permisos o usa "Pegar código".';
        manualBoxEl.hidden = false;
        return;
      }

      const detector = 'BarcodeDetector' in window
        ? new window.BarcodeDetector({ formats: ['qr_code'] })
        : null;
      const jsQrFn = detector ? null : await getJsQrDecoder();

      const tick = async () => {
        if (closed) return;
        try {
          if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
            if (detector) {
              const codes = await detector.detect(videoEl);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                cleanup(codes[0].rawValue);
                return;
              }
            } else if (jsQrFn && ctx) {
              const w = Math.min(640, videoEl.videoWidth);
              const h = Math.round((videoEl.videoHeight / videoEl.videoWidth) * w);
              canvas.width = w;
              canvas.height = h;
              ctx.drawImage(videoEl, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const hit = jsQrFn(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
              if (hit && hit.data) {
                cleanup(hit.data);
                return;
              }
            }
          }
        } catch {
          // Ignorar errores transitorios de frame
        }
        timerId = setTimeout(tick, 180);
      };

      timerId = setTimeout(tick, 180);
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="close"]')) {
        cleanup(null);
        return;
      }
      if (e.target.closest('#qr-toggle-manual')) {
        manualBoxEl.hidden = !manualBoxEl.hidden;
        if (!manualBoxEl.hidden) manualInputEl?.focus();
        return;
      }
      if (e.target.closest('#qr-manual-submit')) {
        const val = String(manualInputEl?.value || '').trim();
        if (val) cleanup(val);
      }
    });

    document.body.appendChild(backdrop);
    startScanning();
  });
}

function openPreviewModal({ decoded, mappedItems, tables, defaultTableId }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const selectableTables = [...tables]
      .filter((t) => t.status !== 'unida')
      .sort((a, b) => (a.number || 0) - (b.number || 0));

    const qrTableId = decoded.tableNumber > 0 ? `mesa-${decoded.tableNumber}` : defaultTableId;
    const initialTable = resolveTargetTable(tables, qrTableId);
    let selectedTableId = initialTable?.id || selectableTables[0]?.id || 'mesa-1';

    const dupInfo = getDuplicateScanInfo(decoded.rid);
    const checked = mappedItems.map((it) => it.available && !it.isUnknown);

    const render = () => {
      const targetTable = selectableTables.find((t) => t.id === selectedTableId) || selectableTables[0];
      const totalSelected = mappedItems.reduce(
        (sum, it, idx) => (checked[idx] ? sum + it.price * it.qty : sum),
        0,
      );
      const selectedCount = checked.filter(Boolean).length;

      backdrop.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-header">
            <div>
              <h3>Confirmar pedido QR</h3>
              <span style="font-size:0.8rem; color:var(--muted);">Revisa los platos antes de cargarlos a la mesa</span>
            </div>
            <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
          </div>

          ${dupInfo ? `
            <div class="qr-warn-banner">
              Atención: este QR ya fue escaneado (${escapeHtml(dupInfo.tableLabel || 'hace un momento')}). Verifica para no duplicar.
            </div>
          ` : ''}

          <div class="form-row" style="margin-bottom:4px;">
            <label for="qr-target-table">Mesa destino</label>
            <select id="qr-target-table" class="form-select">
              ${selectableTables.map((t) => {
                const count = (t.items || []).reduce((n, it) => n + (Number(it.qty) || 1), 0);
                const statusTag = count > 0 ? ` (${count} ítems)` : ' (Libre)';
                return `<option value="${escapeHtml(t.id)}" ${t.id === selectedTableId ? 'selected' : ''}>${escapeHtml(t.label + statusTag)}</option>`;
              }).join('')}
            </select>
          </div>

          <div class="qr-preview-list">
            ${mappedItems.map((it, idx) => {
              const optsText = (it.options || []).map((o) => (o.isAddon ? `+${o.value}` : o.value)).join(' · ');
              return `
                <label class="qr-preview-row ${!it.available ? 'is-unavailable' : ''}">
                  <input type="checkbox" data-item-idx="${idx}" ${checked[idx] ? 'checked' : ''} ${it.isUnknown ? 'disabled' : ''}>
                  <div class="qr-preview-info">
                    <strong>${it.qty}x ${escapeHtml(it.name)}</strong>
                    ${optsText ? `<span>${escapeHtml(optsText)}</span>` : ''}
                    ${it.note ? `<span>Nota: ${escapeHtml(it.note)}</span>` : ''}
                    ${!it.available ? '<span class="qr-soldout-tag">Agotado en POS</span>' : ''}
                  </div>
                  <strong class="qr-preview-price">${formatMoney(it.price * it.qty)}</strong>
                </label>
              `;
            }).join('')}
          </div>

          <div class="order-total-row">
            <span>Total a sumar</span>
            <span>${formatMoney(totalSelected)}</span>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px;">
            <button type="button" class="btn-primary" data-action="load" ${selectedCount === 0 ? 'disabled' : ''}>
              Cargar a ${escapeHtml(targetTable?.label || 'Mesa')}
            </button>
            <button type="button" class="btn-brass" data-action="load-more" ${selectedCount === 0 ? 'disabled' : ''}>
              Cargar y escanear otro QR
            </button>
          </div>
        </div>
      `;
    };

    render();

    backdrop.addEventListener('change', (e) => {
      if (e.target.id === 'qr-target-table') {
        selectedTableId = e.target.value;
        render();
        return;
      }
      if (e.target.matches('[data-item-idx]')) {
        const idx = Number(e.target.dataset.itemIdx);
        checked[idx] = e.target.checked;
        render();
      }
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-action="cancel"]')) {
        backdrop.remove();
        resolve(null);
        return;
      }
      const actionBtn = e.target.closest('[data-action="load"], [data-action="load-more"]');
      if (actionBtn) {
        const itemsToAdd = mappedItems.filter((_, idx) => checked[idx]);
        backdrop.remove();
        resolve({
          tableId: selectedTableId,
          itemsToAdd,
          scanMore: actionBtn.dataset.action === 'load-more',
        });
      }
    });

    document.body.appendChild(backdrop);
  });
}

export async function openQrScannerFlow({ defaultTableId = null, onLoaded } = {}) {
  let currentTableId = defaultTableId;
  let lastLoadedTableId = null;
  let keepScanning = true;
  let initialError = '';

  while (keepScanning) {
    keepScanning = false;
    const rawCode = await openCameraScanModal({ initialError });
    initialError = '';
    if (!rawCode) break;

    const decoded = decodeQrOrderPayload(rawCode);
    if (!decoded.ok) {
      initialError = decoded.error;
      keepScanning = true;
      continue;
    }

    const [menuItems, tables] = await Promise.all([getAll('menu_items'), getAll('tables')]);
    const mappedItems = mapQrOrderToPosItems(decoded, menuItems);
    if (mappedItems.length === 0) {
      initialError = 'El QR no contiene platos válidos.';
      keepScanning = true;
      continue;
    }

    const confirmation = await openPreviewModal({
      decoded,
      mappedItems,
      tables,
      defaultTableId: currentTableId,
    });
    if (!confirmation || confirmation.itemsToAdd.length === 0) break;

    const targetTable = tables.find((t) => t.id === confirmation.tableId);
    if (!targetTable) break;

    if (targetTable.status === 'libre') {
      targetTable.status = 'esperando_atencion';
      targetTable.seatedAt = Date.now();
    }
    targetTable.items = Array.isArray(targetTable.items) ? targetTable.items : [];

    for (const item of confirmation.itemsToAdd) {
      targetTable.items.push({
        uid: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: item.productId,
        name: item.name,
        basePrice: item.basePrice,
        extraPrice: item.extraPrice,
        price: item.price,
        qty: item.qty,
        options: item.options,
        note: item.note,
        sentToKitchen: false,
      });
    }

    await putRecord('tables', targetTable);
    markQrScanned(decoded.rid, targetTable.label);
    lastLoadedTableId = targetTable.id;
    currentTableId = targetTable.id;
    showToast(`${confirmation.itemsToAdd.length} ítem(s) cargados a ${targetTable.label}`);

    if (confirmation.scanMore) {
      keepScanning = true;
    }
  }

  if (lastLoadedTableId && typeof onLoaded === 'function') {
    await onLoaded(lastLoadedTableId);
  }
  return lastLoadedTableId;
}
