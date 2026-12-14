/**
 * Servicio de Inventario, Recetas, Costos (COGS) y Kardex en IndexedDB.
 */
import {
  addRecord, deleteRecord, getAll, getByKey, putRecord, toLocalDateKey,
} from './db-service.js';

export const INGREDIENT_UNITS = ['g', 'ml', 'und'];

const ADDON_TO_PRODUCT_ID = {
  'extra-taper-llevar': 'taper-para-llevar',
  'extra-vaso-llevar': 'vaso-para-llevar',
  'extra-salsa-criolla': 'extra-salsa-criolla',
};

export const INGREDIENT_CATEGORIES = [
  'Carnes', 'Panadería', 'Lácteos', 'Café y Tés',
  'Frutas y Verduras', 'Abarrotes', 'Envases', 'Bebidas', 'Otros',
];

function slugifyId(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'insumo';
}

function roundQty(val) {
  return Math.round((Number(val) || 0) * 1000) / 1000;
}

function roundMoney(val) {
  return Math.round((Number(val) || 0) * 10000) / 10000;
}

export async function getIngredients() {
  const list = await getAll('ingredients');
  return list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es'));
}

export async function saveIngredient(data) {
  const now = new Date().toISOString();
  const id = data.id || `ing-${slugifyId(data.name)}-${Date.now().toString(36).slice(-4)}`;
  const unit = INGREDIENT_UNITS.includes(data.unit) ? data.unit : 'und';
  const record = {
    id,
    name: String(data.name || '').trim() || 'Insumo sin nombre',
    category: String(data.category || 'Otros').trim() || 'Otros',
    unit,
    stock: roundQty(data.stock),
    minStock: Math.max(0, roundQty(data.minStock)),
    unitCost: Math.max(0, roundMoney(data.unitCost)),
    supplier: String(data.supplier || '').trim(),
    updatedAt: now,
  };
  await putRecord('ingredients', record);
  return record;
}

export async function deleteIngredient(id) {
  await deleteRecord('ingredients', id);
  const recipes = await getAll('recipes');
  for (const r of recipes) {
    const filtered = (r.items || []).filter((it) => it.ingredientId !== id);
    if (filtered.length !== (r.items || []).length) {
      if (filtered.length === 0) {
        await deleteRecord('recipes', r.productId);
      } else {
        await putRecord('recipes', { ...r, items: filtered, updatedAt: new Date().toISOString() });
      }
    }
  }
}

export async function getRecipes() {
  return getAll('recipes');
}

export async function getRecipeByProduct(productId) {
  return getByKey('recipes', productId);
}

export async function saveRecipe(productId, items = []) {
  const cleanItems = (items || [])
    .map((it) => ({
      ingredientId: String(it.ingredientId || '').trim(),
      qty: roundQty(it.qty),
    }))
    .filter((it) => it.ingredientId && it.qty > 0);

  if (cleanItems.length === 0) {
    await deleteRecord('recipes', productId);
    return null;
  }

  const record = {
    productId,
    items: cleanItems,
    updatedAt: new Date().toISOString(),
  };
  await putRecord('recipes', record);
  return record;
}

export async function deleteRecipe(productId) {
  await deleteRecord('recipes', productId);
}

export function calculateRecipeCost(recipe, ingredientsMap) {
  if (!recipe || !Array.isArray(recipe.items) || recipe.items.length === 0) {
    return { cost: 0, missingIngredients: 0 };
  }
  let cost = 0;
  let missingIngredients = 0;
  for (const item of recipe.items) {
    const ing = ingredientsMap.get(item.ingredientId);
    if (!ing) {
      missingIngredients += 1;
      continue;
    }
    cost += (Number(item.qty) || 0) * (Number(ing.unitCost) || 0);
  }
  return { cost: Math.round(cost * 100) / 100, missingIngredients };
}

