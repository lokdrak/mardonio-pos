/**
 * Orquestador principal de Mardonio POS (Lenovo Tab One + LAN ESC/POS).
 */
import { getSettings, saveSettings, seedIfNeeded } from './services/db-service.js';
import { isNativePrinterAvailable } from './services/printer-service.js';
import { renderPosView } from './modules/pos-view.js';
import { renderDailySummaryView } from './modules/sales-caja-view.js';
import { renderSettingsView } from './modules/settings-view.js';
import { renderTablesView, tickGlobalTimers } from './modules/tables-view.js';
import { showToast } from './utils/ui-utils.js';

let currentView = 'salon';
let activeTableId = 'mesa-1';
let tickerHandle = null;

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.setAttribute('data-theme', 'dark');
  } else {
    root.removeAttribute('data-theme');
  }
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀️' : '🌙';
}

function updatePrinterPill(settings) {
  const pill = document.getElementById('printer-status-pill');
  const dot = document.getElementById('printer-status-dot');
  const text = document.getElementById('printer-status-text');
  if (!pill || !dot || !text) return;

  const mode = settings?.printerMode || 'rawbt';
  if (mode === 'rawbt') {
    dot.className = 'printer-dot ok';
    text.textContent = 'RawBT';
    return;
  }

  const isNative = isNativePrinterAvailable();
  dot.className = `printer-dot ${isNative ? 'ok' : ''}`;
  text.textContent = isNative ? '2 LAN' : 'Web · LAN';
}

async function navigateTo(view, tableId = null) {
  currentView = view;
  if (tableId) activeTableId = tableId;

  document.querySelectorAll('.nav-tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });

  const container = document.getElementById('view-container');
  if (!container) return;

  container.onclick = null;
  container.oninput = null;
  container.onchange = null;

  if (view === 'salon') {
    await renderTablesView({
      container,
      onOpenTablePos: (id) => navigateTo('pos', id),
      onOpenTakeaway: (orderId = 'takeaway') => navigateTo('pos', orderId),
    });
  } else if (view === 'pos') {
    await renderPosView({
      container,
      tableId: activeTableId,
      onBackToSalon: () => navigateTo('salon'),
      onSwitchTable: (nextTableId) => navigateTo('pos', nextTableId),
    });
  } else if (view === 'resumen') {
    await renderDailySummaryView({ container });
  } else if (view === 'ajustes') {
    await renderSettingsView({
      container,
      onThemeChange: applyTheme,
      onSettingsUpdated: (updated) => {
        updatePrinterPill(updated);
      },
    });
  }
}

async function bootstrap() {
  try {
    await seedIfNeeded();
    const settings = await getSettings();
    applyTheme(settings.theme || 'light');
    updatePrinterPill(settings);

    document.getElementById('topbar-nav')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-tab-btn');
      if (btn) navigateTo(btn.dataset.view);
    });

    document.getElementById('printer-status-pill')?.addEventListener('click', () => {
      navigateTo('ajustes');
    });

    document.getElementById('btn-theme-toggle')?.addEventListener('click', async () => {
      const curr = await getSettings();
      const nextTheme = curr.theme === 'dark' ? 'light' : 'dark';
      await saveSettings({ ...curr, theme: nextTheme });
      applyTheme(nextTheme);
    });

    await navigateTo('salon');

    const alertBarEl = document.getElementById('global-alert-bar');
    const alertListEl = document.getElementById('global-alert-list');
    const runTick = () => tickGlobalTimers({
      alertBarEl,
      alertListEl,
      onJumpToTable: (tId) => navigateTo('pos', tId),
    });

    await runTick();
    if (tickerHandle) clearInterval(tickerHandle);
    tickerHandle = setInterval(runTick, 1000);
  } catch (err) {
    console.error('Error iniciando Mardonio POS:', err);
    showToast('Error al inicializar la base local', 'error');
  }
}

document.addEventListener('DOMContentLoaded', bootstrap);
