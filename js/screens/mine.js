// «Мої рецепти»: блок «Від Насті» (з бази) і «Додані мною» (форма, бачить лише сама людина).

import { h, icon, placeholder, emptyState, layerHeader, extLink, toast, fill } from '../ui.js';
import { confirmDialog, setClosingConfirmation, haptic, inTelegram, isWebUrl, hasNativeBack } from '../tg.js';
import { state, saveMyRecipe, deleteMyRecipe, newMyId } from '../state.js';
import { MEALS, MEAL_BY_ID, evaluate } from '../logic.js';
import { ctx, gridCard } from '../cards.js';

export function renderMine(app) {
  const fromNastya = state.data.recipes.filter((r) => r.addedBy === 'nastya');
  const c = ctx();

  const nastyaBlock = fromNastya.length
    ? h('div', { class: 'grid2' }, fromNastya.map((r) => gridCard(r, app, { note: fitNote(evaluate(r, c)) })))
    : h('p', { class: 'muted section-note' }, 'Тут з\'являться рецепти, які додала Настя.');

  const myList = state.my.length
    ? h('div', { class: 'list' }, state.my.map((r) => myRow(r, app)))
    : emptyState({
      emoji: '📝',
      title: 'Збережіть свій рецепт',
      text: 'Назва, посилання (TikTok, Instagram…), продукти й кроки — усе текстом. Бачите лише ви.',
      action: { label: 'Додати рецепт', icon: 'plus', onClick: () => app.push(myFormLayer(app, null)) },
    });

  return h('div', { class: 'screen' },
    h('h1', { class: 'title' }, 'Мої рецепти'),
    h('h2', { class: 'h2' }, 'Від Насті 💛'),
    nastyaBlock,
    h('div', { class: 'h2 h2--row' },
      h('span', {}, 'Додані мною'),
      state.my.length > 0 && h('button', { class: 'btn-sm btn--tint', type: 'button', onclick: () => app.push(myFormLayer(app, null)) }, icon('plus'), 'Додати')),
    myList,
    state.my.length > 0 && h('p', { class: 'section-note' }, 'Власні рецепти поки не беруть участі в підборі за продуктами.'));
}

// Чому рецепт «Від Насті» може не пасувати людині (показуємо, але чесно підписуємо).
function fitNote(ev) {
  if (ev.visible) return null;
  if (ev.blocked.length) return 'є продукти, яких ви не їсте';
  if (!ev.gentleOk) return 'не щадне';
  if (!ev.styleOk) return 'інший стиль';
  return null;
}

function mealsText(meals) {
  return (meals || []).map((m) => MEAL_BY_ID[m] && MEAL_BY_ID[m].name).filter(Boolean).join(', ');
}

function dateText(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });
}

function myEmoji(r) {
  const m = MEAL_BY_ID[(r.meals || [])[0]];
  return m ? m.emoji : '📝';
}

function myRow(r, app) {
  const meta = [mealsText(r.meals), dateText(r.created)].filter(Boolean).join(' · ');
  return h('button', { class: 'list__item my-row', type: 'button', onclick: () => app.push(myViewLayer(app, r.id)) },
    h('span', { class: 'my-row__thumb' }, placeholder(r.id, myEmoji(r), true)),
    h('span', { class: 'list__label' },
      h('span', { class: 'my-row__title' }, r.title),
      meta && h('span', { class: 'list__sub' }, meta)),
    icon('chevron', 'list__chevron'));
}

// Рядки тексту → список (прибираємо «1.», «-», «•» на початку).
function lines(text) {
  return String(text || '').split(/\r?\n/).map((s) => s.replace(/^\s*(\d+[.)]|[-•*–])\s*/, '').trim()).filter(Boolean);
}

// ---------- Перегляд власного рецепта ----------

export function myViewLayer(app, id) {
  const el = h('div', { class: 'recipe' });

  function draw() {
    const r = state.my.find((x) => x.id === id);
    if (!r) {
      fill(el, h('div', { class: 'screen screen--layer' },
        layerHeader('Рецепт', () => app.back()),
        emptyState({ emoji: '🤷', title: 'Рецепт не знайдено', text: 'Можливо, його вже видалено.' })));
      return;
    }
    const ingredients = lines(r.ingredients);
    const steps = lines(r.steps);
    let host = '';
    try { host = new URL(r.url).hostname.replace(/^www\./, ''); } catch (e) { /* без посилання */ }

    fill(el, 
      h('div', { class: 'hero hero--short' },
        placeholder(r.id, myEmoji(r)),
        !hasNativeBack && h('button', { class: 'round-btn hero__back', type: 'button', 'aria-label': 'Назад', onclick: () => app.back() }, icon('back'))),
      h('div', { class: 'sheet' },
        h('div', { class: 'tags' },
          h('span', { class: 'tag tag--plain' }, '🔒 бачите лише ви'),
          (r.meals || []).map((m) => MEAL_BY_ID[m] && h('span', { class: 'tag tag--plain' }, MEAL_BY_ID[m].name))),
        h('h1', { class: 'recipe__title' }, r.title),
        r.created && h('p', { class: 'muted' }, 'Додано ' + dateText(r.created)),
        isWebUrl(r.url) && extLink(r.url, { class: 'btn btn--card link-btn-big' }, icon('link'), `Відкрити посилання${host ? ' · ' + host : ''}`),

        h('h2', { class: 'h2' }, 'Продукти'),
        ingredients.length
          ? h('ul', { class: 'ings ings--plain' }, ingredients.map((t) => h('li', { class: 'ing' }, h('span', { class: 'ing__dot' }), h('div', { class: 'ing__main' }, h('div', { class: 'ing__name' }, t)))))
          : h('p', { class: 'muted' }, 'Не вказано'),

        h('h2', { class: 'h2' }, 'Як готувати'),
        steps.length ? h('ol', { class: 'steps' }, steps.map((t) => h('li', {}, t))) : h('p', { class: 'muted' }, 'Не вказано'),

        h('div', { class: 'btn-row recipe__footer' },
          h('button', { class: 'btn btn--card', type: 'button', onclick: () => app.push(myFormLayer(app, r)) }, icon('edit'), 'Редагувати'),
          h('button', {
            class: 'btn btn--danger',
            type: 'button',
            onclick: async () => {
              if (!(await confirmDialog(`Видалити рецепт «${r.title}»? Це не можна скасувати.`))) return;
              try {
                await deleteMyRecipe(r.id);
                haptic('success');
                toast('Рецепт видалено');
                app.back();
              } catch (e) {
                console.error(e);
                toast('Не вдалося видалити. Спробуйте ще раз.');
              }
            },
          }, icon('trash'), 'Видалити'))));
  }

  draw();
  return { el, refresh: draw };
}

