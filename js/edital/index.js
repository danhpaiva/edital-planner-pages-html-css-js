// Interpretação dos documentos de um edital (texto extraído de .pdf ou .txt).
// São regras de leitura, sem IA. Cada formato conhecido tem o seu leitor.

import { linesOf, isUpper, key, titleCase } from './text.js';
import * as areas from './areas.js';
import * as markers from './markers.js';
import * as levels from './levels.js';
import * as numbered from './numbered.js';
import * as outline from './outline.js';
import * as schooling from './schooling.js';
import * as tables from './tables.js';
import { isTemplate, parseTemplate } from './template.js';

export { splitTopics, titleCase } from './text.js';

const LAYOUTS = [markers, schooling, levels, tables, outline, areas, numbered];

export const DOC_LABELS = {
  edital: 'Edital principal',
  cargos: 'Especificação dos cargos',
  provas: 'Provas, questões e pesos',
  atribuicoes: 'Atribuições dos cargos',
  programa: 'Conteúdo programático',
  cronograma: 'Cronograma',
  retificacao: 'Retificação',
  modelo: 'Modelo padrão (.txt)',
  outro: 'Outro anexo',
  desconhecido: 'Não identificado',
};
export const USED_TYPES = ['edital', 'provas', 'atribuicoes', 'programa', 'cronograma', 'retificacao', 'modelo'];

/* ---------- Classificação ---------- */

// O título pode vir na mesma linha, depois de um travessão, ou na linha seguinte em maiúsculas.
const ANNEX_TITLE = /^ANEXO\s+([IVX]+)\s*(?:[-–—]\s*(.*))?$/;
const RETIFICATION = /^(?:(\d+)ª\s+RETIFICAÇÃO\b|RETIFICAÇÃO\s+N[º°o.]*\s*(\d+))/i;

// O número do anexo muda de banca para banca; o que vale é o título.
const KINDS = [
  [/ATRIBUI/, 'atribuicoes'],
  [/CONTEÚDO|PROGRAMA/, 'programa'],
  [/ESPECIFICAÇÃO DAS PROVAS|QUADRO DE PROVAS/, 'provas'],
  [/CRONOGRAMA/, 'cronograma'],
  [/ESPECIFICAÇÃO DOS CARGOS/, 'cargos'],
];
const kindOf = (title) => KINDS.find(([pattern]) => pattern.test(title.toUpperCase()))?.[1] ?? 'outro';

function versionOf(lines) {
  const match = lines.slice(0, 10).join(' ').match(/Conforme a (\d+)ª Retificação/i);
  return match ? Number(match[1]) : 0;
}

/** Divide um arquivo em documentos (um PDF pode trazer o edital e todos os anexos juntos). */
export function classify(fileName, text) {
  const lines = linesOf(text);
  const retification = lines.slice(0, 10).map((l) => l.match(RETIFICATION)).find(Boolean);
  if (retification) {
    return [{ file: fileName, type: 'retificacao', version: Number(retification[1] ?? retification[2]), lines }];
  }

  const segments = [{ annex: null, lines: [] }];
  for (const [index, line] of lines.entries()) {
    const match = line.match(ANNEX_TITLE);
    const title = match && (match[2] ?? (isUpper(lines[index + 1] ?? '') ? lines[index + 1] : null));
    if (title !== null && match && segments[segments.length - 1].annex !== match[1]) {
      segments.push({ annex: match[1], type: kindOf(title), lines: [] });
    }
    segments[segments.length - 1].lines.push(line);
  }
  // As linhas antes do título de um anexo único são o cabeçalho da própria página.
  if (segments.length === 2 && segments[0].lines.length <= 6) {
    segments[1].lines.unshift(...segments.shift().lines);
  }

  return segments
    .filter((s) => s.lines.length)
    .map((s) => {
      let { type } = s;
      if (!type) {
        const body = s.lines.join('\n');
        if (/CRONOGRAMA|DISPOSIÇÕES PRELIMINARES/.test(body)) type = 'edital';
        else if (/^●/m.test(body) && /^PROVAS:/m.test(body)) type = 'programa';
        else type = 'desconhecido';
      }
      return { file: fileName, type, annex: s.annex, version: versionOf(s.lines), lines: s.lines };
    });
}

