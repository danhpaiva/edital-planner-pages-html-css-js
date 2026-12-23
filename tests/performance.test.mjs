// Protege as otimizações: pré-carregamento, semanas sob demanda e digitação em textos grandes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installDom, sleep, until } from './helpers/dom.mjs';

installDom();
console.warn = () => {};
await import('../js/app.js');

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

test('todo módulo JavaScript está no pré-carregamento do index.html', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const listed = [...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]).sort();
  const files = readdirSync(new URL('../js', import.meta.url), { recursive: true })
    .filter((name) => name.endsWith('.js'))
    .map((name) => `js/${name.replace(/\\/g, '/')}`)
    .sort();
  assert.deepEqual(listed, files);
});

test('adia o recálculo ao digitar um texto grande', async () => {
  const input = $('#subjects-text');
  input.value = Array.from({ length: 400 }, (_, i) => `Matéria ${i}`).join('\n');
  input.fire('input');
  assert.match($('#detected-summary').textContent, /Nenhuma matéria/);
  await until(() => $('#detected-summary').textContent.includes('400 matéria'), 'recálculo');
});

test('só cria os cartões de uma semana quando ela é aberta', async () => {
  for (const input of $$('#weekdays input')) input.checked = true;
  $('#settings-form').fire('change');
  $('#settings-form').fire('submit');
  await until(() => $$('.week').length > 1, 'semanas');
  await sleep();

  const second = $$('.week')[1];
  assert.equal(second.querySelectorAll('.card').length, 0);
  assert.ok($$('.week')[0].querySelectorAll('.card').length > 0);

  second.open = true;
  second.fire('toggle');
  const cards = second.querySelectorAll('.card').length;
  assert.ok(cards > 0);
  second.fire('toggle');
  assert.equal(second.querySelectorAll('.card').length, cards);
});