// ---------- Форма: новий рецепт або редагування ----------

function normalizeUrl(text) {
  let s = String(text || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.')) return null;
    return u.toString();
  } catch (e) {
    return null;
  }
}

export function myFormLayer(app, existing) {
  const isEdit = !!existing;
  const meals = new Set(existing ? existing.meals || [] : []);
  let dirty = false;
  let saving = false;
  const markDirty = () => {
    if (!dirty) { dirty = true; setClosingConfirmation(true); }
    error.hidden = true;   // людина вже виправляє — ховаємо стару підказку про помилку
  };

  const title = h('input', { class: 'input', id: 'f-title', maxlength: '120', autocomplete: 'off', value: existing ? existing.title : '', placeholder: 'Напр., Лінива вівсянка', oninput: markDirty });
  const url = h('input', { class: 'input', id: 'f-url', type: 'url', inputmode: 'url', maxlength: '500', autocomplete: 'off', value: existing ? existing.url || '' : '', placeholder: 'https://www.tiktok.com/@…', oninput: markDirty });
  const ingredients = h('textarea', { class: 'textarea', id: 'f-ings', maxlength: '2500', rows: '6', placeholder: 'Кожен продукт з нового рядка:\nВівсяні пластівці — 50 г\nКефір — 150 мл', oninput: markDirty });
  ingredients.value = existing ? existing.ingredients || '' : '';
  const steps = h('textarea', { class: 'textarea', id: 'f-steps', maxlength: '4000', rows: '7', placeholder: '1. Змішати пластівці з кефіром\n2. Залишити на ніч у холодильнику', oninput: markDirty });
  steps.value = existing ? existing.steps || '' : '';
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });

  const mealChips = h('div', { class: 'chips' }, MEALS.map((m) => {
    const chip = h('button', {
      class: 'chip chip--home' + (meals.has(m.id) ? ' is-on' : ''),
      type: 'button',
      'aria-pressed': String(meals.has(m.id)),
      onclick: () => {
        if (meals.has(m.id)) meals.delete(m.id); else meals.add(m.id);
        chip.classList.toggle('is-on', meals.has(m.id));
        chip.setAttribute('aria-pressed', String(meals.has(m.id)));
        markDirty();
        haptic('select');
      },
    }, h('span', { 'aria-hidden': 'true' }, m.emoji), h('span', {}, m.name));
    return chip;
  }));

  function showError(text, field) {
    error.textContent = text;
    error.hidden = false;
    if (field) field.focus();
    haptic('error');
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (saving) return;
    error.hidden = true;
    const t = title.value.trim();
    if (!t) return showError('Напишіть назву рецепта.', title);
    const link = normalizeUrl(url.value);
    if (link === null) return showError('Посилання виглядає неправильно. Перевірте його або залиште поле порожнім.', url);
    const now = new Date().toISOString();
    const rec = {
      id: existing ? existing.id : newMyId(),
      title: t,
      meals: MEALS.map((m) => m.id).filter((id) => meals.has(id)),
      url: link,
      ingredients: ingredients.value.trim(),
      steps: steps.value.trim(),
      created: existing ? existing.created || now : now,
      updated: now,
    };
    saving = true;
    saveBtn.disabled = true;
    try {
      await saveMyRecipe(rec);
      dirty = false;
      setClosingConfirmation(false);
      haptic('success');
      toast(isEdit ? 'Зміни збережено' : 'Рецепт збережено 💛');
      app.back();
    } catch (err) {
      console.error(err);
      showError('Не вдалося зберегти. Перевірте інтернет і спробуйте ще раз.');
    } finally {
      saving = false;
      saveBtn.disabled = false;
    }
  }

  const saveBtn = h('button', { class: 'btn', type: 'submit' }, icon('check'), 'Зберегти');

  const el = h('form', { class: 'screen screen--layer form', novalidate: true, onsubmit: onSubmit },
    layerHeader(isEdit ? 'Редагувати рецепт' : 'Новий рецепт', () => app.back()),
    field('Назва *', title, 'f-title'),
    h('div', { class: 'field' }, h('span', { class: 'field__label' }, 'Прийом їжі'), mealChips),
    field('Посилання (TikTok, Instagram, сайт)', url, 'f-url'),
    field('Продукти', ingredients, 'f-ings'),
    field('Кроки', steps, 'f-steps'),
    error,
    saveBtn,
    h('p', { class: 'section-note center' }, icon('info'),
      inTelegram ? 'Зберігається у вашій хмарі Telegram — бачите лише ви.' : 'Зберігається в цьому браузері — бачите лише ви.'));

  return {
    el,
    isDirty: () => dirty,
    onClose: () => setClosingConfirmation(false),
  };
}

function field(label, control, id) {
  return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), control);
}
