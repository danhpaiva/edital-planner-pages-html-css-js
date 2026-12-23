import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeDocuments, buildCargoPlan, classify, splitTopics } from '../js/edital/index.js';

const file = (name, ...lines) => ({ name, text: lines.join('\n') });

// Versões mínimas dos documentos, no formato reconhecido pelo importador.
const documents = [
  file('anexo4.txt',
    'ANEXO IV - PROGRAMA DAS PROVAS (Conforme a 2ª Retificação)', 'CARGOS',
    '● ANALISTA DE SISTEMAS - 02',
    'PROVAS: Conhecimentos Específicos e Língua Portuguesa.',
    'CONHECIMENTOS ESPECÍFICOS - ANALISTA DE SISTEMAS - 02', 'Redes. Bancos de dados.',
    'LÍNGUA PORTUGUESA', '1. Crase; 2. Pontuação; 3. Ortografia.'),
  file('anexo2.txt',
    'ANEXO II - ESPECIFICAÇÃO DAS PROVAS', 'CARGO ESCOLARIDADE PROVA',
    'P1 Conhecimentos Específicos 15 4', '● Analista de Sistemas',
    'P2 Língua Portuguesa 10 3', '- Redação 1 20 20'),
  file('edital.txt', 'EDITAL 01', 'CRONOGRAMA DE DATAS', '7 Aplicação das Provas 14/03/2027'),
  file('retificacao.txt', 'PREFEITURA', '3ª RETIFICAÇÃO', 'cargo de FISCAL'),
];

test('monta o plano do cargo a partir dos documentos', () => {
  const analysis = analyzeDocuments(documents);
  assert.equal(analysis.examDate, '2027-03-14');

  const plan = buildCargoPlan(analysis, 2);
  assert.deepEqual(
    plan.subjects.map((s) => [s.name, s.topics.length, s.questions, s.points]),
    [
      ['Conhecimentos Específicos', 2, 15, 4],
      ['Língua Portuguesa', 3, 10, 3],
      ['Redação', 3, 1, 20],
    ]
  );
  assert.deepEqual(plan.warnings, []);
});

test('divide um arquivo único que traz o edital e os anexos', () => {
  const types = classify('tudo.txt',
    'EDITAL\nDISPOSIÇÕES PRELIMINARES\na\nb\nc\nd\ne\nANEXO II - PROVAS\nx\nANEXO IV - PROGRAMA\ny')
    .map((d) => d.type);
  assert.deepEqual(types, ['edital', 'outro', 'programa']);
});

test('usa a versão mais nova do mesmo anexo', () => {
  const analysis = analyzeDocuments([
    file('novo.txt', 'ANEXO III - ATRIBUIÇÕES (Conforme a 2ª Retificação)', 'x'),
    file('antigo.txt', 'ANEXO III - ATRIBUIÇÕES', 'y'),
  ]);
  assert.equal(analysis.current.get('atribuicoes').file, 'novo.txt');
});

// Formato que agrupa os cargos por nível de ensino.
const byLevel = [
  file('edital.txt',
    'EDITAL', '1. DISPOSIÇÕES PRELIMINARES',
    'Cargos de Ensino Médio Completo: Educador e Guarda Municipal.',
    'DISCIPLINA QUANTIDADE DE VALOR DE CADA PONTUAÇÃO MÁXIMA', 'LÍNGUA', 'PORTUGUESA 10 2 20',
    'CONHECIMENTOS', 'ESPECÍFICOS 05 4 20', 'TOTAIS 15 40',
    'ANEXO I – ATRIBUIÇÕES DOS CARGOS', 'EDUCADOR', '- Cuidar dos alunos.', 'GUARDA MUNICIPAL', '- Zelar pelos bens.',
    'ANEXO II - CONTEÚDOS PROGRAMÁTICOS',
    'Cargos de Ensino Médio Completo: Educador e Guarda Municipal.',
    'LÍNGUA PORTUGUESA: Crase. Pontuação.',
    'CONHECIMENTOS ESPECÍFICOS:', 'EDUCADOR', 'Mediação de conflitos.',
    'GUARDA MUNICIPAL', 'DIREITO PENAL: Dos crimes.', 'Trânsito.',
    'ANEXO III - CRONOGRAMA PREVISTO', '23/02/2027 Divulgação do Local de Realização das Provas',
    '28/02/2027 Realização das Provas: Objetiva de Múltipla Escolha'),
  file('retificacao.txt',
    'RETIFICAÇÃO Nº 01 – Ao Edital', 'Onde se lê:', '21/12/2026 a 19/01/2027 Inscrições',
    'Leia-se: ANEXO III - CRONOGRAMA PREVISTO', '28/12/2026 a 27/01/2027 Inscrições dos candidatos'),
];

test('lê cargos agrupados por nível de ensino', () => {
  const analysis = analyzeDocuments(byLevel);
  assert.deepEqual(analysis.cargos.map((c) => c.name), ['Educador', 'Guarda Municipal']);
  assert.equal(analysis.examDate, '2027-02-28');
  assert.equal(analysis.enrollment, '28/12/2026 a 27/01/2027');

  const plan = buildCargoPlan(analysis, 2);
  assert.deepEqual(
    plan.subjects.map((s) => [s.name, s.topics.length, s.questions, s.points]),
    [['Língua Portuguesa', 2, 10, 2], ['Conhecimentos Específicos', 2, 5, 4]]
  );
  assert.equal(plan.attributions, '- Zelar pelos bens.');
  assert.match(plan.warnings.join(), /altera o cronograma/);
});

