/**
 * Gráficos SVG nativos y ligeros para Finanzas (0 dependencias externas).
 */
import { escapeHtml, formatMoney } from '../utils/ui-utils.js';

export function renderTrendChartSvg(timeSeries = [], { isSingleDay = false } = {}) {
  if (!Array.isArray(timeSeries) || timeSeries.length === 0) {
    return '<p style="color:var(--muted); margin:16px 0;">Sin datos suficientes para graficar este periodo.</p>';
  }

  const width = 560;
  const height = 210;
  const padL = 44;
  const padR = 12;
  const padT = 18;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const maxVal = Math.max(
    10,
    ...timeSeries.map((d) => Math.max(Number(d.sales) || 0, Number(d.expenses) || 0)),
  );

  const count = timeSeries.length;
  const slotW = chartW / count;
  const showExpenses = !isSingleDay;
  const barW = showExpenses
    ? Math.max(4, Math.min(18, slotW * 0.34))
    : Math.max(6, Math.min(28, slotW * 0.56));
  const labelStep = count > 16 ? Math.ceil(count / 8) : count > 10 ? 2 : 1;

  const gridLines = [0, 0.5, 1].map((ratio) => {
    const y = padT + chartH - ratio * chartH;
    const val = Math.round(maxVal * ratio);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="var(--border-gold)" stroke-dasharray="3 3" />
      <text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)">S/${val}</text>
    `;
  }).join('');

  const bars = timeSeries.map((d, idx) => {
    const salesVal = Number(d.sales) || 0;
    const expVal = Number(d.expenses) || 0;
    const salesH = (salesVal / maxVal) * chartH;
    const expH = (expVal / maxVal) * chartH;
    const centerX = padL + idx * slotW + slotW / 2;

    const salesX = showExpenses ? centerX - barW - 1 : centerX - barW / 2;
    const salesY = padT + chartH - salesH;
    const expX = centerX + 1;
    const expY = padT + chartH - expH;

    const showLabel = idx % labelStep === 0 || idx === count - 1;
    return `
      <g>
        <rect x="${salesX.toFixed(1)}" y="${salesY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, salesH).toFixed(1)}" rx="3" fill="var(--gold-bright)">
          <title>${escapeHtml(d.label)}: Ventas ${formatMoney(salesVal)}</title>
        </rect>
        ${showExpenses && expVal > 0 ? `
          <rect x="${expX.toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, expH).toFixed(1)}" rx="3" fill="var(--table-alert)">
            <title>${escapeHtml(d.label)}: Gastos ${formatMoney(expVal)}</title>
          </rect>
        ` : ''}
        ${showLabel ? `
          <text x="${centerX.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="10" fill="var(--muted)">${escapeHtml(d.label)}</text>
        ` : ''}
      </g>
    `;
  }).join('');

  return `
    <div class="erp-chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" class="erp-svg-chart" role="img" aria-label="Tendencia de ventas">
        ${gridLines}
        ${bars}
      </svg>
      <div class="erp-chart-legend">
        <span><i class="erp-dot" style="background:var(--gold-bright);"></i> Ventas (${isSingleDay ? 'por hora' : 'por día'})</span>
        ${showExpenses ? '<span><i class="erp-dot" style="background:var(--table-alert);"></i> Gastos</span>' : ''}
      </div>
    </div>
  `;
}

export function renderPaymentDonutSvg(byMethod = {}, totalSales = 0) {
  const segments = [
    { key: 'Tarjeta', label: '💳 Tarjeta (Culqi)', val: Number(byMethod.Tarjeta) || 0, color: '#0ea5e9' },
    { key: 'Efectivo', label: '💵 Efectivo', val: Number(byMethod.Efectivo) || 0, color: '#16a34a' },
    { key: 'Yape', label: '🟣 Yape', val: Number(byMethod.Yape) || 0, color: '#9333ea' },
    { key: 'Plin', label: '🔵 Plin', val: Number(byMethod.Plin) || 0, color: '#2563eb' },
    { key: 'Otros', label: '⚪ Otros / Sin esp.', val: Number(byMethod.SinEspecificar) || 0, color: '#94a3b8' },
  ].filter((s) => s.val > 0 || s.key !== 'Otros');

  const activeSegments = segments.filter((s) => s.val > 0);
  const sum = activeSegments.reduce((acc, s) => acc + s.val, 0);

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const circles = sum > 0
    ? activeSegments.map((s) => {
      const len = (s.val / sum) * circumference;
      const circle = `
        <circle cx="70" cy="70" r="${radius}" fill="transparent"
          stroke="${s.color}" stroke-width="20"
          stroke-dasharray="${len.toFixed(2)} ${circumference.toFixed(2)}"
          stroke-dashoffset="${(-offset).toFixed(2)}"
          transform="rotate(-90 70 70)" />
      `;
      offset += len;
      return circle;
    }).join('')
    : `<circle cx="70" cy="70" r="${radius}" fill="transparent" stroke="var(--border-gold)" stroke-width="20" />`;

  return `
    <div class="erp-donut-layout">
      <div class="erp-donut-svg-box">
        <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="Distribución por método de pago">
          ${circles}
        </svg>
        <div class="erp-donut-center">
          <small>Total</small>
          <strong class="tabular-nums">${formatMoney(totalSales)}</strong>
        </div>
      </div>

      <div class="erp-donut-legend">
        ${segments.map((s) => {
          const pct = sum > 0 ? Math.round((s.val / sum) * 100) : 0;
          return `
            <div class="erp-donut-item">
              <span><i class="erp-dot" style="background:${s.color};"></i> ${escapeHtml(s.label)}</span>
              <strong class="tabular-nums">${formatMoney(s.val)} <small style="color:var(--muted);">(${pct}%)</small></strong>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}
