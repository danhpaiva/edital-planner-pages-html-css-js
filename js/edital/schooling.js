// Leitor do formato dividido por escolaridade ("ENSINO SUPERIOR: cargos"), com as matérias em
// "1. NOME:" e um bloco numerado por cargo ("4.3 ENFERMEIRO") nos conhecimentos específicos.

import { isUpper, key, splitTopics, titleCase } from './text.js';

const LEVEL = /^(SABER LER E ESCREVER|ENSINO [\p{Lu}/ ]+):/u;
const BLOCK = /^\d\.\d{1,2} (\p{Lu}.+)$/u;
const FIRST_SUBJECT = /^1\. L[ÍI]NGUA PORTUGUESA:/;
const SPECIFIC = /(?:^|\s)\d\.\s+CONHECIMENTOS ESPECÍFICOS(?:\s*\/\s*LEGISLAÇÃO)?:/;
const SUBJECT = /(?:^|\s)(?:\d\.\s+)?(\p{Lu}{4,}(?: \p{Lu}{2,})*):\s/gu;
const TEACHERS = /^CONTEÚDO COMUM PARA OS CARGOS DE PROFESSOR/;
const ITEM = /(?:^|\s)\d{1,2}(?:\.\d{1,2})?\.\s+(?=\p{Lu})/u;
const BOILERPLATE = /(?:Obs(?:ervação)?\.?:\s*)?Deverão ser observadas.*?Regulamento\.|Legislação municipal disponível em:\s*\S+/g;
// Palavras compostas que costumam quebrar no hífen; o resto é divisão silábica.
const COMPOUND = /(?:técnico|teórico|ético|sócio|econômico|político|pré|pós)-$/i;

const clean = (lines) => lines.filter((l) => !/^(Página \d+ de \d+|\d{1,3})$/.test(l));

/** Une as linhas de um texto justificado, desfazendo a divisão de sílabas. */
export function joinLines(lines) {
  return lines.reduce((text, line) => {
    if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line)) return (COMPOUND.test(text) ? text : text.slice(0, -1)) + line;
    return text ? `${text} ${line}` : line;
  }, '');
}

const levelKey = (text) => text.match(/SABER LER|ENSINO \p{Lu}+/u)?.[0] ?? '';

/** Cada nível de ensino: a lista de cargos do título e o corpo até o nível seguinte. */
function levels(lines) {
  const text = clean(lines);
  const starts = text.map((l, i) => (LEVEL.test(l) ? i : -1)).filter((i) => i >= 0);
  return starts.map((start, n) => {
    let end = start;
    while (!text[end].endsWith('.') && end - start < 8) end += 1;
    const header = joinLines(text.slice(start, end + 1));
    return {
      level: levelKey(header),
      listed: header.slice(header.indexOf(':') + 1).replace(/\.$/, ''),
      body: text.slice(end + 1, starts[n + 1]),
    };
  });
}

/** Separa o corpo do nível em parte comum, legislação comum e um bloco por cargo. */
function split({ body }) {
  const blocks = [];
  const head = [];
  const teachers = [];
  let current = null;
  for (let i = 0; i < body.length; i += 1) {
    const block = body[i].match(BLOCK);
    if (block && isUpper(body[i])) {
      let name = block[1];
      // Nome de cargo longo continua na linha de baixo, também em maiúsculas.
      while (body[i + 1] && isUpper(body[i + 1]) && body[i + 1].length < 30 && !/[.:;]/.test(body[i + 1])) name += ` ${body[(i += 1)]}`;
      current = { name, lines: [] };
      blocks.push(current);
    } else if (TEACHERS.test(body[i])) {
      current = { lines: teachers };
      teachers.push(body[i].slice(body[i].indexOf(':') + 1).trim());
    } else (current?.lines ?? head).push(body[i]);
  }
  const text = joinLines(head).replace(BOILERPLATE, ' ');
  const at = text.match(SPECIFIC);
  return {
    common: at ? text.slice(0, at.index) : text,
    specific: at ? text.slice(at.index + at[0].length) : '',
    blocks,
    teachers: joinLines(teachers),
  };
}

// Só o último " E " separa cargos: "OFICIAL DE OBRAS E SERVIÇOS" é um nome só.
function listedNames(list) {
  const names = list.split(/,\s*/);
  const last = names.pop();
  const at = last.lastIndexOf(' E ');
  return [...names, ...(at < 0 ? [last] : [last.slice(0, at), last.slice(at + 3)])].filter(Boolean);
}

function cargosOf(lines) {
  return levels(lines).flatMap((level) => {
    const { blocks } = split(level);
    const names = blocks.length ? blocks.map((b) => b.name) : listedNames(level.listed);
    return names.map((name) => ({ name: name.trim(), level }));
  });
}

const topicsOf = (text) => [...new Set(text.split(ITEM).flatMap((item) => splitTopics(item)))];

function commonSubjects(text) {
  const found = [...text.matchAll(SUBJECT)];
  return found.map((match, i) => ({
    name: titleCase(match[1]).replace(/^Lingua/, 'Língua'),
    text: text.slice(match.index + match[0].length, found[i + 1]?.index),
  }));
}

