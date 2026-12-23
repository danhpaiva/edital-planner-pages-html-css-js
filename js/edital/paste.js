// Texto copiado do PDF, uma matéria por vez, transformado em assuntos.

import { isUpper, splitTopics } from './text.js';
import { joinLines } from './schooling.js';

// Cabeçalhos e rodapés que vêm junto na cópia.
const NOISE = /^(pcimarkpci |www\.|\d{1,3}$)|p[áa]gina \d+( de \d+)?/i;
// Timbre do órgão repetido no alto de cada página (só quando todo em maiúsculas).
const LETTERHEAD = /^(ESTADO D|SECRETARIA |PREFEITURA |GOVERNO D|MUNICÍPIO DE |POL[IÍ]CIA (CIVIL|MILITAR) DO)/;
const BULLET = /^[-–*•●]\s+/;
// Número de item depois de um ponto: "1. X", "1 X", "1.1 X". No meio da frase não conta.
const ITEM = /(?<=^|[.;:])\s*\d{1,2}(?:\.\d{1,2})*[.)]?\s+(?=\p{Lu})/u;

/** @returns {string[]} um assunto por linha marcada, ou o parágrafo cortado em assuntos. */
export function topicsFromPaste(text) {
  const lines = text.split('\n').map((l) => l.trim())
    .filter((l) => l && !NOISE.test(l) && !(LETTERHEAD.test(l) && isUpper(l)));
  // Quem já separou com marcadores sabe onde cada assunto começa.
  if (lines.length && lines.every((l) => BULLET.test(l))) return lines.map((l) => l.replace(BULLET, ''));
  const joined = joinLines(lines).replace(/\s+/g, ' ');
  const items = joined.split(ITEM).filter(Boolean);
  return [...new Set((items.length >= 3 ? items : [joined]).flatMap((item) => splitTopics(item)))];
}

/** Monta o plano no mesmo formato dos editais reconhecidos. */
export function planFromPaste({ examDate = '', noZero = false, subjects }) {
  return {
    examDate,
    noZero,
    subjects: subjects.map((s) => ({
      name: s.name,
      topics: topicsFromPaste(s.text),
      questions: s.questions || null,
      points: s.points || null,
      essay: s.essay === true,
    })),
  };
}
