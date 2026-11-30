// Petits composants partagés : échappement HTML, toast, bottom sheet, vibration.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Demande à l'appli de redessiner l'écran courant. */
export const refresh = () => window.dispatchEvent(new Event('app:refresh'));

export function haptic(pattern = 12) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* pas de vibreur */ }
}

export function toast(message, { action, onAction, ms = 4000 } = {}) {
  const host = document.getElementById('toast');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  const remove = () => el.remove();
  if (action) {
    el.querySelector('button').addEventListener('click', () => { remove(); onAction && onAction(); });
  }
  host.replaceChildren(el);
  setTimeout(remove, ms);
}

/**
 * Ouvre un panneau en bas d'écran. Les éléments portant data-a="…" déclenchent
 * onAction(action, element, { close, set }).
 */
export function openSheet(html, onAction) {
  const root = document.getElementById('sheet-root');
  const wrap = document.createElement('div');
  wrap.innerHTML = '<div class="backdrop"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><div class="sheet-body"></div></div>';
  const body = wrap.querySelector('.sheet-body');
  const set = (h) => { body.innerHTML = h; };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
  set(html);
  wrap.querySelector('.backdrop').addEventListener('click', close);
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (b) onAction(b.dataset.a, b, { close, set });
  });
  document.addEventListener('keydown', onKey);
  root.replaceChildren(wrap);
  return { close, set };
}

export const closeSheets = () => document.getElementById('sheet-root').replaceChildren();

export const ICON_GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
