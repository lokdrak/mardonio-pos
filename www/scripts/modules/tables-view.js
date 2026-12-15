/**
 * Vista Salón: Íconos visuales de 10 mesas, cronómetros en vivo, liberación y conteo diario.
 */
import {
  createEmptyTable,
  createTakeawayOrder,
  getAll,
  getSettings,
  getTakeawayQueue,
  getTodayDailyStats,
  putRecord,
  saveTakeawayOrder,
} from '../services/db-service.js';
import { clearAlertCooldown, playTapFeedback, triggerAlertWithCooldown } from '../services/alarm-service.js';
import { escapeHtml, formatElapsed, formatMoney, showConfirmModal, showToast } from '../utils/ui-utils.js';
import { openCheckoutModal } from './checkout-modal.js';
import { openQrScannerFlow } from './qr-scanner-modal.js';
import { openTakeawayQueueModal } from './takeaway-queue-modal.js';

let isTicking = false;
let lastAlertSignature = '';

const STATUS_LABELS = {
  libre: 'Libre',
  esperando_atencion: 'Sin atender',
  esperando_pedido: 'En cocina',
  servida: 'Servida',
  unida: 'Unida',
};

function tableSvgIcon() {
  return `
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="16" y="16" width="32" height="32" rx="9" fill="currentColor" fill-opacity="0.08"/>
      <line x1="25" y1="8" x2="39" y2="8" stroke-width="3"/>
      <line x1="25" y1="56" x2="39" y2="56" stroke-width="3"/>
      <line x1="8" y1="25" x2="8" y2="39" stroke-width="3"/>
      <line x1="56" y1="25" x2="56" y2="39" stroke-width="3"/>
    </svg>
  `;
}

export function evaluateTableTiming(table, settings, now = Date.now()) {
  if (table.status === 'esperando_atencion' && table.seatedAt) {
    const elapsedMs = Math.max(0, now - table.seatedAt);
    const limitMs = (Number(settings.warnWaitMinutes) || 3) * 60000;
    return {
      elapsedMs,
      isAlert: elapsedMs >= limitMs,
      alertType: 'wait',
      alertMessage: `${table.label} lleva ${Math.floor(elapsedMs / 60000)}m sin atender`,
    };
  }
  if (table.status === 'esperando_pedido' && table.orderSentAt) {
    const elapsedMs = Math.max(0, now - table.orderSentAt);
    const limitMs = (Number(settings.warnKitchenMinutes) || 12) * 60000;
    return {
      elapsedMs,
      isAlert: elapsedMs >= limitMs,
      alertType: 'kitchen',
      alertMessage: `${table.label} lleva ${Math.floor(elapsedMs / 60000)}m en cocina`,
    };
  }
  return { elapsedMs: 0, isAlert: false, alertType: null, alertMessage: '' };
}

function getTableTotal(table) {
  return (table.items || []).reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
}

