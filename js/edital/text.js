// Utilitários de texto compartilhados pelos leitores de edital.

import { normalize } from '../parser.js';

const MAX_TOPIC = 130;

export const linesOf = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
export const isUpper = (line) => line === line.toUpperCase() && /[A-ZÀ-Ú]/.test(line);
export const key = (name) => normalize(name.replace(/–/g, '-').replace(/\s*\/\s*/g, ' e '));

const SMALL = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'à', 'às', 'ao', 'aos']);
const capitalize = (word) => word.replace(/(^|[-(])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());

export const titleCase = (name) =>
  name.toLowerCase().split(' ').map((word, i) => {
    if (/^\(?(i{1,3}|iv|v|peb|esf|maf|ia|ti)\)?$/.test(word)) return word.toUpperCase();
    return i && SMALL.has(word) ? word : capitalize(word);
  }).join(' ');

/* ---------- Texto corrido → assuntos ---------- */

const truncate = (t) => (t.length > MAX_TOPIC ? `${t.slice(0, MAX_TOPIC - 1).trimEnd()}…` : t);

// Acima disto, um "(" provavelmente ficou aberto e casou com um ")" que não é o dele.
const MAX_GROUP = 400;

/** Trechos [início, fim] entre parênteses ou colchetes que se fecham. */
function groups(text) {
  const open = [];
  const found = [];
  for (const { 0: char, index } of text.matchAll(/[()[\]]/g)) {
    if (char === '(' || char === '[') open.push({ char, index });
    else if (open.at(-1)?.char === (char === ')' ? '(' : '[')) {
      const from = open.pop().index;
      if (index - from <= MAX_GROUP) found.push([from, index]);
    }
  }
  return found;
}

const isInside = (ranges, at) => ranges.some(([from, to]) => at > from && at < to);

/** split() que nunca corta dentro de parênteses ou colchetes. */
function splitOutside(text, separator) {
  const ranges = groups(text);
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(new RegExp(separator, `g${separator.flags}`))) {
    if (isInside(ranges, match.index)) continue;
    parts.push(text.slice(start, match.index));
    start = match.index + match[0].length;
  }
  parts.push(text.slice(start));
  return parts;
}

// Junta pedaços vizinhos enquanto couberem no limite.
function pack(pieces) {
  const chunks = [];
  for (const piece of pieces) {
    const last = chunks[chunks.length - 1];
    if (last !== undefined && last.length + piece.length + 1 <= MAX_TOPIC) chunks[chunks.length - 1] = `${last} ${piece}`;
    else chunks.push(piece);
  }
  return chunks;
}

// Quebra um trecho longo na pontuação (fora de parênteses) e, em último caso, entre palavras.
// Nada é cortado fora: o que não cabe num assunto vira o assunto seguinte.
function chunk(sentence) {
  return pack(splitOutside(sentence, /(?<=[,;:])\s+/))
    // Um trecho entre parênteses ou colchetes fica inteiro, mesmo que passe do limite.
    .flatMap((part) => (part.length > MAX_TOPIC ? pack(splitOutside(part, /\s+/)) : [part]))
    .map((part) => part.replace(/[\s;,:]+$/, ''));
}

// Listas "1. ... 2. ..." : só corta nos números que seguem a sequência.
function numberedItems(text) {
  const marker = /(?:^|\s)(\d{1,2})\s?[.)]?\s*(?=[A-ZÀ-Ú])/g;
  const cuts = [];
  let expected = 1;
  const ranges = groups(text);
  for (const match of text.matchAll(marker)) {
    if (isInside(ranges, match.index + match[0].length - 1)) continue;
    const n = Number(match[1]);
    if (n === expected || (cuts.length && n === expected - 1)) {
      cuts.push({ from: match.index, to: match.index + match[0].length });
      expected = n + 1;
    }
  }
  if (cuts.length < 3) return null;
  return cuts.map((cut, i) => text.slice(cut.to, cuts[i + 1]?.from));
}

export function splitTopics(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  // Só é uma lista de leis quando começa por uma; citar uma lei no meio do texto não conta.
  const laws = /^(LEI|DECRETO|CONSTITUIÇÃO)\b/.test(clean);
  const parts = laws
    ? splitOutside(clean, /[;.]\s+(?=(?:LEI|DECRETO|RESOLUÇÃO|CONSTITUIÇÃO|CÓDIGO|ESTATUTO)\b)/)
    : (numberedItems(clean) ?? splitOutside(clean, /(?<=[.;])\s+(?=[A-ZÀ-Ú])/));

  const topics = parts
    .map((p) => p.replace(/[\s;.,:]+$/, '').trim())
    // Uma lei é um assunto só: o nome basta, sem fatiar a ementa.
    // Trechos longos (listas que reiniciam a numeração) são divididos por frase antes das vírgulas.
    .flatMap((p) => (laws ? [truncate(p)] : (p.length > MAX_TOPIC ? splitOutside(p, /(?<=[.;:])\s+(?=[\p{Lu}\d])/u) : [p])
      .flatMap((s) => chunk(s.replace(/[\s;.,:]+$/, '').trim()))))
    .filter((p) => p.length > 3)
    .map((p) => p[0].toUpperCase() + p.slice(1));
  return [...new Set(topics)];
}

/* ---------- Quadro de provas em texto corrido ---------- */

/**
 * Lê um quadro cujas linhas quebraram: vale todo trio "questões valor total" em que
 * questões × valor = total, pareado pela ordem em que as matérias aparecem.
 */
export function pairExamTable(table, subjectNames) {
  const rows = [...table.matchAll(/(?<!\d)(\d{1,3})\s+(\d{1,3})\s+(\d{1,4})(?!\d)/g)]
    .map((m) => ({ questions: Number(m[1]), points: Number(m[2]), total: Number(m[3]) }))
    .filter((r) => r.questions * r.points === r.total);

  const upper = table.toUpperCase();
  const ordered = subjectNames
    .map((name) => ({ name, at: upper.indexOf(name.split(/[\s-]/)[0].toUpperCase()) }))
    .filter((s) => s.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (ordered.length !== rows.length) return [];
  return ordered.map((s, i) => ({ name: s.name, ...rows[i] }));
}
