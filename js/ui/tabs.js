// Abas principais.
import { $ } from './dom.js';

export function showTab(name) {
  document.querySelectorAll('[role="tab"]').forEach((tab) => {
    const selected = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(selected));
    tab.setAttribute('tabindex', selected ? '0' : '-1');
  });
  document.querySelectorAll('.tabpanel').forEach((panel) => {
    panel.classList.toggle('is-active', panel.id === `tab-${name}`);
  });
}

// O menu é vertical no computador e horizontal no celular: as duas setas valem.
const KEYS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export function init() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => showTab(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      if (!KEYS[event.key]) return;
      event.preventDefault();
      const next = tabs[(index + KEYS[event.key] + tabs.length) % tabs.length];
      showTab(next.dataset.tab);
      next.focus();
    });
  });
  $('#go-plan').addEventListener('click', () => showTab('plan'));
}