export async function renderTablesView({ container, onOpenTablePos, onOpenTakeaway }) {
  const [tablesRaw, settings, dailyStats, takeawayQueue] = await Promise.all([
    getAll('tables'),
    getSettings(),
    getTodayDailyStats(),
    getTakeawayQueue(),
  ]);
  const tables = tablesRaw.sort((a, b) => (a.number || 0) - (b.number || 0));
  const now = Date.now();

  const cardsHtml = tables.map((t) => {
    const timing = evaluateTableTiming(t, settings, now);
    const total = getTableTotal(t);
    const showTimer = t.status === 'esperando_atencion' || t.status === 'esperando_pedido';
    const parentNum = String(t.mergedInto || '').replace('mesa-', '');
    const badgeText = timing.isAlert
      ? (timing.alertType === 'wait' ? 'ATENDER YA' : 'APURAR COCINA')
      : STATUS_LABELS[t.status] || 'Libre';
    const timerDisplay = showTimer
      ? formatElapsed(timing.elapsedMs)
      : (t.status === 'servida' ? 'Servida' : (t.status === 'unida' ? `Unida a Mesa ${parentNum}` : 'Disponible'));

    return `
      <div class="table-card ${timing.isAlert ? 'is-alert' : ''}"
        data-table-id="${escapeHtml(t.id)}"
        data-status="${escapeHtml(t.status)}">
        <div class="table-card-top">
          <span>${escapeHtml(t.label)}</span>
          <span class="table-badge" data-badge-for="${escapeHtml(t.id)}">${escapeHtml(badgeText)}</span>
        </div>

        <div class="table-svg-wrap">${tableSvgIcon()}</div>

        <div class="table-timer" data-timer-for="${escapeHtml(t.id)}">
          ${escapeHtml(timerDisplay)}
        </div>

        <div class="table-meta-row">
          <span>${(t.items || []).reduce((n, it) => n + (Number(it.qty) || 1), 0)} ítems</span>
          <span class="table-total-pill">${total > 0 ? formatMoney(total) : '—'}</span>
        </div>

        ${t.status === 'esperando_atencion' ? `
          <button type="button" class="table-quick-btn" data-quick-cancel="${escapeHtml(t.id)}">
            ✕ Cancelar mesa
          </button>
        ` : ''}

        ${t.status === 'esperando_pedido' ? `
          <button type="button" class="table-quick-btn" data-quick-serve="${escapeHtml(t.id)}">
            Marcar Entregado
          </button>
        ` : ''}

        ${t.status === 'servida' ? `
          <button type="button" class="table-quick-btn table-quick-finalize" data-quick-finalize="${escapeHtml(t.id)}">
            ✓ Finalizar / Liberar mesa
          </button>
        ` : ''}
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="salon-header">
      <div class="salon-title-block">
        <h2>Salón de Mesas (${tables.length})</h2>
        <div class="salon-legend">
          <span><i class="legend-dot" style="background:var(--table-free-accent);"></i>Libre (1 toque = llegó cliente)</span>
          <span><i class="legend-dot" style="background:var(--table-waiting-border);"></i>Sin atender (${settings.warnWaitMinutes}m)</span>
          <span><i class="legend-dot" style="background:var(--table-kitchen-border);"></i>En cocina (${settings.warnKitchenMinutes}m)</span>
          <span><i class="legend-dot" style="background:var(--table-served-border);"></i>Servida</span>
        </div>
      </div>
      <div class="salon-actions">
        <div class="salon-daily-stats">
          <span class="daily-stat-pill">Mesas atendidas hoy: <strong>${dailyStats.totalTables}</strong></span>
          <span class="daily-stat-pill">Pedidos del día: <strong>${dailyStats.totalOrders}</strong></span>
        </div>
        <button type="button" id="btn-scan-qr-salon" class="btn-secondary">
          Escanear QR
        </button>
        <button type="button" id="btn-open-takeaway" class="btn-brass">
          Para Llevar / Barra${takeawayQueue.length > 0 ? ` (${takeawayQueue.length})` : ''}
        </button>
      </div>
    </div>
    <div class="tables-grid">${cardsHtml}</div>
  `;

  container.querySelector('#btn-scan-qr-salon')?.addEventListener('click', async () => {
    await openQrScannerFlow({
      onLoaded: (tableId) => onOpenTablePos(tableId),
    });
  });

  container.querySelector('#btn-open-takeaway')?.addEventListener('click', async () => {
    if (takeawayQueue.length === 0) {
      const created = createTakeawayOrder(1);
      await saveTakeawayOrder(created);
      onOpenTakeaway(created.id);
      return;
    }
    const res = await openTakeawayQueueModal({ queue: takeawayQueue });
    if (!res) return;
    if (res.action === 'new') {
      const nextNum = takeawayQueue.reduce((max, o) => Math.max(max, Number(o.number) || 0), 0) + 1;
      const created = createTakeawayOrder(nextNum);
      await saveTakeawayOrder(created);
      onOpenTakeaway(created.id);
    } else if (res.action === 'open' && res.id) {
      onOpenTakeaway(res.id);
    }
  });

  container.onclick = async (e) => {
    const quickCancelBtn = e.target.closest('[data-quick-cancel]');
    if (quickCancelBtn) {
      e.stopPropagation();
      const tId = quickCancelBtn.dataset.quickCancel;
      const target = tables.find((t) => t.id === tId);
      if (!target) return;
      if (target.items && target.items.length > 0) {
        const ok = await showConfirmModal({
          title: `Cancelar ${target.label}`,
          message: 'Esta mesa tiene ítems agregados sin enviar. ¿Seguro que deseas liberarla?',
          confirmText: 'Sí, liberar',
          danger: true,
        });
        if (!ok) return;
      }
      await resetTableToFree(target.id);
      showToast(`${target.label} liberada`);
      await renderTablesView({ container, onOpenTablePos, onOpenTakeaway });
      return;
    }

    const quickServeBtn = e.target.closest('[data-quick-serve]');
    if (quickServeBtn) {
      e.stopPropagation();
      const tId = quickServeBtn.dataset.quickServe;
      const target = tables.find((t) => t.id === tId);
      if (!target) return;
      target.status = 'servida';
      target.servedAt = Date.now();
      clearAlertCooldown(`kitchen-${target.id}`);
      await putRecord('tables', target);
      showToast(`${target.label} marcada como servida`);
      await renderTablesView({ container, onOpenTablePos, onOpenTakeaway });
      return;
    }

    const quickFinalizeBtn = e.target.closest('[data-quick-finalize]');
    if (quickFinalizeBtn) {
      e.stopPropagation();
      const tId = quickFinalizeBtn.dataset.quickFinalize;
      const target = tables.find((t) => t.id === tId);
      if (!target) return;
      const pendingKitchenCount = (target.items || []).filter((it) => !it.sentToKitchen).length;
      const sale = await openCheckoutModal({ table: target, isTakeaway: false, pendingKitchenCount });
      if (!sale) return;
      await resetTableToFree(target.id);
      showToast(`${target.label} cobrada (${sale.metodo_pago}) · registrada en inventario y finanzas`);
      await renderTablesView({ container, onOpenTablePos, onOpenTakeaway });
      return;
    }

    const card = e.target.closest('.table-card');
    if (!card) return;
    const tableId = card.dataset.tableId;
    const table = tables.find((t) => t.id === tableId);
    if (!table) return;

    if (table.status === 'unida' && table.mergedInto) {
      onOpenTablePos(table.mergedInto);
      return;
    }

    if (table.status === 'libre') {
      table.status = 'esperando_atencion';
      table.seatedAt = Date.now();
      table.orderSentAt = null;
      table.servedAt = null;
      table.items = [];
      await putRecord('tables', table);
      if (settings.soundEnabled) playTapFeedback();
      showToast(`${table.label} ocupada — cronómetro iniciado`);
      await renderTablesView({ container, onOpenTablePos, onOpenTakeaway });
      return;
    }

    onOpenTablePos(table.id);
  };
}

export async function tickGlobalTimers({ alertBarEl, alertListEl, onJumpToTable }) {
  if (isTicking) return;
  isTicking = true;
  try {
    const [tables, settings] = await Promise.all([getAll('tables'), getSettings()]);
    const now = Date.now();
    const activeAlerts = [];

    for (const t of tables) {
      const timing = evaluateTableTiming(t, settings, now);
      const timerNode = document.querySelector(`[data-timer-for="${t.id}"]`);
      if (timerNode && (t.status === 'esperando_atencion' || t.status === 'esperando_pedido')) {
        timerNode.textContent = formatElapsed(timing.elapsedMs);
      }

      const cardNode = document.querySelector(`.table-card[data-table-id="${t.id}"]`);
      const badgeNode = document.querySelector(`[data-badge-for="${t.id}"]`);
      if (cardNode) {
        cardNode.classList.toggle('is-alert', timing.isAlert);
      }
      if (badgeNode && timing.isAlert) {
        badgeNode.textContent = timing.alertType === 'wait' ? 'ATENDER YA' : 'APURAR COCINA';
      }

      if (timing.isAlert) {
        activeAlerts.push({ table: t, timing });
        triggerAlertWithCooldown(`${timing.alertType}-${t.id}`, timing.alertType, settings.soundEnabled);
      }
    }

    const posTimerPill = document.getElementById('pos-active-timer-pill');
    if (posTimerPill && posTimerPill.dataset.tableId) {
      const activeTable = tables.find((t) => t.id === posTimerPill.dataset.tableId);
      if (activeTable) {
        const timing = evaluateTableTiming(activeTable, settings, now);
        if (activeTable.status === 'esperando_atencion' || activeTable.status === 'esperando_pedido') {
          posTimerPill.textContent = `${STATUS_LABELS[activeTable.status]} · ${formatElapsed(timing.elapsedMs)}`;
          posTimerPill.classList.toggle('is-alert', timing.isAlert);
        }
      }
    }

    if (alertBarEl && alertListEl) {
      const signature = activeAlerts.map(({ table, timing }) => `${table.id}:${timing.alertMessage}`).join('|');
      if (signature !== lastAlertSignature) {
        lastAlertSignature = signature;
        if (activeAlerts.length === 0) {
          alertBarEl.hidden = true;
          alertListEl.innerHTML = '';
        } else {
          alertBarEl.hidden = false;
          alertListEl.innerHTML = activeAlerts.map(({ table, timing }) => `
            <button type="button" class="alert-chip-btn" data-alert-table="${escapeHtml(table.id)}">
              ${escapeHtml(timing.alertMessage)}
            </button>
          `).join('');
          alertListEl.onclick = (e) => {
            const btn = e.target.closest('[data-alert-table]');
            if (btn) onJumpToTable(btn.dataset.alertTable);
          };
        }
      }
    }
  } finally {
    isTicking = false;
  }
}

export async function resetTableToFree(tableId, { keepMergedChildren = false } = {}) {
  const num = Number(String(tableId).replace('mesa-', '')) || 1;
  clearAlertCooldown(`wait-${tableId}`);
  clearAlertCooldown(`kitchen-${tableId}`);
  const allTables = keepMergedChildren ? [] : await getAll('tables');
  await putRecord('tables', createEmptyTable(num));
  for (const t of allTables) {
    if (t.mergedInto === tableId) {
      clearAlertCooldown(`wait-${t.id}`);
      clearAlertCooldown(`kitchen-${t.id}`);
      await putRecord('tables', createEmptyTable(t.number));
    }
  }
}