export function getMenuWithCosts(menuItems = [], recipes = [], ingredients = []) {
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const recMap = new Map(recipes.map((r) => [r.productId, r]));

  return menuItems.map((product) => {
    const recipe = recMap.get(product.id) || null;
    const hasRecipe = Boolean(recipe && Array.isArray(recipe.items) && recipe.items.length > 0);
    const { cost, missingIngredients } = calculateRecipeCost(recipe, ingMap);
    const price = Number(product.price) || 0;
    const marginAmount = Math.round((price - cost) * 100) / 100;
    const marginPct = price > 0 ? Math.round(((price - cost) / price) * 1000) / 10 : 0;
    return {
      ...product,
      recipe,
      hasRecipe,
      recipeCost: cost,
      missingIngredients,
      marginAmount,
      marginPct,
    };
  });
}

export function getLowStockIngredients(ingredients = []) {
  return ingredients
    .filter((ing) => (Number(ing.stock) || 0) <= (Number(ing.minStock) || 0))
    .sort((a, b) => (Number(a.stock) || 0) - (Number(b.stock) || 0));
}

export async function getInventoryMovements({ limit = 200, ingredientId = '', type = '' } = {}) {
  const all = await getAll('inventory_movements');
  return all
    .filter((m) => {
      if (ingredientId && m.ingredientId !== ingredientId) return false;
      if (type && type !== 'todos' && m.type !== type) return false;
      return true;
    })
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
    .slice(0, limit);
}

export async function registerPurchase({
  ingredientId,
  qty,
  totalCost,
  supplier = '',
  note = '',
  paymentMethod = 'Efectivo',
  recordExpense = true,
  affectsCash = false,
}) {
  const ing = await getByKey('ingredients', ingredientId);
  if (!ing) throw new Error('Insumo no encontrado.');

  const buyQty = roundQty(qty);
  const cost = Math.max(0, Number(totalCost) || 0);
  if (buyQty <= 0) throw new Error('La cantidad comprada debe ser mayor a cero.');

  const prevStock = Number(ing.stock) || 0;
  const prevUnitCost = Number(ing.unitCost) || 0;
  const nextStock = roundQty(prevStock + buyQty);

  let nextUnitCost = prevUnitCost;
  if (cost > 0) {
    if (prevStock > 0) {
      nextUnitCost = roundMoney(((prevStock * prevUnitCost) + cost) / nextStock);
    } else {
      nextUnitCost = roundMoney(cost / buyQty);
    }
  }

  const now = new Date();
  const updatedIng = {
    ...ing,
    stock: nextStock,
    unitCost: nextUnitCost,
    supplier: String(supplier || ing.supplier || '').trim(),
    updatedAt: now.toISOString(),
  };
  await putRecord('ingredients', updatedIng);

  const unitCostPurchase = roundMoney(cost / buyQty);
  await addRecord('inventory_movements', {
    fecha: now.toISOString(),
    dateKey: toLocalDateKey(now),
    ingredientId: ing.id,
    ingredientName: ing.name,
    type: 'compra',
    qtyDelta: buyQty,
    unit: ing.unit,
    unitCost: unitCostPurchase,
    totalCost: Math.round(cost * 100) / 100,
    refId: null,
    note: String(note || supplier || 'Compra de insumo').trim(),
  });

  if (recordExpense && cost > 0) {
    await addRecord('expenses', {
      fecha: now.toISOString(),
      dateKey: toLocalDateKey(now),
      category: 'insumos',
      description: `Compra: ${buyQty} ${ing.unit} ${ing.name}`,
      amount: Math.round(cost * 100) / 100,
      paymentMethod: paymentMethod || 'Efectivo',
      affectsCash: paymentMethod === 'Efectivo' ? Boolean(affectsCash) : false,
      ingredientId: ing.id,
      qtyBought: buyQty,
      note: String(note || supplier || '').trim(),
    });
  }

  return updatedIng;
}