/* ---------- Datas ---------- */

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const LONG_DATE = `(\\d{1,2})º? de (${MONTHS.join('|')}) de (\\d{4})`;
// Há editais que escrevem a data por extenso, no meio de um parágrafo quebrado em linhas.
const EXAM_SENTENCE = new RegExp(`provas[^;]{0,200}?serão (?:realizadas|aplicadas)[^;]{0,160}?no dia ${LONG_DATE}`, 'i');
const ENROLLMENT_SENTENCE = new RegExp(`inscrições se realizarão[^;]{0,200}?do dia ${LONG_DATE}[^;]{0,60}?do dia ${LONG_DATE}`, 'i');
const longToISO = (day, month, year) => `${year}-${String(MONTHS.indexOf(month.toLowerCase()) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`;
const brazilian = (iso) => iso.split('-').reverse().join('/');

// "O período das inscrições será de 04/01/2027 a 26/01/2027".
const ENROLLMENT_STATED = /período d[ae]s? inscriç(?:ão|ões) será de (\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/i;
const DATE = /(\d{2})\/(\d{2})\/(\d{4})/;
const DATE_RANGE = /(\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/;
const toISO = ([, d, m, y]) => `${y}-${m}-${d}`;
const EXAM_LINE = /(Aplicação|Realização) das? Provas?\b(?!.*(Aptidão|Prática|Avaliação))/i;
// "Divulgação do Local de Realização das Provas" tem data, mas não é a da prova.
const NOT_EXAM = /Divulgação|Local|Convocação|Resultado/i;

const ENROLLMENT = /(\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})\s+(?:Período (?:para|de) solicitação de\s+)?Inscrições/i;

// Cronograma em colunas "início | término": "2 Período de inscrições 18/11/2026 21/12/2026".
const ENROLLMENT_ROW = /Período de inscriç(?:ão|ões)\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})/i;

// Numa retificação, só vale o que vem depois de "Leia-se".
function newText(doc) {
  const from = doc.lines.findIndex((l) => /^Leia-se/i.test(l));
  return from < 0 ? [] : doc.lines.slice(from);
}

function findDates(docs) {
  const retifications = docs.filter((d) => d.type === 'retificacao').sort((a, b) => b.version - a.version);
  const schedule = [
    ...retifications.flatMap(newText),
    ...docs.filter((d) => !d.outdated && (d.type === 'edital' || d.type === 'cronograma')).flatMap((d) => d.lines),
  ];
  const exam = schedule.find((l) => EXAM_LINE.test(l) && !NOT_EXAM.test(l) && DATE.test(l));
  const period = schedule.map((l) => l.match(ENROLLMENT) ?? l.match(ENROLLMENT_ROW)).find(Boolean);
  // Em cronogramas de várias linhas, a data fica numa célula ao lado do texto.
  // A frase aparece também no corpo do edital: vale a primeira ocorrência que tenha data por perto.
  const nearby = (pattern, before, after, date) => {
    for (const [at, line] of schedule.entries()) {
      if (!pattern.test(line)) continue;
      const found = schedule.slice(Math.max(0, at - before), at + after).map((l) => l.match(date)).find(Boolean);
      if (found) return found;
    }
    return null;
  };
  const exam2 = exam ? null : nearby(/^(?:Aplicação|Realização) das? provas?\b/, 0, 6, DATE);
  const period2 = period ? null : nearby(/^(\d+ )?Período (de|para) solicitação de inscrição\b/i, 2, 3, DATE_RANGE);
  const prose = schedule.join(' ');
  const written = prose.match(EXAM_SENTENCE);
  const enrolled = prose.match(ENROLLMENT_SENTENCE);
  const stated = prose.match(ENROLLMENT_STATED);
  return {
    examDate: exam ? toISO(exam.match(DATE)) : exam2 ? toISO(exam2) : written ? longToISO(...written.slice(1, 4)) : '',
    enrollment: period ?? period2 ?? stated
      ? `${(period ?? period2 ?? stated)[1]} a ${(period ?? period2 ?? stated)[2]}`
      : enrolled ? `${brazilian(longToISO(...enrolled.slice(1, 4)))} a ${brazilian(longToISO(...enrolled.slice(4, 7)))}` : '',
  };
}

