// Сховище даних людини.
// У Telegram — хмара Telegram (CloudStorage): у кожного свої дані на всіх пристроях.
// Поза Telegram — localStorage браузера. Якщо й він недоступний — пам'ять (до перезапуску).
//
// Обмеження Telegram: до 1024 ключів, значення до 4096 символів. Великі значення
// (наприклад, довгий список покупок) ми самі ділимо на частини: ключ__0, ключ__1…

import { CONFIG } from './config.js';
import { cloudStorage } from './tg.js';

const MAX_BYTES = 4000;     // розмір однієї частини (у байтах UTF-8 — так надійно за будь-якого підрахунку)
const DEBOUNCE_MS = 300;    // зберігаємо не на кожен дотик, а через мить після останнього

let backend = null;
const chunkCount = new Map();   // ключ → на скільки частин зараз поділене значення (0 — не поділене)
const pending = new Map();      // ключ → { value, timer } — заплановані записи
let queue = Promise.resolve();  // записи йдуть по черзі, щоб не наступали один одному на п'яти
let onError = null;

// ---------- Варіанти сховища ----------

function cloudBackend(cs) {
  const call = (method, ...args) => new Promise((resolve, reject) => {
    try {
      cs[method](...args, (err, res) => (err ? reject(new Error(String(err))) : resolve(res)));
    } catch (e) { reject(e); }
  });
  return {
    name: 'cloud',
    getItems: (keys) => (keys.length ? call('getItems', keys) : Promise.resolve({})),
    setItem: (k, v) => call('setItem', k, v),
    removeItems: (keys) => (keys.length ? call('removeItems', keys) : Promise.resolve(true)),
    getKeys: () => call('getKeys'),
  };
}

function localBackend(prefix) {
  const ls = window.localStorage;
  return {
    name: 'local',
    async getItems(keys) {
      const out = {};
      for (const k of keys) out[k] = ls.getItem(prefix + k) ?? '';
      return out;
    },
    async setItem(k, v) { ls.setItem(prefix + k, v); return true; },
    async removeItems(keys) { for (const k of keys) ls.removeItem(prefix + k); return true; },
    async getKeys() {
      const out = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k && k.startsWith(prefix)) out.push(k.slice(prefix.length));
      }
      return out;
    },
  };
}

function memoryBackend() {
  const m = new Map();
  return {
    name: 'memory',
    async getItems(keys) { const out = {}; for (const k of keys) out[k] = m.get(k) ?? ''; return out; },
    async setItem(k, v) { m.set(k, v); return true; },
    async removeItems(keys) { for (const k of keys) m.delete(k); return true; },
    async getKeys() { return [...m.keys()]; },
  };
}

// Для перевірки в браузері (?storage=sim): поводиться як хмара Telegram —
// із затримкою й тими самими обмеженнями на ключі та розмір значення.
function simBackend(inner) {
  const wait = () => new Promise((r) => setTimeout(r, 40));
  return {
    name: 'sim',
    async getItems(keys) { await wait(); return inner.getItems(keys); },
    async setItem(k, v) {
      await wait();
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(k)) throw new Error('KEY_INVALID ' + k);
      if (v.length > 4096) throw new Error('VALUE_TOO_LONG ' + k + ' ' + v.length);
      const keys = await inner.getKeys();
      if (!keys.includes(k) && keys.length >= 1024) throw new Error('KEYS_LIMIT');
      return inner.setItem(k, v);
    },
    async removeItems(keys) { await wait(); return inner.removeItems(keys); },
    async getKeys() { await wait(); return inner.getKeys(); },
  };
}

