/**
 * Decodificador y mapeador de pedidos QR (MRD1|...) al formato de comanda de Mardonio POS.
 */
import { OPTION_PRESETS } from '../data/menu-seed.js';

const PREFIX = 'MRD1|';
const DUPLICATE_TTL_MS = 30 * 60 * 1000;
const scannedRegistry = new Map();

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function getDuplicateScanInfo(rid) {
  if (!rid) return null;
  const now = Date.now();
  for (const [key, entry] of scannedRegistry.entries()) {
    if (now - entry.scannedAt > DUPLICATE_TTL_MS) {
      scannedRegistry.delete(key);
    }
  }
  return scannedRegistry.get(rid) || null;
}

export function markQrScanned(rid, tableLabel = '') {
  if (!rid) return;
  scannedRegistry.set(rid, {
    scannedAt: Date.now(),
    tableLabel: String(tableLabel || ''),
  });
}

export function decodeQrOrderPayload(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw.startsWith(PREFIX)) {
    return { ok: false, error: 'El código QR no pertenece a la Carta de Mardonio.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.slice(PREFIX.length));
  } catch {
    return { ok: false, error: 'El código QR está dañado o incompleto.' };
  }

  if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.i) || parsed.i.length === 0) {
    return { ok: false, error: 'El QR no contiene productos válidos.' };
  }

  return {
    ok: true,
    rid: String(parsed.r || '').trim(),
    tableNumber: Number(parsed.m) || 0,
    orderNote: String(parsed.n || '').trim(),
    rawItems: parsed.i,
  };
}

function mapOptionsForProduct(product, rawOptStrings = []) {
  const groups = OPTION_PRESETS[product?.optionGroup] || [];
  const optStrings = Array.isArray(rawOptStrings) ? rawOptStrings.map((s) => String(s || '').trim()).filter(Boolean) : [];
  const mappedOptions = [];
  const consumed = new Set();
  let extraPrice = 0;

  for (const group of groups) {
    if (group.type === 'addon') {
      const prefix = normalizeText(group.choiceLabel);
      const matchIdx = optStrings.findIndex(
        (opt, idx) => !consumed.has(idx) && normalizeText(String(opt || '').split('(')[0]) === prefix,
      );
      if (matchIdx !== -1) {
        consumed.add(matchIdx);
        const addonCost = Number(group.extraPrice) || 0;
        extraPrice += addonCost;
        mappedOptions.push({
          id: group.id,
          label: group.label,
          value: group.choiceLabel,
          isAddon: true,
          extraPrice: addonCost,
        });
      }
      continue;
    }

    const matchIdx = optStrings.findIndex((opt, idx) => {
      if (consumed.has(idx)) return false;
      const normOpt = normalizeText(opt);
      return (group.choices || []).some((ch) => normalizeText(ch) === normOpt);
    });

    if (matchIdx !== -1) {
      consumed.add(matchIdx);
      const exactChoice = (group.choices || []).find((ch) => normalizeText(ch) === normalizeText(optStrings[matchIdx]));
      mappedOptions.push({
        id: group.id,
        label: group.label,
        value: exactChoice || optStrings[matchIdx],
      });
    } else {
      mappedOptions.push({
        id: group.id,
        label: group.label,
        value: group.default || (group.choices && group.choices[0]) || '',
      });
    }
  }

  const leftoverNotes = optStrings.filter((_, idx) => !consumed.has(idx));
  return { mappedOptions, extraPrice, leftoverNotes };
}

export function mapQrOrderToPosItems(decoded, menuItems = []) {
  const byId = new Map(menuItems.map((m) => [m.id, m]));
  const items = [];
  let orderNoteAttached = false;

  for (const entry of decoded.rawItems || []) {
    if (!Array.isArray(entry) || !entry[0]) continue;
    const productId = String(entry[0]);
    const qty = Math.max(1, Math.floor(Number(entry[1]) || 1));
    const optStrings = Array.isArray(entry[2]) ? entry[2] : [];
    const itemNote = String(entry[3] || '').trim();

    const product = byId.get(productId);
    if (!product) {
      items.push({
        productId,
        name: `Producto no encontrado (${productId})`,
        qty,
        basePrice: 0,
        extraPrice: 0,
        price: 0,
        options: [],
        note: [itemNote, ...optStrings].filter(Boolean).join(' · '),
        available: false,
        isUnknown: true,
      });
      continue;
    }

    const { mappedOptions, extraPrice, leftoverNotes } = mapOptionsForProduct(product, optStrings);
    const basePrice = Number(product.price) || 0;
    const orderNotePart = decoded.orderNote && !orderNoteAttached ? `Mesa: ${decoded.orderNote}` : '';
    if (orderNotePart) orderNoteAttached = true;
    const combinedNote = [itemNote, ...leftoverNotes, orderNotePart]
      .filter(Boolean)
      .join(' · ');

    items.push({
      productId: product.id,
      name: product.name,
      qty,
      basePrice,
      extraPrice,
      price: basePrice + extraPrice,
      options: mappedOptions,
      note: combinedNote,
      available: product.available !== false,
      isUnknown: false,
    });
  }

  return items;
}