const NO_ZERO = /(?:0,0 \(zero\)|zero)\s+em\s+qualquer\s+(?:das\s+)?disciplinas?/i;

// "nota inferior a 20% (vinte por cento) do total de pontos em cada disciplina"
const MIN_SHARE = /inferior a (\d{1,2})% \([^)]*\) do total de pontos em cada (?:disciplina|matéria)/i;

/* ---------- Concursos ---------- */

const NUMBER = /(?:EDITAL|CONCURSO PÚBLICO)\s*(?:-\s*)?(?:N[.º°o]*\s*)?(\d{1,4}(?:\/[A-Z]+)?\/\d{4})/i;
const CITY = /(?:MUNICÍPIO|PREFEITURA MUNICIPAL) DE ([\p{L} ]+)/u;

/** Identifica o concurso de um arquivo pelo número do edital e pelo município. */
function contestOf(text) {
  const head = linesOf(text).slice(0, 20).join('\n');
  const number = head.match(NUMBER)?.[1];
  if (!number) return null;
  return { id: `${number}|${key(head.match(CITY)?.[1] ?? '')}`, number };
}

// Arquivos sem número identificável acompanham o primeiro concurso.
function groupByContest(files) {
  const contests = new Map();
  const loose = [];
  for (const file of files) {
    const contest = contestOf(file.text);
    if (!contest) loose.push(file);
    else if (contests.has(contest.id)) contests.get(contest.id).files.push(file);
    else contests.set(contest.id, { ...contest, files: [file] });
  }
  if (!contests.size) return loose.length ? [{ number: '', files: loose }] : [];
  const list = [...contests.values()];
  list[0].files.push(...loose);
  return list;
}

/* ---------- API ---------- */

const linesOfType = (contest, ...types) => types.flatMap((t) => contest.current.get(t)?.lines ?? []);

function analyzeContest({ number, files }) {
  const docs = files.flatMap((f) => classify(f.name, f.text));

  // Havendo duas versões do mesmo documento, vale a da retificação mais recente.
  const current = new Map();
  for (const doc of docs) {
    if (['retificacao', 'desconhecido', 'outro'].includes(doc.type)) continue;
    const best = current.get(doc.type);
    if (!best || doc.version >= best.version) current.set(doc.type, doc);
  }
  for (const doc of docs) doc.outdated = current.has(doc.type) && current.get(doc.type) !== doc;

  const program = current.get('programa')?.lines;
  const edital = current.get('edital')?.lines ?? [];
  // Sem anexo de programa, só valem os formatos que sabem encontrá-lo no corpo do edital.
  const layout = program ? LAYOUTS.find((l) => l.matches(program)) : LAYOUTS.find((l) => l.inEdital && l.matches(edital));
  const programLines = program ?? edital;
  const cargos = layout ? layout.listCargos(programLines, edital) : [];
  return { number, docs, current, layout, programLines, cargos, ...findDates(docs) };
}

// Um arquivo no formato padrão já traz tudo: não passa pela classificação.
function analyzeTemplate({ name, text }) {
  const data = parseTemplate(text);
  return {
    number: data.title || name,
    docs: [{ file: name, type: 'modelo', version: 0, lines: [] }],
    template: data,
    cargos: data.cargos.map((cargo, i) => ({ name: cargo.name, code: i + 1, showCode: false })),
    examDate: data.examDate,
    enrollment: data.enrollment,
  };
}

/**
 * @param {{name: string, text: string}[]} files
 * @returns documentos reconhecidos (com a versão escolhida), cargos e datas
 */
export function analyzeDocuments(files) {
  const contests = [
    ...groupByContest(files.filter((f) => !isTemplate(f.text))).map(analyzeContest),
    ...files.filter((f) => isTemplate(f.text)).map(analyzeTemplate),
  ];
  const many = contests.length > 1;
  const cargos = contests.flatMap((contest, index) => contest.cargos.map((cargo) => ({
    ...cargo,
    contest,
    localCode: cargo.code,
    code: index * 1000 + cargo.code,
    edital: many ? contest.number : '',
  })));
  const [first] = contests;
  return {
    docs: contests.flatMap((c) => c.docs),
    current: first?.current ?? new Map(),
    cargos,
    // Avisos de um modelo .txt que não gerou cargo nenhum.
    problems: contests.flatMap((c) => (c.template && !c.cargos.length ? c.template.warnings : [])),
    examDate: first?.examDate ?? '',
    enrollment: first?.enrollment ?? '',
  };
}

