// Rotina sugerida: toda opção oferecida precisa mesmo cobrir o edital antes da prova.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, generateSchedule, setDone } from '../js/scheduler.js';
import { recommendRoutine, suggestRoutine } from '../js/routine.js';
import { defaultState } from '../js/storage.js';

const TODAY = '2026-12-23';
const subject = (name, count, weight = null) => ({ name, weight, topics: Array.from({ length: count }, (_, i) => `${name} ${i + 1}`) });
const settings = (extra) => ({ ...defaultState().settings, weekdays: [1, 2, 3, 4, 5], hoursPerDay: 1, hoursPerTopic: 1, ...extra });
const subjects = [subject('Português', 30, 10), subject('Específicos', 60, 40)];

// Conferência independente: conclui cada assunto no seu dia, como o app faria, e soma dia a dia.
function heaviestDay(list, config) {
  let items = generateSchedule(list, config, TODAY);
  for (const { id, date } of items) items = setDone(items, id, true, config, date).items;
  const load = new Map();
  for (const i of items) if (i.date < config.examDate) load.set(i.date, (load.get(i.date) ?? 0) + i.minutes);
  return Math.max(...load.values());
}

test('sem data de prova futura não há o que sugerir', () => {
  for (const examDate of ['', TODAY, '2024-01-01']) assert.equal(suggestRoutine(subjects, settings({ examDate }), TODAY), null);
  assert.equal(suggestRoutine([], settings({ examDate: '2027-03-01' }), TODAY), null);
});

test('rotina curta: diz o que fica de fora e toda opção cobre o edital', () => {
  const examDate = '2027-02-15';
  const routine = suggestRoutine(subjects, settings({ examDate }), TODAY);
  assert.equal(routine.fits, false);
  assert.equal(routine.total, 90);
  assert.ok(routine.covered > 0 && routine.covered < 90);
  assert.equal(routine.missing.reduce((n, m) => n + m.count, 0), 90 - routine.covered);
  assert.equal(routine.missing[0].subject, 'Específicos');
  assert.ok(routine.reserveDays >= 1);
  assert.deepEqual(routine.options.map((o) => o.kind), ['hours', 'days', 'topic']);
  for (const option of routine.options) {
    const items = generateSchedule(subjects, settings({ examDate, ...option }), TODAY);
    assert.ok(items.at(-1).date < addDays(examDate, -routine.reserveDays), `${option.kind} passa do prazo`);
    const peak = heaviestDay(subjects, settings({ examDate, ...option }));
    assert.equal(option.load.peak, peak, `${option.kind}: dia mais cheio anunciado errado`);
    assert.ok(peak <= 360 && option.load.average <= peak && option.load.average > option.hoursPerDay * 30);
  }
  const [hours, days, topic] = routine.options;
  assert.ok(days.weekdays.length > hours.weekdays.length && days.hoursPerDay <= hours.hoursPerDay);
  assert.ok(topic.hoursPerTopic < 1 && topic.hoursPerDay < hours.hoursPerDay);
});

test('rotina suficiente não sugere mudança, só lembra das revisões', () => {
  const routine = suggestRoutine(subjects, settings({ examDate: '2027-12-01', hoursPerDay: 3 }), TODAY);
  assert.deepEqual([routine.fits, routine.options, routine.covered], [true, [], 90]);
  assert.equal(routine.load.peak, heaviestDay(subjects, settings({ examDate: '2027-12-01', hoursPerDay: 3 })));
  const plain = suggestRoutine(subjects, settings({ examDate: '2027-12-01', autoReview: false, hoursPerDay: 3 }), TODAY);
  assert.equal(plain.load.peak, 180);
});

test('prazo impossível: sem opção irreal, aponta o que priorizar', () => {
  const routine = suggestRoutine(subjects, settings({ examDate: '2026-12-28' }), TODAY);
  assert.deepEqual(routine.options, []);
  assert.deepEqual(routine.priority, ['Específicos', 'Português']);
  // Começo depois da prova: não há dia nenhum.
  assert.deepEqual(suggestRoutine(subjects, settings({ examDate: '2027-01-10', startDate: '2027-02-01' }), TODAY).options, []);
});

