/**
 * Generación y envío de comprobante de consumo por WhatsApp.
 */
import { formatMoney } from '../utils/ui-utils.js';

export function buildWhatsAppReceiptText(sale, storeInfo) {
  const fecha = sale.fecha ? new Date(sale.fecha) : new Date();
  const fechaStr = fecha.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const lines = [
    `*${storeInfo.brandName}*`,
    storeInfo.address ? `${storeInfo.address}` : '',
    `--------------------------------`,
    `Ticket: *#${String(sale.id || '').padStart(5, '0')}*`,
    `Mesa: ${sale.tableLabel || 'Barra'}`,
    `Fecha: ${fechaStr}`,
    `--------------------------------`,
  ].filter(Boolean);

  for (const item of sale.items || []) {
    const qty = Number(item.qty) || 1;
    const lineTotal = (Number(item.price) || 0) * qty;
    lines.push(`• ${qty}x ${item.name} — *${formatMoney(lineTotal)}*`);
    if (Array.isArray(item.options) && item.options.length > 0) {
      lines.push(`  _${item.options.map((o) => o.value).join(', ')}_`);
    }
  }

  lines.push(`--------------------------------`);
  lines.push(`Subtotal: ${formatMoney(sale.subtotal)}`);
  if (Number(sale.descuento) > 0) {
    lines.push(`Descuento: -${formatMoney(sale.descuento)}`);
  }
  lines.push(`*TOTAL PAGADO: ${formatMoney(sale.total)}*`);
  if (sale.metodo_pago) {
    lines.push(`Método: ${sale.metodo_pago}`);
  }
  lines.push(`--------------------------------`);
  lines.push(`¡Gracias por su visita!`);
  return lines.join('\n');
}

export function openWhatsAppReceipt(sale, storeInfo, phone = '') {
  const text = buildWhatsAppReceiptText(sale, storeInfo);
  const digits = String(phone || '').replace(/\D/g, '');
  const fullPhone = digits.length === 9 ? `51${digits}` : digits;
  const base = fullPhone ? `https://wa.me/${fullPhone}` : 'https://wa.me/';
  const url = `${base}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener');
}
