/**
 * Comprobador de actualizaciones en segundo plano vía GitHub Releases
 * con descarga directa en el navegador predeterminado.
 */
import { APP_VERSION, UPDATE_REPO } from '../data/menu-seed.js';
import { escapeHtml, showToast } from '../utils/ui-utils.js';

const LAST_CHECK_KEY = 'mardonio_pos_last_update_check_ts';
const DISMISSED_VERSION_KEY = 'mardonio_pos_dismissed_update';
const AUTO_CHECK_COOLDOWN_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 4500;
const MODAL_ID = 'app-update-modal-backdrop';

function parseSemverParts(raw) {
  const clean = String(raw || '').trim().replace(/^v/i, '').split('-')[0];
  if (!clean) return [0, 0, 0];
  const parts = clean.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function compareSemver(a, b) {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function extractReleaseUpdateInfo(releaseJson, currentVersion = APP_VERSION) {
  const tag = String(releaseJson?.tag_name || '').trim();
  const latestVersion = tag.replace(/^v/i, '');
  const assets = Array.isArray(releaseJson?.assets) ? releaseJson.assets : [];
  const apkAsset = assets.find((a) => String(a?.name || '').toLowerCase().endsWith('.apk') && a?.browser_download_url);
  const releaseUrl = String(releaseJson?.html_url || '').trim();
  const downloadUrl = apkAsset ? String(apkAsset.browser_download_url).trim() : releaseUrl;
  const rawNotes = String(releaseJson?.body || '').trim();
  const notes = rawNotes.length > 350 ? `${rawNotes.slice(0, 347)}...` : rawNotes;

  return {
    hasUpdate: Boolean(latestVersion) && compareSemver(latestVersion, currentVersion) > 0,
    currentVersion,
    latestVersion,
    title: String(releaseJson?.name || `Mardonio POS v${latestVersion}`).trim(),
    notes,
    downloadUrl,
    releaseUrl,
  };
}

export async function openDownloadInSystemBrowser(url) {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) return false;
  const nativePlugin = typeof window !== 'undefined' ? window.Capacitor?.Plugins?.SystemBrowser : null;
  if (nativePlugin && typeof nativePlugin.openExternal === 'function') {
    await nativePlugin.openExternal({ url: cleanUrl });
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(cleanUrl, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
}

function safeGetStorage(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetStorage(storage, key, value) {
  try {
    if (storage) storage.setItem(key, value);
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}

export function showUpdateAvailableModal(info) {
  if (typeof document === 'undefined') return;
  if (document.getElementById(MODAL_ID)) return;

  const backdrop = document.createElement('div');
  backdrop.id = MODAL_ID;
  backdrop.className = 'modal-backdrop';

  const notesHtml = info.notes
    ? `<p style="margin:0 0 14px; font-size:0.86rem; color:var(--muted); line-height:1.45; white-space:pre-line;">${escapeHtml(info.notes)}</p>`
    : '';

  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="app-update-modal-title">
      <div class="modal-header">
        <div>
          <h3 id="app-update-modal-title">Nueva actualización disponible</h3>
          <span style="font-size:0.85rem; font-weight:700; color:var(--gold-bright);">
            v${escapeHtml(info.currentVersion)} → v${escapeHtml(info.latestVersion)}
          </span>
        </div>
        <button type="button" class="modal-close-btn" data-update-action="later" aria-label="Cerrar">&times;</button>
      </div>
      ${notesHtml}
      <p style="margin:0 0 14px; font-size:0.8rem; color:var(--muted);">
        Al pulsar <strong>Descargar actualización</strong>, se abrirá tu navegador para bajar el APK. Luego solo toca <strong>Instalar / Actualizar</strong>; tus datos locales se conservarán.
      </p>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <button type="button" class="btn-secondary" data-update-action="later">Más tarde</button>
        <button type="button" class="btn-primary" data-update-action="download">Descargar actualización</button>
      </div>
    </div>
  `;

  const close = () => backdrop.remove();

  backdrop.addEventListener('click', async (e) => {
    if (e.target === backdrop) {
      safeSetStorage(typeof sessionStorage !== 'undefined' ? sessionStorage : null, DISMISSED_VERSION_KEY, info.latestVersion);
      close();
      return;
    }
    const btn = e.target.closest('[data-update-action]');
    if (!btn) return;
    const action = btn.dataset.updateAction;
    if (action === 'later') {
      safeSetStorage(typeof sessionStorage !== 'undefined' ? sessionStorage : null, DISMISSED_VERSION_KEY, info.latestVersion);
      close();
      return;
    }
    if (action === 'download') {
      try {
        await openDownloadInSystemBrowser(info.downloadUrl);
        showToast('Abriendo navegador para descargar la actualización...');
      } catch {
        showToast('No se pudo abrir el navegador para descargar', 'error');
      }
      close();
    }
  });

  document.body.appendChild(backdrop);
}

export async function checkForAppUpdate({ silent = true, force = false } = {}) {
  const ls = typeof localStorage !== 'undefined' ? localStorage : null;
  const ss = typeof sessionStorage !== 'undefined' ? sessionStorage : null;

  if (!force) {
    const lastTs = Number(safeGetStorage(ls, LAST_CHECK_KEY) || 0);
    if (lastTs > 0 && Date.now() - lastTs < AUTO_CHECK_COOLDOWN_MS) {
      return { status: 'skipped_cooldown' };
    }
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

  try {
    const url = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
    const response = await fetch(url, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!response.ok) {
      if (!silent) showToast('No se pudo comprobar actualizaciones (verifica tu conexión)', 'error');
      return { status: 'error' };
    }

    const releaseJson = await response.json();
    safeSetStorage(ls, LAST_CHECK_KEY, String(Date.now()));
    const info = extractReleaseUpdateInfo(releaseJson, APP_VERSION);

    if (info.hasUpdate && info.downloadUrl) {
      const dismissed = safeGetStorage(ss, DISMISSED_VERSION_KEY);
      if (force || dismissed !== info.latestVersion) {
        showUpdateAvailableModal(info);
      }
      return { status: 'update_available', ...info };
    }

    if (!silent) {
      showToast(`Ya tienes la última versión (v${APP_VERSION})`);
    }
    return { status: 'up_to_date', ...info };
  } catch {
    if (!silent) showToast('No se pudo comprobar actualizaciones (verifica tu conexión)', 'error');
    return { status: 'error' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
