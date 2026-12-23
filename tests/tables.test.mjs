import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDocuments, buildCargoPlan } from '../js/edital/index.js';
import { estimatePlan } from '../js/scheduler.js';
import { defaultState, sanitizeState } from '../js/storage.js';

// Versão mínima do formato com quadros de disciplinas por cargo.
const edital = { name: 'edital.txt', text: [
  'CÂMARA MUNICIPAL DE CIDADE/MG', 'EDITAL Nº 1, DE 2023', '1. DAS DISPOSIÇÕES PRELIMINARES',
  '3.1 As inscrições se realizarão exclusivamente via internet, das 16h00min do dia 19 de fevereiro de 2024 às',
  '16h00min do dia 19 de março de 2024.',
  'QUADRO I – Analista – área de Sistemas /', 'Redator', 'Total de pontos', 'Disciplinas Questões Pontos',
  'Língua Portuguesa 20 1 20', 'Direito Tributário e Financeiro 10 1 10', 'Conhecimentos Específicos do cargo 30 1 30',
  'Total 60 60',
  'QUADRO II – Técnico', 'Disciplinas Questões Pontos', 'Raciocínio Lógico 10 1 10', 'Total 10 10',
  'b) obtiver nota inferior a 20% (vinte por cento) do total de pontos em cada disciplina',
  '7.1 As provas objetivas serão realizadas na cidade de Cidade/MG, no dia 28 de abril de 2024 (domingo).',
  'ANEXO I', 'CONTEÚDO PROGRAMÁTICO DAS PROVAS', 'NÍVEL SUPERIOR', 'CONHECIMENTOS GERAIS',
  'LÍNGUA PORTUGUESA (comum a todos os cargos)', '1 Crase. 2 Pontuação. 3 Ortografia.',
  // Disciplina de outro quadro: não pode vazar para a de cima.
  'RACIOCÍNIO LÓGICO (apenas para o quadro II)', 'Silogismo.',
  'CONHECIMENTOS ESPECÍFICOS DOS CARGOS', 'ANALISTA – ÁREA DE SISTEMAS I.', 'Redes. Bancos de dados.',
  'I - DIREITO FINANCEIRO', 'Orçamento público.', 'II - DIREITO TRIBUTÁRIO', 'Impostos.',
  'REDATOR', 'Redação oficial.',
  'ANEXO II', 'ATRIBUIÇÕES DOS CARGOS', 'CARGO: ANALISTA', '- Planejar sistemas.', 'CARGO: REDATOR', '- Redigir.',
].join('\n') };

test('monta o plano a partir do quadro de disciplinas do cargo', () => {
  const analysis = analyzeDocuments([edital]);
  assert.deepEqual(analysis.cargos.map((c) => c.name), ['Analista – área de Sistemas', 'Redator', 'Técnico']);
  assert.equal(analysis.examDate, '2024-04-28');
  assert.equal(analysis.enrollment, '19/02/2024 a 19/03/2024');

  const plan = buildCargoPlan(analysis, 1);
  assert.deepEqual(
    plan.subjects.map((s) => [s.name, s.topics, s.questions]),
    [
      ['Língua Portuguesa', ['Crase', 'Pontuação', 'Ortografia'], 20],
      ['Direito Tributário e Financeiro', ['Orçamento público', 'Impostos'], 10],
      ['Conhecimentos Específicos', ['Redes', 'Bancos de dados'], 30],
    ]
  );
  assert.equal(plan.attributions, '- Planejar sistemas.');
  assert.equal(plan.minShare, 0.2);
});

test('não cobra prazo de uma prova que já aconteceu', () => {
  const settings = { ...defaultState().settings, examDate: '2024-04-28' };
  const plan = estimatePlan([{ name: 'A', topics: ['x'] }], settings, '2026-12-23');
  assert.deepEqual([plan.past, plan.fits, plan.neededHours], [true, null, null]);
  assert.equal(sanitizeState({ exam: { parts: [{ name: 'A' }], minShare: 7 } }).exam.minShare, 1);
});
