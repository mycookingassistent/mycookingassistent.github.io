// Логіка підбору страв — суворо за розділом «Як застосунок вирішує, що показати»
// у docs/DATA_FORMAT.md. Тут немає роботи з екраном, тому файл легко перевіряти окремо.
//
// ctx (контекст людини) = { products: Map, profile: {style, gentle, goal}, notEat: Set, home: Set }

export const MEALS = [
  { id: 'breakfast', name: 'Сніданок', emoji: '🥣' },
  { id: 'lunch', name: 'Обід', emoji: '🍲' },
  { id: 'dinner', name: 'Вечеря', emoji: '🍽️' },
  { id: 'snack', name: 'Перекус', emoji: '🍎' },
];
export const MEAL_BY_ID = Object.fromEntries(MEALS.map((m) => [m.id, m]));

export const STYLES = [
  { id: 'pp', name: 'ПП', short: 'ПП' },
  { id: 'regular', name: 'Звичайні', short: 'звичайні страви' },
  { id: 'all', name: 'Усі', short: 'усі страви' },
];

export const GOALS = [
  { id: 'gain', name: 'Набір', short: 'набір маси' },
  { id: 'maintain', name: 'Підтримка', short: 'підтримка ваги' },
  { id: 'lose', name: 'Схуднення', short: 'схуднення' },
];

// ---------- Продукти ----------

export function isAlwaysHome(ctx, id) {
  const p = ctx.products.get(id);
  return !!(p && p.always_home);
}

// Людина їсть продукт, якщо не зняла з нього позначку. Сіль, вода, олія — завжди «їм».
export function eats(ctx, id) {
  return isAlwaysHome(ctx, id) || !ctx.notEat.has(id);
}

export function atHome(ctx, id) {
  return isAlwaysHome(ctx, id) || ctx.home.has(id);
}

// Заміни для інгредієнта: свої в рецепті, а якщо їх немає — з каталогу продуктів.
export function substitutesFor(ctx, ing) {
  const own = Array.isArray(ing.substitutes) ? ing.substitutes : null;
  const list = own || (ctx.products.get(ing.product) || {}).substitutes || [];
  return list.filter((id) => id !== ing.product && ctx.products.has(id));
}

// ---------- Крок 1: профіль ----------

export function matchesProfile(recipe, profile) {
  const styleOk = profile.style === 'all' || recipe.style.includes(profile.style);
  const gentleOk = !profile.gentle || recipe.gentle === true;
  return { styleOk, gentleOk, ok: styleOk && gentleOk };
}

// ---------- Кроки 2–3: «не їм», заміни, що є вдома ----------
//
// Для кожного інгредієнта повертаємо рядок (line):
//   status: 'ok' | 'sub' (замінено, бо не їсть) | 'skip' (можна без) | 'blocked' (не їсть, заміни немає)
//   use: який продукт реально брати (з урахуванням заміни й того, що є вдома)
//   atHome: true/false (null — для пропущених)
//   main: основний інгредієнт (не optional і не always_home) — лише такі рахуються як нестача
export function evaluate(recipe, ctx) {
  const prof = matchesProfile(recipe, ctx.profile);
  const lines = [];
  const subs = [];       // { from, to } — «замість X — Y» (людина не їсть X)
  const skips = [];      // X — «можна без X» (не їсть, заміни немає, але за бажанням)
  const blocked = [];    // X — не їсть, заміни немає, основний → рецепт ховаємо
  const missing = [];    // що докупити (з урахуванням замін)
  const homeSubs = [];   // { from, to } — X немає вдома, але є заміна Y

  for (const ing of recipe.ingredients) {
    const id = ing.product;
    const always = isAlwaysHome(ctx, id);
    const main = !ing.optional && !always;
    const eatenSubs = substitutesFor(ctx, ing).filter((s) => eats(ctx, s));
    const line = { ing, original: id, use: id, status: 'ok', main, always, atHome: null };

    if (!eats(ctx, id)) {
      if (eatenSubs.length) {
        line.status = 'sub';
        line.use = eatenSubs[0];
        subs.push({ from: id, to: eatenSubs[0] });
      } else if (ing.optional) {
        line.status = 'skip';
        skips.push(id);
      } else {
        line.status = 'blocked';
        blocked.push(id);
      }
    }

    if (line.status === 'ok' || line.status === 'sub') {
      if (always) {
        line.atHome = true;
      } else {
        // Що підійде: сам продукт (якщо людина його їсть) або будь-яка заміна, яку вона їсть.
        const candidates = line.status === 'ok' ? [id, ...eatenSubs] : eatenSubs;
        const found = candidates.find((c) => atHome(ctx, c));
        if (found) {
          line.atHome = true;
          if (found !== line.use) {
            if (line.status === 'ok') homeSubs.push({ from: id, to: found, main });
            else subs[subs.length - 1].to = found;   // не їсть X, а вдома є інша заміна — беремо її
            line.homeVia = found;
            line.use = found;
          }
        } else {
          line.atHome = false;
          if (main) missing.push(line.use);
        }
      }
    }
    lines.push(line);
  }

  return {
    recipe,
    profileOk: prof.ok,
    styleOk: prof.styleOk,
    gentleOk: prof.gentleOk,
    visible: prof.ok && blocked.length === 0,
    lines,
    subs,
    skips,
    blocked,
    missing: [...new Set(missing)],
    homeSubs,
  };
}

