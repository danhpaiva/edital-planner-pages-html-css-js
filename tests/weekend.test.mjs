// Carga própria no fim de semana: cronograma, sugestões e dados salvos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSchedule, weekdayOf } from '../js/scheduler.js';
import { recommendRoutine, suggestRoutine } from '../js/routine.js';
import { defaultState, sanitizeState } from '../js/storage.js';
import { toMarkdown, fromMarkdown } from '../js/markdown.js';

const TODAY = '2026-12-23';
const list = (count) => [{ name: 'A', topics: Array.from({ length: count }, (_, i) => `t${i}`) }];
const settings = (extra) => ({ ...defaultState().settings, weekdays: [1, 2, 3, 4, 5, 6, 0], hoursPerDay: 1, ...extra });
const isWeekend = (date) => [0, 6].includes(weekdayOf(date));

function byDay(items) {
  const load = new Map();
  for (const i of items) load.set(i.date, (load.get(i.date) ?? 0) + i.minutes);
  return [...load].slice(0, -1); // o último dia pode ficar incompleto
}

test('cada dia recebe a sua carga', () => {
  for (const [date, minutes] of byDay(generateSchedule(list(60), settings({ weekendHours: 4 }), TODAY))) {
    assert.equal(minutes, isWeekend(date) ? 240 : 60, date);
  }
  for (const [, minutes] of byDay(generateSchedule(list(30), settings({ weekendHours: null }), TODAY))) {
    assert.equal(minutes, 60);
  }
});

test('a sugestão mantém o fim de semana escolhido e varia os outros dias', () => {
  const config = settings({ weekendHours: 3, weekdays: [1, 2, 3, 4, 5, 6], examDate: '2027-02-15' });
  const routine = suggestRoutine(list(120), config, TODAY);
  assert.equal(routine.fits, false);
  assert.ok(routine.options.length);
  for (const option of routine.options) {
    assert.equal(option.weekendHours, 3);
    assert.ok(option.load.peak <= 360);
    assert.ok(generateSchedule(list(120), { ...config, ...option }, TODAY).at(-1).date < '2027-02-15');
  }
});

test('estudando só no fim de semana, a sugestão pode mudar a carga dele', () => {
  const config = settings({ weekendHours: 1, weekdays: [0, 6], examDate: '2027-04-01' });
  const routine = suggestRoutine(list(60), config, TODAY);
  assert.equal(routine.options[0].weekendHours, null);
  assert.ok(routine.options[0].hoursPerDay > 1);
});

test('rotina com o fim de semana em dobro', () => {
  const option = recommendRoutine(list(68), settings({ examDate: '2027-02-28', weekendHours: 9 }), TODAY, [1, 2, 3, 4, 5, 6, 0], 2);
  assert.equal(option.weekendHours, option.hoursPerDay * 2);
  assert.ok(option.load.peak <= 360);
});

test('a carga do fim de semana sobrevive ao backup e ao .md', () => {
  assert.equal(sanitizeState({ settings: { weekendHours: 4 } }).settings.weekendHours, 4);
  assert.equal(sanitizeState({ settings: { weekendHours: 99 } }).settings.weekendHours, 16);
  assert.equal(sanitizeState({ settings: { weekendHours: '' } }).settings.weekendHours, null);
  for (const weekendHours of [4, null]) {
    const state = { ...defaultState(), settings: settings({ weekendHours }) };
    state.schedule = generateSchedule(list(3), state.settings, TODAY);
    assert.equal(fromMarkdown(toMarkdown(state), defaultState()).state.settings.weekendHours, weekendHours);
  }
});
