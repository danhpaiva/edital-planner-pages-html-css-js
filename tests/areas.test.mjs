import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDocuments, buildCargoPlan, splitTopics } from '../js/edital/index.js';

const header = 'PREFEITURA MUNICIPAL DE CIDADE';
// Versão mínima do formato com conhecimentos gerais e específicos.
const edital = { name: 'edital.txt', text: [
  header, 'EDITAL Nº 01/2026', '1. DAS DISPOSIÇÕES PRELIMINARES',
  'Área de Conhecimento Disciplina Peso', 'Língua Portuguesa 10 10,0',
  'Gerais Noções de Direito Administrativo e 1,0', '20 20', 'Constitucional', '20', header,
  'Específicos ao cargo 20 2,0 40,0', 'Totais 50 - 70,0',
  'b) no mínimo, 1,0 (um) ponto em cada disciplina da área de Conhecimentos Gerais; e',
  'c) no mínimo, 2,0 (dois) pontos nas questões da área de Conhecimentos Específicos.',
  '16. DA PRESTAÇÃO DAS PROVAS OBJETIVAS E REDAÇÃO',
  'ANEXO II', 'DOS CONTEÚDOS PROGRAMÁTICOS', 'CONHECIMENTOS GERAIS', header,
  'LÍNGUA PORTUGUESA:', 'Crase. Pontuação.',
  'NOÇÕES DE DIREITO ADMINISTRATIVO:', 'Atos administrativos.',
  'NOÇÕES DE DIREITO CONSTITUCIONAL (atualizada até a', 'data deste Edital):', 'Princípios fundamentais.',
  'CONHECIMENTOS ESPECÍFICOS', 'GUARDA MUNICIPAL:', 'Noções de Direito Penal:', 'Furto. Roubo.',
  'ANEXO V', 'DO CRONOGRAMA', '2 Período de inscrições 18/11/2026 21/12/2026',
  '15 Realização das Provas Objetivas 24/01/2027',
].join('\n') };

test('lê matérias gerais e específicas e o quadro de questões', () => {
  const analysis = analyzeDocuments([edital]);
  assert.deepEqual(analysis.cargos.map((c) => c.name), ['GUARDA MUNICIPAL']);
  assert.equal(analysis.examDate, '2027-01-24');
  assert.equal(analysis.enrollment, '18/11/2026 a 21/12/2026');

  const plan = buildCargoPlan(analysis, 1);
  assert.deepEqual(plan.subjects.map((s) => [s.name, s.topics.length, s.weight]), [
    ['Língua Portuguesa', 2, 10],
    ['Noções de Direito Administrativo', 1, 10],
    ['Noções de Direito Constitucional', 1, 10],
    ['Conhecimentos Específicos', 2, 40],
  ]);
  assert.deepEqual(plan.parts.map((p) => [p.name, p.questions, p.points, p.min]), [
    ['Língua Portuguesa', 10, 1, 1],
    ['Noções de Direito Administrativo e Constitucional', 20, 1, 1],
    ['Conhecimentos Específicos', 20, 2, 2],
  ]);
  assert.match(plan.warnings.join(), /redação/);
});

test('não parte uma referência entre colchetes', () => {
  const reference = '[CF, art. 5º, I a IV, X, XI, XV, XVI; Súmula Vinculante 25. Lei Federal nº 1]';
  const topics = splitTopics(`${'Direitos e deveres individuais e coletivos, igualdade e legalidade, '.repeat(3)}${reference}.`);
  assert.ok(topics.some((t) => t.includes(reference)), topics.join(' | '));
});

test('não parte um parêntese em ponto, número de lista ou vírgula, nem quando aninhado', () => {
  const inside = '(Lei nº 14.133/2021. Art. 28 (modalidades), 2. Principais diferenças. Valores)';
  const topics = splitTopics(`Compras e licitações ${inside}. Contratos administrativos.`);
  assert.deepEqual(topics, [`Compras e licitações ${inside}`, 'Contratos administrativos']);
  const list = splitTopics('1. Redes (TCP. 2. UDP) e protocolos. 2. Bancos de dados. 3. Segurança.');
  assert.deepEqual(list, ['Redes (TCP. 2. UDP) e protocolos', 'Bancos de dados', 'Segurança']);
});

test('um parêntese que o edital não fecha não engole o resto', () => {
  const topics = splitTopics('Primeiro tema (sem fechar. Segundo tema. Terceiro tema.');
  assert.deepEqual(topics, ['Primeiro tema (sem fechar', 'Segundo tema', 'Terceiro tema']);
});
