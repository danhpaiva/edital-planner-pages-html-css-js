// Leitor do formato em que um "QUADRO" lista as disciplinas de cada cargo e o programa traz
// partes comuns e, depois, os conhecimentos específicos de cada um (ex.: Instituto Consulplan).

import { isUpper, key, splitTopics, titleCase } from './text.js';

const PAGE_NOISE = /^(CÂMARA MUNICIPAL DE |EDITAL N|\d{1,3}$)/;
const SPECIFIC_PART = /^CONHECIMENTOS ESPECÍFICOS DOS CARGOS$/;
const LEVEL = /^(NÍVEL [\p{Lu}]+|CONHECIMENTOS GERAIS|CONHECIMENTOS ESPECÍFICOS DOS CARGOS)$/u;
const TABLE_TITLE = /^QUADRO\s+[IVX]+\s*[–—-]\s*(.*)$/;
const TABLE_ROW = /^(.+?)\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,4})$/;
const IGNORED_WORDS = new Set(['conhecimentos', 'de', 'do', 'da', 'e', 'o', 'cargo']);

const clean = (lines) => lines.filter((l) => !PAGE_NOISE.test(l));
const squash = (name) => key(name).replace(/\bde\b/g, '').replace(/[\s,]+/g, '');
const words = (name) => key(name).split(/[\s,]+/).filter((w) => w && !IGNORED_WORDS.has(w));
const isSpecific = (name) => /específic/i.test(name);

/** Quadros de prova: cargos no título (separados por "/") e uma linha por disciplina. */
function readTables(editalLines) {
  const lines = clean(editalLines);
  const tables = [];
  for (let i = 0; i < lines.length; i += 1) {
    const title = lines[i].match(TABLE_TITLE);
    if (!title) continue;
    let names = title[1];
    let j = i + 1;
    // O título pode quebrar em várias linhas, até o cabeçalho da tabela.
    while (lines[j] && !/^(Disciplinas|Total de pontos)/i.test(lines[j])) names += ` ${lines[j++]}`;
    const rows = [];
    for (; lines[j] && !/^Total\s+\d/i.test(lines[j]) && !TABLE_TITLE.test(lines[j]); j += 1) {
      const row = lines[j].match(TABLE_ROW);
      if (row && Number(row[2]) * Number(row[3]) === Number(row[4])) {
        rows.push({ name: row[1], questions: Number(row[2]), points: Number(row[3]) });
      }
    }
    const cargos = names.split(/\s*\/\s*/).map((n) => n.trim()).filter(Boolean);
    if (rows.length) tables.push({ cargos, rows });
  }
  return tables;
}

/** A qual disciplina do quadro um título do programa se refere (ou nenhuma). */
function disciplineOf(heading, rows) {
  const wanted = words(heading);
  if (!wanted.length) return null;
  const same = (a, b) => a.length === b.length && a.every((w) => b.includes(w));
  const exact = rows.find((r) => same(words(r.name), wanted));
  // "Direito Financeiro" e "Direito Tributário" alimentam "Direito Tributário e Financeiro".
  return exact ?? rows.find((r) => !isSpecific(r.name) && wanted.every((w) => words(r.name).includes(w))) ?? null;
}

// "I - LINGUÍSTICA:", "LÍNGUA PORTUGUESA (comum a todos...)" → nome da disciplina.
const headingName = (line) => {
  const name = line.replace(/\s*\(.*\)\s*$/, '').replace(/^[IVX]+\s*[-–.]\s*/, '').replace(/:$/, '').trim();
  return isUpper(name) && name.length < 70 && !/\d/.test(name) ? name : null;
};

/** Separa o programa nas partes comuns e na parte própria de cada cargo. */
function readProgram(lines, cargoNames) {
  const wanted = new Set(cargoNames.map(squash));
  const shared = [];
  const own = new Map();
  let current = shared;
  let specific = false;
  for (const line of clean(lines)) {
    if (LEVEL.test(line)) {
      specific = specific || SPECIFIC_PART.test(line);
      current = shared;
      continue;
    }
    // O título do cargo às vezes vem colado ao início do primeiro item ("... SISTEMA I.").
    const title = line.replace(/\s+I\.$/, '');
    if (isUpper(title) && wanted.has(squash(title))) {
      current = own.get(squash(title)) ?? [];
      own.set(squash(title), current);
    } else {
      current.push(line);
    }
  }
  return { shared, own };
}

/**
 * Texto de cada disciplina dentro de um bloco; o que vem antes de qualquer título é "solto".
 * `otherRows`: disciplinas de outros cargos, cujo conteúdo não pode vazar para a anterior.
 */
function splitByDiscipline(lines, rows, otherRows) {
  const byName = new Map();
  const loose = [];
  let target = loose;
  for (const line of lines) {
    const name = headingName(line);
    const discipline = name && (disciplineOf(name, rows) ?? (disciplineOf(name, otherRows) && { name: null }));
    if (discipline) {
      if (!byName.has(discipline.name)) byName.set(discipline.name, []);
      target = byName.get(discipline.name);
    } else {
      target.push(line);
    }
  }
  return { byName, loose };
}

// "CARGO: X" vale também para as áreas de X.
function attributionsOf(lines, cargoName) {
  const text = clean(lines);
  const wanted = squash(cargoName);
  const start = text.findIndex((l) => l.startsWith('CARGO:') && wanted.startsWith(squash(l.slice(6))));
  if (start < 0) return '';
  const end = text.findIndex((l, i) => i > start && l.startsWith('CARGO:'));
  return text.slice(start + 1, end < 0 ? undefined : end).join(' ').replace(/\s+/g, ' ');
}

/* ---------- API ---------- */

export const matches = (lines) => lines.some((l) => SPECIFIC_PART.test(l));

export function listCargos(programLines, editalLines) {
  return readTables(editalLines)
    .flatMap((t) => t.cargos)
    .map((name, i) => ({ name, code: i + 1, showCode: false }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function readCargo({ program, exams, attributions }, code) {
  const tables = readTables(exams);
  const allCargos = tables.flatMap((t) => t.cargos);
  const cargoName = allCargos[code - 1];
  const table = tables.find((t) => t.cargos.includes(cargoName));
  if (!table) return null;

  const { shared, own } = readProgram(program, allCargos);
  const everyRow = tables.flatMap((t) => t.rows).filter((r) => !isSpecific(r.name));
  const mine = splitByDiscipline(own.get(squash(cargoName)) ?? [], table.rows, everyRow);
  const common = splitByDiscipline(shared, table.rows, everyRow);

  return {
    subjects: table.rows.map((row) => {
      const specific = isSpecific(row.name);
      const lines = specific
        ? [...mine.loose, ...(mine.byName.get(row.name) ?? [])]
        : (mine.byName.get(row.name) ?? common.byName.get(row.name) ?? []);
      return {
        name: specific ? 'Conhecimentos Específicos' : titleCase(row.name),
        topics: splitTopics(lines.join(' ')),
        questions: row.questions,
        points: row.points,
        essay: false,
      };
    }),
    extras: [],
    hasSpec: true,
    attributions: attributionsOf(attributions, cargoName),
  };
}
