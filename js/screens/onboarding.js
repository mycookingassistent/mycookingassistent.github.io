// Перший запуск: 3 кроки — профіль, «що я не їм», «що є вдома».
// Те саме можна пройти знову з «Профілю».

import { h, optionCards, toast, fill } from '../ui.js';
import { haptic } from '../tg.js';
import { state, updateProfile, replaceNotEat, replaceHome } from '../state.js';
import { productPicker, pickerProducts } from './picker.js';
import { gentleRules } from './profile.js';

export function renderOnboarding(app, { onDone }) {
  const draft = { style: state.profile.style, gentle: state.profile.gentle, goal: state.profile.goal };
  const notEat = new Set(state.notEat);
  const home = new Set(state.home);
  let step = 0;
  const root = h('div', { class: 'screen onb' });

  const STEPS = 3;
  const progress = () => h('div', { class: 'onb__progress', 'aria-label': `Крок ${step + 1} з ${STEPS}` },
    Array.from({ length: STEPS }, (_, i) => h('span', { class: 'onb__dot' + (i <= step ? ' is-on' : '') })),
    h('span', { class: 'onb__step' }, `Крок ${step + 1} з ${STEPS}`));

  const bar = (...buttons) => h('div', { class: 'onb__bar' }, h('div', { class: 'btn-row' }, buttons));
  const next = () => { step++; haptic('light'); draw(); };
  const prev = () => { step--; draw(); };

  function stepProfile() {
    const goalHint = h('p', { class: 'hint-line' });
    const goalText = {
      gain: 'Спершу покажемо ситніші страви з більшою кількістю білка.',
      maintain: 'Страви — у звичайному порядку.',
      lose: 'Спершу покажемо легші страви.',
    };
    const drawGoal = () => { goalHint.textContent = goalText[draft.goal]; };
    drawGoal();

    return [
      progress(),
      h('div', { class: 'onb__hero', 'aria-hidden': 'true' }, '🍳'),
      h('h1', { class: 'title' }, 'Вітаю в «Моїх рецептах»!'),
      h('p', { class: 'lead' }, 'Підберемо страви саме для вас. Це займе хвилину, а змінити все можна будь-коли в «Профілі».'),

      h('h2', { class: 'q' }, 'Які страви показувати?'),
      optionCards([
        { value: 'pp', label: 'ПП', emoji: '🥗', desc: 'Правильне харчування: простіше й корисніше' },
        { value: 'regular', label: 'Звичайні', emoji: '🍲', desc: 'Класичні домашні страви' },
        { value: 'all', label: 'Усі', emoji: '✨', desc: 'І ПП, і звичайні' },
      ], draft.style, (v) => { draft.style = v; }),

      h('h2', { class: 'q' }, 'Щадне харчування?'),
      h('p', { class: 'q-desc' }, 'Без смаженого, гострого, копченого й маринованого — для чутливого шлунка.'),
      optionCards([
        { value: true, label: 'Так', emoji: '🌿' },
        { value: false, label: 'Ні', emoji: '🍽️' },
      ], draft.gentle, (v) => { draft.gentle = v; }, 'opts--row'),
      gentleRules(),

      h('h2', { class: 'q' }, 'Ваша ціль'),
      optionCards([
        { value: 'gain', label: 'Набір', emoji: '💪' },
        { value: 'maintain', label: 'Підтримка', emoji: '⚖️' },
        { value: 'lose', label: 'Схуднення', emoji: '🪶' },
      ], draft.goal, (v) => { draft.goal = v; drawGoal(); }, 'opts--row'),
      goalHint,

      bar(h('button', { class: 'btn', type: 'button', onclick: next }, 'Далі')),
    ];
  }

  function stepNotEat() {
    const products = pickerProducts('eat');
    const selected = new Set(products.filter((p) => !notEat.has(p.id)).map((p) => p.id));
    return [
      progress(),
      h('h1', { class: 'title' }, 'Що ви не їсте?'),
      h('p', { class: 'lead' }, 'Усе позначене — «їм». Зніміть позначку з того, що не їсте: такі страви сховаємо або підкажемо заміну.'),
      productPicker({
        products,
        selected,
        variant: 'eat',
        onChange: (id, on) => { if (on) notEat.delete(id); else notEat.add(id); },
      }),
      bar(
        h('button', { class: 'btn btn--card', type: 'button', onclick: prev }, 'Назад'),
        h('button', { class: 'btn', type: 'button', onclick: next }, 'Далі')),
    ];
  }

  function stepHome() {
    const products = pickerProducts('home', notEat);
    const selected = new Set(products.filter((p) => home.has(p.id)).map((p) => p.id));
    return [
      progress(),
      h('h1', { class: 'title' }, 'Що є вдома зараз?'),
      h('p', { class: 'lead' }, 'Позначте, що є в холодильнику й на полиці, — і застосунок покаже, що приготувати саме з цього. Можна пропустити й зробити пізніше. Сіль, вода й олія — завжди «є».'),
      productPicker({
        products,
        selected,
        variant: 'home',
        onChange: (id, on) => { if (on) home.add(id); else home.delete(id); },
      }),
      bar(
        h('button', { class: 'btn btn--card', type: 'button', onclick: prev }, 'Назад'),
        h('button', { class: 'btn', type: 'button', onclick: finish }, 'Готово')),
    ];
  }

  function finish() {
    updateProfile({ ...draft, onboarded: true });
    replaceNotEat(notEat);
    // У холодильнику лишаємо тільки те, що людина їсть.
    replaceHome([...home].filter((id) => !notEat.has(id)));
    haptic('success');
    toast('Готово! Ось що можна приготувати');
    onDone();
  }

  function draw() {
    const parts = step === 0 ? stepProfile() : step === 1 ? stepNotEat() : stepHome();
    fill(root, parts);
    app.scrollTop(0);
  }

  draw();
  return root;
}