// ---------- Крок 5: порядок за ціллю ----------
//
// Набір — спершу ситніше й більше білка: рахуємо «бал» = ккал + 4 × білок
// (білок важить удвічі більше, бо його калорії вже є в ккал).
// Схуднення — спершу менше ккал (за рівних — більше білка). Підтримка — як у файлі.
export function gainScore(n) {
  if (!n || n.kcal == null) return -Infinity;
  return n.kcal + 4 * (n.protein || 0);
}

export function sortByGoal(evals, goal) {
  const arr = evals.slice();
  if (goal === 'gain') {
    arr.sort((a, b) => gainScore(b.recipe.nutrition) - gainScore(a.recipe.nutrition) || 0);
  } else if (goal === 'lose') {
    const kcal = (e) => (e.recipe.nutrition && e.recipe.nutrition.kcal != null ? e.recipe.nutrition.kcal : 1e9);
    const prot = (e) => (e.recipe.nutrition && e.recipe.nutrition.protein) || 0;
    arr.sort((a, b) => kcal(a) - kcal(b) || prot(b) - prot(a));
  }
  return arr;
}

// ---------- Підбір для вкладки ----------
//
// mode: 'all' — «з усього, що я їм»; 'home' — «з того, що є вдома».
// Повертає can (можна готувати), miss (бракує 1–2) і статистику для порожніх станів.
export function selectForMeal(recipes, ctx, meal, mode) {
  const forMeal = recipes.filter((r) => r.meals.includes(meal));
  const evals = forMeal.map((r) => evaluate(r, ctx));
  const visible = evals.filter((e) => e.visible);
  const stats = {
    forMeal: forMeal.length,
    profileOut: evals.filter((e) => !e.profileOk).length,
    blockedOut: evals.filter((e) => e.profileOk && e.blocked.length).length,
    visible: visible.length,
  };
  if (mode === 'home') {
    const can = sortByGoal(visible.filter((e) => e.missing.length === 0), ctx.profile.goal);
    const miss = sortByGoal(visible.filter((e) => e.missing.length >= 1 && e.missing.length <= 2), ctx.profile.goal)
      .sort((a, b) => a.missing.length - b.missing.length);   // спершу ті, де бракує одного
    stats.tooMuch = visible.length - can.length - miss.length;
    return { can, miss, stats };
  }
  return { can: sortByGoal(visible, ctx.profile.goal), miss: [], stats };
}

// ---------- Добірка й «інші варіанти» ----------

