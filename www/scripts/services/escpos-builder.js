/**
 * Generador binario ESC/POS (80mm = 48 cols, 58mm = 32 cols) + vista previa texto.
 */
import { formatMoney } from '../utils/ui-utils.js';

const CP850_MAP = {
  á: 0xa0, é: 0x82, í: 0xa1, ó: 0xa2, ú: 0xa3,
  Á: 0xb5, É: 0x90, Í: 0xd6, Ó: 0xe0, Ú: 0xe9,
  ñ: 0xa4, Ñ: 0xa5, ü: 0x81, Ü: 0x9a,
  '¡': 0xad, '¿': 0xa8, '°': 0xf8, '€': 0x45,
  '·': 0xfa, '–': 0x2d, '—': 0x2d,
};

function getCols(paperWidth) {
  return Number(paperWidth) === 58 ? 32 : 48;
}

function encodeText(str) {
  const bytes = [];
  for (const ch of String(str ?? '')) {
    if (Object.prototype.hasOwnProperty.call(CP850_MAP, ch)) {
      bytes.push(CP850_MAP[ch]);
    } else {
      const code = ch.charCodeAt(0);
      bytes.push(code >= 0x20 && code <= 0x7e ? code : 0x3f);
    }
  }
  return bytes;
}

function padLine(left, right, width) {
  const sL = String(left ?? '');
  const sR = String(right ?? '');
  const gap = width - (sL.length + sR.length);
  if (gap <= 0) return `${sL} ${sR}`;
  return sL + ' '.repeat(gap) + sR;
}

function centerText(text, width) {
  const str = String(text ?? '');
  if (str.length >= width) return str.slice(0, width);
  const left = Math.floor((width - str.length) / 2);
  return ' '.repeat(left) + str;
}

function wrapText(text, width) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (next.length <= width) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = w.length > width ? w.slice(0, width) : w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function printRowWrap(leftText, rightText, width) {
  const rStr = String(rightText ?? '');
  const lStr = String(leftText ?? '');
  const maxL = width - rStr.length - 1;
  if (lStr.length <= maxL) {
    return [padLine(lStr, rStr, width)];
  }
  const lines = wrapText(lStr, width);
  const last = lines.length - 1;
  if (lines[last].length <= maxL) {
    lines[last] = padLine(lines[last], rStr, width);
  } else {
    lines.push(padLine('', rStr, width));
  }
  return lines;
}

