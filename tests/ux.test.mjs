// Prévia do plano, lista de hoje, semanas recolhíveis, desfazer e teclado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, sleep, until } from './helpers/dom.mjs';

const dom = installDom();
console.warn = () => {};
await import('../js/app.js');

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

function type(selector, value, event = 'input') {
  $(selector).value = value;
  $(selector).fire(event);
}

const topics = (count) => `Direito:\n${Array.from({ length: count }, (_, i) => `  - Tema ${i}`).join('\n')}`;
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const settingsChanged = () => $('#settings-form').fire('change');

function everyDay() {
  for (const input of $$('#weekdays input')) input.checked = true;
  settingsChanged();
}

test('mostra a prévia e ajusta as horas para o plano caber', async () => {
  assert.match($('#plan-preview').textContent, /Adicione o edital/);
  type('#subjects-text', 'Direito');
  type('#topics-text', topics(12));
  everyDay();
  assert.match($('#plan-preview').textContent, /Informe a data da prova/);

  $('#hours-per-day').value = '1';
  type('#exam-date', inDays(5), 'change');
  settingsChanged();
  assert.match($('#plan-preview').textContent, /Não cabe/);
  assert.match($('#plan-preview').textContent, /estuda \d+ de 12 assuntos.*Ficam de fora.*Direito.*Usar esta rotina/);
  // Gerar assim mesmo pede confirmação; cancelar não cria cronograma.
  $('#settings-form').fire('submit');
  await until(() => $('#confirm-dialog').open, 'aviso de rotina curta');
  assert.match($('#confirm-message').textContent, /ficam para depois da prova/);
  $('#confirm-dialog').close('cancel');
  await sleep(10);
  assert.equal($$('.week').length, 0);

  $('#plan-preview').querySelector('button').click();
  assert.ok(Number($('#hours-per-day').value) > 1);
  assert.match($('#plan-preview').textContent, /Cabe antes da prova/);

  for (const input of $$('#weekdays input')) input.checked = false;
  settingsChanged();
  assert.match($('#plan-preview').textContent, /ao menos um dia/);
});

test('o botão de sugestão preenche a rotina e permite desfazer', () => {
  const click = () => $('#suggest-routine').click();
  const toast = () => $('#toasts').children.at(-1);
  type('#subjects-text', '');
  type('#topics-text', '');
  click();
  assert.match(toast().textContent, /Carregue o edital/);
  type('#subjects-text', 'Direito');
  type('#topics-text', topics(12));
  type('#exam-date', '', 'change');
  settingsChanged();
  click();
  assert.match(toast().textContent, /Informe a data da prova/);

  $('#hours-per-day').value = '16';
  type('#exam-date', inDays(60), 'change');
  settingsChanged();
  click();
  assert.match(toast().textContent, /Rotina preenchida.*Desfazer/);
  assert.ok(Number($('#hours-per-day').value) <= 4);
  toast().querySelector('button').click();
  assert.equal($('#hours-per-day').value, '16');

  type('#topics-text', topics(400));
  type('#exam-date', inDays(5), 'change');
  settingsChanged();
  click();
  assert.match(toast().textContent, /Não há rotina/);
});

