// Alternância de tema.
import { $ } from './dom.js';
import { state, persist } from './store.js';

const THEME_LABELS = { auto: 'Tema: automático', light: 'Tema: claro', dark: 'Tema: escuro' };

export function applyTheme() {
  if (state.theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.theme;
  $('#theme-toggle').textContent = THEME_LABELS[state.theme];
}

function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
  applyTheme();
  persist();
}

export function init() {
  $('#theme-toggle').addEventListener('click', cycleTheme);
}
