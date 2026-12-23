// Fluxos da interface, do jeito que o usuário os percorre, sobre o index.html real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, sleep, until } from './helpers/dom.mjs';

const dom = installDom();
// Os fluxos de erro registram avisos esperados no console; silencia para não poluir a saída.
console.warn = () => {};
await import('../js/app.js');

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);
const click = (selector) => $(selector).click();
const toasts = () => $('#toasts').textContent;
const cards = () => $$('.card').length;
const doneCards = () => $$('.card input:checked').length;
const txt = (content, name) => new File([content], name, { type: 'text/plain' });

function type(selector, value, event = 'input') {
  $(selector).value = value;
  $(selector).fire(event);
}

function choose(selector, ...files) {
  $(selector).files = files;
  $(selector).fire('change');
}

const drop = (selector, ...files) => $(selector).fire('drop', { dataTransfer: { files } });

/** Responde ao diálogo de confirmação. */
async function answer(value = 'ok') {
  await until(() => $('#confirm-dialog').open, 'diálogo');
  $('#confirm-dialog').close(value);
  await sleep(5);
}

function submit(selector) {
  $(selector).fire('submit');
}

function everyDay() {
  for (const input of $$('#weekdays input')) input.checked = true;
  $('#settings-form').fire('change');
}

test('abre com os valores padrão e a dica do dia', async () => {
  assert.equal($('#hours-per-day').value, '3');
  assert.equal($('#timer-display').textContent, '25:00');
  await until(() => !$('#next-tip').disabled, 'dicas');
  const first = $('#tip-title').textContent;
  click('#next-tip');
  assert.notEqual($('#tip-title').textContent, first);
});

test('lê matérias e assuntos digitados, enviados e arrastados', async () => {
  type('#subjects-text', 'Português (peso 30)\nDireito');
  assert.match($('#detected-summary').textContent, /2 matéria/);

  choose('#subjects-file', txt('Português\nDireito', 'materias.txt'));
  await until(() => $('#subjects-status').textContent.includes('carregado'));

  type('#topics-subject', 'Direito', 'change');
  drop('[data-drop="topics"]', txt('Atos\nPoderes', 'assuntos.txt'));
  await until(() => $('#topics-status').textContent.includes('carregado'));
  assert.match($('#topics-text').value, /^Direito:\n {2}- Atos/);

  choose('#topics-file', txt('Português:\n- Crase', 'mais.txt'));
  await until(() => $('#topics-text').value.startsWith('Português'));

  choose('#topics-file', new File(['x'], 'ruim.docx'));
  await until(() => $('#topics-status').textContent.includes('não suportado'));
  choose('#topics-file');

  const zone = $('[data-drop="subjects"]');
  zone.fire('dragover');
  assert.ok(zone.classList.contains('is-over'));
  zone.fire('dragleave');
  drop('[data-drop="subjects"]');
  assert.ok(!zone.classList.contains('is-over'));
});

test('gera o cronograma, marca, reagenda e filtra', async () => {
  submit('#settings-form');
  await until(() => cards() > 0, 'cartões');
  assert.ok($('#tab-schedule').classList.contains('is-active'));

  everyDay();
  submit('#settings-form');
  await until(() => toasts().includes('Cronograma gerado'));

  const checkbox = $('#schedule input');
  checkbox.checked = true;
  checkbox.fire('change');
  assert.equal(doneCards(), 1);
  $('#schedule').fire('change');

  click('#reschedule');
  assert.match(toasts(), /reagendado|Não há itens/);
  type('#filter', 'pending', 'change');
  assert.equal($('#schedule').dataset.filter, 'pending');

  // Com progresso marcado, gerar de novo pede confirmação.
  submit('#settings-form');
  await answer('cancel');
  assert.equal(doneCards(), 1);
  submit('#settings-form');
  await answer();
  assert.equal(doneCards(), 0);
});

test('avisa quando falta dia de estudo ou matéria', async () => {
  for (const input of $$('#weekdays input')) input.checked = false;
  submit('#settings-form');
  click('#reschedule');
  assert.match(toasts(), /ao menos um dia/);
  everyDay();

  type('#subjects-text', '');
  type('#topics-text', '');
  submit('#settings-form');
  await until(() => toasts().includes('ao menos uma matéria'));
});

test('carrega o edital de exemplo, mostra a contagem e registra simulados', async () => {
  click('#load-preset');
  await until(() => $('#subjects-text').value.includes('Conhecimentos'), 'exemplo');
  submit('#settings-form');
  await until(() => $('#progress-label').textContent.includes('de 79 blocos'), 'plano do exemplo');
  assert.equal($('#countdown').hidden, false);
  assert.ok($('#subjects-progress').textContent.includes('Redação'));

  click('#load-preset');
  await answer('cancel');

  const fields = () => $$('#mock-fields input');
  const fill = (...values) => { fields().forEach((input, i) => { input.value = values[i]; }); submit('#mock-form'); };
  fill(10, 7, 6, 4, 14);
  assert.match($('#mock-history').textContent, /Acima do corte, redação 14/);
  fill(1, 1, 1, 1, '');
  assert.match($('#mock-history').textContent, /Abaixo do corte/);
  fill(99, 0, 0, 0, 0);
  assert.match(toasts(), /Valor inválido/);

  // Uma data de prova já passada esconde a contagem.
  type('#exam-date', '2000-01-01', 'change');
  $('#settings-form').fire('change');
  assert.equal($('#countdown').hidden, true);
});

