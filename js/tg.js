// Усе, що стосується Telegram: тема, кнопка «Назад», вібровідгук, посилання.
// Поза Telegram (звичайний браузер) кожна функція має запасний варіант.

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

// Справжній запуск з Telegram: тоді Telegram передає initData.
export const inTelegram = !!(tg && tg.initData);

export function tgVersion(v) {
  return !!(inTelegram && typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast(v));
}

// Кнопка «Назад» у шапці Telegram (замість нашої власної).
export const hasNativeBack = tgVersion('6.1');

// Хмарне сховище Telegram (Bot API 6.9+).
export function cloudStorage() {
  return tgVersion('6.9') && tg.CloudStorage ? tg.CloudStorage : null;
}

// ----- Тема -----
function hasTelegramTheme() {
  return !!(tg && tg.themeParams && tg.themeParams.bg_color);
}

export function currentScheme() {
  const forced = new URLSearchParams(location.search).get('theme');
  if (forced === 'dark' || forced === 'light') return forced;
  if (hasTelegramTheme() && tg.colorScheme) return tg.colorScheme;
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme() {
  document.documentElement.dataset.theme = currentScheme();
}

// ----- Запуск -----
export function initTelegram({ onBack }) {
  applyTheme();
  if (window.matchMedia) {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
  if (tg && typeof tg.onEvent === 'function') {
    try { tg.onEvent('themeChanged', applyTheme); } catch (e) { /* поза Telegram — не важливо */ }
  }
  if (!inTelegram) return;

  safe(() => tg.ready());
  safe(() => tg.expand());
  if (tgVersion('7.7')) safe(() => tg.disableVerticalSwipes());
  if (tgVersion('6.1')) {
    safe(() => tg.setHeaderColor('secondary_bg_color'));
    safe(() => tg.setBackgroundColor('secondary_bg_color'));
    safe(() => tg.BackButton.onClick(onBack));
  }
  if (tgVersion('7.10')) safe(() => tg.setBottomBarColor('secondary_bg_color'));
}

function safe(fn) {
  try { fn(); } catch (e) { console.warn('Telegram:', e && e.message ? e.message : e); }
}

export function setBackVisible(visible) {
  if (!hasNativeBack) return;
  safe(() => (visible ? tg.BackButton.show() : tg.BackButton.hide()));
}

export function setClosingConfirmation(on) {
  if (!tgVersion('6.2')) return;
  safe(() => (on ? tg.enableClosingConfirmation() : tg.disableClosingConfirmation()));
}

// ----- Вібровідгук (лише в Telegram на телефоні) -----
export function haptic(type = 'light') {
  if (!tgVersion('6.1') || !tg.HapticFeedback) return;
  safe(() => {
    if (type === 'success' || type === 'warning' || type === 'error') tg.HapticFeedback.notificationOccurred(type);
    else if (type === 'select') tg.HapticFeedback.selectionChanged();
    else tg.HapticFeedback.impactOccurred(type);
  });
}

// ----- Діалог «Так / Ні» -----
export function confirmDialog(message) {
  return new Promise((resolve) => {
    if (tgVersion('6.2')) {
      try {
        tg.showConfirm(message.slice(0, 250), (ok) => resolve(!!ok));
        return;
      } catch (e) { /* далі — звичайне вікно */ }
    }
    resolve(window.confirm(message));
  });
}

// ----- Посилання -----
export function isWebUrl(url) {
  return typeof url === 'string' && /^https?:\/\/[^\s]+$/i.test(url.trim());
}

export function openExternal(url) {
  if (!isWebUrl(url)) return;
  if (tgVersion('6.1')) {
    if (/^https:\/\/t\.me\//i.test(url)) safe(() => tg.openTelegramLink(url));
    else safe(() => tg.openLink(url));
    return;
  }
  window.open(url, '_blank', 'noopener');
}

// Посилання «поділитися в Telegram».
export function shareLink(url, text) {
  let link = 'https://t.me/share/url?url=' + encodeURIComponent(url);
  if (text) link += '&text=' + encodeURIComponent(text);
  return link;
}

// ----- Дані з Telegram -----
export function tgUser() {
  return inTelegram && tg.initDataUnsafe ? tg.initDataUnsafe.user || null : null;
}

// Параметр запуску: t.me/бот/app?startapp=<id рецепта>; у браузері — ?startapp=<id>.
export function startParam() {
  if (inTelegram && tg.initDataUnsafe && tg.initDataUnsafe.start_param) return tg.initDataUnsafe.start_param;
  return new URLSearchParams(location.search).get('startapp') || '';
}