function localAvailable() {
  try {
    const k = CONFIG.storagePrefix + '__test';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch (e) {
    return false;
  }
}

// ---------- Запуск ----------

// Повертає, де зберігаються дані: 'cloud' | 'local' | 'sim' | 'memory'.
export function initStorage({ onWriteError } = {}) {
  onError = onWriteError || null;
  const cs = cloudStorage();
  if (cs) backend = cloudBackend(cs);
  else if (localAvailable()) {
    backend = localBackend(CONFIG.storagePrefix);
    if (new URLSearchParams(location.search).get('storage') === 'sim') backend = simBackend(backend);
  } else backend = memoryBackend();

  // Перед закриттям застосунку — дописати все, що чекає в черзі.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
  window.addEventListener('pagehide', flushAll);
  return backend.name;
}

export function backendName() {
  return backend ? backend.name : 'memory';
}

// ---------- Читання ----------

// Прочитати кілька ключів одразу. Повертає { ключ: значення або undefined }.
export async function load(keys) {
  const raw = await backend.getItems(keys);
  const result = {};
  const chunked = [];
  for (const k of keys) {
    const v = raw[k];
    if (v == null || v === '') { result[k] = undefined; chunkCount.set(k, 0); continue; }
    let parsed;
    try { parsed = JSON.parse(v); } catch (e) {
      console.warn('Сховище: не вдалося прочитати', k);
      result[k] = undefined;
      continue;
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Number.isInteger(parsed.__chunks)) {
      chunked.push([k, parsed.__chunks]);
    } else {
      result[k] = parsed;
      chunkCount.set(k, 0);
    }
  }
  if (chunked.length) {
    const partKeys = chunked.flatMap(([k, n]) => partNames(k, 0, n));
    const raw2 = await backend.getItems(partKeys);
    for (const [k, n] of chunked) {
      const text = partNames(k, 0, n).map((p) => raw2[p] || '').join('');
      try {
        result[k] = JSON.parse(text);
        chunkCount.set(k, n);
      } catch (e) {
        console.warn('Сховище: пошкоджене значення', k);
        result[k] = undefined;
      }
    }
  }
  return result;
}

// Усі ключі з певним початком (без службових частин ключ__N).
export async function keys(prefix) {
  const all = await backend.getKeys();
  return all.filter((k) => k.startsWith(prefix) && !/__\d+$/.test(k));
}

// ---------- Запис ----------

// Зберегти «трохи згодом» (для частих дрібних змін: галочки, обране).
export function save(key, value) {
  const p = pending.get(key);
  if (p) clearTimeout(p.timer);
  const timer = setTimeout(() => flushKey(key), DEBOUNCE_MS);
  pending.set(key, { value, timer });
}

// Зберегти одразу й дочекатися результату (для рецептів з форми).
export function saveNow(key, value) {
  const p = pending.get(key);
  if (p) { clearTimeout(p.timer); pending.delete(key); }
  return enqueue(() => writeNow(key, value));
}

export function flushAll() {
  for (const key of [...pending.keys()]) flushKey(key);
  return queue;
}

function flushKey(key) {
  const p = pending.get(key);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(key);
  enqueue(() => writeNow(key, p.value)).catch((e) => {
    console.error('Сховище: не вдалося зберегти', key, e);
    if (onError) onError(e);
  });
}

function enqueue(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function writeNow(key, value) {
  const text = JSON.stringify(value);
  const old = chunkCount.get(key) || 0;
  const parts = splitByBytes(text, MAX_BYTES);
  if (parts.length === 1) {
    await backend.setItem(key, text);
    if (old > 0) await backend.removeItems(partNames(key, 0, old));
    chunkCount.set(key, 0);
    return;
  }
  // Спершу частини, потім «заголовок» з кількістю частин.
  for (let i = 0; i < parts.length; i++) await backend.setItem(`${key}__${i}`, parts[i]);
  await backend.setItem(key, JSON.stringify({ __chunks: parts.length }));
  if (old > parts.length) await backend.removeItems(partNames(key, parts.length, old));
  chunkCount.set(key, parts.length);
}

// ---------- Видалення ----------

export async function remove(key) {
  const p = pending.get(key);
  if (p) { clearTimeout(p.timer); pending.delete(key); }
  return enqueue(async () => {
    const n = chunkCount.get(key) || 0;
    await backend.removeItems([key, ...partNames(key, 0, n)]);
    chunkCount.set(key, 0);
  });
}

export async function clearAll() {
  for (const p of pending.values()) clearTimeout(p.timer);
  pending.clear();
  return enqueue(async () => {
    const all = await backend.getKeys();
    // Telegram приймає список ключів — видаляємо порціями.
    for (let i = 0; i < all.length; i += 100) await backend.removeItems(all.slice(i, i + 100));
    chunkCount.clear();
  });
}

// ---------- Допоміжне ----------

function partNames(key, from, to) {
  const out = [];
  for (let i = from; i < to; i++) out.push(`${key}__${i}`);
  return out;
}

const encoder = new TextEncoder();

// Ділить рядок на шматки не більше maxBytes байтів UTF-8, не розриваючи символів.
export function splitByBytes(text, maxBytes) {
  if (encoder.encode(text).length <= maxBytes) return [text];
  const parts = [];
  let current = '';
  let bytes = 0;
  for (const ch of text) {           // for…of іде по цілих символах (і емодзі теж)
    const b = encoder.encode(ch).length;
    if (bytes + b > maxBytes) { parts.push(current); current = ''; bytes = 0; }
    current += ch;
    bytes += b;
  }
  if (current) parts.push(current);
  return parts;
}
