// Conferência da leitura: compara com o total declarado, aponta matérias suspeitas
// e localiza o trecho do edital de onde os assuntos vieram.

import { key } from './text.js';

const MIN_TOPICS = 3;
const MAX_NAME = 90;
const MAX_EXCERPT_LINES = 120;

/* ---------- Total de questões ---------- */

const TOTAL_ROW = /^TOTA(?:L|IS)\b\D{0,20}?(\d{2,3})\b/i;
const TOTAL_SENTENCE = /\b(\d{2,3}) \([^)]{3,40}\) quest(?:ões|ão)/i;

/** Totais que o edital declara. Há um por nível ou cargo, por isso é uma lista. */
export function declaredTotals(lines) {
  const found = new Map(); // valor → primeira linha em que aparece
  lines.forEach((line, i) => {
    // Em alguns quadros o número cai na linha de baixo de "TOTAL".
    const row = /^TOTA(?:L|IS):?$/i.test(line) ? `${line} ${lines[i + 1] ?? ''}` : line;
    const value = Number((row.match(TOTAL_ROW) ?? row.match(TOTAL_SENTENCE))?.[1]);
    if (value >= 10 && value <= 200 && !found.has(value)) found.set(value, row);
  });
  return [...found].map(([value, line]) => ({ value, line }));
}

function checkTotal(plan, lines) {
  const parts = plan.parts ?? plan.subjects;
  const read = parts.filter((p) => p.questions && !p.essay).reduce((sum, p) => sum + p.questions, 0);
  if (!read) return { status: 'none', read, declared: [] };
  const declared = declaredTotals(lines);
  if (!declared.length) return { status: 'unknown', read, declared };
  const match = declared.find((d) => d.value === read);
  if (!match) return { status: 'mismatch', read, declared };
  return declared.length > 1 ? { status: 'ambiguous', read, declared } : { status: 'ok', read, declared };
}

/* ---------- Trecho de origem ---------- */

const squash = (text) => text.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Junta as linhas sem espaços nem acentos, lembrando onde cada uma começa. */
function indexLines(lines) {
  const starts = [];
  let text = '';
  for (const line of lines) {
    starts.push(text.length);
    text += squash(line);
  }
  return { lines, starts, text };
}

function lineAt({ starts }, position) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= position) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * Procura onde os assuntos aparecem juntos. O mesmo assunto pode se repetir em vários
 * cargos, então vale o ponto de partida com mais assuntos logo em seguida.
 */
export function locate(index, topics) {
  const needles = topics.map((t) => squash(t).slice(0, 30)).filter((n) => n.length >= 8);
  if (!needles.length) return null;
  const span = topics.reduce((sum, t) => sum + squash(t).length, 0) * 1.3 + 600;

  let best = null;
  for (const anchor of needles.slice(0, 3)) {
    for (let at = index.text.indexOf(anchor); at >= 0; at = index.text.indexOf(anchor, at + 1)) {
      const window = index.text.slice(at, at + span);
      let found = 0;
      let end = anchor.length;
      for (const needle of needles) {
        const position = window.indexOf(needle);
        if (position < 0) continue;
        found += 1;
        end = Math.max(end, position + needle.length);
      }
      if (!best || found > best.found) best = { at, found, end: at + end };
    }
  }
  if (!best) return null;

  const first = Math.max(0, lineAt(index, best.at) - 2);
  const last = lineAt(index, best.end) + 2;
  const excerpt = index.lines.slice(first, Math.min(last, first + MAX_EXCERPT_LINES));
  if (last - first > MAX_EXCERPT_LINES) excerpt.push('(o trecho continua)');
  return { excerpt: excerpt.join('\n'), share: best.found / needles.length };
}

/* ---------- Matérias suspeitas ---------- */

/** Parêntese ou colchete sem par; o ")" de uma enumeração ("a)", "2)") não conta. */
function unbalanced(topic) {
  const open = [];
  for (let i = 0; i < topic.length; i += 1) {
    const char = topic[i];
    if (char === '(' || char === '[') open.push(char);
    else if (char === ')' || char === ']') {
      if (open.at(-1) === (char === ')' ? '(' : '[')) open.pop();
      else if (!(char === ')' && /(^|[\s;:])([a-z]|[ivx]{1,4}|\d{1,2}(\.\d{1,2})*)$/i.test(topic.slice(0, i)))) return true;
    }
  }
  return open.length > 0;
}

// Cabeçalhos de outra parte do edital dentro de um assunto indicam que a leitura passou do ponto.
const LEAK = /\bANEXO [IVX]+\b|\bCONHECIMENTOS (ESPECÍFICOS|GERAIS|BÁSICOS)\b|\bCARGO:|\bPREFEITURA MUNICIPAL\b/;

