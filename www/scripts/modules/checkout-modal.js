/**
 * Modal de cobro rápido (Efectivo + Vuelto, Yape, Plin, Mixto) y registro de venta.
 */
import { STORE_INFO } from '../data/menu-seed.js';
import { getSettings, recordCompletedOrder } from '../services/db-service.js';
import { buildCustomerReceipt } from '../services/escpos-builder.js';
import { printEscPosPayload } from '../services/printer-service.js';
import { openWhatsAppReceipt } from '../services/whatsapp-service.js';
import { escapeHtml, formatMoney, showToast } from '../utils/ui-utils.js';

export function openCheckoutModal({ table, isTakeaway = false, pendingKitchenCount = 0 }) {
  return new Promise((resolve) => {
    const items = Array.isArray(table.items) ? table.items : [];
    const subtotal = items.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);

    let discount = 0;
    let method = 'Efectivo';
    let cashPaid = subtotal;
    let mixWallet = 'Tarjeta';
    let mixCash = 0;
    let mixDigital = subtotal;
    let printReceipt = false;
    let sendWhatsapp = false;
    let whatsappPhone = '';
    let isSubmitting = false;

    const getTotal = () => Math.max(0, subtotal - discount);

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const renderBody = () => {
      const total = getTotal();
      const vuelto = Math.max(0, cashPaid - total);
      const faltaEfectivo = method === 'Efectivo' && cashPaid > 0 && cashPaid < total;

      return `
        <div class="modal-header">
          <div>
            <h3>Cobrar · ${escapeHtml(table.label)}</h3>
            <span style="font-size:0.82rem; color:var(--muted);">${items.length} ítem(s) en cuenta</span>
          </div>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>

        ${pendingKitchenCount > 0 ? `
          <div style="padding:8px 10px; border-radius:10px; background:rgba(217,119,6,0.14); color:#b45309; font-size:0.82rem; font-weight:600;">
            ⚠ Hay ${pendingKitchenCount} ítem(s) aún sin enviar a cocina.
          </div>
        ` : ''}

        <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; border-radius:12px; background:var(--tint-soft);">
          <span style="font-weight:700;">Total a cobrar</span>
          <strong style="font-size:1.35rem; color:var(--gold-bright);">${formatMoney(total)}</strong>
        </div>

        <div>
          <div class="option-group-label" style="margin-bottom:6px;">Descuento rápido</div>
          <div class="quick-cash-row">
            ${[0, 1, 2, 5].map((d) => `
              <button type="button" class="option-chip ${discount === d ? 'active' : ''}" data-disc="${d}">
                ${d === 0 ? 'S/ 0' : `-S/ ${d}`}
              </button>
            `).join('')}
          </div>
        </div>

        <div>
          <div class="option-group-label" style="margin-bottom:6px;">Método de pago</div>
          <div class="pay-methods-grid">
            ${['Efectivo', 'Tarjeta', 'Yape', 'Plin', 'Mixto'].map((m) => `
              <button type="button" class="pay-method-btn ${method === m ? 'active' : ''}" data-method="${m}">
                ${m === 'Efectivo' ? '💵 Efec' : m === 'Tarjeta' ? '💳 Tarjeta' : m === 'Yape' ? '🟣 Yape' : m === 'Plin' ? '🔵 Plin' : '🔀 Mixto'}
              </button>
            `).join('')}
          </div>
        </div>

        ${method === 'Efectivo' ? `
          <div class="card-box" style="padding:12px; box-shadow:none;">
            <div class="quick-cash-row" style="margin-bottom:8px;">
              <button type="button" class="option-chip" data-cash="exact">Exacto (${formatMoney(total)})</button>
              <button type="button" class="option-chip" data-cash="20">S/ 20</button>
              <button type="button" class="option-chip" data-cash="50">S/ 50</button>
              <button type="button" class="option-chip" data-cash="100">S/ 100</button>
            </div>
            <div class="form-row" style="margin-bottom:8px;">
              <label for="chk-cash-paid">Paga con (S/)</label>
              <input id="chk-cash-paid" type="number" step="0.5" min="0" class="form-input" value="${cashPaid.toFixed(2)}">
            </div>
            <div class="cash-change-banner" style="${faltaEfectivo ? 'color:var(--table-alert);' : ''}">
              ${faltaEfectivo ? `Falta ${formatMoney(total - cashPaid)}` : `Vuelto: ${formatMoney(vuelto)}`}
            </div>
          </div>
        ` : ''}

        ${method === 'Mixto' ? `
          <div class="card-box" style="padding:12px; box-shadow:none;">
            <div class="quick-cash-row" style="margin-bottom:8px;">
              <button type="button" class="option-chip ${mixWallet === 'Tarjeta' ? 'active' : ''}" data-wallet="Tarjeta">💳 Tarjeta</button>
              <button type="button" class="option-chip ${mixWallet === 'Yape' ? 'active' : ''}" data-wallet="Yape">🟣 Yape</button>
              <button type="button" class="option-chip ${mixWallet === 'Plin' ? 'active' : ''}" data-wallet="Plin">🔵 Plin</button>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <div class="form-row">
                <label for="chk-mix-cash">Efectivo (S/)</label>
                <input id="chk-mix-cash" type="number" step="0.5" min="0" class="form-input" value="${mixCash.toFixed(2)}">
              </div>
              <div class="form-row">
                <label for="chk-mix-dig">${escapeHtml(mixWallet)} (S/)</label>
                <input id="chk-mix-dig" type="number" step="0.5" min="0" class="form-input" value="${mixDigital.toFixed(2)}">
              </div>
            </div>
          </div>
        ` : ''}

        <div class="form-row" style="margin-bottom:4px;">
          <label for="chk-wa-phone">WhatsApp cliente (9 dígitos, opcional)</label>
          <input id="chk-wa-phone" type="tel" maxlength="12" class="form-input"
            placeholder="Ej. 987654321 (o deja vacío para elegir contacto)" value="${escapeHtml(whatsappPhone)}">
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:0.88rem; cursor:pointer;">
          <input id="chk-print-toggle" type="checkbox" ${printReceipt ? 'checked' : ''}>
          <span>Imprimir boleta en Recepción</span>
        </label>

        <label style="display:flex; align-items:center; gap:8px; font-size:0.88rem; cursor:pointer;">
          <input id="chk-wa-toggle" type="checkbox" ${sendWhatsapp ? 'checked' : ''}>
          <span>Enviar comprobante por WhatsApp</span>
        </label>

        <button type="button" class="btn-primary" data-action="confirm" style="padding:13px;">
          Confirmar Cobro (${formatMoney(total)})
        </button>
      `;
    };

    const modalCard = document.createElement('div');
    modalCard.className = 'modal-card';
    modalCard.setAttribute('role', 'dialog');
    modalCard.setAttribute('aria-modal', 'true');
    backdrop.appendChild(modalCard);

    const repaint = () => {
      modalCard.innerHTML = renderBody();
    };
    repaint();

    backdrop.addEventListener('input', (e) => {
      if (e.target.id === 'chk-cash-paid') {
        cashPaid = Number(e.target.value) || 0;
        const banner = modalCard.querySelector('.cash-change-banner');
        const total = getTotal();
        if (banner) {
          const falta = cashPaid > 0 && cashPaid < total;
          banner.style.color = falta ? 'var(--table-alert)' : 'var(--gold-bright)';
          banner.textContent = falta
            ? `Falta ${formatMoney(total - cashPaid)}`
            : `Vuelto: ${formatMoney(Math.max(0, cashPaid - total))}`;
        }
      } else if (e.target.id === 'chk-mix-cash') {
        mixCash = Math.max(0, Number(e.target.value) || 0);
        mixDigital = Math.max(0, getTotal() - mixCash);
        const digInput = modalCard.querySelector('#chk-mix-dig');
        if (digInput) digInput.value = mixDigital.toFixed(2);
      } else if (e.target.id === 'chk-mix-dig') {
        mixDigital = Math.max(0, Number(e.target.value) || 0);
      } else if (e.target.id === 'chk-wa-phone') {
        whatsappPhone = e.target.value;
        if (whatsappPhone.replace(/\D/g, '').length > 0 && !sendWhatsapp) {
          sendWhatsapp = true;
          const waToggle = modalCard.querySelector('#chk-wa-toggle');
          if (waToggle) waToggle.checked = true;
        }
      }
    });

    backdrop.addEventListener('change', (e) => {
      if (e.target.id === 'chk-print-toggle') {
        printReceipt = e.target.checked;
      } else if (e.target.id === 'chk-wa-toggle') {
        sendWhatsapp = e.target.checked;
      }
    });

    backdrop.addEventListener('click', async (e) => {
      if (e.target === backdrop) {
        backdrop.remove();
        resolve(null);
        return;
      }
      const discBtn = e.target.closest('[data-disc]');
      if (discBtn) {
        discount = Number(discBtn.dataset.disc) || 0;
        cashPaid = getTotal();
        mixDigital = Math.max(0, getTotal() - mixCash);
        repaint();
        return;
      }
      const methodBtn = e.target.closest('[data-method]');
      if (methodBtn) {
        method = methodBtn.dataset.method;
        cashPaid = getTotal();
        mixCash = 0;
        mixDigital = getTotal();
        repaint();
        return;
      }
      const cashBtn = e.target.closest('[data-cash]');
      if (cashBtn) {
        cashPaid = cashBtn.dataset.cash === 'exact' ? getTotal() : Number(cashBtn.dataset.cash);
        repaint();
        return;
      }
      const walletBtn = e.target.closest('[data-wallet]');
      if (walletBtn) {
        mixWallet = walletBtn.dataset.wallet;
        repaint();
        return;
      }

      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;

      if (actionBtn.dataset.action === 'cancel') {
        backdrop.remove();
        resolve(null);
        return;
      }

      if (actionBtn.dataset.action === 'confirm') {
        if (isSubmitting) return;
        const total = getTotal();
        if (method === 'Efectivo' && cashPaid < total) {
          showToast('El monto recibido es menor al total', 'error');
          return;
        }
        if (method === 'Mixto' && Math.abs(mixCash + mixDigital - total) > 0.05) {
          showToast('La suma de efectivo + digital debe igualar al total', 'error');
          return;
        }

        isSubmitting = true;
        actionBtn.disabled = true;
        actionBtn.textContent = 'Registrando...';

        try {
          const pagoDetalle = method === 'Efectivo'
            ? { tipo: 'Efectivo', pagado_con: cashPaid, vuelto: Math.max(0, cashPaid - total) }
            : method === 'Mixto'
              ? { tipo: 'Mixto', efectivo: mixCash, digital: mixDigital, billetera: mixWallet }
              : { tipo: method };

          const saleRecord = await recordCompletedOrder({
            table,
            isTakeaway,
            payment: {
              subtotal,
              descuento: discount,
              total,
              metodo_pago: method,
              pago_detalle: pagoDetalle,
            },
          });
          const newId = saleRecord.id;

          if (saleRecord.lowStockAlerts && saleRecord.lowStockAlerts.length > 0) {
            const names = saleRecord.lowStockAlerts.slice(0, 3).map((a) => `${a.name} (${a.stock}${a.unit})`).join(', ');
            showToast(`Stock bajo: ${names}`, 'error');
          }

          if (printReceipt) {
            const settings = await getSettings();
            const payload = buildCustomerReceipt({
              sale: saleRecord,
              storeInfo: STORE_INFO,
              paperWidth: settings.receiptPaperWidth,
              isPreCheck: false,
              autoCut: settings.autoCut,
            });
            await printEscPosPayload(payload, {
              target: 'receipt',
              previewTitle: `Boleta #${newId}`,
            });
          }

          if (sendWhatsapp) {
            openWhatsAppReceipt(saleRecord, STORE_INFO, whatsappPhone);
          }

          backdrop.remove();
          resolve(saleRecord);
        } catch (err) {
          console.error('Error al confirmar cobro:', err);
          showToast('Error al registrar el cobro', 'error');
          isSubmitting = false;
          actionBtn.disabled = false;
          actionBtn.textContent = `Confirmar Cobro (${formatMoney(total)})`;
        }
      }
    });

    document.body.appendChild(backdrop);
  });
}
