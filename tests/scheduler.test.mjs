import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSubjects } from '../js/parser.js';
import { generateSchedule, reschedule, setDone, summarize, partLabels, examPace } from '../js/scheduler.js';
import { defaultState } from '../js/storage.js';

// 26/12/2026 é um sábado.
const settings = { ...defaultState().settings, hoursPerDay: 3, hoursPerTopic: 2, startDate: '2026-12-26' };
const subjects = buildSubjects('Português\nDireito', 'PORTUGUÊS\nCrase\nRegência\nDireito:\nAtos');
const build = () => generateSchedule(subjects, settings);
const minutes = (items) => items.reduce((sum, i) => sum + i.minutes, 0);

test('começa no primeiro dia permitido e respeita a carga diária', () => {
  const items = build();
  assert.equal(items[0].date, '2026-12-28');
  assert.equal(minutes(items), 360);
  for (const date of new Set(items.map((i) => i.date))) {
    assert.ok(minutes(items.filter((i) => i.date === date)) <= 180);
  }
});

test('divide em partes o assunto que não cabe no dia', () => {
  const items = build();
  assert.equal(partLabels(items).size, 2);
  assert.equal(summarize(items).days, 2);
});

test('agenda revisões só quando todas as partes são concluídas, e as remove ao desmarcar', () => {
  const items = build();
  const [first, second] = items.filter((i) => partLabels(items).has(i.id));
  const partial = setDone(items, first.id, true, settings, '2026-12-28');
  assert.equal(partial.added, 0);

  const full = setDone(partial.items, second.id, true, settings, '2026-12-29');
  assert.equal(full.added, 3);
  assert.deepEqual(
    full.items.filter((i) => i.type === 'review').map((i) => i.date),
    ['2026-12-30', '2027-01-05', '2027-01-28']
  );

  const undone = setDone(full.items, second.id, false, settings);
  assert.equal(undone.items.filter((i) => i.type === 'review').length, 0);
});

test('reagendar empurra os pendentes e adia o fim', () => {
  const items = build();
  const result = reschedule(items, settings, '2026-12-28');
  assert.ok(result.moved > 0);
  assert.ok(result.items.every((i) => i.date > '2026-12-28'));
  assert.equal(minutes(result.items), 360);
  assert.ok(summarize(result.items).end > summarize(items).end);
  assert.equal(reschedule(items, settings, '2026-12-01').moved, 0);
});

test('distribui a carga proporcionalmente ao peso', () => {
  const weighted = buildSubjects('A (peso 60)\nB (peso 20)', 'A:\n- a1\n- a2\nB:\n- b1\n- b2');
  const items = generateSchedule(weighted, { ...defaultState().settings, startDate: '2026-12-28' });
  assert.equal(minutes(items.filter((i) => i.subject === 'A')), 180);
  assert.equal(minutes(items.filter((i) => i.subject === 'B')), 60);
});

test('compara o cronograma com a data da prova', () => {
  const items = build();
  const weekdays = [1, 2, 3, 4, 5];
  assert.equal(examPace(items, weekdays, '2027-01-04', '2026-12-28').daysLeft, 5);
  assert.equal(examPace(items, weekdays, '2026-12-29', '2026-12-28').fits, false);
});
