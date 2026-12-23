import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSubjects, asSubjectBlock } from '../js/parser.js';

const shape = (subjects) => subjects.map((s) => [s.name, s.topics]);

test('lê matérias numeradas, assuntos na mesma linha e subtópicos', () => {
  const result = buildSubjects('1. Português\n2. Matemática: frações; juros\n3. Direito\n  1.1 Princípios');
  assert.deepEqual(shape(result), [
    ['Português', []],
    ['Matemática', ['frações', 'juros']],
    ['Direito', ['Princípios']],
  ]);
});

test('aceita uma lista de matérias inteira com marcadores', () => {
  assert.equal(buildSubjects('- A\n- B').length, 2);
});

test('reconhece cabeçalhos no campo de assuntos', () => {
  const result = buildSubjects('Português\nDireito', 'PORTUGUÊS\nCrase\nRegência\nDireito:\nAtos');
  assert.deepEqual(result.map((s) => s.topics), [['Crase', 'Regência'], ['Atos']]);
});

test('envia assuntos sem cabeçalho para a matéria escolhida', () => {
  const result = buildSubjects('Português\nDireito', '- um\n- dois', 'Direito');
  assert.deepEqual(result[1].topics, ['um', 'dois']);
  assert.deepEqual(buildSubjects('Direito', asSubjectBlock('Direito', 'x\ny'))[0].topics, ['x', 'y']);
});

test('lê o peso da matéria', () => {
  const [subject] = buildSubjects('Português (peso 30)');
  assert.deepEqual([subject.name, subject.weight], ['Português', 30]);
});
