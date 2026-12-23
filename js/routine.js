// Rotina sugerida: mede o que fica de fora e propõe ajustes que cobrem o edital até a prova.

import { addDays, generateSchedule, nextStudyDay, todayISO, weekdayOf, REVIEW_INTERVALS } from './scheduler.js';

const REVIEW_MINUTES = 15;
/** Nenhum dia de uma rotina sugerida passa disto, somando estudo e revisões. */
export const DAILY_LIMIT = 6 * 60;
const MIN_HOURS_PER_TOPIC = 0.5;
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 0];
const isWeekend = (day) => day === 0 || day === 6;

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

function studyDays(from, until, weekdays) {
  let count = 0;
  for (let i = 0; i < Math.min(daysBetween(from, until), 3660); i += 1) {
    if (weekdays.includes(weekdayOf(addDays(from, i)))) count += 1;
  }
  return count;
}

// Um cronograma grande demais é só mais um "não cabe".
function simulate(subjects, settings, today) {
  try {
    return generateSchedule(subjects, settings, today);
  } catch {
    return null;
  }
}

/**
 * Carga de cada dia até a prova: o estudo novo mais as revisões, nas datas em que o
 * cronograma as agendaria para quem conclui cada assunto no dia previsto.
 * A média sozinha esconde os dias cheios, por isso o limite vale para o maior deles.
 */
function dailyLoad(items, settings) {
  const load = new Map();
  const add = (date, minutes) => {
    if (date < settings.examDate) load.set(date, (load.get(date) ?? 0) + minutes);
  };
  const studied = new Map(); // assunto → último dia de estudo
  for (const item of items) {
    add(item.date, item.minutes);
    studied.set(item.topicId, item.date);
  }
  if (settings.autoReview) {
    for (const date of studied.values()) {
      if (date >= settings.examDate) continue;
      for (const n of REVIEW_INTERVALS) add(nextStudyDay(addDays(date, n), settings.weekdays), REVIEW_MINUTES);
    }
  }
  const days = [...load.values()];
  return {
    average: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : 0,
    peak: Math.max(0, ...days),
  };
}

/** Assuntos inteiramente estudados antes de `limit`, e quantos faltam por matéria. */
function coverage(items, limit) {
  const topics = new Map();
  for (const item of items) {
    const topic = topics.get(item.topicId) ?? { subject: item.subject, ok: true };
    if (item.date >= limit) topic.ok = false;
    topics.set(item.topicId, topic);
  }
  const missing = new Map();
  for (const { subject, ok } of topics.values()) if (!ok) missing.set(subject, (missing.get(subject) ?? 0) + 1);
  const left = [...missing.values()].reduce((a, b) => a + b, 0);
  return {
    total: topics.size,
    covered: topics.size - left,
    missing: [...missing].map(([subject, count]) => ({ subject, count })).sort((a, b) => b.count - a.count),
  };
}

/** Menor carga diária (de meia em meia hora) que termina antes de `deadline`. */
function fit(subjects, settings, { start, deadline, today, limit = DAILY_LIMIT }) {
  const days = studyDays(start, deadline, settings.weekdays);
  if (!days) return null;
  const base = simulate(subjects, { ...settings, hoursPerDay: 16, weekendHours: null }, today);
  if (!base) return null;
  const total = base.reduce((sum, i) => sum + i.minutes, 0);

  // A carga própria do fim de semana é uma escolha da pessoa: só varia a dos outros dias.
  // Estudando só no fim de semana, não há "outros dias" para variar.
  const { weekendRatio } = settings;
  const fixed = settings.weekdays.every(isWeekend) ? null : settings.weekendHours ?? null;
  const uniform = !fixed && !weekendRatio;
  const first = uniform ? Math.max(0.5, Math.ceil(total / days / 30) / 2) : 0.5;
  for (let hours = first; hours * 60 <= limit; hours += 0.5) {
    const weekendHours = weekendRatio ? hours * weekendRatio : fixed;
    const config = { ...settings, hoursPerDay: hours, weekendHours };
    const items = simulate(subjects, config, today);
    const end = items?.at(-1).date;
    if (!end || end >= deadline) continue;
    const load = dailyLoad(items, config);
    if (load.peak <= limit) {
      return { weekdays: settings.weekdays, hoursPerDay: hours, weekendHours, hoursPerTopic: settings.hoursPerTopic, end, load };
    }
  }
  return null;
}

// Quando um ajuste só não basta: todos os dias e menos tempo por assunto.
function combined(subjects, settings, window) {
  for (let each = settings.hoursPerTopic - 0.25; each >= MIN_HOURS_PER_TOPIC; each -= 0.25) {
    const option = fit(subjects, { ...settings, weekdays: ALL_DAYS, hoursPerTopic: each }, window);
    if (option) return [{ kind: 'both', ...option }];
  }
  return [];
}

