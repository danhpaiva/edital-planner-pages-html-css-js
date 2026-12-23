// Leitor do formato em que o programa é numerado dentro do próprio edital
// ("18.2.4.1 ASSISTENTE (CÓDIGO 200): 1 ... 1.1 ...") e a prova se divide em áreas
// de conhecimento, podendo ser de certo ou errado (ex.: Instituto Quadrix).

import { key, splitTopics, titleCase } from './text.js';

const PAGE_NOISE = /^(pcimarkpci |www\.|\d{1,3}$)/;
// Só títulos de três níveis ou mais; "1.1 Análise" é item do conteúdo.
const HEADING = /(?<=^|\s)\d+\.\d+\.\d+(?:\.\d+)?\s+(?=\p{Lu}{4,})/u;
const CARGO_TITLE = /^(.+?)\s*\(CÓDIGO\s+(\d+)\)/;
const AREA = /^CONHECIMENTOS (BÁSICOS|COMPLEMENTARES|ESPECÍFICOS)$/;
const SIGNATURE = /\s+\p{Lu}[\p{Lu} ]{8,} Presidente\b.*$/u;
const BOILERPLATE = /\s*As referências normativas compreendem.*?programa\./g;

const squash = (name) => key(name).replace(/[\s,]+/g, '');
const number = (value) => Number(value.replace('.', '').replace(',', '.'));

/** Blocos do programa: { area, title, body }. */
function readProgram(lines) {
  const text = lines.filter((l) => !PAGE_NOISE.test(l)).join(' ');
  const blocks = [];
  let area = null;
  for (const chunk of text.split(HEADING)) {
    const colon = chunk.indexOf(':');
    const prefix = colon < 0 ? '' : chunk.slice(0, colon).trim();
    const title = prefix && prefix === prefix.toUpperCase() ? prefix : chunk.trim();
    const areaName = title.split(/\s{2,}|\.(?=\s)/)[0].match(AREA)?.[1];
    if (areaName) {
      area = areaName;
    } else if (area && title === prefix) {
      blocks.push({ area, title, body: chunk.slice(colon + 1).replace(SIGNATURE, '').replace(BOILERPLATE, '').trim() });
    }
  }
  return blocks;
}

/** "(EXCETO PARA OS CARGOS A E B)" / "(EXCLUSIVO PARA ...)" → a matéria vale para o cargo? */
function appliesTo(title, cargoName) {
  const qualifier = title.match(/\((EXCETO|EXCLUSIVO)\b(.*)\)/);
  if (!qualifier) return true;
  const listed = squash(qualifier[2]).includes(squash(cargoName));
  return qualifier[1] === 'EXCETO' ? !listed : listed;
}

/** Cada item ("1", "1.1") vira um assunto; um título que só introduz subitens é descartado. */
function topicsOf(body) {
  const pieces = body.split(/(?<=^|\s)(?=\d{1,2}(?:\.\d{1,2})?\s+\p{Lu})/u).map((p) => p.trim()).filter(Boolean);
  return [...new Set(pieces.flatMap((piece, i) => {
    const marker = piece.match(/^\d+(?:\.\d+)?/)?.[0];
    const next = pieces[i + 1]?.match(/^\d+(?:\.\d+)?/)?.[0];
    if (marker && next?.startsWith(`${marker}.`)) return [];
    return splitTopics(piece.replace(/^\d+(?:\.\d+)?\s+/, ''));
  }))];
}

/** Itens por área, notas mínimas e se o erro desconta ponto. */
function examRules(lines) {
  const text = lines.join(' ');
  const areas = new Map();
  for (const [, name, items] of text.matchAll(/Conhecimentos (básicos|complementares|específicos)\s+(\d{1,3})(?![.,\d])/gi)) {
    if (!areas.has(name.toUpperCase())) areas.set(name.toUpperCase(), Number(items));
  }
  const minimums = new Map();
  for (const [, value, name] of text.matchAll(/inferior a ([\d.]+,\d+|\d+) pontos na área de conhecimentos (\p{L}+)/giu)) {
    minimums.set(name.toUpperCase(), number(value));
  }
  const total = text.match(/inferior a ([\d.]+,\d+|\d+) pontos na nota final/i);
  return { areas, minimums, minTotal: total ? number(total[1]) : null, penalty: /-1,00 ponto/.test(text) };
}

// "1.1 NOME (CÓDIGO 200)" abre as atribuições do cargo.
function attributionsOf(lines, code) {
  const text = lines.filter((l) => !PAGE_NOISE.test(l));
  const heading = (l) => /^\d+\.\d+\s+.+\(CÓDIGO\s+\d+\)$/.test(l);
  const start = text.findIndex((l) => heading(l) && l.includes(`(CÓDIGO ${code})`));
  if (start < 0) return '';
  const end = text.findIndex((l, i) => i > start && (heading(l) || /^\d+\s+CARGOS\b/.test(l)));
  return text.slice(start + 1, end < 0 ? undefined : end).join(' ').replace(/\s+/g, ' ');
}

/* ---------- API ---------- */

// O programa costuma estar no corpo do edital, e não num anexo.
export const inEdital = true;
export const matches = (lines) => readProgram(lines).some((b) => b.area === 'ESPECÍFICOS' && CARGO_TITLE.test(b.title));

export function listCargos(programLines) {
  return readProgram(programLines)
    .filter((b) => b.area === 'ESPECÍFICOS')
    .map((b) => b.title.match(CARGO_TITLE))
    .filter(Boolean)
    .map(([, name, code]) => ({ name, code: Number(code), showCode: true }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function readCargo({ program, exams, attributions }, code) {
  const blocks = readProgram(program);
  const own = blocks.find((b) => b.area === 'ESPECÍFICOS' && Number(b.title.match(CARGO_TITLE)?.[2]) === code);
  if (!own) return null;
  const cargoName = own.title.match(CARGO_TITLE)[1];

  const shared = blocks.filter((b) => b.area !== 'ESPECÍFICOS' && appliesTo(b.title, cargoName));
  const list = [
    ...shared.map((b) => ({ area: b.area, name: titleCase(b.title.replace(/\s*\(.*\)/, '')), topics: topicsOf(b.body) })),
    { area: 'ESPECÍFICOS', name: 'Conhecimentos Específicos', topics: topicsOf(own.body) },
  ];

  const rules = examRules(exams);
  // O edital informa itens por área; o peso é dividido entre as matérias dela.
  const perArea = (area) => list.filter((s) => s.area === area).length;
  const subjects = list.map(({ area, name, topics }) => ({
    name,
    topics,
    questions: null,
    points: null,
    weight: rules.areas.has(area) ? Math.round((rules.areas.get(area) / perArea(area)) * 10) / 10 : null,
    essay: false,
  }));

  const parts = [...rules.areas].map(([area, items]) => ({
    name: titleCase(`CONHECIMENTOS ${area}`),
    questions: items,
    points: 1,
    essay: false,
    min: rules.minimums.get(area) ?? null,
  }));
  const warnings = [];
  if (subjects.some((s) => perArea('BÁSICOS') > 1 && s.weight)) {
    warnings.push('O edital informa a quantidade de itens por área, não por matéria: o peso foi dividido igualmente dentro de cada área.');
  }

  return {
    subjects,
    extras: [],
    hasSpec: parts.length > 0,
    parts,
    penalty: rules.penalty,
    minTotal: rules.minTotal,
    warnings,
    attributions: attributionsOf(attributions, code),
  };
}
