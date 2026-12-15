/**
 * Generador e impresor offline de códigos QR para mesas y servilleteros (medidas reales en cm).
 */
import qrcode from '../vendor/qrcode-gen.js';
import { DEFAULT_SETTINGS } from '../data/menu-seed.js';
import { saveSettings } from '../services/db-service.js';
import { escapeHtml, showToast } from '../utils/ui-utils.js';

const PRESETS = {
  mini: { label: 'Servilletero mini (6 × 8 cm)', w: 6, h: 8 },
  std: { label: 'Servilletero estándar (7.5 × 10 cm)', w: 7.5, h: 10 },
  large: { label: 'Servilletero grande (9 × 12 cm)', w: 9, h: 12 },
  custom: { label: 'Tamaño personalizado (cm)', w: 7.5, h: 10 },
};

function normalizeBaseUrl(rawUrl) {
  let clean = String(rawUrl || '').trim() || DEFAULT_SETTINGS.cartaBaseUrl;
  if (!/^https?:\/\//i.test(clean)) clean = `https://${clean}`;
  return clean.replace(/\/+$/, '') + '/';
}

function buildQrSvg(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
}

function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function buildCardHtml({ tableNum, baseUrl, logoSrc, widthCm, heightCm, qrPct, showCutBorder }) {
  const url = `${baseUrl}?mesa=${tableNum}`;
  const qrMm = Math.round(Math.min(widthCm, heightCm) * 10 * (qrPct / 100));
  const compact = widthCm <= 6.5 || heightCm <= 8.5;
  return `
    <article class="table-qr-card ${showCutBorder ? 'has-cut-border' : ''} ${compact ? 'is-compact' : ''}"
      style="width:${widthCm}cm; height:${heightCm}cm;">
      <div class="table-qr-head">
        <img src="${escapeHtml(logoSrc)}" alt="Mardonio" class="table-qr-logo">
        <div class="table-qr-brand">
          <strong>Mardonio</strong>
          <span>CHICHARRONERÍA CAFÉ</span>
        </div>
      </div>
      <div class="table-qr-pill">MESA ${tableNum}</div>
      <div class="table-qr-svg" style="width:${qrMm}mm; height:${qrMm}mm;">
        ${buildQrSvg(url)}
      </div>
      <p class="table-qr-steps">1. Escanea · 2. Arma tu pedido · 3. Muestra tu QR al mozo</p>
    </article>
  `;
}

async function fetchLogoDataUrl() {
  try {
    const res = await fetch('./assets/logo-mardonio-oficial.webp');
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

function buildStandaloneHtml({ cardsHtml, baseUrl }) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>QR Mesas — Mardonio Chicharronería Café</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 14px; font-family: system-ui, -apple-system, sans-serif; background: #f3efe6; color: #16422c; }
  .print-bar { max-width: 780px; margin: 0 auto 14px; padding: 12px 16px; background: #fff; border-radius: 12px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid #d7d2c6; }
  .print-bar p { margin: 0; font-size: 13px; color: #4a5750; }
  .print-btn { border: none; border-radius: 10px; padding: 10px 18px; background: #16422c; color: #faf6f0; font-weight: 700; cursor: pointer; font-size: 14px; }
  .qr-sheet { display: flex; flex-wrap: wrap; gap: 6mm; justify-content: flex-start; align-items: flex-start; }
  .table-qr-card { background: #fff; border-radius: 10px; padding: 3.5mm; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; break-inside: avoid; page-break-inside: avoid; overflow: hidden; }
  .table-qr-card.has-cut-border { border: 1px dashed #93a199; }
  .table-qr-head { display: flex; align-items: center; gap: 6px; }
  .table-qr-logo { width: 26px; height: 26px; border-radius: 50%; object-fit: cover; border: 1px solid #b58d4d; }
  .table-qr-brand { display: flex; flex-direction: column; text-align: left; line-height: 1.05; }
  .table-qr-brand strong { font-family: Georgia, serif; font-size: 13px; color: #16422c; }
  .table-qr-brand span { font-size: 7px; letter-spacing: 1px; color: #6c7770; font-weight: 700; }
  .table-qr-pill { background: #16422c; color: #faf6f0; font-size: 12px; font-weight: 800; padding: 2px 12px; border-radius: 999px; letter-spacing: 0.6px; }
  .table-qr-svg { display: flex; align-items: center; justify-content: center; background: #fff; }
  .table-qr-svg svg { width: 100%; height: 100%; display: block; }
  .table-qr-steps { margin: 0; font-size: 8.5px; line-height: 1.25; font-weight: 600; color: #2b3a32; }
  .table-qr-card.is-compact .table-qr-logo { width: 20px; height: 20px; }
  .table-qr-card.is-compact .table-qr-brand strong { font-size: 11px; }
  .table-qr-card.is-compact .table-qr-pill { font-size: 10px; padding: 2px 9px; }
  .table-qr-card.is-compact .table-qr-steps { font-size: 7.5px; }
  @media print {
    body { background: #fff; padding: 0; }
    .print-bar { display: none !important; }
  }
</style>
</head>
<body>
  <div class="print-bar">
    <p><strong>Mardonio QR Mesas</strong> (${escapeHtml(baseUrl)}) · Al imprimir elige <strong>Escala 100%</strong> (sin "ajustar a página").</p>
    <button class="print-btn" onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>
  <main class="qr-sheet">${cardsHtml}</main>
</body>
</html>`;
}

export function openTableQrPrintModal({ settings }) {
  const tableCount = clamp(settings?.tableCount, 1, 20, 10);
  const state = {
    baseUrl: settings?.cartaBaseUrl || DEFAULT_SETTINGS.cartaBaseUrl,
    scope: 'all',
    preset: 'std',
    widthCm: PRESETS.std.w,
    heightCm: PRESETS.std.h,
    qrPct: 70,
    showCutBorder: true,
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const getTableNumbers = () => {
    if (state.scope === 'all') return Array.from({ length: tableCount }, (_, i) => i + 1);
    const num = clamp(state.scope, 1, tableCount, 1);
    return [num];
  };

  const buildCards = (logoSrc = './assets/logo-mardonio-oficial.webp') => {
    const cleanUrl = normalizeBaseUrl(state.baseUrl);
    return getTableNumbers()
      .map((tableNum) => buildCardHtml({
        tableNum,
        baseUrl: cleanUrl,
        logoSrc,
        widthCm: state.widthCm,
        heightCm: state.heightCm,
        qrPct: state.qrPct,
        showCutBorder: state.showCutBorder,
      }))
      .join('');
  };

  const persistBaseUrl = async () => {
    const clean = normalizeBaseUrl(state.baseUrl);
    if (settings && settings.cartaBaseUrl !== clean) {
      settings.cartaBaseUrl = clean;
      await saveSettings(settings);
    }
  };

  const renderPreview = () => {
    const previewEl = backdrop.querySelector('#qr-gen-preview');
    const dimsEl = backdrop.querySelector('#qr-gen-dims-label');
    if (dimsEl) dimsEl.textContent = `${state.widthCm} × ${state.heightCm} cm`;
    if (!previewEl) return;
    const sampleNum = state.scope === 'all' ? 1 : Number(state.scope) || 1;
    previewEl.innerHTML = buildCardHtml({
      tableNum: sampleNum,
      baseUrl: normalizeBaseUrl(state.baseUrl),
      logoSrc: './assets/logo-mardonio-oficial.webp',
      widthCm: state.widthCm,
      heightCm: state.heightCm,
      qrPct: state.qrPct,
      showCutBorder: state.showCutBorder,
    });
  };

  backdrop.innerHTML = `
    <div class="modal-card qr-gen-modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <div>
          <h3>QR para Mesas / Servilleteros</h3>
          <span style="font-size:0.8rem; color:var(--muted);">Ajusta el tamaño en cm según tu servilletero</span>
        </div>
        <button type="button" class="modal-close-btn" data-action="close">&times;</button>
      </div>

      <div class="qr-gen-controls-grid">
        <div class="form-row" style="grid-column: 1 / -1; margin-bottom:0;">
          <label for="qr-gen-url">URL de la Carta Digital</label>
          <input id="qr-gen-url" type="url" class="form-input" value="${escapeHtml(state.baseUrl)}">
        </div>
        <div class="form-row" style="margin-bottom:0;">
          <label for="qr-gen-scope">Mesas a generar</label>
          <select id="qr-gen-scope" class="form-input">
            <option value="all" selected>Todas las mesas (1 a ${tableCount})</option>
            ${Array.from({ length: tableCount }, (_, i) => `<option value="${i + 1}">Solo Mesa ${i + 1}</option>`).join('')}
          </select>
        </div>
        <div class="form-row" style="margin-bottom:0;">
          <label for="qr-gen-preset">Tamaño servilletero</label>
          <select id="qr-gen-preset" class="form-input">
            ${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${k === state.preset ? 'selected' : ''}>${escapeHtml(p.label)}</option>`).join('')}
          </select>
        </div>
        <div class="form-row" style="margin-bottom:0;">
          <label for="qr-gen-w">Ancho (cm)</label>
          <input id="qr-gen-w" type="number" step="0.5" min="4" max="20" class="form-input" value="${state.widthCm}">
        </div>
        <div class="form-row" style="margin-bottom:0;">
          <label for="qr-gen-h">Alto (cm)</label>
          <input id="qr-gen-h" type="number" step="0.5" min="5" max="28" class="form-input" value="${state.heightCm}">
        </div>
        <div class="form-row" style="margin-bottom:0;">
          <label for="qr-gen-scale">Tamaño QR (${state.qrPct}%)</label>
          <input id="qr-gen-scale" type="range" min="50" max="85" step="5" value="${state.qrPct}">
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:0.84rem; align-self:end; padding-bottom:6px;">
          <input id="qr-gen-cut" type="checkbox" checked>
          <span>Línea punteada de recorte</span>
        </label>
      </div>

      <div class="qr-preview-bar">
        <span>Vista previa (<strong id="qr-gen-dims-label">${state.widthCm} × ${state.heightCm} cm</strong>)</span>
        <span style="font-size:0.74rem; color:var(--muted);">Imprimir al 100% (sin ajustar)</span>
      </div>
      <div class="qr-preview-stage">
        <div id="qr-gen-preview"></div>
      </div>

      <div style="display:flex; flex-direction:column; gap:8px;">
        <button type="button" id="qr-gen-print-btn" class="btn-primary">Imprimir / Guardar PDF (A4)</button>
        <button type="button" id="qr-gen-download-btn" class="btn-brass">Descargar hoja imprimible (.html)</button>
      </div>
    </div>
  `;

  renderPreview();

  const cleanupPrintRoot = () => {
    document.getElementById('qr-print-sheet-root')?.remove();
  };

  backdrop.addEventListener('input', (e) => {
    if (e.target.id === 'qr-gen-url') {
      state.baseUrl = e.target.value;
      renderPreview();
    } else if (e.target.id === 'qr-gen-w' || e.target.id === 'qr-gen-h') {
      state.widthCm = clamp(backdrop.querySelector('#qr-gen-w').value, 4, 20, 7.5);
      state.heightCm = clamp(backdrop.querySelector('#qr-gen-h').value, 5, 28, 10);
      state.preset = 'custom';
      backdrop.querySelector('#qr-gen-preset').value = 'custom';
      renderPreview();
    } else if (e.target.id === 'qr-gen-scale') {
      state.qrPct = clamp(e.target.value, 50, 85, 70);
      const lbl = backdrop.querySelector('label[for="qr-gen-scale"]');
      if (lbl) lbl.textContent = `Tamaño QR (${state.qrPct}%)`;
      renderPreview();
    }
  });

  backdrop.addEventListener('change', (e) => {
    if (e.target.id === 'qr-gen-scope') {
      state.scope = e.target.value;
      renderPreview();
    } else if (e.target.id === 'qr-gen-preset') {
      state.preset = e.target.value;
      const p = PRESETS[state.preset] || PRESETS.std;
      if (state.preset !== 'custom') {
        state.widthCm = p.w;
        state.heightCm = p.h;
        backdrop.querySelector('#qr-gen-w').value = p.w;
        backdrop.querySelector('#qr-gen-h').value = p.h;
      }
      renderPreview();
    } else if (e.target.id === 'qr-gen-cut') {
      state.showCutBorder = e.target.checked;
      renderPreview();
    }
  });

  backdrop.addEventListener('click', async (e) => {
    if (e.target === backdrop || e.target.closest('[data-action="close"]')) {
      cleanupPrintRoot();
      backdrop.remove();
      return;
    }

    if (e.target.closest('#qr-gen-print-btn')) {
      await persistBaseUrl();
      cleanupPrintRoot();
      const root = document.createElement('div');
      root.id = 'qr-print-sheet-root';
      root.innerHTML = buildCards();
      document.body.appendChild(root);
      window.addEventListener('afterprint', cleanupPrintRoot, { once: true });
      window.print();
      return;
    }

    if (e.target.closest('#qr-gen-download-btn')) {
      await persistBaseUrl();
      const logoData = (await fetchLogoDataUrl()) || './assets/logo-mardonio-oficial.webp';
      const html = buildStandaloneHtml({
        cardsHtml: buildCards(logoData),
        baseUrl: normalizeBaseUrl(state.baseUrl),
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = state.scope === 'all' ? 'qr-mesas-mardonio.html' : `qr-mesa-${state.scope}-mardonio.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Hoja QR descargada');
    }
  });

  document.body.appendChild(backdrop);
}
