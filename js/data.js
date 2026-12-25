// Завантаження рецептів, продуктів і фото страв.
// Спершу пробуємо справжню базу (data/recipes.json + data/products.json).
// Якщо її ще немає або вона з помилкою — беремо тестові файли.
// data/photos.json — необов'язковий: якщо є, фото звідти важливіші за фото в рецептах.

import { CONFIG } from './config.js';

async function fetchJSON(url) {
  // no-cache: браузер щоразу перепитує, чи не змінився файл (бачимо свіжі рецепти одразу).
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

// Необов'язковий файл: немає або зламаний — просто null.
async function fetchOptional(url) {
  try {
    return await fetchJSON(url);
  } catch (e) {
    return null;
  }
}

export async function loadData() {
  const photosP = CONFIG.data.photos ? fetchOptional(CONFIG.data.photos) : Promise.resolve(null);
  try {
    const [recipesDoc, productsDoc, photosDoc] = await Promise.all([
      fetchJSON(CONFIG.data.recipes),
      fetchJSON(CONFIG.data.products),
      photosP,
    ]);
    if (!Array.isArray(recipesDoc && recipesDoc.recipes) || !recipesDoc.recipes.length) throw new Error('у recipes.json немає рецептів');
    if (!Array.isArray(productsDoc && productsDoc.products)) throw new Error('у products.json немає продуктів');
    return buildIndex(recipesDoc, productsDoc, false, photosDoc);
  } catch (e) {
    console.info('Справжньої бази рецептів ще немає — показую тестові.', e.message);
  }
  const [recipesDoc, productsDoc, photosDoc] = await Promise.all([
    fetchJSON(CONFIG.data.testRecipes),
    fetchJSON(CONFIG.data.testProducts),
    photosP,
  ]);
  return buildIndex(recipesDoc, productsDoc, true, photosDoc);
}

function arr(v) {
  return Array.isArray(v) ? v : [];
}

function num(v) {
  return typeof v === 'number' && isFinite(v) ? v : null;
}

function str(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function isWeb(url) {
  return /^https?:\/\/\S+$/i.test(url);
}

// Назва фотобанку за адресою (якщо в даних її не вказано).
export function photoSource(url) {
  if (/unsplash\.com/i.test(url)) return 'Unsplash';
  if (/pexels\.com/i.test(url)) return 'Pexels';
  if (/wikimedia\.org|wikipedia\.org/i.test(url)) return 'Wikimedia Commons';
  return '';
}

// focus — яку точку фото тримати в кадрі при обрізці (CSS object-position): «50% 70%»,
// «center top». Лише відсотки й слова left/center/right/top/bottom; інакше — '' (центр).
const FOCUS_TOKEN = /^(?:\d{1,3}(?:\.\d+)?%|left|center|right|top|bottom)$/i;
export function normFocus(v) {
  if (typeof v !== 'string') return '';
  const parts = v.trim().split(/\s+/);
  if (!parts[0] || parts.length > 2 || !parts.every((t) => FOCUS_TOKEN.test(t))) return '';
  return parts.join(' ').toLowerCase();
}

// Фото: { url, author, page, source, license, focus } або null.
export function normPhoto(p) {
  if (!p || typeof p !== 'object') return null;
  const url = str(p.url);
  if (!isWeb(url)) return null;
  const page = str(p.page);
  return {
    url,
    author: str(p.author),
    page: isWeb(page) ? page : '',
    source: str(p.source) || photoSource(url),
    license: str(p.license),
    focus: normFocus(p.focus),
  };
}

// Підпис під фото: «Фото: {author} / {source}», для Wikimedia ще «, {license}».
export function photoCredit(photo) {
  if (!photo) return '';
  const who = [photo.author, photo.source].filter(Boolean).join(' / ');
  if (!who) return '';
  const showLicense = photo.license && !/unsplash|pexels/i.test(photo.source);
  return `Фото: ${who}${showLicense ? ', ' + photo.license : ''}`;
}

// Каталог добавок «за бажанням» (addons на верхньому рівні recipes.json).
// Кожна добавка — на 1 порцію: { product, amount, unit, nutrition, gentle }.
// Продукту немає в каталозі — добавку пропускаємо (інакше на кнопці був би id замість назви).
function buildAddons(list, products, warnings) {
  const addons = new Map();
  const bad = new Set();
  for (const a of arr(list)) {
    if (!a || typeof a.product !== 'string' || !a.product) continue;
    if (!products.has(a.product)) {
      warnings.push(`добавка «${a.product}»: немає в каталозі продуктів`);
      bad.add(a.product);
      continue;
    }
    if (addons.has(a.product)) {
      warnings.push(`добавка «${a.product}» записана двічі — беру першу`);
      continue;
    }
    // Як і в рецептах: щадна лише та, що позначена gentle: true.
    if (typeof a.gentle !== 'boolean') warnings.push(`добавка «${a.product}»: немає gentle — вважаю не щадною`);
    const n = a.nutrition || {};
    addons.set(a.product, {
      product: a.product,
      amount: num(a.amount),
      unit: typeof a.unit === 'string' ? a.unit : '',
      nutrition: { kcal: num(n.kcal), protein: num(n.protein), fat: num(n.fat), carbs: num(n.carbs) },
      gentle: a.gentle === true,
    });
  }
  return { addons, bad };
}

export function buildIndex(recipesDoc, productsDoc, isTest, photosDoc = null) {
  const warnings = [];
  const groups = arr(productsDoc.groups).filter((g) => g && g.id && g.name);
  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const photos = photosDoc && photosDoc.photos && typeof photosDoc.photos === 'object' ? photosDoc.photos : {};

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

  const { addons, bad: badAddons } = buildAddons(recipesDoc.addons, products, warnings);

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
    const id = String(r.id);
    const ph = photos[id];
    if (ph && ph.focus != null && !normFocus(ph.focus)) {
      warnings.push(`${id}: focus «${ph.focus}» не схоже на "50% 70%" — фото буде по центру`);
    }
    // Добавки, які пасують саме до цієї страви (id з каталогу addons).
    const recipeAddons = [];
    for (const pid of arr(r.addons)) {
      const a = addons.get(pid);
      if (a) {
        if (!recipeAddons.includes(a)) recipeAddons.push(a);
      } else if (!badAddons.has(pid)) {
        warnings.push(`${id}: добавки «${pid}» немає в каталозі addons`);
      }
    }
    recipes.push({
      id,
      title: String(r.title),
      meals: arr(r.meals),
      course: r.course === 'first' ? 'first' : 'second',   // немає поля — «друге»
      taste: r.taste === 'savory' ? 'savory' : 'sweet',      // сніданок: немає поля — «солодкий»
      style: arr(r.style),
      gentle: r.gentle === true,
      time: num(r.time_min),
      servings: num(r.servings) && r.servings > 0 ? r.servings : 1,
      nutrition: { kcal: num(n.kcal), protein: num(n.protein), fat: num(n.fat), carbs: num(n.carbs) },
      // фото з photos.json — важливіше; null там означає «без фото» (заставка)
      photo: photos[id] === null ? null : normPhoto(photos[id]) || normPhoto(r.photo),
      ingredients,
      addons: recipeAddons,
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
    addons,
    recipes,
    byId: new Map(recipes.map((r) => [r.id, r])),
    isTest,
  };
}
