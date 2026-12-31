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

// Icônes dessinées (v6) : prennent la couleur du texte autour.
export const ICON_RUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="15" cy="4.2" r="1.9"/><path d="M7 9.5l3.6-2.2 3.6 1.7-2.4 5 3.4 2.6-1 4.6M11.4 14.2L9.6 17.6l-4.6.6M14.2 9l2.2 2.6 3.1-.5"/></svg>';
export const ICON_BIKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="16.5" r="3.7"/><circle cx="18.5" cy="16.5" r="3.7"/><path d="M5.5 16.5L9 9.5h6.5l-4 7h-6M9 9.5l2.5 7M15 6h2.2l1.3 10.5M7.5 7h3"/></svg>';
export const ICON_RENFO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M8.5 12h7M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5"/></svg>';
export const ICON_REST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';
export const ICON_FLAME = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 1.5c.8 4.2 6 6.7 6 13a7 7 0 0 1-14 0c0-3.5 1.7-5.7 3.4-7.3-.1 2.7.9 4.3 2.5 4.9C10.1 8 11.8 4.5 13 1.5z"/></svg>';
export const ICON_COACH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 12a8 8 0 0 1-11.7 7.1L4 20.5l1.4-4.6A8 8 0 1 1 20.5 12z"/><path d="M12.5 8.3l1 2.7 2.7 1-2.7 1-1 2.7-1-2.7-2.7-1 2.7-1z" fill="currentColor" stroke="none"/></svg>';
export const sessionIcon = (kind) => (kind === 'run' ? ICON_RUN : kind === 'bike' ? ICON_BIKE : ICON_RENFO);