/* ---------- Quadro de provas ---------- */

const LABELS = [
  /Língua Portuguesa/, /Matemática/, /Conhecimentos [Ee]specíficos/, /Noções (?:Básicas )?de Informática|Conhecimentos Gerais/,
];

/** Linhas do quadro do nível: disciplina, questões e valor, na ordem em que aparecem. */
function readTable(examLines, level) {
  const text = clean(examLines);
  const start = text.findIndex((l) => l.startsWith(`PROVAS OBJETIVAS - ${level}`));
  // O "TOTAL" às vezes divide a linha com o fim da lista de cargos.
  const end = text.findIndex((l, i) => i > start && /(^|\s)TOTAL \d+ \d+$/.test(l));
  if (start < 0 || end < 0) return [];
  const table = joinLines(text.slice(start + 1, end));
  const labels = LABELS.map((pattern) => ({ pattern, at: table.search(pattern) }))
    .filter((l) => l.at >= 0)
    .sort((a, b) => a.at - b.at);
  const rows = [...table.matchAll(/(?<![\d,])(\d{1,3}) (\d,\d) (\d{1,3})(?![\d,])/g)]
    .map((m) => ({ questions: Number(m[1]), points: Number(m[2].replace(',', '.')) }));
  const total = Number(text[end].match(/TOTAL (\d+)/)[1]);
  // Só vale o quadro cuja soma bate com o total declarado nele.
  if (rows.length !== labels.length || rows.reduce((sum, r) => sum + r.questions, 0) !== total) return [];
  return rows.map((row, i) => ({ ...row, label: labels[i].pattern }));
}

function minimumOf(exams, level) {
  const word = { 'SABER LER': 'saber ler', 'ENSINO FUNDAMENTAL': 'fundamental', 'ENSINO MÉDIO': 'médio', 'ENSINO SUPERIOR': 'superior' }[level];
  const match = joinLines(clean(exams)).match(new RegExp(`cargos de [^.]{0,80}?${word}[^.]{0,80}?nota mínima de (\\d+)`, 'i'));
  return match ? Number(match[1]) : null;
}

function attributionsOf(lines, cargoName) {
  const text = clean(lines);
  const start = text.findIndex((l) => /^\d{1,2}\. /.test(l) && key(l.replace(/^\d{1,2}\. /, '')) === key(cargoName));
  if (start < 0) return '';
  const end = text.findIndex((l, i) => i > start && /REQUISITOS PARA PROVIMENTO/.test(l));
  return joinLines(text.slice(start + 1, end < 0 ? start + 40 : end)).replace(/^\d\.\d ATRIBUIÇÕES:\s*/, '');
}

/* ---------- API ---------- */

export const matches = (lines) => lines.some((l) => LEVEL.test(l)) && lines.some((l) => FIRST_SUBJECT.test(l));

export const listCargos = (lines) => cargosOf(lines).map((c, i) => ({ name: c.name, code: i + 1, showCode: false }));

export function readCargo({ program, exams, attributions }, code) {
  const cargo = cargosOf(program)[code - 1];
  if (!cargo) return null;
  const { common, specific, blocks, teachers } = split(cargo.level);
  const own = blocks.find((b) => b.name.trim() === cargo.name);
  const isTeacher = /^PROFESSOR/.test(cargo.name);
  const specificText = [
    specific.replace(/LEGISLAÇÃO(?: COMUM[^:]*)?:/g, ' '),
    isTeacher ? teachers : '',
    own ? joinLines(own.lines).replace(BOILERPLATE, ' ') : '',
  ].join(' ');

  const list = [
    ...commonSubjects(common).map((s) => ({ name: s.name, topics: topicsOf(s.text) })),
    { name: 'Conhecimentos Específicos e Legislação', topics: topicsOf(specificText) },
  ];

  // Uma linha do quadro pode juntar duas matérias (informática e conhecimentos gerais).
  const rows = readTable(exams, cargo.level.level);
  const groups = rows.map((row) => list.filter((s) => row.label.test(s.name)));
  const complete = rows.length > 0 && groups.every((g) => g.length) && list.every((s) => groups.some((g) => g.includes(s)));
  const weightOf = (subject) => {
    const i = groups.findIndex((g) => g.includes(subject));
    return complete ? Math.round(((rows[i].questions * rows[i].points) / groups[i].length) * 10) / 10 : null;
  };

  return {
    subjects: list.map((s) => ({ ...s, questions: null, points: null, weight: weightOf(s), essay: false })),
    extras: [],
    hasSpec: complete,
    parts: complete
      ? groups.map((group, i) => ({
        name: group.map((s) => s.name).join(' e '), questions: rows[i].questions, points: rows[i].points, essay: false,
      }))
      : null,
    minTotal: minimumOf(exams, cargo.level.level),
    warnings: isTeacher ? ['Há prova de redação para professor, que não entra no plano: reserve um tempo para treinar.'] : [],
    attributions: attributionsOf(attributions, cargo.name),
  };
}