function templatePlan(cargo, data) {
  const source = data.cargos[cargo.localCode - 1];
  const warnings = [...data.warnings, ...(source.warnings ?? [])];
  for (const s of source.subjects) if (!s.topics.length) warnings.push(`Sem assuntos em "${s.name}".`);
  const unscored = source.subjects.filter((s) => !(s.questions && s.points));
  // Só avisa quando o arquivo informa números em outras matérias: aí a falta é um esquecimento.
  if (unscored.length < source.subjects.length) {
    for (const s of unscored) {
      warnings.push(s.essay
        ? `"${s.name}" está sem a nota máxima e fica fora do simulado.`
        : `"${s.name}" está sem questões ou pontos: o plano não usa os pesos em nenhuma matéria.`);
    }
  }
  return {
    cargo: { name: cargo.name, code: cargo.code, title: cargo.name },
    subjects: source.subjects,
    attributions: '',
    examDate: data.examDate,
    enrollment: data.enrollment,
    noZero: data.noZero,
    gaps: [],
    warnings,
  };
}

/** Monta matérias, assuntos, pesos e avisos para o cargo escolhido. */
export function buildCargoPlan(analysis, code) {
  const cargo = analysis.cargos.find((c) => c.code === code);
  if (!cargo) throw new Error('Cargo não encontrado no conteúdo programático.');
  const { contest } = cargo;
  if (contest.template) return templatePlan(cargo, contest.template);
  // O quadro de provas pode estar num anexo próprio ou no corpo do edital.
  const exams = linesOfType(contest, 'provas').length ? linesOfType(contest, 'provas') : linesOfType(contest, 'edital');
  const read = contest.layout.readCargo({
    program: contest.programLines,
    exams,
    attributions: linesOfType(contest, 'atribuicoes'),
  }, cargo.localCode);
  if (!read) throw new Error('Cargo não encontrado no conteúdo programático.');

  const warnings = [...(read.warnings ?? [])];
  // Lacunas de leitura: a tela sugere o modelo .txt quando há alguma.
  const gaps = [];
  if (read.subjects.length < 2) gaps.push('Só uma matéria foi encontrada.');
  const empty = read.subjects.filter((s) => !s.topics.length).map((s) => s.name);
  if (empty.length) gaps.push(`Matérias sem assuntos: ${empty.join(', ')}.`);
  if (!exams.length || !read.hasSpec) gaps.push('Número de questões e pesos não encontrados: sem peso e sem simulado.');
  if (!contest.examDate) gaps.push('Data da prova não encontrada: envie o edital principal ou preencha à mão.');

  const word = key(cargo.name);
  for (const doc of contest.docs.filter((d) => d.type === 'retificacao')) {
    const content = doc.lines.join(' ');
    if (key(content).includes(word)) {
      warnings.push(`A retificação nº ${doc.version} menciona este cargo: leia o arquivo "${doc.file}".`);
    } else if (/CRONOGRAMA/i.test(content)) {
      warnings.push(`A retificação nº ${doc.version} altera o cronograma: confira as datas no arquivo "${doc.file}".`);
    }
  }

  // Provas que só aparecem no quadro (redação, por exemplo).
  const extras = read.extras.map((row) => ({
    ...row, topics: ['Estrutura do texto e argumentação', 'Coesão, coerência e norma culta', 'Treino cronometrado'],
  }));
  return {
    cargo: { name: cargo.name, code, title: titleCase(cargo.name) },
    subjects: [...read.subjects, ...extras],
    attributions: read.attributions,
    // Formatos que informam a prova por área trazem as partes e as regras de correção prontas.
    parts: read.parts ?? null,
    penalty: read.penalty ?? false,
    minTotal: read.minTotal ?? null,
    examDate: contest.examDate,
    enrollment: contest.enrollment,
    gaps,
    // Algumas bancas eliminam quem zera qualquer disciplina.
    noZero: NO_ZERO.test(linesOfType(contest, 'edital').join(' ')),
    minShare: Number(linesOfType(contest, 'edital').join(' ').match(MIN_SHARE)?.[1] ?? 0) / 100,
    warnings,
  };
}