test('as rotinas prontas marcam os dias e calculam as horas', () => {
  const choose = (value) => {
    $('#preset').value = value;
    $('#preset').fire('change');
  };
  const toast = () => $('#toasts').children.at(-1).textContent;
  const checked = () => [...$$('#weekdays input')].filter((i) => i.checked).map((i) => Number(i.value)).sort();
  type('#subjects-text', 'Direito');
  type('#topics-text', topics(12));
  type('#exam-date', inDays(60), 'change');
  settingsChanged();
  choose('weekend');
  assert.deepEqual(checked(), [0, 6]);
  assert.match(toast(), /Só fim de semana: .*de conteúdo novo por dia/);
  choose('alternate');
  assert.deepEqual(checked(), [1, 3, 5]);
  assert.match(toast(), /Dia sim, dia não: /);

  // Sem data, ou sem caber, os dias escolhidos continuam marcados e o motivo é dito.
  type('#exam-date', '', 'change');
  settingsChanged();
  choose('weekend');
  assert.deepEqual(checked(), [0, 6]);
  assert.match(toast(), /marquei os dias\. Informe a data/);
  type('#topics-text', topics(400));
  type('#exam-date', inDays(10), 'change');
  settingsChanged();
  choose('alternate');
  assert.deepEqual(checked(), [1, 3, 5]);
  assert.match(toast(), /marquei os dias\. Não há rotina/);
  // Um aviso de rotina por vez.
  assert.equal([...$$('.toast')].filter((t) => /fim de semana|Dia sim/.test(t.textContent)).length, 1);
  // Toda opção do combobox marca dias; mexer à mão volta para "Personalizada".
  for (const option of $('#preset').children.slice(1)) {
    choose(option.value);
    assert.ok(checked().length, option.value);
    assert.equal($('#preset').value, option.value);
  }
  $('#hours-per-day').fire('change');
  assert.equal($('#preset').value, '');
  // Devolve o padrão para os testes seguintes.
  $('#hours-per-topic').value = '1';
  settingsChanged();
});

test('preencher as horas do fim de semana marca sábado e domingo', () => {
  const weekend = () => [...$$('#weekdays input')].filter((i) => ['0', '6'].includes(i.value) && i.checked).length;
  const fill = (value) => {
    $('#weekend-hours').value = value;
    $('#weekend-hours').fire('change');
  };
  for (const input of $$('#weekdays input')) input.checked = !['0', '6'].includes(input.value);
  fill('');
  assert.equal(weekend(), 0);
  fill('4');
  assert.equal(weekend(), 2);
  assert.match($('#toasts').children.at(-1).textContent, /Marquei sábado e domingo/);
  fill('');
});

test('destaca o que fazer hoje, agrupa por semana e desfaz o reagendamento', async () => {
  type('#subjects-text', 'Direito');
  type('#topics-text', topics(30));
  $('#hours-per-day').value = '2';
  type('#exam-date', '', 'change');
  everyDay();
  $('#settings-form').fire('submit');
  await until(() => $$('.week').length > 1, 'semanas');

  assert.match($('#today').textContent, /Para hoje/);
  assert.equal($$('.week')[0].open, true);
  assert.equal($$('.week')[1].open, false);

  // Marcar pela lista de hoje tira o item dela.
  const pending = $$('#today input').length;
  const box = $('#today input');
  box.checked = true;
  box.fire('change');
  assert.equal($$('#today input').length, pending - 1);

  // A escolha de abrir uma semana é mantida ao redesenhar.
  const second = $$('.week')[1];
  second.open = true;
  second.fire('toggle');
  $('#reschedule').click();
  assert.equal($$('.week')[1].open, true);
  assert.match($('#today').textContent, /Próximo/);

  const undo = $$('.toast__action');
  undo[undo.length - 1].click();
  await sleep();
  assert.match($('#today').textContent, /Para hoje/);
});

test('abre todas as semanas para imprimir e depois as devolve como estavam', () => {
  const closed = () => [...$$('.week')].filter((week) => !week.open).length;
  const before = closed();
  assert.ok(before > 0);
  dom.windowListeners.get('beforeprint')();
  assert.equal(closed(), 0);
  dom.windowListeners.get('afterprint')();
  assert.equal(closed(), before);
});

test('navega entre as abas pelo teclado', () => {
  $('#go-plan').click();
  const tabs = $$('[role="tab"]');
  tabs[0].fire('keydown', { key: 'ArrowRight' });
  assert.ok($('#tab-schedule').classList.contains('is-active'));
  tabs[1].fire('keydown', { key: 'ArrowLeft' });
  assert.ok($('#tab-plan').classList.contains('is-active'));
  tabs[0].fire('keydown', { key: 'a' });
  assert.ok($('#tab-plan').classList.contains('is-active'));
});