test('um trecho longo é dividido sem perder nenhuma palavra', () => {
  // Itens distintos: assuntos repetidos são removidos de propósito.
  const list = Array.from({ length: 12 }, (_, i) => `controle de acesso número ${'x'.repeat(i + 1)};`).join(' ');
  const long = `${list} ${Array.from({ length: 30 }, (_, i) => `termo${'y'.repeat(i + 1)}`).join(' ')}.`;
  const topics = splitTopics(long);
  assert.ok(topics.every((t) => t.length <= 130 && !t.endsWith('…')));
  const words = (s) => s.toLowerCase().match(/\p{L}+/gu);
  assert.deepEqual(words(topics.join(' ')), words(long));
});

test('uma lei citada no meio do texto não impede a divisão em assuntos', () => {
  assert.equal(splitTopics('Vacinação. Anticoncepção. LEI Nº 7.498/86. Territorialização.').length, 4);
  assert.equal(splitTopics('LEI ORGÂNICA DO MUNICÍPIO; LEI Nº 1.474, que dispõe sobre o estatuto.').length, 2);
});

// Formato com um cargo por edital e matérias numeradas.
const numbered = (number, cargo) => file(`${number}.txt`,
  'MUNICÍPIO DE SÃO GONÇALO (RJ)', `EDITAL N.º ${number}/PMSG/2026`,
  `provimento do cargo efetivo de ${cargo}, integrante do Quadro`,
  '1. DAS DISPOSIÇÕES PRELIMINARES', 'CRONOGRAMA',
  'DISCIPLINAS PONTOS', '1. Língua Portuguesa 15 01 15', '2. Informática 10 02 20', 'TOTAL 25 — 35',
  'obtiver nota 0,0 (zero) em qualquer das disciplinas',
  'ANEXO II', 'CRONOGRAMA', '24/01/2027 Aplicação da Prova Objetiva',
  'ANEXO III', 'CONTEÚDO PROGRAMÁTICO',
  '1. LÍNGUA PORTUGUESA', 'Crase. Pontuação.',
  '2. INFORMÁTICA', 'Planilhas. Redes. Backup.');

test('lê edital de cargo único com matérias numeradas', () => {
  const analysis = analyzeDocuments([numbered('001', 'Guarda Municipal Nível II')]);
  assert.deepEqual(analysis.cargos.map((c) => c.name), ['Guarda Municipal Nível II']);

  const plan = buildCargoPlan(analysis, 1);
  assert.deepEqual(
    plan.subjects.map((s) => [s.name, s.topics.length, s.questions, s.points]),
    [['Língua Portuguesa', 2, 15, 1], ['Informática', 3, 10, 2]]
  );
  assert.equal(plan.examDate, '2027-01-24');
  assert.equal(plan.noZero, true);
});

test('não mistura dois editais enviados juntos', () => {
  const analysis = analyzeDocuments([numbered('001', 'Guarda Municipal'), numbered('002', 'Psicólogo')]);
  assert.deepEqual(analysis.cargos.map((c) => [c.name, c.edital]),
    [['Guarda Municipal', '001/PMSG/2026'], ['Psicólogo', '002/PMSG/2026']]);
  assert.equal(buildCargoPlan(analysis, analysis.cargos[1].code).cargo.name, 'Psicólogo');
});

const model = () => ({ name: 'modelo.txt', text: readFileSync(new URL('../data/modelo-edital.txt', import.meta.url), 'utf8') });

test('o modelo .txt distribuído no site é importado sem avisos', () => {
  const analysis = analyzeDocuments([model()]);
  const plan = buildCargoPlan(analysis, analysis.cargos[0].code);
  assert.equal(plan.cargo.title, 'Analista Administrativo');
  assert.equal(plan.examDate, '2027-03-14');
  assert.deepEqual(
    plan.subjects.map((s) => [s.name, s.topics.length, s.questions, s.points, s.essay]),
    [
      ['Língua Portuguesa', 3, 10, 3, false],
      ['Conhecimentos Específicos', 2, 15, 4, false],
      ['Redação', 1, 1, 20, true],
    ]
  );
  assert.deepEqual(plan.warnings, []);
});

test('o modelo .txt avisa sobre o que não entendeu', () => {
  const analysis = analyzeDocuments([file('m.txt',
    'EDITAL PLANNER', 'Data da prova: 31/02/2027', 'MATÉRIA: Direito | dez', 'linha solta', '- Atos')]);
  const plan = buildCargoPlan(analysis, analysis.cargos[0].code);
  assert.equal(plan.examDate, '');
  assert.equal(plan.warnings.length, 3);
});

test('o modelo .txt convive com um edital em outro formato', () => {
  const analysis = analyzeDocuments([...documents, model()]);
  assert.deepEqual(analysis.cargos.map((c) => c.name), ['ANALISTA DE SISTEMAS', 'Analista Administrativo']);
});
