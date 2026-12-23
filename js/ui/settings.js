// Leitura e preenchimento do formulário de configuração.
import { todayISO } from '../scheduler.js';
import { isValidDate } from '../storage.js';
import { $ } from './dom.js';
import { state } from './store.js';

export function fillSettings() {
  const s = state.settings;
  document.querySelectorAll('#weekdays input').forEach((input) => {
    input.checked = s.weekdays.includes(Number(input.value));
  });
  $('#hours-per-day').value = s.hoursPerDay;
  $('#weekend-hours').value = s.weekendHours ?? '';
  $('#hours-per-topic').value = s.hoursPerTopic;
  $('#sessions-without-topics').value = s.sessionsWithoutTopics;
  $('#start-date').value = s.startDate || todayISO();
  $('#exam-date').value = s.examDate;
  $('#use-weights').checked = s.useWeights;
  $('#auto-review').checked = s.autoReview;
}

export function readSettings() {
  const clamp = (selector, fallback) => {
    const input = $(selector);
    const value = Number(input.value);
    if (!Number.isFinite(value) || input.value === '') return fallback;
    return Math.min(Number(input.max), Math.max(Number(input.min), value));
  };
  const start = $('#start-date').value;
  state.settings = {
    weekdays: [...document.querySelectorAll('#weekdays input:checked')].map((i) => Number(i.value)),
    hoursPerDay: clamp('#hours-per-day', state.settings.hoursPerDay),
    // Vazio significa a mesma carga dos outros dias.
    weekendHours: $('#weekend-hours').value === '' ? null : clamp('#weekend-hours', null),
    hoursPerTopic: clamp('#hours-per-topic', state.settings.hoursPerTopic),
    sessionsWithoutTopics: Math.round(clamp('#sessions-without-topics', state.settings.sessionsWithoutTopics)),
    // Guardar vazio quando for hoje mantém o padrão "data atual" em visitas futuras.
    startDate: isValidDate(start) && start !== todayISO() ? start : '',
    autoReview: $('#auto-review').checked,
    useWeights: $('#use-weights').checked,
    examDate: isValidDate($('#exam-date').value) ? $('#exam-date').value : '',
  };
}
