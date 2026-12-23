// Conferência da leitura: total de questões, alertas por matéria e trecho de origem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installDom, until } from './helpers/dom.mjs';
import { analyzeDocuments, buildCargoPlan } from '../js/edital/index.js';
import { declaredTotals, locate, reviewPlan } from '../js/edital/review.js';

installDom();
console.warn = () => {};
const { openReview } = await import('../js/ui/review.js');
const $ = (selector) => document.querySelector(selector);

const read = (path) => ({ name: path, text: readFileSync(new URL(`fixtures/editais/${path}`, import.meta.url), 'utf8') });
const review = (path, pick = 0) => {
  const analysis = analyzeDocuments([read(path)]);
  const { code } = analysis.cargos[pick];
  return reviewPlan(analysis, code, buildCargoPlan(analysis, code));
};

test('acha o total declarado em linha de quadro, em frase e na linha de baixo', () => {
  assert.deepEqual(declaredTotals(['Totais 60 - 80,0']).map((d) => d.value), [60]);
  assert.deepEqual(declaredTotals(['constituída de 80 (oitenta) questões de múltipla escolha']).map((d) => d.value), [80]);
  assert.deepEqual(declaredTotals(['TOTAL', '40 100']).map((d) => d.value), [40]);
  assert.deepEqual(declaredTotals(['Total de vagas: 3', 'Total AC PcD']), []);
});

test('edital real: total confere e o trecho mostra o original', () => {
  const report = review('angra-dos-reis-rj/edital.txt');
  assert.equal(report.total.status, 'ok');
  assert.equal(report.total.read, 60);
  const portuguese = report.subjects.find((s) => s.name === 'Língua Portuguesa');
  assert.match(portuguese.excerpt, /LÍNGUA PORTUGUESA/);
  assert.match(portuguese.excerpt, /Compreensão e interpretação/);
  assert.deepEqual(portuguese.flags, []);
  // O próprio edital abre um colchete e não fecha: é o único alerta.
  const flagged = report.subjects.filter((s) => s.flags.length);
  assert.deepEqual(flagged.map((s) => s.name), ['Conhecimentos Específicos']);
});

test('soma diferente do total declarado é apontada', () => {
  const analysis = analyzeDocuments([read('angra-dos-reis-rj/edital.txt')]);
  const plan = buildCargoPlan(analysis, 1);
  plan.parts[0].questions += 5;
  const report = reviewPlan(analysis, 1, plan);
  assert.equal(report.total.status, 'mismatch');
  assert.equal(report.total.read, 65);
  assert.ok(report.total.declared.some((d) => d.value === 60));
});

test('matérias suspeitas: vazia, curta, vazada, repetida e fora do edital', () => {
  const analysis = analyzeDocuments([read('angra-dos-reis-rj/edital.txt')]);
  const plan = buildCargoPlan(analysis, 1);
  const same = ['Tema inventado número um', 'Tema inventado número dois', 'Tema ANEXO III inventado'];
  plan.subjects = [
    { name: 'Vazia', topics: [] },
    { name: 'Curta', topics: ['Crase'] },
    { name: 'Primeira', topics: same },
    { name: 'Segunda', topics: same },
    { name: 'N'.repeat(100), topics: ['a)', 'b) texto', 'c) outro (solto'] },
  ];
  const flags = Object.fromEntries(reviewPlan(analysis, 1, plan).subjects.map((s) => [s.name, s.flags.join(' ')]));
  assert.match(flags.Vazia, /Nenhum assunto/);
  assert.match(flags.Curta, /Só 1 assunto/);
  assert.match(flags.Primeira, /título de outra parte/);
  assert.match(flags.Primeira, /idênticos aos de "Segunda"/);
  assert.match(flags.Primeira, /Não localizei/);
  assert.match(flags['N'.repeat(100)], /Nome muito longo.*sem par/);
});

test('entre blocos repetidos, escolhe onde os assuntos estão juntos', () => {
  const lines = ['CARGO A', 'Interpretação de textos.', 'Outra coisa qualquer aqui.', 'x'.repeat(900),
    'CARGO B', 'Interpretação de textos.', 'Concordância verbal e nominal.'];
  let start = 0;
  const starts = lines.map((l) => { const at = start; start += l.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '').length; return at; });
  const text = lines.join('').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const found = locate({ lines, starts, text }, ['Interpretação de textos', 'Concordância verbal e nominal']);
  assert.match(found.excerpt, /CARGO B/);
  assert.equal(found.share, 1);
  assert.equal(locate({ lines, starts, text }, ['curto']), null);
});

test('modelo .txt não tem original para comparar', () => {
  const model = { name: 'm.txt', text: readFileSync(new URL('../data/modelo-edital.txt', import.meta.url), 'utf8') };
  const analysis = analyzeDocuments([model]);
  const report = reviewPlan(analysis, analysis.cargos[0].code, buildCargoPlan(analysis, analysis.cargos[0].code));
  assert.equal(report.total.status, 'none');
  assert.ok(report.subjects.every((s) => s.excerpt === ''));
});

test('a tela mostra total, alertas primeiro, assuntos e trecho', async () => {
  const report = review('angra-dos-reis-rj/edital.txt');
  const answer = openReview(report, 'Guarda Civil Municipal');
  await until(() => $('#review-dialog').open, 'tela');
  assert.match($('#review-title').textContent, /Guarda Civil/);
  assert.match($('#review-summary').textContent, /1 de 6 matérias/);
  assert.match($('#review-total').textContent, /Somei 60 questões, e o edital declara 60.*Totais 60/);
  const items = $('#review-subjects').children;
  assert.equal(items.length, 6);
  assert.match(items[0].textContent, /^Conhecimentos Específicos.*colchete sem par.*Ver assuntos lidos.*Ver trecho do edital/);
  $('#review-dialog').close('ok');
  assert.equal(await answer, true);

  // As outras mensagens do total, sem alerta por matéria.
  for (const [status, expected] of [['mismatch', /mas o edital fala em 40, 60/], ['unknown', /não achei o total/], ['none', /não foi lido/]]) {
    const closed = openReview({ total: { status, read: 50, declared: [{ value: 60, line: 'Total 60' }, { value: 40, line: 'Total 40' }] }, subjects: [] }, 'X');
    assert.match($('#review-total').textContent, expected);
    assert.match($('#review-summary').textContent, /Nenhum alerta automático/);
    $('#review-dialog').close('cancel');
    assert.equal(await closed, false);
  }
});
