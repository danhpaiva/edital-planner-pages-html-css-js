// Leitor do formato com cargos marcados por "●" e linhas "PROVAS:" (ex.: COTEC/FADENOR).

import { isUpper, key, splitTopics } from './text.js';

const PAGE_NOISE = /^(PREFEITURA |CONCURSO PÚBLICO PARA |EDITAL (N.? ?)?\d|ANEXO [IVX]+\b|\d{1,3}$)/;
const BULLET = /^●\s*(.+?)\s*[-–]\s*(\d{1,3})$/;
const CODE_TITLE = /^(.+?)\s*[-–]\s*(\d{1,3})$/;

/** Cada grupo: cargos (●) que compartilham a mesma linha "PROVAS:" e o texto que vem depois. */
function programGroups(lines) {
  const groups = [];
  let group = null;
  for (const line of lines.filter((l) => !PAGE_NOISE.test(l) && l !== 'CARGOS')) {
    const bullet = line.match(BULLET);
    if (bullet) {
      if (!group || group.body.length) groups.push((group = { cargos: [], body: [] }));
      group.cargos.push({ name: bullet[1], code: Number(bullet[2]) });
    } else if (group) {
      group.body.push(line);
    }
  }
  return groups;
}

function examNames(body) {
  const start = body.findIndex((l) => l.startsWith('PROVAS:'));
  if (start < 0) return [];
  let sentence = body[start];
  for (let i = start + 1; !sentence.endsWith('.') && i < start + 4 && body[i]; i += 1) sentence += ` ${body[i]}`;
  return sentence.replace('PROVAS:', '').replace(/\.$/, '').split(/,\s*|\s+e\s+/).map((s) => s.trim()).filter(Boolean);
}

function sectionText(group, examName, cargo) {
  const wanted = key(examName);
  const headerOf = (line) => (isUpper(line) && line.length <= 110 ? key(line.split(/\s+[-–]\s+/)[0]) : null);
  const names = examNames(group.body).map(key);
  const isHeader = (line) => names.includes(headerOf(line));

  // Há blocos com "CONHECIMENTOS ESPECÍFICOS" geral seguido de um título por cargo.
  let start = group.body.findIndex((l) => headerOf(l) === wanted && isUpper(l));
  if (start < 0) return '';
  let end = group.body.findIndex((l, i) => i > start && isHeader(l));
  if (end < 0) end = group.body.length;

  const section = group.body.slice(start + 1, end);
  const own = section.findIndex((l) => isUpper(l) && Number(l.match(CODE_TITLE)?.[2]) === cargo.code);
  if (own >= 0) {
    start = own + 1;
    const next = section.findIndex((l, i) => i >= start && isUpper(l) && l.length <= 110 && CODE_TITLE.test(l));
    return section.slice(start, next < 0 ? undefined : next).join(' ');
  }
  return section.join(' ');
}

/* ---------- Tabela de provas ---------- */

function examTables(lines) {
  const tables = [];
  let table = null;
  for (const line of lines) {
    if (/CARGO\s+ESCOLARIDADE\s+PROVA/.test(line)) tables.push((table = []));
    else if (table && !PAGE_NOISE.test(line)) table.push(line);
  }
  return tables;
}

// Texto das outras colunas da tabela que acaba na mesma linha do nome do cargo.
const TABLE_TAIL = /\s+(?:P\d\b|Ensino|Superior|Nível|Médio|Fechamento|Portões|Aplicação|Provas:|\d).*$/;

function cargoNames(table) {
  return table.flatMap((line, i) => {
    if (!line.includes('●')) return [];
    let name = line.slice(line.indexOf('●') + 1).trim().replace(TABLE_TAIL, '');
    // Nome quebrado em duas linhas: a continuação é a próxima linha em maiúsculas.
    if (/[-–]$/.test(name)) {
      const rest = table.slice(i + 1, i + 5).map((l) => l.replace(TABLE_TAIL, '')).find(isUpper);
      name += ` ${rest ?? ''}`;
    }
    return [key(name)];
  });
}

function examSpec(lines, cargo, names) {
  const wanted = key(cargo.name);
  const table = examTables(lines).find((t) => cargoNames(t).includes(wanted));
  if (!table) return [];

  const rows = [];
  for (const line of table) {
    const row = line.match(/(?:\bP(\d)\b|^-)\s+(?:([A-Za-zÀ-ú][A-Za-zÀ-ú /]*?)\s+)?(\d{1,3})\s+(\d{1,3})\b/);
    if (!row) continue;
    const name = row[2] ?? names[Number(row[1]) - 1];
    if (name) rows.push({ name, questions: Number(row[3]), points: Number(row[4]), essay: !row[1] });
  }
  return rows;
}

/* ---------- Atribuições ---------- */

// Um título pode ocupar várias linhas e terminar com vários códigos ("... - 49; 50 e 51").
const TITLE_CODES = /[-–]\s*(\d{1,3}(?:\s*(?:;|,|e)\s*\d{1,3})*)$/;

function attributionsOf(lines, cargo) {
  const blocks = [];
  for (const line of lines.filter((l) => !PAGE_NOISE.test(l))) {
    const upper = isUpper(line.replace(/\se\s(?=\d)/g, ' ')); // "56 e 57" ainda é título
    const last = blocks[blocks.length - 1];
    if (last && last.upper === upper && !(upper && TITLE_CODES.test(last.text))) last.text += ` ${line}`;
    else blocks.push({ upper, text: line });
  }
  const codesOf = (b) => (b.upper ? b.text.match(TITLE_CODES)?.[1].match(/\d+/g).map(Number) : undefined);
  const start = blocks.findIndex((b) => codesOf(b)?.includes(cargo.code));
  if (start < 0) return '';
  const end = blocks.findIndex((b, i) => i > start && codesOf(b));
  return blocks.slice(start + 1, end < 0 ? undefined : end).map((b) => b.text).join(' ').replace(/\s+/g, ' ');
}

/* ---------- API ---------- */

export const matches = (lines) => lines.some((l) => BULLET.test(l));

export function listCargos(lines) {
  const cargos = programGroups(lines).flatMap((g) => g.cargos);
  return [...new Map(cargos.map((c) => [c.code, c])).values()]
    .map((c) => ({ ...c, showCode: true }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function readCargo({ program, exams, attributions }, code) {
  const group = programGroups(program).find((g) => g.cargos.some((c) => c.code === code));
  const cargo = group?.cargos.find((c) => c.code === code);
  if (!cargo) return null;

  const names = examNames(group.body);
  const spec = exams.length ? examSpec(exams, cargo, names) : [];
  const subjects = names.map((name) => {
    const row = spec.find((r) => key(r.name) === key(name));
    return {
      name,
      topics: splitTopics(sectionText(group, name, cargo)),
      questions: row?.questions ?? null,
      points: row?.points ?? null,
      essay: false,
    };
  });
  return {
    subjects,
    extras: spec.filter((r) => r.essay),
    hasSpec: spec.length > 0,
    attributions: attributionsOf(attributions, cargo),
  };
}