export function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Поточна добірка: те, що вже показували (якщо ще підходить), доповнене зі списку.
export function currentBatch(pool, shown, n) {
  if (!shown) return pool.slice(0, n);
  const inPool = new Set(pool);
  const kept = shown.filter((id) => inPool.has(id));
  const target = Math.min(n, pool.length);
  for (const id of pool) {
    if (kept.length >= target) break;
    if (!kept.includes(id)) kept.push(id);
  }
  return kept.slice(0, n);
}

// «Інші варіанти»: якщо страв більше, ніж влазить у добірку, — показуємо ті, яких
// ще не було (у порядку цілі); якщо всі й так видно — перемішуємо порядок.
export function nextBatch(pool, shown, n, rand = Math.random) {
  if (pool.length <= 1) return pool.slice();
  if (pool.length <= n) {
    let next = shuffle(pool, rand);
    for (let i = 0; i < 8 && sameOrder(next, shown); i++) next = shuffle(pool, rand);
    return next;
  }
  const shownSet = new Set(shown);
  const unseen = pool.filter((id) => !shownSet.has(id));
  let next = shuffle(unseen, rand).slice(0, n);
  if (next.length < n) {
    const rest = shuffle(pool.filter((id) => shownSet.has(id)), rand);
    next = next.concat(rest.slice(0, n - next.length));
  }
  const order = new Map(pool.map((id, i) => [id, i]));
  return next.sort((a, b) => order.get(a) - order.get(b));
}

function sameOrder(a, b) {
  return !!b && a.length === b.length && a.every((x, i) => x === b[i]);
}

// ---------- Кількості й порції ----------

const FRACTIONS = { 25: '¼', 50: '½', 75: '¾' };

export function scaleAmount(amount, unit, factor) {
  if (amount == null || !isFinite(amount)) return null;
  if (factor === 1 || unit === 'дрібка' || unit === 'за смаком') return amount;
  const x = amount * factor;
  if (unit === 'г' || unit === 'мл') {
    if (x >= 100) return Math.round(x / 10) * 10;
    if (x >= 20) return Math.round(x / 5) * 5;
    return Math.max(1, Math.round(x));
  }
  if (unit === 'шт') return Math.max(0.5, Math.round(x * 2) / 2);
  if (unit === 'ст. л.' || unit === 'ч. л.') return Math.max(0.25, Math.round(x * 4) / 4);
  return Math.round(x * 10) / 10;
}

// Дроби (½, ¼) — для штук і ложок; для грамів і мілілітрів — десяткові (2,5 г).
export function formatNumber(x, fractions = false) {
  const whole = Math.floor(x);
  const frac = Math.round((x - whole) * 100);
  if (frac === 0) return String(whole);
  if (fractions && FRACTIONS[frac]) return (whole ? String(whole) : '') + FRACTIONS[frac];
  return String(Math.round(x * 10) / 10).replace('.', ',');
}

const FRACTION_UNITS = new Set(['шт', 'ст. л.', 'ч. л.', 'дрібка']);

export function formatAmount(amount, unit) {
  if (unit === 'за смаком') return 'за смаком';
  if (amount == null) return unit === 'дрібка' ? 'дрібка' : 'за смаком';
  const num = formatNumber(amount, FRACTION_UNITS.has(unit));
  if (unit === 'дрібка') return amount === 1 ? 'дрібка' : `${num} ${plural(amount, ['дрібка', 'дрібки', 'дрібок'])}`;
  return `${num} ${unit}`.trim();
}

// ---------- Слова ----------

// Українські форми множини: 1 порція, 2 порції, 5 порцій.
export function plural(n, forms) {
  const a = Math.abs(Math.round(n)) % 100;
  const b = a % 10;
  if (!Number.isInteger(n)) return forms[1];
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

// «Грецький йогурт» → «грецький йогурт» (але «ПП-хліб» лишаємо як є).
export function lcFirst(s) {
  if (!s) return s;
  const second = s[1];
  if (second && second === second.toUpperCase() && second !== second.toLowerCase()) return s;
  return s[0].toLowerCase() + s.slice(1);
}

export function productName(ctx, id) {
  const p = ctx.products.get(id);
  return p ? p.name : id;
}
