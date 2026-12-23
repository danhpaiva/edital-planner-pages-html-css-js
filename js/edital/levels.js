// Leitor do formato que agrupa os cargos por nível de ensino ("Cargos de Ensino Médio: A, B e C."),
// com o programa em "MATÉRIA: texto" e um quadro de provas por grupo (ex.: Instituto IBDO).

import { isUpper, key, splitTopics, titleCase, pairExamTable } from './text.js';

const PAGE_NOISE = /^(pcimarkpci |www\.|MUNICÍPIO DE [\p{Lu} ]+$|ESTADO DE [\p{Lu} ]+$|PREFEITURA |\d{1,3}$)/u;
const GROUP = /^Cargos? de (Ensino|Nível)\b[^:]*:/i;
const SUBJECT = /^(\p{Lu}[\p{Lu} /-]{3,}):\s*(.*)$/u;
const TABLE_HEADER = /QUANTIDADE|DISCIPLINA/;
const SPECIFIC = 'CONHECIMENTOS ESPECÍFICOS';

const clean = (lines) => lines.filter((l) => !PAGE_NOISE.test(l));
// "Auxiliar de Cozinheira" e "AUXILIAR COZINHEIRA" são o mesmo cargo.
const squash = (name) => key(name).replace(/\bde\b/g, '').replace(/\s+/g, '');

/** Localiza cada "Cargos de ...:" e devolve os nomes e as linhas até o grupo seguinte. */
function groups(lines) {
  const text = clean(lines);
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    if (!GROUP.test(text[i])) continue;
    let list = text[i];
    let end = i + 1;
    while (!list.endsWith('.') && text[end] && !SUBJECT.test(text[end]) && !TABLE_HEADER.test(text[end]) && !isUpper(text[end])) {
      list += ` ${text[end]}`;
      end += 1;
    }
    const names = list.slice(list.indexOf(':') + 1).replace(/\.$/, '')
      .split(/,\s*|\s+e\s+(?=\p{Lu})/u).map((n) => n.trim()).filter(Boolean);
    found.push({ names, from: end });
  }
  return found.map((group, i) => {
    const next = found[i + 1];
    let body = text.slice(group.from, next ? next.from : undefined);
    const stop = body.findIndex((l) => GROUP.test(l) || /^ANEXO [IVX]+/.test(l));
    if (stop >= 0) body = body.slice(0, stop);
    return { names: group.names, body };
  });
}

/** Separa o corpo do grupo em matérias comuns e no conteúdo específico de cada cargo. */
function readProgram(group) {
  const common = [];
  const specific = new Map(); // cargo (normalizado) → linhas
  const wanted = new Set(group.names.map(squash));
  let inSpecific = false;
  let headings = [];
  let openHeading = false;

  for (const line of group.body) {
    if (!inSpecific) {
      const subject = line.match(SUBJECT);
      if (subject?.[1] === SPECIFIC) inSpecific = true;
      else if (subject) common.push({ name: titleCase(subject[1]), text: subject[2] });
      else if (common.length) common[common.length - 1].text += ` ${line}`;
    } else if (isUpper(line) && wanted.has(squash(line))) {
      // Títulos seguidos ("MÉDICO PSIQUIATRA" / "MÉDICO REGULADOR") dividem o mesmo conteúdo.
      if (!openHeading) headings = [];
      headings.push(squash(line));
      if (!specific.has(squash(line))) specific.set(squash(line), []);
      openHeading = true;
    } else {
      openHeading = false;
      headings.forEach((h) => specific.get(h).push(line));
    }
  }
  return { common, specific };
}

function readTable(examLines, cargoName, subjectNames) {
  const group = groups(examLines).find(
    (g) => g.names.map(squash).includes(squash(cargoName)) && g.body.some((l) => /TOTAIS/.test(l))
  );
  if (!group) return [];
  const table = group.body.slice(0, group.body.findIndex((l) => /TOTAIS/.test(l))).join(' ');

  return pairExamTable(table, subjectNames);
}

function attributionsOf(lines, cargoName) {
  const text = clean(lines);
  const start = text.findIndex((l) => isUpper(l) && squash(l) === squash(cargoName));
  if (start < 0) return '';
  const end = text.findIndex((l, i) => i > start && isUpper(l) && !l.startsWith('-'));
  return text.slice(start + 1, end < 0 ? undefined : end).join(' ').replace(/\s+/g, ' ');
}

/* ---------- API ---------- */

export const matches = (lines) => lines.some((l) => GROUP.test(l));

export function listCargos(lines) {
  const names = [...new Map(groups(lines).flatMap((g) => g.names).map((n) => [squash(n), n])).values()];
  return names
    .map((name, i) => ({ name, code: i + 1, showCode: false }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function readCargo({ program, exams, attributions }, code) {
  const cargo = listCargos(program).find((c) => c.code === code);
  const group = cargo && groups(program).find((g) => g.names.map(squash).includes(squash(cargo.name)));
  if (!group) return null;

  const { common, specific } = readProgram(group);
  const subjects = common.map((s) => ({ name: s.name, text: s.text }));
  if (specific.size) subjects.push({ name: titleCase(SPECIFIC), text: (specific.get(squash(cargo.name)) ?? []).join(' ') });

  const spec = readTable(exams, cargo.name, subjects.map((s) => s.name));
  return {
    subjects: subjects.map(({ name, text }) => {
      const row = spec.find((r) => r.name === name);
      return { name, topics: splitTopics(text), questions: row?.questions ?? null, points: row?.points ?? null, essay: false };
    }),
    extras: [],
    hasSpec: spec.length > 0,
    attributions: attributionsOf(attributions, cargo.name),
  };
}
