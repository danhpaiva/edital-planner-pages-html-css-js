// Leitor do formato com um único cargo por edital e o programa em matérias numeradas
// ("1. LÍNGUA PORTUGUESA"), com o quadro de provas no corpo do edital (ex.: Instituto SELECON).

import { isUpper, splitTopics, titleCase, pairExamTable } from './text.js';

const PAGE_NOISE = /^(pcimarkpci |www\.|ESTADO D[OE] [\p{Lu} ]+$|MUNICÍPIO DE [\p{Lu} ()-]+$|Página \d+|\d{1,3}$)/u;
const HEADING = /^(\d{1,2})\.\s*(\p{Lu}[\p{Lu} -]{3,}):?$/u;
const CARGO = /cargo efetivo de\s+(.+?),\s*integrante/i;

const clean = (lines) => lines.filter((l) => !PAGE_NOISE.test(l));

function readProgram(lines) {
  // Só a parte da prova objetiva: o anexo pode começar com avisos gerais.
  const text = clean(lines);
  const subjects = [];
  for (const line of text) {
    const heading = line.match(HEADING);
    if (heading && Number(heading[1]) === subjects.length + 1) {
      subjects.push({ name: titleCase(heading[2]), lines: [] });
    } else if (subjects.length) {
      // Subtítulos em maiúsculas ("DIREITO PENAL") viram o início do assunto seguinte.
      subjects[subjects.length - 1].lines.push(isUpper(line) && /^[\p{Lu} ]{6,}$/u.test(line) ? `${line}:` : line);
    }
  }
  return subjects;
}

function readTable(examLines, subjectNames) {
  const text = clean(examLines);
  const start = text.findIndex((l) => /DISCIPLINAS/.test(l));
  if (start < 0) return [];
  const end = text.findIndex((l, i) => i > start && /^TOTAL\b/.test(l));
  if (end < 0) return [];
  return pairExamTable(text.slice(start, end).join(' '), subjectNames);
}

/* ---------- API ---------- */

export const matches = (lines) => readProgram(lines).length >= 2;

export function listCargos(programLines, editalLines) {
  const name = editalLines.slice(0, 40).join(' ').match(CARGO)?.[1] ?? 'Cargo do edital';
  return [{ name: name.replace(/\s+/g, ' ').trim(), code: 1, showCode: false }];
}

export function readCargo({ program, exams }) {
  const subjects = readProgram(program);
  if (!subjects.length) return null;
  const spec = readTable(exams, subjects.map((s) => s.name));
  return {
    subjects: subjects.map(({ name, lines }) => {
      const row = spec.find((r) => r.name === name);
      return {
        name,
        topics: splitTopics(lines.join(' ')),
        questions: row?.questions ?? null,
        points: row?.points ?? null,
        essay: false,
      };
    }),
    extras: [],
    hasSpec: spec.length > 0,
    attributions: '',
  };
}
