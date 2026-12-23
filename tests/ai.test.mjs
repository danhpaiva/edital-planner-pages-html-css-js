// Conversão por IA: o pedido copiado e a comparação do .txt devolvido com o edital original.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installDom, until } from './helpers/dom.mjs';
import { analyzeDocuments, buildCargoPlan } from '../js/edital/index.js';
import { reviewPlan } from '../js/edital/review.js';

installDom();
console.warn = () => {};
const { AI_PROMPT, aiButton } = await import('../js/ui/ai-prompt.js');
const $ = (selector) => document.querySelector(selector);

const original = { name: 'banca-nova.txt', text: [
  'EDITAL Nº 7/2027', 'A prova será aplicada em 14/03/2027.', 'TOTAL 20',
  'O candidato estudará interpretação de textos e tipologia textual;',
  'concordância verbal e nominal; emprego do acento indicativo de crase.',
].join('\n') };
const answer = (topics, date = '14/03/2027') => ({ name: 'resposta.txt', text: [
  '```', 'EDITAL PLANNER', `Data da prova: ${date}`, 'CARGO: Analista',
  'MATÉRIA: Português | 20 questões | 1 ponto', ...topics.map((t) => `- ${t}`), '```',
].join('\n') });

function review(...files) {
  const analysis = analyzeDocuments(files);
  const { code } = analysis.cargos[0];
  return reviewPlan(analysis, code, buildCargoPlan(analysis, code));
}

test('as instruções ensinam o formato que o site lê', () => {
  const example = AI_PROMPT.slice(AI_PROMPT.indexOf('EDITAL PLANNER'))
    .replace('<dd/mm/aaaa>', '14/03/2027').replace(/<número>/, '10').replace(/<pontos por questão>/, '2')
    .replace(/<dd\/mm\/aaaa a dd\/mm\/aaaa>/, '01/01/2027 a 31/01/2027').replace(/\(repita.*$/s, '');
  const analysis = analyzeDocuments([{ name: 'a.txt', text: example }]);
  assert.equal(analysis.cargos.length, 1);
  assert.equal(buildCargoPlan(analysis, analysis.cargos[0].code).subjects[0].topics.length, 2);
  assert.match(AI_PROMPT, /Não invente/);
});

test('resposta fiel passa, mesmo cercada por marcação de código e com redação um pouco diferente', () => {
  const report = review(original, answer([
    'Interpretação de textos e tipologia textual', 'Concordância verbal e nominal',
    'Emprego correto do acento indicativo de crase',
  ]));
  assert.deepEqual(report.subjects[0].flags, []);
  assert.equal(report.total.status, 'ok');
  assert.match(report.note, /Comparei o \.txt com o edital/);
  assert.doesNotMatch(report.note, /não aparece nele/);
  assert.match(report.subjects[0].excerpt, /tipologia textual/);
});

test('assunto inventado e data errada são apontados', () => {
  const report = review(original, answer(['Concordância verbal e nominal', 'Redação oficial segundo o manual da Presidência', 'Ortografia'], '15/03/2027'));
  assert.match(report.subjects[0].flags.join(), /2 de 3 assunto\(s\) não aparecem no edital: "Redação oficial/);
  assert.match(report.note, /15\/03\/2027 não aparece nele/);
});

test('sem o edital junto, a tela pede o PDF', () => {
  const report = review(answer(['Crase']));
  assert.match(report.note, /envie o PDF original/);
  assert.equal(report.total.status, 'none');
});

test('botão copia o pedido; sem permissão, mostra o texto para copiar', async () => {
  const copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => copied.push(t) } });
  const box = document.createElement('div');
  const button = aiButton();
  box.append(button);
  button.click();
  await until(() => copied.length, 'cópia');
  assert.equal(copied[0], AI_PROMPT);
  assert.match($('#toasts').textContent, /Instruções copiadas/);

  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('negado'); } } });
  button.click();
  await until(() => box.querySelector('textarea'), 'texto à mão');
  assert.equal(box.querySelector('textarea').value, AI_PROMPT);
});
