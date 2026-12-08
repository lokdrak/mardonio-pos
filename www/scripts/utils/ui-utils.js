/**
 * Utilidades de interfaz táctil (toasts, modales de confirmación, formateo).
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatMoney(amount) {
  const num = Number(amount);
  return `S/ ${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
}

export function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function showToast(message, type = 'info', durationMs = 2600) {
  let stack = document.getElementById('toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toast-stack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const item = document.createElement('div');
  item.className = `toast-item ${type === 'error' ? 'error' : ''}`;
  item.textContent = message;
  stack.appendChild(item);

  setTimeout(() => {
    item.remove();
  }, durationMs);
}

export function showConfirmModal({
  title = 'Confirmar',
  message = '',
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  danger = false,
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="modal-close-btn" data-action="cancel">&times;</button>
        </div>
        <p style="margin:0; font-size:0.95rem; line-height:1.45;">${escapeHtml(message)}</p>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:6px;">
          <button type="button" class="btn-secondary" data-action="cancel">${escapeHtml(cancelText)}</button>
          <button type="button" class="${danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;

    const close = (result) => {
      backdrop.remove();
      resolve(result);
    };

    backdrop.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (btn) {
        close(btn.dataset.action === 'confirm');
      } else if (e.target === backdrop) {
        close(false);
      }
    });

    document.body.appendChild(backdrop);
  });
}
