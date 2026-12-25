// Дані людини в пам'яті + збереження в сховище (хмара Telegram або браузер).
// Кожна зміна тут же планує запис, тож решті коду не треба про це думати.

import * as storage from './storage.js';
import { SORT_BY_ID } from './logic.js';

export const KEYS = {
  profile: 'profile',
  notEat: 'not_eat',
  home: 'home',
  favorites: 'favorites',
  shopping: 'shopping',
  ui: 'ui',
};
export const MY_PREFIX = 'myr_';   // кожен власний рецепт — окремий ключ myr_<id>

const DEFAULT_PROFILE = { style: 'all', gentle: false, goal: 'maintain', onboarded: false };

export const state = {
  data: null,                     // рецепти й продукти (див. data.js)
  profile: { ...DEFAULT_PROFILE },
  notEat: new Set(),              // id продуктів, які людина НЕ їсть
  home: new Set(),                // id продуктів, які є вдома
  favorites: [],                  // id рецептів, нові — першими
  shopping: [],                   // [{ id, product, name, done, recipes: [], home }]
  my: [],                         // власні рецепти з форми
  ui: { mode: 'all', sort: 'rec' },   // mode: 'all' — з усього, що їм; 'home' — з того, що є вдома; sort — див. SORTS
};

// ---------- Підписка на зміни ----------
const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(what) {
  for (const fn of listeners) fn(what);
}

// ---------- Завантаження ----------

function strings(v) {
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
}

function normProfile(p) {
  const out = { ...DEFAULT_PROFILE };
  if (p && typeof p === 'object') {
    if (['pp', 'regular', 'all'].includes(p.style)) out.style = p.style;
    if (typeof p.gentle === 'boolean') out.gentle = p.gentle;
    if (['gain', 'maintain', 'lose'].includes(p.goal)) out.goal = p.goal;
    out.onboarded = p.onboarded === true;
  }
  return out;
}

function validMy(r) {
  return r && typeof r === 'object' && typeof r.id === 'string' && typeof r.title === 'string';
}

export async function loadUser() {
  const v = await storage.load(Object.values(KEYS));
  state.profile = normProfile(v[KEYS.profile]);
  state.notEat = new Set(strings(v[KEYS.notEat]));
  state.home = new Set(strings(v[KEYS.home]));
  state.favorites = strings(v[KEYS.favorites]);
  state.shopping = Array.isArray(v[KEYS.shopping])
    ? v[KEYS.shopping].filter((i) => i && typeof i.id === 'string' && typeof i.name === 'string')
      .map((i) => ({ ...i, recipes: strings(i.recipes), done: i.done === true }))
    : [];
  const ui = v[KEYS.ui] && typeof v[KEYS.ui] === 'object' ? v[KEYS.ui] : {};
  state.ui = { mode: ui.mode === 'home' ? 'home' : 'all', sort: SORT_BY_ID[ui.sort] ? ui.sort : 'rec' };

  const myKeys = await storage.keys(MY_PREFIX);
  const mv = myKeys.length ? await storage.load(myKeys) : {};
  state.my = myKeys.map((k) => mv[k]).filter(validMy)
    .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
}

// ---------- Профіль ----------

export function updateProfile(patch) {
  state.profile = { ...state.profile, ...patch };
  storage.save(KEYS.profile, state.profile);
  emit('profile');
}

export function setEats(id, yes) {
  if (yes) state.notEat.delete(id);
  else state.notEat.add(id);
  storage.save(KEYS.notEat, [...state.notEat]);
  emit('notEat');
}

export function replaceNotEat(set) {
  state.notEat = new Set(set);
  storage.save(KEYS.notEat, [...state.notEat]);
  emit('notEat');
}

export function setHome(id, yes) {
  if (yes) state.home.add(id);
  else state.home.delete(id);
  storage.save(KEYS.home, [...state.home]);
  emit('home');
}

export function replaceHome(set) {
  state.home = new Set(set);
  storage.save(KEYS.home, [...state.home]);
  emit('home');
}

export function setMode(mode) {
  state.ui = { ...state.ui, mode };
  storage.save(KEYS.ui, state.ui);
}

