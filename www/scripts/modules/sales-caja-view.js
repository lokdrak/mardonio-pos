/**
 * Vista Caja y Ventas: Arqueo en vivo, egresos, historial y reimpresión/anulación.
 */
import { STORE_INFO } from '../data/menu-seed.js';
import { addRecord, getAll, getSettings, putRecord } from '../services/db-service.js';
import { buildCustomerReceipt } from '../services/escpos-builder.js';
import { printEscPosPayload } from '../services/printer-service.js';
import { openWhatsAppReceipt } from '../services/whatsapp-service.js';
import { escapeHtml, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function summarizeTodaySales(sales) {
  const today = getTodayStr();
  const activeToday = sales.filter((s) => s.activo !== false && (s.fecha || '').startsWith(today));
  const summary = { total: 0, efectivo: 0, yape: 0, plin: 0, count: activeToday.length };

  for (const s of activeToday) {
    const total = Number(s.total) || 0;
    summary.total += total;
    if (s.metodo_pago === 'Mixto' && s.pago_detalle) {
      summary.efectivo += Number(s.pago_detalle.efectivo) || 0;
      if (s.pago_detalle.billetera === 'Yape') summary.yape += Number(s.pago_detalle.digital) || 0;
      else summary.plin += Number(s.pago_detalle.digital) || 0;
    } else if (s.metodo_pago === 'Efectivo') {
      summary.efectivo += total;
    } else if (s.metodo_pago === 'Yape') {
      summary.yape += total;
    } else if (s.metodo_pago === 'Plin') {
      summary.plin += total;
    }
  }
  return summary;
}

function getCurrentShift(shifts) {
  const sorted = [...shifts].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  const lastOpen = sorted.find((m) => m.tipo === 'apertura');
  if (!lastOpen) return { open: false, apertura: null, egresos: [] };
  const lastClose = sorted.find((m) => m.tipo === 'cierre');
  if (lastClose && new Date(lastClose.fecha) >= new Date(lastOpen.fecha)) {
    return { open: false, apertura: null, egresos: [] };
  }
  const egresos = sorted.filter((m) => m.tipo === 'egreso' && new Date(m.fecha) >= new Date(lastOpen.fecha));
  return { open: true, apertura: lastOpen, egresos };
}

export async function renderSalesCajaView({ container }) {
  const [salesRaw, shiftsRaw, settings] = await Promise.all([
    getAll('sales'),
    getAll('cash_shifts'),
    getSettings(),
  ]);

  const sales = [...salesRaw].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  const summary = summarizeTodaySales(sales);
  const shift = getCurrentShift(shiftsRaw);

  const shiftCashSales = shift.open
    ? sales
      .filter((s) => s.activo !== false && new Date(s.fecha) >= new Date(shift.apertura.fecha))
      .reduce((sum, s) => {
        if (s.metodo_pago === 'Efectivo') return sum + (Number(s.total) || 0);
        if (s.metodo_pago === 'Mixto' && s.pago_detalle) return sum + (Number(s.pago_detalle.efectivo) || 0);
        return sum;
      }, 0)
    : 0;
  const totalEgresos = shift.egresos.reduce((sum, e) => sum + (Number(e.monto) || 0), 0);
  const expectedCash = shift.open ? (Number(shift.apertura.monto) || 0) + shiftCashSales - totalEgresos : 0;

  container.innerHTML = `
    <div class="panel-grid">
      <div class="card-box">
        <h3>Resumen de Hoy (${summary.count} pedidos)</h3>
        <div class="kpi-row">
          <div class="kpi-card"><div class="kpi-label">Total Hoy</div><div class="kpi-val">${formatMoney(summary.total)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Efectivo</div><div class="kpi-val">${formatMoney(summary.efectivo)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Yape</div><div class="kpi-val">${formatMoney(summary.yape)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Plin</div><div class="kpi-val">${formatMoney(summary.plin)}</div></div>
        </div>

        <h3 style="margin-top:8px;">Control de Caja</h3>
        ${!shift.open ? `
          <div class="form-row">
            <label for="caja-open-amount">Monto inicial en caja (S/)</label>
            <input id="caja-open-amount" type="number" step="0.5" min="0" class="form-input" value="100.00">
          </div>
          <button type="button" id="btn-open-shift" class="btn-primary" style="width:100%;">Abrir Turno de Caja</button>
        ` : `
          <div class="kpi-row">
            <div class="kpi-card"><div class="kpi-label">Inicial</div><div class="kpi-val">${formatMoney(shift.apertura.monto)}</div></div>
            <div class="kpi-card"><div class="kpi-label">Egresos</div><div class="kpi-val">${formatMoney(totalEgresos)}</div></div>
            <div class="kpi-card"><div class="kpi-label">Efectivo Esperado</div><div class="kpi-val">${formatMoney(expectedCash)}</div></div>
          </div>
          <div class="egreso-form-grid">
            <input id="caja-egreso-desc" type="text" class="form-input" placeholder="Gasto (ej. hielo, pan)">
            <input id="caja-egreso-monto" type="number" step="0.5" min="0" class="form-input" placeholder="S/">
            <button type="button" id="btn-add-egreso" class="btn-secondary">Registrar</button>
          </div>
          <button type="button" id="btn-close-shift" class="btn-danger" style="width:100%;">Cerrar Turno</button>
        `}
      </div>

      <div class="card-box">
        <h3>Ventas Recientes</h3>
        <div class="sales-list">
          ${sales.length === 0 ? '<p style="color:var(--muted);">Aún no hay ventas registradas.</p>' : sales.slice(0, 30).map((s) => `
            <div class="sale-row ${s.activo === false ? 'voided' : ''}">
              <div>
                <strong>#${s.id} · ${escapeHtml(s.tableLabel)}</strong>
                <div style="font-size:0.76rem; color:var(--muted);">
                  ${new Date(s.fecha).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${escapeHtml(s.metodo_pago)}
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong>${formatMoney(s.total)}</strong>
                <button type="button" class="prod-custom-btn" data-reprint="${s.id}">Boleta</button>
                <button type="button" class="prod-custom-btn" data-whatsapp="${s.id}">WSP</button>
                ${s.activo !== false ? `
                  <button type="button" class="prod-custom-btn" style="color:var(--crimson);" data-void="${s.id}">Anular</button>
                ` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  container.onclick = async (e) => {
    if (e.target.closest('#btn-open-shift')) {
      const monto = Number(container.querySelector('#caja-open-amount')?.value) || 0;
      await addRecord('cash_shifts', { tipo: 'apertura', monto, fecha: new Date().toISOString() });
      showToast(`Turno abierto con ${formatMoney(monto)}`);
      await renderSalesCajaView({ container });
      return;
    }

    if (e.target.closest('#btn-add-egreso')) {
      const desc = container.querySelector('#caja-egreso-desc')?.value.trim();
      const monto = Number(container.querySelector('#caja-egreso-monto')?.value) || 0;
      if (!desc || monto <= 0) {
        showToast('Ingresa descripción y monto válido', 'error');
        return;
      }
      await addRecord('cash_shifts', { tipo: 'egreso', descripcion: desc, monto, fecha: new Date().toISOString() });
      showToast(`Gasto registrado: ${formatMoney(monto)}`);
      await renderSalesCajaView({ container });
      return;
    }

    if (e.target.closest('#btn-close-shift')) {
      const ok = await showConfirmModal({
        title: 'Cerrar Turno',
        message: `Efectivo esperado en caja: ${formatMoney(expectedCash)}. ¿Confirmar cierre?`,
        confirmText: 'Cerrar Turno',
        danger: true,
      });
      if (!ok) return;
      await addRecord('cash_shifts', {
        tipo: 'cierre',
        esperado: expectedCash,
        fecha: new Date().toISOString(),
      });
      showToast('Turno de caja cerrado');
      await renderSalesCajaView({ container });
      return;
    }

    const reprintBtn = e.target.closest('[data-reprint]');
    if (reprintBtn) {
      const sale = sales.find((s) => s.id === Number(reprintBtn.dataset.reprint));
      if (!sale) return;
      const payload = buildCustomerReceipt({
        sale,
        storeInfo: STORE_INFO,
        paperWidth: settings.receiptPaperWidth,
        isPreCheck: false,
        autoCut: settings.autoCut,
      });
      await printEscPosPayload(payload, {
        target: 'receipt',
        previewTitle: `Reimpresión #${sale.id}`,
      });
      return;
    }

    const waBtn = e.target.closest('[data-whatsapp]');
    if (waBtn) {
      const sale = sales.find((s) => s.id === Number(waBtn.dataset.whatsapp));
      if (!sale) return;
      openWhatsAppReceipt(sale, STORE_INFO);
      return;
    }

    const voidBtn = e.target.closest('[data-void]');
    if (voidBtn) {
      const sale = sales.find((s) => s.id === Number(voidBtn.dataset.void));
      if (!sale) return;
      const ok = await showConfirmModal({
        title: `Anular Venta #${sale.id}`,
        message: `¿Anular venta de ${formatMoney(sale.total)} (${sale.tableLabel})?`,
        confirmText: 'Sí, anular',
        danger: true,
      });
      if (!ok) return;
      sale.activo = false;
      await putRecord('sales', sale);
      showToast(`Venta #${sale.id} anulada`);
      await renderSalesCajaView({ container });
    }
  };
}