test('quando um ajuste só não basta, combina todos os dias com estudo enxuto', () => {
  const examDate = '2027-01-24';
  const routine = suggestRoutine([subject('A', 150)], settings({ examDate, hoursPerDay: 3 }), TODAY);
  assert.deepEqual(routine.options.map((o) => o.kind), ['both']);
  const [option] = routine.options;
  assert.equal(option.weekdays.length, 7);
  assert.ok(option.hoursPerTopic < 1);
  const items = generateSchedule([subject('A', 150)], settings({ examDate, ...option }), TODAY);
  assert.ok(items.at(-1).date < examDate);
});

test('quando a folga não cabe, usa até a véspera', () => {
  const routine = suggestRoutine([subject('A', 34)], settings({ examDate: '2026-12-28', weekdays: [0, 1, 2, 3, 4, 5, 6] }), TODAY);
  assert.equal(routine.reserveDays, 0);
  assert.ok(routine.options.length);
});

test('cronograma grande demais não quebra a sugestão', () => {
  assert.equal(suggestRoutine([subject('A', 5001)], settings({ examDate: '2027-03-01' }), TODAY), null);
});

test('quem estuda mais de 6h também não recebe sugestão acima de 6h', () => {
  const routine = suggestRoutine([subject('A', 200)], settings({ examDate: '2027-01-24', hoursPerDay: 8, hoursPerTopic: 2 }), TODAY);
  assert.equal(routine.fits, false);
  for (const option of routine.options) assert.ok(option.load.peak <= 360 && option.hoursPerDay <= 6);
});

test('recomendação do zero ignora o que está preenchido e cobre o edital', () => {
  // Valores exagerados no formulário não podem influenciar.
  const typed = settings({ examDate: '2027-02-28', weekdays: [1], hoursPerDay: 16, hoursPerTopic: 8 });
  const list = [subject('A', 40, 10), subject('B', 28, 30)];
  const option = recommendRoutine(list, typed, TODAY);
  const config = { ...typed, ...option };
  assert.ok(generateSchedule(list, config, TODAY).at(-1).date < addDays('2027-02-28', -option.reserveDays));
  assert.ok(heaviestDay(list, config) <= 240, 'com prazo folgado, nenhum dia passa de 4h');
  assert.deepEqual(option.weekdays, [1, 2, 3, 4, 5]);
  assert.ok(option.hoursPerTopic >= 1);
});

test('prazo apertado aumenta a carga antes de desistir', () => {
  const tight = recommendRoutine([subject('A', 150)], settings({ examDate: '2027-01-24' }), TODAY);
  assert.ok(tight.weekdays.length > 5, 'precisa do fim de semana');
  assert.ok(generateSchedule([subject('A', 150)], settings({ examDate: '2027-01-24', ...tight }), TODAY).at(-1).date < '2027-01-24');
  assert.ok(tight.load.peak > 240 && tight.load.peak <= 360);
  assert.equal(recommendRoutine([subject('A', 150)], settings({ examDate: '2026-12-28' }), TODAY), null);
  assert.equal(recommendRoutine([subject('A', 5)], settings({ examDate: '' }), TODAY), null);
});

test('rotina pronta mantém os dias e calcula a carga', () => {
  const config = settings({ examDate: '2027-02-28' });
  for (const days of [[1, 3, 5], [6, 0]]) {
    const option = recommendRoutine([subject('A', 40)], config, TODAY, days);
    assert.deepEqual(option.weekdays, days);
    const items = generateSchedule([subject('A', 40)], { ...config, ...option }, TODAY);
    assert.ok(items.at(-1).date < '2027-02-28');
    assert.ok(heaviestDay([subject('A', 40)], { ...config, ...option }) <= 360);
  }
  assert.equal(recommendRoutine([subject('A', 150)], config, TODAY, [6, 0]), null);
});