function flagsOf(subject, plan) {
  const flags = [];
  const { topics, name } = subject;
  if (!topics.length) flags.push('Nenhum assunto foi lido.');
  else if (topics.length < MIN_TOPICS) flags.push(`Só ${topics.length} assunto(s): pode faltar conteúdo.`);
  if (name.length > MAX_NAME) flags.push('Nome muito longo: pode ser um parágrafo lido como título.');
  const leak = topics.find((t) => LEAK.test(t));
  if (leak) flags.push(`Parece conter um título de outra parte do edital: "${leak.slice(0, 80)}".`);
  const broken = topics.find(unbalanced);
  if (broken) flags.push(`Parêntese ou colchete sem par: "${broken.slice(0, 80)}".`);
  const twin = plan.subjects.find((other) => other !== subject && topics.length
    && key(other.name) !== key(name) && other.topics.join('|') === topics.join('|'));
  if (twin && !subject.essay) flags.push(`Os assuntos são idênticos aos de "${twin.name}".`);
  return flags;
}

/* ---------- Arquivo .txt contra o edital original ---------- */

/**
 * O assunto está no edital? Aceita pequenas diferenças de redação: basta a maioria dos
 * trios de palavras seguidas aparecer no original.
 */
function isQuoted(topic, original) {
  const whole = squash(topic);
  if (whole.length < 4 || original.includes(whole)) return true;
  const words = topic.split(/\s+/).map(squash).filter(Boolean);
  if (words.length < 4) return false;
  const trios = words.slice(2).map((_, i) => words[i] + words[i + 1] + words[i + 2]);
  return trios.filter((t) => original.includes(t)).length / trios.length >= 0.6;
}

function compareSubject(subject, index) {
  const missing = subject.topics.filter((t) => !isQuoted(t, index.text));
  const flags = subject.topics.length ? [] : ['Nenhum assunto foi lido.'];
  if (missing.length) {
    const examples = missing.slice(0, 3).map((t) => `"${t.slice(0, 80)}"`).join(', ');
    flags.push(`${missing.length} de ${subject.topics.length} assunto(s) não aparecem no edital: ${examples}.`);
  }
  return { flags, excerpt: locate(index, subject.topics)?.excerpt ?? '' };
}

/** `lines` é o texto do edital que o site não soube ler, mas que serve de prova do que o .txt afirma. */
function reviewAgainstOriginal(plan, lines) {
  if (!lines.length) {
    return {
      total: { status: 'none', read: 0, declared: [] },
      note: 'Para comparar este arquivo com o edital, envie o PDF original junto, sem limpar os arquivos.',
      subjects: plan.subjects.map((s) => ({ name: s.name, topics: s.topics, questions: s.questions, flags: [], excerpt: '' })),
    };
  }
  const index = indexLines(lines);
  const [year, month, day] = plan.examDate.split('-');
  const dateFound = !plan.examDate || index.text.includes(squash(`${day}/${month}/${year}`));
  return {
    total: checkTotal(plan, lines),
    note: `Comparei o .txt com o edital enviado.${dateFound ? '' : ` A data da prova ${day}/${month}/${year} não aparece nele.`}`
      + ' A comparação aponta o que foi acrescentado, não o que ficou de fora: confira pelo trecho.',
    subjects: plan.subjects.map((s) => ({
      name: s.name, topics: s.topics, questions: s.questions,
      // A redação costuma vir descrita com outras palavras.
      ...(s.essay ? { flags: [], excerpt: '' } : compareSubject(s, index)),
    })),
  };
}

/* ---------- API ---------- */

/** Relatório de conferência do plano de um cargo. */
export function reviewPlan(analysis, code, plan) {
  const { contest } = analysis.cargos.find((c) => c.code === code);
  // Um arquivo .txt é comparado com os demais documentos enviados, se houver.
  if (contest.template) {
    return reviewAgainstOriginal(plan, analysis.docs.filter((d) => d.type !== 'modelo' && !d.outdated).flatMap((d) => d.lines));
  }
  const lines = contest.docs.filter((d) => !d.outdated).flatMap((d) => d.lines);
  const index = indexLines(contest.programLines);
  const essays = new Set(plan.subjects.filter((s) => s.essay).map((s) => s.name));

  const subjects = plan.subjects.map((subject) => {
    // Os assuntos da redação são sugeridos pelo site, não vêm do edital.
    const source = essays.has(subject.name) ? null : locate(index, subject.topics);
    const flags = essays.has(subject.name) ? [] : flagsOf(subject, plan);
    if (!essays.has(subject.name) && subject.topics.length && (!source || source.share < 0.6)) {
      flags.push('Não localizei a maior parte dos assuntos num mesmo trecho do edital.');
    }
    return { name: subject.name, topics: subject.topics, questions: subject.questions, flags, excerpt: source?.excerpt ?? '' };
  });

  return { total: checkTotal(plan, lines), note: '', subjects };
}
