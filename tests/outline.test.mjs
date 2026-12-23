import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDocuments, buildCargoPlan } from '../js/edital/index.js';

// Versão mínima do formato com o programa numerado no corpo do edital.
const edital = { name: 'edital.txt', text: [
  'CONSELHO REGIONAL', 'EDITAL Nº 1, DE 2026', '1 DAS DISPOSIÇÕES PRELIMINARES',
  'Conhecimentos básicos 40', 'Conhecimentos específicos 50',
  'a) +1,00 ponto, caso certo; b) -1,00 ponto, caso errado.',
  'a) obtiver nota inferior a 10,00 pontos na área de conhecimentos básicos;',
  'b) obtiver nota inferior a 34,00 pontos na nota final da prova objetiva.',
  '18.2.2 CONHECIMENTOS BÁSICOS',
  '18.2.2.1 LÍNGUA PORTUGUESA: 1 Texto: 1.1 Análise de textos. 1.2 Figuras de linguagem. 2 Pontuação.',
  '18.2.2.2 LÍNGUA INGLESA (EXCLUSIVO PARA OS CARGOS ANALISTA DE DADOS): 1 Vocabulário.',
  '18.2.4 CONHECIMENTOS ESPECÍFICOS',
  '18.2.4.1 ASSISTENTE (CÓDIGO 200): 1 Protocolo e arquivo. 2 Atendimento ao público.',
  '18.2.4.2 ANALISTA DE DADOS (CÓDIGO 400): 1 Estatística. 2 Programação.',
  'FULANO DE TAL Presidente',
  // A mesma frase solta no corpo, sem data, não pode esconder a do cronograma.
  'Período de solicitação de inscrição.',
  'ANEXO I', 'CRONOGRAMA', 'Período de solicitação de inscrição,', '26/11/2026 a 11/01/2027',
  'Aplicação das provas objetiva e discursiva', 'Manhã: Analistas.', '17 07/03/2027',
  'ANEXO II', 'ATRIBUIÇÕES DOS CARGOS', '1.1 ASSISTENTE (CÓDIGO 200)', 'a) Atender.', '2 CARGOS DE NÍVEL SUPERIOR',
].join('\n') };

const names = (plan) => plan.subjects.map((s) => s.name);

test('lê o programa numerado dentro do próprio edital', () => {
  const analysis = analyzeDocuments([edital]);
  assert.deepEqual(analysis.cargos.map((c) => c.name), ['ANALISTA DE DADOS', 'ASSISTENTE']);
  assert.equal(analysis.examDate, '2027-03-07');
  assert.equal(analysis.enrollment, '26/11/2026 a 11/01/2027');

  const assistant = buildCargoPlan(analysis, 200);
  assert.deepEqual(names(assistant), ['Língua Portuguesa', 'Conhecimentos Específicos']);
  assert.deepEqual(assistant.subjects[0].topics, ['Análise de textos', 'Figuras de linguagem', 'Pontuação']);
  assert.deepEqual(assistant.subjects[1].topics, ['Protocolo e arquivo', 'Atendimento ao público']);
  assert.equal(assistant.attributions, 'a) Atender.');
  assert.deepEqual(assistant.parts.map((p) => [p.questions, p.min]), [[40, 10], [50, null]]);
  assert.deepEqual([assistant.penalty, assistant.minTotal], [true, 34]);

  const analyst = buildCargoPlan(analysis, 400);
  assert.deepEqual(names(analyst), ['Língua Portuguesa', 'Língua Inglesa', 'Conhecimentos Específicos']);
  assert.deepEqual(analyst.subjects.map((s) => s.weight), [20, 20, 50]);
});
