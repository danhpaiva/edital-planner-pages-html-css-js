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
  assert.match(AI_PROMPT, /Liste todos os cargos do edital/);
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

test('redação sem nota avisa; matéria sem número avisa que os pesos caem', () => {
  const file = { name: 'r.txt', text: [
    'EDITAL PLANNER', 'CARGO: Professor',
    'MATÉRIA: Português | 10 questões | 1 ponto', '- Crase',
    'MATÉRIA: Legislação', '- Estatuto',
    'MATÉRIA: Redação | discursiva', '- Tema atual',
  ].join('\n') };
  const analysis = analyzeDocuments([file]);
  const warnings = buildCargoPlan(analysis, analysis.cargos[0].code).warnings.join(' ');
  assert.match(warnings, /"Redação" está sem a nota máxima/);
  assert.match(warnings, /"Legislação" está sem questões ou pontos: o plano não usa os pesos/);
});

test('redação sem nota não anula o peso das outras matérias', async () => {
  await import('../js/app.js');
  const send = async (content) => {
    $('#clear-edital').click();
    $('#edital-files').files = [new File([content], 'r.txt')];
    $('#edital-files').fire('change');
    await until(() => $('#cargo-select').children.length > 1 && !$('#edital-status').textContent.startsWith('Lendo'), 'leitura');
    $('#cargo-select').value = $('#cargo-select').children[1].value;
    $('#cargo-select').fire('change');
    $('#apply-cargo').click();
    await until(() => $('#review-dialog').open, 'conferência');
    $('#review-dialog').close('ok');
    await until(() => $('#subjects-text').value.includes('Redação'), 'plano');
  };
  await send([
    'EDITAL PLANNER', 'CARGO: Professor',
    'MATÉRIA: Português | 10 questões | 1 ponto', '- Crase',
    'MATÉRIA: Específicos | 20 questões | 2 pontos', '- Didática',
    'MATÉRIA: Redação | discursiva', '- Tema atual',
  ].join('\n'));
  assert.equal($('#subjects-text').value, 'Português (peso 10)\nEspecíficos (peso 40)\nRedação');
});

// O formato que um assistente devolveu de verdade: matérias primeiro, assuntos depois, pontos totais.
const loose = [
  'EDITAL PLANNER', 'CONCURSO: Polícia', 'CARGO: Perito', 'ÁREA: 4 – Informática', 'DATA DA PROVA: 24/01/2027',
  'MATÉRIAS E QUANTIDADE DE QUESTÕES',
  'MATÉRIA: Língua Portuguesa | 6 questões | 6 pontos | objetiva',
  'MATÉRIA: Realidade do Estado do Acre (art. 20 da lei) | 4 questões | 4 pontos | objetiva',
  'MATÉRIA: Conhecimentos Específicos | 60 questões | 120 pontos | objetiva',
  'MATÉRIA: Redação | 1 questão | 40 pontos | discursiva',
  'TOTAL: 70 questões objetivas | 130 pontos objetivos | 40 pontos discursivos',
  'ZERAR MATÉRIA ELIMINA: sim', 'CONTEÚDO PROGRAMÁTICO',
  'LÍNGUA PORTUGUESA', '* Crase.', '* Pontuação.',
  'REALIDADE DO ESTADO DO ACRE', '* Revolução Acreana.',
  'CONHECIMENTOS ESPECÍFICOS – ÁREA 4: INFORMÁTICA', '* Redes.',
  'REDAÇÃO', 'MATÉRIA: Redação | 1 questão | 40 pontos | discursiva', 'Redação sobre o tema.', '* Tema da carreira.',
  'CONFERÊNCIA', '* Total de questões: 70',
].join('\n');

test('entende assuntos sob títulos, pontos totais e resumo no fim', () => {
  const analysis = analyzeDocuments([{ name: 'r.txt', text: loose }]);
  const plan = buildCargoPlan(analysis, analysis.cargos[0].code);
  assert.equal(analysis.cargos[0].name, 'Perito, área 4 – Informática');
  assert.deepEqual(plan.subjects.map((s) => [s.topics.length, s.questions, s.points]), [
    [2, 6, 1], [1, 4, 1], [1, 60, 2], [1, 1, 40],
  ]);
  assert.equal(plan.noZero, true);
  assert.deepEqual(plan.warnings, [
    'Linha ignorada: "Redação sobre o tema.".',
    'Os pontos vieram como total de cada matéria; converti para pontos por questão. Confira.',
  ]);
});

test('sem a linha de total, pontos iguais às questões geram só um aviso', () => {
  const analysis = analyzeDocuments([{ name: 'r.txt', text: loose.replace(/\nTOTAL:.*\n/, '\n') }]);
  const plan = buildCargoPlan(analysis, analysis.cargos[0].code);
  assert.equal(plan.subjects[0].points, 6);
  assert.match(plan.warnings.join(), /confira se são pontos por questão/);
});
