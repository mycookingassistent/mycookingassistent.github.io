// Завантаження рецептів і продуктів.
// Спершу пробуємо справжню базу (data/recipes.json + data/products.json).
// Якщо її ще немає або вона з помилкою — беремо тестові файли.

import { CONFIG } from './config.js';

async function fetchJSON(url) {
  // no-cache: браузер щоразу перепитує, чи не змінився файл (бачимо свіжі рецепти одразу).
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export async function loadData() {
  try {
    const [recipesDoc, productsDoc] = await Promise.all([
      fetchJSON(CONFIG.data.recipes),
      fetchJSON(CONFIG.data.products),
    ]);
    if (!Array.isArray(recipesDoc && recipesDoc.recipes) || !recipesDoc.recipes.length) throw new Error('у recipes.json немає рецептів');
    if (!Array.isArray(productsDoc && productsDoc.products)) throw new Error('у products.json немає продуктів');
    return buildIndex(recipesDoc, productsDoc, false);
  } catch (e) {
    console.info('Справжньої бази рецептів ще немає — показую тестові.', e.message);
  }
  const [recipesDoc, productsDoc] = await Promise.all([
    fetchJSON(CONFIG.data.testRecipes),
    fetchJSON(CONFIG.data.testProducts),
  ]);
  return buildIndex(recipesDoc, productsDoc, true);
}

function arr(v) {
  return Array.isArray(v) ? v : [];
}

function num(v) {
  return typeof v === 'number' && isFinite(v) ? v : null;
}

export function buildIndex(recipesDoc, productsDoc, isTest) {
  const warnings = [];
  const groups = arr(productsDoc.groups).filter((g) => g && g.id && g.name);
  const groupsById = new Map(groups.map((g) => [g.id, g]));

  const products = new Map();
  for (const p of arr(productsDoc.products)) {
    if (!p || !p.id || !p.name) continue;
    products.set(p.id, {
      id: p.id,
      name: p.name,
      group: p.group || '',
      always_home: p.always_home === true,
      substitutes: arr(p.substitutes).filter((s) => typeof s === 'string'),
    });
  }

  const recipes = [];
  for (const r of arr(recipesDoc.recipes)) {
    if (!r || !r.id || !r.title || !Array.isArray(r.ingredients)) {
      warnings.push(`рецепт без id/назви/продуктів: ${r && (r.id || r.title)}`);
      continue;
    }
    const ingredients = [];
    for (const ing of r.ingredients) {
      if (!ing || !ing.product) continue;
      if (!products.has(ing.product)) {
        warnings.push(`${r.id}: немає продукту «${ing.product}» у каталозі`);
        products.set(ing.product, { id: ing.product, name: ing.product, group: '', always_home: false, substitutes: [] });
      }
      ingredients.push({
        product: ing.product,
        amount: num(ing.amount),
        unit: typeof ing.unit === 'string' ? ing.unit : '',
        optional: ing.optional === true,
        substitutes: Array.isArray(ing.substitutes) ? ing.substitutes.filter((s) => typeof s === 'string') : undefined,
        note: typeof ing.note === 'string' ? ing.note : '',
      });
    }
    const n = r.nutrition_per_serving || {};
    recipes.push({
      id: String(r.id),
      title: String(r.title),
      meals: arr(r.meals),
      style: arr(r.style),
      gentle: r.gentle === true,
      time: num(r.time_min),
      servings: num(r.servings) && r.servings > 0 ? r.servings : 1,
      nutrition: { kcal: num(n.kcal), protein: num(n.protein), fat: num(n.fat), carbs: num(n.carbs) },
      photo: r.photo && typeof r.photo.url === 'string' ? { url: r.photo.url, author: r.photo.author || '', page: r.photo.page || '' } : null,
      ingredients,
      steps: arr(r.steps).filter((s) => typeof s === 'string' && s.trim()),
      source: r.source && typeof r.source.url === 'string' ? { name: r.source.name || 'Джерело', url: r.source.url } : null,
      addedBy: r.added_by === 'nastya' ? 'nastya' : 'base',
    });
  }

  // Заміни, яких немає в каталозі, просто не враховуються — попереджаємо про них.
  for (const p of products.values()) {
    for (const s of p.substitutes) if (!products.has(s)) warnings.push(`${p.id}: заміна «${s}» відсутня в каталозі`);
  }
  if (warnings.length) console.warn('Перевірка даних рецептів:', warnings);

  return {
    groups,
    groupsById,
    products,
    recipes,
    byId: new Map(recipes.map((r) => [r.id, r])),
    isTest,
  };
}