function formatDateTime(isoOrMs) {
  const d = isoOrMs ? new Date(isoOrMs) : new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

class EscPosEncoder {
  constructor() {
    this.buf = [0x1b, 0x40, 0x1b, 0x74, 0x02]; // ESC @ + ESC t 2 (Page 2 PC850)
    this.preview = [];
  }
  align(mode) {
    const map = { left: 0, center: 1, right: 2 };
    this.buf.push(0x1b, 0x61, map[mode] ?? 0);
    return this;
  }
  bold(on) {
    this.buf.push(0x1b, 0x45, on ? 1 : 0);
    return this;
  }
  size(scale = 'normal') {
    const val = scale === 'double' ? 0x11 : scale === 'tall' ? 0x01 : 0x00;
    this.buf.push(0x1d, 0x21, val);
    return this;
  }
  line(text = '') {
    this.buf.push(...encodeText(text), 0x0a);
    this.preview.push(text);
    return this;
  }
  feedLines(count = 5) {
    for (let i = 0; i < count; i++) {
      this.buf.push(0x0a);
    }
    return this;
  }
  beep(times = 2, duration = 2) {
    this.buf.push(0x1b, 0x42, times, duration); // ESC B: pitido en cocina
    return this;
  }
  cut(autoCut = true) {
    this.feedLines(5);
    if (autoCut) {
      this.buf.push(0x1d, 0x56, 0x42, 0x00); // GS V 66 0: corte parcial con avance
    }
    return this;
  }
  build() {
    return {
      bytes: new Uint8Array(this.buf),
      previewLines: this.preview,
    };
  }
}

export function buildKitchenTicket({
  tableLabel,
  customerName = '',
  comandaNumber = null,
  items = [],
  paperWidth = 80,
  isAddition = false,
  isReprint = false,
  autoCut = true,
  beep = true,
}) {
  const cols = getCols(paperWidth);
  const dash = '-'.repeat(cols);
  const enc = new EscPosEncoder();
  const now = new Date();
  const timeOnly = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const numTag = comandaNumber ? ` #${String(comandaNumber).padStart(3, '0')}` : '';
  const headerTitle = isReprint
    ? `COMANDA COMPLETA${numTag}`
    : (isAddition ? `ADICION${numTag}` : `COMANDA${numTag}`);

  enc.align('center').bold(true).size('double');
  enc.line(headerTitle);
  enc.line(String(tableLabel || 'MESA').toUpperCase());
  if (customerName && String(customerName).trim()) {
    enc.size('tall');
    enc.line(`CLIENTE: ${String(customerName).trim().toUpperCase()}`);
    enc.size('double');
  }
  enc.line(timeOnly);
  enc.size('normal').bold(false).align('left');
  enc.line(dash);
  enc.line(padLine('Fecha/Hora:', formatDateTime(now), cols));
  enc.line(dash);

  let ticketTotal = 0;
  for (const item of items) {
    const qty = Number(item.qty) || 1;
    const lineTotal = (Number(item.price) || 0) * qty;
    ticketTotal += lineTotal;
    enc.bold(true).size('tall');
    for (const row of printRowWrap(`${qty}x ${item.name}`, formatMoney(lineTotal), cols)) {
      enc.line(row);
    }
    enc.size('normal').bold(false);

    if (Array.isArray(item.options) && item.options.length > 0) {
      for (const opt of item.options) {
        for (const row of wrapText(`   + ${opt.label}: ${opt.value}`, cols)) {
          enc.line(row);
        }
      }
    }
    if (item.note && item.note.trim()) {
      enc.bold(true);
      for (const row of wrapText(`   NOTA: ${item.note.trim()}`, cols)) {
        enc.line(row);
      }
      enc.bold(false);
    }
    enc.line('');
  }

  enc.line(dash);
  enc.bold(true).size('tall');
  enc.line(padLine('TOTAL:', formatMoney(ticketTotal), cols));
  enc.size('normal').bold(false);
  enc.line(dash);
  enc.align('center').line('Mardonio Chicharroneria Cafe');
  enc.cut(autoCut);
  if (beep) enc.beep(2, 2);
  return enc.build();
}

export function buildVoidKitchenTicket({
  tableLabel,
  customerName = '',
  comandaNumber = null,
  item = null,
  items = null,
  qtyRemoved = 1,
  isFullOrder = false,
  reason = '',
  paperWidth = 80,
  autoCut = true,
  beep = true,
}) {
  const cols = getCols(paperWidth);
  const dash = '-'.repeat(cols);
  const enc = new EscPosEncoder();
  const now = new Date();
  const timeOnly = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const numTag = comandaNumber ? ` #${String(comandaNumber).padStart(3, '0')}` : '';
  const voidHeader = isFullOrder
    ? `ANULAR COMANDA${numTag}`
    : (comandaNumber ? `ANULAR ITEM${numTag}` : 'ANULAR EN COCINA');

  enc.align('center').bold(true).size('double');
  enc.line(voidHeader);
  enc.line(String(tableLabel || 'MESA').toUpperCase());
  if (customerName && String(customerName).trim()) {
    enc.size('tall');
    enc.line(`CLIENTE: ${String(customerName).trim().toUpperCase()}`);
    enc.size('double');
  }
  enc.line(timeOnly);
  enc.size('normal').bold(false).align('left');
  enc.line(dash);

  const list = Array.isArray(items) && items.length > 0 ? items : (item ? [item] : []);
  for (const target of list) {
    const qty = Array.isArray(items) && items.length > 0 ? (Number(target.qty) || 1) : (Number(qtyRemoved) || 1);
    enc.bold(true).size('tall');
    for (const row of wrapText(`-${qty}x ${target?.name || 'Producto'}`, cols)) {
      enc.line(row);
    }
    enc.size('normal').bold(false);

    if (Array.isArray(target?.options) && target.options.length > 0) {
      for (const opt of target.options) {
        for (const row of wrapText(`   (${opt.label}: ${opt.value})`, cols)) {
          enc.line(row);
        }
      }
    }
    if (target?.note && target.note.trim()) {
      for (const row of wrapText(`   NOTA: ${target.note.trim()}`, cols)) {
        enc.line(row);
      }
    }
  }

  if (reason && String(reason).trim()) {
    enc.line('');
    enc.bold(true);
    for (const row of wrapText(`MOTIVO: ${String(reason).trim()}`, cols)) {
      enc.line(row);
    }
    enc.bold(false);
  }

  enc.line(dash);
  enc.align('center').line('Mardonio Chicharroneria Cafe');
  enc.cut(autoCut);
  if (beep) enc.beep(2, 2);
  return enc.build();
}

export function buildCustomerReceipt({
  sale,
  storeInfo,
  paperWidth = 80,
  isPreCheck = false,
  autoCut = true,
}) {
  const cols = getCols(paperWidth);
  const sep = '='.repeat(cols);
  const dash = '-'.repeat(cols);
  const enc = new EscPosEncoder();

  enc.align('center').bold(true).size('tall');
  enc.line(storeInfo.brandName || 'Mardonio Cafe');
  enc.size('normal').bold(false);
  enc.line(storeInfo.address || '');
  if (storeInfo.phone) enc.line(`Tel: ${storeInfo.phone}`);
  enc.line(sep);

  enc.bold(true).line(isPreCheck ? 'PRE-CUENTA (NO FISCAL)' : 'TICKET DE CONSUMO');
  enc.bold(false).align('left');

  if (sale.id) {
    const ticketNum = `#${String(sale.id).padStart(5, '0')}`;
    enc.line(padLine('Ticket:', ticketNum, cols));
  }
  enc.line(padLine('Mesa:', sale.tableLabel || 'Barra', cols));
  if (sale.customerName && String(sale.customerName).trim()) {
    enc.line(padLine('Cliente:', String(sale.customerName).trim(), cols));
  }
  enc.line(padLine('Fecha:', formatDateTime(sale.fecha), cols));
  enc.line(dash);
  enc.bold(true).line(padLine('CANT DESCRIPCION', 'TOTAL', cols)).bold(false);
  enc.line(dash);

  for (const item of sale.items || []) {
    const qty = Number(item.qty) || 1;
    const lineTotal = (Number(item.price) || 0) * qty;
    for (const row of printRowWrap(`${qty}x ${item.name}`, formatMoney(lineTotal), cols)) {
      enc.line(row);
    }
    if (Array.isArray(item.options) && item.options.length > 0) {
      const summary = item.options.map((o) => o.value).join(', ');
      for (const row of wrapText(`  (${summary})`, cols)) {
        enc.line(row);
      }
    }
  }

  enc.line(dash);
  enc.line(padLine('Subtotal:', formatMoney(sale.subtotal), cols));
  const desc = Number(sale.descuento) || 0;
  if (desc > 0) {
    enc.line(padLine('Descuento:', `-${formatMoney(desc)}`, cols));
  }
  enc.bold(true).size('tall');
  enc.line(padLine('TOTAL:', formatMoney(sale.total), cols));
  enc.size('normal').bold(false);

  if (!isPreCheck && sale.metodo_pago) {
    enc.line(dash);
    enc.line(padLine('Pago:', sale.metodo_pago, cols));
    const det = sale.pago_detalle || {};
    if (sale.metodo_pago === 'Efectivo' && det.pagado_con) {
      enc.line(padLine('Recibido:', formatMoney(det.pagado_con), cols));
      enc.line(padLine('Vuelto:', formatMoney(det.vuelto || 0), cols));
    } else if (sale.metodo_pago === 'Mixto') {
      enc.line(padLine('Efectivo:', formatMoney(det.efectivo || 0), cols));
      enc.line(padLine(`${det.billetera || 'Digital'}:`, formatMoney(det.digital || 0), cols));
    }
  }

  enc.line(sep);
  enc.align('center');
  enc.line(centerText('Gracias por su visita', cols));
  enc.line(centerText('Mardonio Chicharroneria Cafe', cols));
  enc.cut(autoCut);
  return enc.build();
}

export function buildTestTicket({
  printerHost,
  printerPort,
  paperWidth = 80,
  autoCut = true,
  mode = 'rawbt',
}) {
  const cols = getCols(paperWidth);
  const dash = '-'.repeat(cols);
  const enc = new EscPosEncoder();

  enc.align('center').bold(true).size('double');
  enc.line('MARDONIO POS');
  enc.size('normal').bold(false);
  enc.line(mode === 'lan' ? 'Prueba de Impresion LAN' : 'Prueba RawBT (ESC/POS)');
  enc.line(dash);
  enc.align('left');
  enc.line(padLine('Modo:', mode === 'lan' ? 'LAN TCP:9100' : 'RawBT Base64', cols));
  if (mode === 'lan') {
    enc.line(padLine('IP:', printerHost, cols));
    enc.line(padLine('Puerto:', String(printerPort), cols));
  }
  enc.line(padLine('Modelo:', 'Rongta RP326 80mm', cols));
  enc.line(padLine('Papel:', `${paperWidth} mm (${cols} cols)`, cols));
  enc.line(padLine('Fecha:', formatDateTime(Date.now()), cols));
  enc.line('PC850: Ñandú · Ají · Café · Sánguche');
  enc.line(dash);
  enc.align('center').line('Conexion ESC/POS OK');
  enc.cut(autoCut);
  enc.beep(2, 2);
  return enc.build();
}

export function buildJornadaCutTicket({
  cut,
  storeInfo = {},
  paperWidth = 80,
  autoCut = true,
}) {
  const cols = getCols(paperWidth);
  const sep = '='.repeat(cols);
  const dash = '-'.repeat(cols);
  const enc = new EscPosEncoder();

  enc.align('center').bold(true).size('tall');
  enc.line(storeInfo.brandName || 'Mardonio Chicharroneria Cafe');
  enc.size('normal').bold(false);
  enc.line(sep);
  enc.bold(true).line('CORTE DE JORNADA / CIERRE');
  enc.bold(false).line(cut?.label || 'Corte de jornada');
  enc.align('left').line(dash);
  enc.line(padLine('Fecha/Hora:', formatDateTime(cut?.fecha), cols));
  enc.line(padLine('Comandas emitidas:', String(cut?.comandasCount || 0), cols));
  enc.line(padLine('Mesas atendidas:', String(cut?.totalTables || 0), cols));
  enc.line(padLine('Pedidos:', String(cut?.totalOrders || 0), cols));
  enc.line(padLine('Items servidos:', String(cut?.totalItems || 0), cols));
  enc.line(dash);
  enc.bold(true).size('tall');
  enc.line(padLine('TOTAL REF:', formatMoney(cut?.totalAmount || 0), cols));
  enc.size('normal').bold(false);
  enc.line(dash);
  enc.bold(true).line('PRODUCTOS SALIDOS').bold(false);

  const list = Array.isArray(cut?.productsBreakdown) ? cut.productsBreakdown : [];
  if (list.length === 0) {
    enc.line('Sin productos registrados.');
  } else {
    for (const p of list) {
      for (const row of printRowWrap(`${p.qty}x ${p.name}`, formatMoney(p.total || 0), cols)) {
        enc.line(row);
      }
    }
  }

  enc.line(sep);
  enc.align('center').line('Mardonio Chicharroneria Cafe');
  enc.cut(autoCut);
  return enc.build();
}
