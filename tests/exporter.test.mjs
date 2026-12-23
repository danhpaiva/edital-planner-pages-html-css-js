import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildIcs, buildCsv } from '../js/exporter.js';
import { sanitizeState } from '../js/storage.js';

const item = {
  id: 'a', topicId: 'a', type: 'study', date: '2026-12-28', subject: 'Direito Constitucional',
  topic: 'Direitos e garantias fundamentais, com um título longo o bastante para quebrar a linha',
  minutes: 90, done: false, doneAt: null, interval: null,
};

test('gera um iCalendar com linhas de no máximo 75 octetos', () => {
  const ics = buildIcs([item]);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75));
});

test('gera o CSV e neutraliza fórmulas de planilha', () => {
  assert.ok(buildCsv([item]).startsWith('Data;Dia;Materia;Assunto;Horas;Status'));
  assert.ok(buildCsv([{ ...item, subject: '=1+1' }]).includes("'=1+1"));
});

test('descarta dados inválidos ao restaurar o estado', () => {
  assert.equal(sanitizeState({ schedule: [item] }).schedule.length, 1);
  assert.equal(sanitizeState({ schedule: [{ ...item, date: '2026-02-31' }] }).schedule.length, 0);
});

test('os arquivos de dados são JSON válidos', () => {
  const root = new URL('../data/', import.meta.url);
  for (const name of readdirSync(root, { recursive: true }).filter((n) => n.endsWith('.json'))) {
    assert.doesNotThrow(() => JSON.parse(readFileSync(new URL(name.replace(/\\/g, '/'), root), 'utf8')), name);
  }
});