test('importa documentos de um edital e monta o plano do cargo', async () => {
  const model = await (await fetch(new URL('../data/modelo-edital.txt', import.meta.url))).text();
  choose('#edital-files', txt(model, 'modelo.txt'), new File(['x'], 'foto.png'));
  await until(() => $('#edital-status').textContent.includes('foto.png'), 'leitura');
  assert.match($('#edital-docs').textContent, /Modelo padrão/);

  const select = $('#cargo-select');
  select.value = select.children[1].value;
  select.fire('change');
  assert.match($('#cargo-preview').textContent, /Redação/);
  // Primeiro a conferência: "Voltar" não altera nada.
  const review = async (choice) => {
    click('#apply-cargo');
    await until(() => $('#review-dialog').open, 'conferência');
    $('#review-dialog').close(choice);
  };
  await review('cancel');
  assert.equal($('#confirm-dialog').open, false);
  await review('ok');
  await answer('cancel');
  await review('ok');
  await answer();
  await until(() => $('#subjects-text').value.includes('Redação (peso 20)'));

  select.value = '';
  select.fire('change');
  click('#apply-cargo');
  click('#clear-edital');
  assert.equal($('#cargo-picker').hidden, true);

  drop('[data-drop="edital"]', txt('EDITAL\nDISPOSIÇÕES PRELIMINARES', 'solto.txt'));
  await until(() => $('#edital-help').textContent.includes('não está num formato'), 'sem cargos');
  choose('#edital-files');
});

test('mostra documentos versionados e anexos sem uso', async () => {
  click('#clear-edital');
  choose('#edital-files',
    txt('ANEXO I - ESPECIFICAÇÃO DOS CARGOS (Conforme a 3ª Retificação)\nx', 'a.txt'),
    txt('ANEXO III - ATRIBUIÇÕES\nx', 'b.txt'),
    txt('ANEXO III - ATRIBUIÇÕES (Conforme a 2ª Retificação)\ny', 'c.txt'),
    txt('PREFEITURA\n2ª RETIFICAÇÃO\ntexto', 'd.txt'));
  await until(() => $('#edital-docs').textContent.includes('Retificação nº 2'));
  assert.match($('#edital-docs').textContent, /há versão mais nova/);
});

test('exporta, reimporta o .md e restaura um backup', async () => {
  submit('#settings-form');
  await until(() => cards() > 0);
  const before = cards();
  for (const id of ['#export-ics', '#export-csv', '#export-md', '#export-json']) click(id);
  click('#export-pdf');
  assert.equal(window.printed, 1);
  assert.deepEqual(dom.downloads.slice(-4).map((n) => n.split('.').pop()), ['ics', 'csv', 'md', 'json']);
  const [markdown, backup] = await Promise.all(dom.blobs.slice(-2).map((b) => b.text()));

  click('#import-md');
  choose('#import-md-file', txt(`${markdown}\nlinha solta\n`, 'c.md'));
  await answer('cancel');
  choose('#import-md-file', txt(`${markdown}\n${'linha solta\n'.repeat(7)}`, 'c.md'));
  await answer();
  assert.equal(cards(), before);
  choose('#import-md-file', txt('# outro', 'x.md'));
  await until(() => toasts().includes('não é um cronograma'));
  choose('#import-md-file', { name: 'g.md', size: 6 * 1024 * 1024 });
  await until(() => toasts().includes('limite de 5 MB'));
  choose('#import-md-file');

  click('#clear-data');
  await answer('cancel');
  click('#clear-data');
  await answer();
  assert.equal(cards(), 0);

  click('#import-json');
  choose('#import-file', txt(backup, 'b.json'));
  await answer('cancel');
  choose('#import-file', txt(backup, 'b.json'));
  await answer();
  assert.equal(cards(), before);
  choose('#import-file', txt('{}', 'b.json'));
  await until(() => toasts().includes('não é um backup'));
  choose('#import-file');
});

test('alterna o tema, as abas e salva ao sair', () => {
  click('#theme-toggle');
  assert.equal(document.documentElement.dataset.theme, 'light');
  click('#theme-toggle');
  click('#theme-toggle');
  assert.equal(document.documentElement.dataset.theme, undefined);

  $$('[role="tab"]')[2].click();
  assert.ok($('#tab-performance').classList.contains('is-active'));

  dom.storage.clear();
  dom.windowListeners.get('pagehide')();
  assert.equal(dom.storage.size, 1);
});

test('o Pomodoro conta, pausa, alterna e toca o alerta', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  type('#focus-minutes', '1', 'change');
  type('#rest-minutes', '999', 'change');
  assert.equal($('#rest-minutes').value, '5');

  click('#timer-toggle');
  t.mock.timers.tick(10_000);
  assert.equal($('#timer-display').textContent, '00:50');
  click('#timer-toggle');
  assert.equal($('#timer-toggle').textContent, 'Iniciar');

  click('#timer-toggle');
  t.mock.timers.tick(51_000);
  assert.equal($('#timer-mode').textContent, 'Pausa');
  assert.equal(window.audio.beeps, 3);

  click('#timer-toggle');
  t.mock.timers.tick(301_000);
  assert.equal($('#timer-mode').textContent, 'Foco');
  click('#timer-skip');
  assert.equal($('#timer-mode').textContent, 'Pausa');
  click('#timer-skip');
  click('#timer-reset');
  assert.equal($('#timer-display').textContent, '01:00');
});