export async function registerStockAdjustment({
  ingredientId,
  type = 'merma',
  qtyDelta,
  newStock = null,
  note = '',
}) {
  const ing = await getByKey('ingredients', ingredientId);
  if (!ing) throw new Error('Insumo no encontrado.');

  const prevStock = Number(ing.stock) || 0;
  let delta;
  if (newStock !== null && newStock !== undefined && type === 'ajuste') {
    delta = roundQty(Number(newStock) - prevStock);
  } else {
    const raw = roundQty(qtyDelta);
    delta = type === 'merma' ? -Math.abs(raw) : raw;
  }

  if (delta === 0) throw new Error('El ajuste no genera cambio en el stock.');

  const nextStock = roundQty(prevStock + delta);
  const now = new Date();
  const updatedIng = {
    ...ing,
    stock: nextStock,
    updatedAt: now.toISOString(),
  };
  await putRecord('ingredients', updatedIng);

  const unitCost = Number(ing.unitCost) || 0;
  await addRecord('inventory_movements', {
    fecha: now.toISOString(),
    dateKey: toLocalDateKey(now),
    ingredientId: ing.id,
    ingredientName: ing.name,
    type: type === 'merma' ? 'merma' : 'ajuste',
    qtyDelta: delta,
    unit: ing.unit,
    unitCost,
    totalCost: Math.round(Math.abs(delta) * unitCost * 100) / 100,
    refId: null,
    note: String(note || (type === 'merma' ? 'Merma / desperdicio' : 'Ajuste manual')).trim(),
  });

  return updatedIng;
}

export async function consumeInventoryForSale(saleRecord) {
  const items = Array.isArray(saleRecord?.items) ? saleRecord.items : [];
  if (items.length === 0) return { cogs: 0, lowStockAlerts: [] };

  const [recipes, ingredients] = await Promise.all([getRecipes(), getIngredients()]);
  if (recipes.length === 0 || ingredients.length === 0) {
    return { cogs: 0, lowStockAlerts: [] };
  }

  const recipeMap = new Map(recipes.map((r) => [r.productId, r]));
  const ingMap = new Map(ingredients.map((i) => [i.id, { ...i }]));
  const consumedByIng = new Map();

  let cogs = 0;
  const accumulateRecipe = (productId, soldQty) => {
    const recipe = recipeMap.get(productId);
    if (!recipe || !Array.isArray(recipe.items)) return;
    for (const rItem of recipe.items) {
      const ing = ingMap.get(rItem.ingredientId);
      if (!ing) continue;
      const needed = (Number(rItem.qty) || 0) * soldQty;
      if (needed <= 0) continue;
      consumedByIng.set(ing.id, (consumedByIng.get(ing.id) || 0) + needed);
      cogs += needed * (Number(ing.unitCost) || 0);
    }
  };

  for (const item of items) {
    const productId = item.productId || item.id;
    const soldQty = Number(item.qty) || 1;
    accumulateRecipe(productId, soldQty);

    for (const opt of item.options || []) {
      const addonProdId = ADDON_TO_PRODUCT_ID[opt?.id];
      if (addonProdId && opt.selected !== false) {
        accumulateRecipe(addonProdId, soldQty);
      }
    }
  }

  const now = new Date();
  const fecha = saleRecord.fecha || now.toISOString();
  const dateKey = saleRecord.dateKey || toLocalDateKey(now);
  const lowStockAlerts = [];

  for (const [ingId, usedQty] of consumedByIng.entries()) {
    const ing = ingMap.get(ingId);
    if (!ing) continue;
    const delta = -roundQty(usedQty);
    const nextStock = roundQty((Number(ing.stock) || 0) + delta);
    ing.stock = nextStock;
    ing.updatedAt = fecha;
    await putRecord('ingredients', ing);

    const unitCost = Number(ing.unitCost) || 0;
    await addRecord('inventory_movements', {
      fecha,
      dateKey,
      ingredientId: ing.id,
      ingredientName: ing.name,
      type: 'venta',
      qtyDelta: delta,
      unit: ing.unit,
      unitCost,
      totalCost: Math.round(usedQty * unitCost * 100) / 100,
      refId: saleRecord.id || null,
      note: saleRecord.tableLabel || 'Venta POS',
    });

    if (nextStock <= (Number(ing.minStock) || 0)) {
      lowStockAlerts.push({ id: ing.id, name: ing.name, stock: nextStock, unit: ing.unit });
    }
  }

  return {
    cogs: Math.round(cogs * 100) / 100,
    lowStockAlerts,
  };
}