// Três alavancas, da que menos muda o hábito para a que mais muda o estudo.
function alternatives(subjects, settings, window) {
  const options = [];
  const push = (kind, option) => {
    const same = option && options.some((o) => o.hoursPerDay === option.hoursPerDay
      && o.weekendHours === option.weekendHours && o.hoursPerTopic === option.hoursPerTopic && o.weekdays.join() === option.weekdays.join());
    if (option && !same) options.push({ kind, ...option });
  };

  push('hours', fit(subjects, settings, window));

  for (const extra of [[...new Set([...settings.weekdays, 6])], ALL_DAYS]) {
    if (extra.length <= settings.weekdays.length) continue;
    const option = fit(subjects, { ...settings, weekdays: extra }, window);
    if (option) {
      push('days', option);
      break;
    }
  }

  for (let each = settings.hoursPerTopic - 0.25; each >= MIN_HOURS_PER_TOPIC; each -= 0.25) {
    const option = fit(subjects, { ...settings, hoursPerTopic: each }, window);
    // Só vale encurtar o estudo se isso reduzir a carga diária.
    if (option && (!options[0] || option.hoursPerDay < options[0].hoursPerDay)) {
      push('topic', option);
      if (option.hoursPerDay <= settings.hoursPerDay) break;
    }
  }
  if (options.filter((o) => o.kind === 'topic').length > 1) {
    const last = options.at(-1);
    return [...options.filter((o) => o.kind !== 'topic'), last];
  }
  return options.length ? options : combined(subjects, settings, window);
}

const startOf = (settings, today) => (settings.startDate && settings.startDate > today ? settings.startDate : today);
// Deixa uma folga antes da prova para revisão final; sem folga só se não houver outro jeito.
const reserveFor = (start, examDate) => Math.min(14, Math.max(1, Math.round(daysBetween(start, examDate) * 0.1)));

const WEEK = [[1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6], ALL_DAYS];
// Do mais confortável ao mais apertado: primeiro poupa os dias cheios, por último o tempo por assunto.
const TIERS = [
  { limit: 4 * 60, each: [2, 1.5, 1] },
  { limit: DAILY_LIMIT, each: [1.5, 1] },
  { limit: DAILY_LIMIT, each: [0.75, MIN_HOURS_PER_TOPIC] },
];

/**
 * Rotina montada do zero, só com o conteúdo e a data da prova: ignora os dias e as horas preenchidos.
 * Com `days`, os dias ficam fixos (rotina pronta) e só a carga é calculada.
 * `weekendRatio` pede um fim de semana proporcionalmente mais pesado.
 * @returns a rotina, com `reserveDays`, ou null se nenhuma der conta do edital.
 */
export function recommendRoutine(subjects, settings, today = todayISO(), days = null, weekendRatio = null) {
  const { examDate } = settings;
  if (!examDate || examDate <= today || !subjects.length) return null;
  const start = startOf(settings, today);
  for (const reserveDays of [reserveFor(start, examDate), 0]) {
    const window = { start, today, deadline: addDays(examDate, -reserveDays) };
    for (const { limit, each } of TIERS) {
      for (const weekdays of days ? [days] : WEEK) {
        for (const hoursPerTopic of each) {
          const config = { ...settings, weekdays, hoursPerTopic, weekendHours: null, weekendRatio };
          const option = fit(subjects, config, { ...window, limit });
          if (option) return { ...option, reserveDays };
        }
      }
    }
  }
  return null;
}

/**
 * @returns null sem prova marcada no futuro; senão, o que a rotina atual cobre e as alternativas.
 */
export function suggestRoutine(subjects, settings, today = todayISO()) {
  const { examDate, weekdays } = settings;
  if (!examDate || examDate <= today || !weekdays.length || !subjects.length) return null;

  const start = startOf(settings, today);
  const current = simulate(subjects, settings, today);
  if (!current) return null;
  const now = coverage(current, examDate);
  const fits = now.covered === now.total;
  const report = { ...now, fits, load: dailyLoad(current, settings), reserveDays: 0, options: [], priority: [] };
  if (fits) return report;

  for (const reserveDays of [reserveFor(start, examDate), 0]) {
    report.options = alternatives(subjects, settings, { start, today, deadline: addDays(examDate, -reserveDays) });
    report.reserveDays = reserveDays;
    if (report.options.length) return report;
  }

  // Nada cobre o edital inteiro: indica por onde começar.
  report.priority = subjects
    .filter((s) => s.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((s) => s.name);
  return report;
}
