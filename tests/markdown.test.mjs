import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toMarkdown, fromMarkdown } from '../js/markdown.js';
import { buildSubjects } from '../js/parser.js';
import { generateSchedule, setDone } from '../js/scheduler.js';
import { defaultState } from '../js/storage.js';

function sample() {
  const state = defaultState();
  state.subjectsText = 'Português (peso 30)\nDireito (peso 10)';
  state.settings.examDate = '2027-03-14';
  const subjects = buildSubjects(state.subjectsText, 'Português:\n- Crase | regência\n- Pontuação\nDireito:\n- Atos');
  const schedule = generateSchedule(subjects, { ...state.settings, startDate: '2026-12-28' });
  state.schedule = setDone(schedule, schedule[0].id, true, state.settings, '2026-12-28').items;
  state.exam = { name: 'Concurso X', noZero: true, minShare: 0.2, penalty: true, minTotal: 34, parts: [{ name: 'Português', questions: 10, points: 3, essay: false, min: 8 }] };
  return state;
}

const comparable = (schedule) => schedule.map(({ id, topicId, ...rest }) => rest);

test('exportar e importar preserva o cronograma, o progresso e a prova', () => {
  const original = sample();
  const { state, warnings } = fromMarkdown(toMarkdown(original), defaultState());
  assert.deepEqual(warnings, []);
  assert.deepEqual(comparable(state.schedule), comparable(original.schedule));
  assert.deepEqual(state.exam, original.exam);
  assert.equal(state.settings.examDate, '2027-03-14');
  assert.match(state.subjectsText, /Português \(peso 30\)/);
});

test('aceita edições comuns de um assistente de IA', () => {
  const edited = toMarkdown(sample())
    .replace('- Horas por dia: 3', '- Horas por dia: 4,5')
    .concat('\n### 05/01/2027\n\n* [ ] **Direito** | Licitações | 1h 30min\n- [X] Revisão 7d | Direito | Atos | 20min\n');
  const { state, warnings } = fromMarkdown(`\`\`\`markdown\n${edited}\n\`\`\``, defaultState());
  assert.deepEqual(warnings, []);
  assert.equal(state.settings.hoursPerDay, 4.5);
  const added = state.schedule.find((i) => i.topic === 'Licitações');
  assert.deepEqual([added.subject, added.minutes, added.date], ['Direito', 90, '2027-01-05']);
  assert.ok(state.topicsText.includes('Licitações'));
  assert.ok(state.schedule.some((i) => i.type === 'review' && i.interval === 7 && i.done));
});

test('avisa sobre o que não entendeu e recusa arquivo de outro tipo', () => {
  const broken = `${toMarkdown(sample())}\ntexto solto\n### 31/02/2027\n- [ ] Direito | X | 1h\n`;
  assert.equal(fromMarkdown(broken, defaultState()).warnings.length, 2);
  assert.throws(() => fromMarkdown('# Outro documento', defaultState()), /não é um cronograma/);
  assert.throws(() => fromMarkdown('# Edital Planner\n## Cronograma\n', defaultState()), /Nenhum item/);
});