// Сортування на головній — зберігаємо разом з режимом (хмара Telegram), щоб не обирати щоразу.
export function setSort(sort) {
  if (!SORT_BY_ID[sort]) return;
  state.ui = { ...state.ui, sort };
  storage.save(KEYS.ui, state.ui);
}

// ---------- Обране ----------

export function isFavorite(id) {
  return state.favorites.includes(id);
}

export function toggleFavorite(id) {
  const i = state.favorites.indexOf(id);
  if (i >= 0) state.favorites.splice(i, 1);
  else state.favorites.unshift(id);
  storage.save(KEYS.favorites, state.favorites);
  emit('favorites');
  return i < 0;
}

// ---------- Покупки ----------

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function saveShopping() {
  storage.save(KEYS.shopping, state.shopping);
  emit('shopping');
}

function productName(id) {
  const p = state.data && state.data.products.get(id);
  return p ? p.name : id;
}

export function inShoppingOpen(productId) {
  return state.shopping.some((i) => i.product === productId && !i.done);
}

// Додати продукти (id з каталогу). Повертає список тих, що справді додалися.
export function addProductsToShopping(productIds, recipeId) {
  const added = [];
  for (const pid of productIds) {
    let item = state.shopping.find((i) => i.product === pid);
    if (!item) {
      item = { id: newId(), product: pid, name: productName(pid), done: false, recipes: [] };
      state.shopping.push(item);
      added.push(pid);
    } else if (item.done) {
      item.done = false;      // колись купували, а тепер знову треба
      item.home = false;
      added.push(pid);
    }
    if (recipeId && !item.recipes.includes(recipeId)) item.recipes.push(recipeId);
  }
  saveShopping();
  return added;
}

// Свій пункт текстом. Якщо назва збігається з продуктом з каталогу — прив'язуємо до нього.
export function addCustomItem(text) {
  const name = text.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!name) return 'empty';
  const lower = name.toLowerCase();
  const match = state.data ? [...state.data.products.values()].find((p) => !p.always_home && p.name.toLowerCase() === lower) : null;
  if (match) {
    if (inShoppingOpen(match.id)) return 'exists';
    addProductsToShopping([match.id]);
    return 'added';
  }
  if (state.shopping.some((i) => !i.done && i.name.toLowerCase() === lower)) return 'exists';
  state.shopping.push({ id: newId(), product: null, name, done: false, recipes: [] });
  saveShopping();
  return 'added';
}

// «Куплено»: продукт з каталогу автоматично позначається «є вдома».
export function toggleBought(itemId) {
  const item = state.shopping.find((i) => i.id === itemId);
  if (!item) return;
  item.done = !item.done;
  if (item.product) {
    if (item.done && !state.home.has(item.product)) {
      state.home.add(item.product);
      item.home = true;
      storage.save(KEYS.home, [...state.home]);
      emit('home');
    } else if (!item.done && item.home) {
      state.home.delete(item.product);
      item.home = false;
      storage.save(KEYS.home, [...state.home]);
      emit('home');
    }
  }
  saveShopping();
}

export function removeShoppingItem(itemId) {
  state.shopping = state.shopping.filter((i) => i.id !== itemId);
  saveShopping();
}

export function clearBought() {
  const n = state.shopping.filter((i) => i.done).length;
  state.shopping = state.shopping.filter((i) => !i.done);
  saveShopping();
  return n;
}

// ---------- Власні рецепти (форма) ----------

export function newMyId() {
  return 'm' + newId();
}

export async function saveMyRecipe(rec) {
  await storage.saveNow(MY_PREFIX + rec.id, rec);
  const i = state.my.findIndex((r) => r.id === rec.id);
  if (i >= 0) state.my[i] = rec;
  else state.my.unshift(rec);
  emit('my');
}

export async function deleteMyRecipe(id) {
  await storage.remove(MY_PREFIX + id);
  state.my = state.my.filter((r) => r.id !== id);
  emit('my');
}

// ---------- Очистити все ----------

export async function resetAll() {
  await storage.clearAll();
  state.profile = { ...DEFAULT_PROFILE };
  state.notEat = new Set();
  state.home = new Set();
  state.favorites = [];
  state.shopping = [];
  state.my = [];
  state.ui = { mode: 'all', sort: 'rec' };
  emit('reset');
}