export async function revertInventoryForSale(saleRecord) {
  if (!saleRecord?.id) return { revertedCount: 0 };
  const allMovements = await getAll('inventory_movements');
  const alreadyReverted = allMovements.some(
    (m) => m.refId === saleRecord.id && m.type === 'reversion',
  );
  if (alreadyReverted) return { revertedCount: 0 };

  const saleMovements = allMovements.filter(
    (m) => m.refId === saleRecord.id && m.type === 'venta',
  );
  if (saleMovements.length === 0) return { revertedCount: 0 };

  const now = new Date();
  const fecha = now.toISOString();
  const dateKey = toLocalDateKey(now);
  let revertedCount = 0;

  for (const mov of saleMovements) {
    const ing = await getByKey('ingredients', mov.ingredientId);
    if (!ing) continue;
    const restoreQty = roundQty(Math.abs(Number(mov.qtyDelta) || 0));
    if (restoreQty <= 0) continue;

    ing.stock = roundQty((Number(ing.stock) || 0) + restoreQty);
    ing.updatedAt = fecha;
    await putRecord('ingredients', ing);

    await addRecord('inventory_movements', {
      fecha,
      dateKey,
      ingredientId: ing.id,
      ingredientName: ing.name,
      type: 'reversion',
      qtyDelta: restoreQty,
      unit: ing.unit,
      unitCost: Number(mov.unitCost) || 0,
      totalCost: Math.round(restoreQty * (Number(mov.unitCost) || 0) * 100) / 100,
      refId: saleRecord.id,
      note: `Anulación: ${saleRecord.tableLabel || 'Pedido'}`,
    });
    revertedCount += 1;
  }

  return { revertedCount };
}

export async function registerPurchaseBatch({
  supplier = '', paymentMethod = 'Efectivo', affectsCash = true,
  recordExpense = true, note = '', source = 'manual', items = [],
}) {
  const validItems = (items || []).filter((it) => (Number(it.qty) || 0) > 0);
  if (validItems.length === 0) {
    throw new Error('Agrega al menos un insumo con cantidad mayor a cero.');
  }

  const existing = await getIngredients();
  const byName = new Map(
    existing.map((i) => [String(i.name || '').trim().toLowerCase(), i]),
  );

  let batchTotalCost = 0;
  const summaryParts = [];

  for (const item of validItems) {
    let targetId = item.ingredientId;
    if (!targetId && item.name) {
      const normalized = String(item.name).trim().toLowerCase();
      let found = byName.get(normalized);
      if (!found) {
        found = await saveIngredient({
          name: item.name,
          category: item.category || 'Otros',
          unit: INGREDIENT_UNITS.includes(item.unit) ? item.unit : 'und',
          stock: 0,
          minStock: 0,
          unitCost: 0,
          supplier,
        });
        byName.set(normalized, found);
      }
      targetId = found.id;
    }
    if (!targetId) continue;

    const cost = Math.max(0, Number(item.totalCost) || 0);
    const updated = await registerPurchase({
      ingredientId: targetId,
      qty: Number(item.qty),
      totalCost: cost,
      supplier,
      note: note || (source === 'whatsapp_agent' ? 'Registro desde WhatsApp' : 'Compra rápida'),
      paymentMethod,
      recordExpense: false,
      affectsCash: false,
    });
    batchTotalCost += cost;
    summaryParts.push(`${item.qty} ${updated.unit} ${updated.name}`);
  }

  batchTotalCost = Math.round(batchTotalCost * 100) / 100;
  if (recordExpense && batchTotalCost > 0) {
    const now = new Date();
    const supLabel = supplier ? ` · ${supplier}` : '';
    const sourceTag = source === 'whatsapp_agent' ? ' [WhatsApp]' : '';
    await addRecord('expenses', {
      fecha: now.toISOString(),
      dateKey: toLocalDateKey(now),
      category: 'insumos',
      description: `Compra (${summaryParts.length} ítem${summaryParts.length === 1 ? '' : 's'})${supLabel}`,
      amount: batchTotalCost,
      paymentMethod: paymentMethod || 'Efectivo',
      affectsCash: paymentMethod === 'Efectivo' ? Boolean(affectsCash) : false,
      ingredientId: null,
      qtyBought: summaryParts.length,
      note: `${summaryParts.join(', ')}${note ? ` | ${note}` : ''}${sourceTag}`,
    });
  }

  return { count: summaryParts.length, totalCost: batchTotalCost };
}
