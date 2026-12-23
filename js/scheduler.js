// Cálculo de datas, distribuição dos assuntos, reagendamento e revisão espaçada.
// Datas são strings "AAAA-MM-DD"; a aritmética é feita em UTC para evitar erros de fuso.

export const REVIEW_INTERVALS = [1, 7, 30]; // 24h, 7 dias, 30 dias
const REVIEW_MINUTES = 15;
const MAX_ITEMS = 5000;

let sequence = 0;
const newId = () => `${Date.now().toString(36)}-${(sequence += 1).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function todayISO(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const weekdayOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Primeiro dia de estudo em `iso` ou depois dele. */
export function nextStudyDay(iso, weekdays) {
  if (!weekdays.length) throw new Error('Selecione ao menos um dia da semana.');
  let date = iso;
  while (!weekdays.includes(weekdayOf(date))) date = addDays(date, 1);
  return date;
}

const byDate = (a, b) => a.date.localeCompare(b.date);

// Minutos por assunto: com pesos, o tempo total de cada matéria é proporcional ao peso dela.
function minutesPerTopic(lists, settings) {
  const base = Math.round(settings.hoursPerTopic * 60);
  const weights = lists.map((l) => l.weight).filter((w) => w > 0);
  if (!settings.useWeights || !weights.length) return lists.map(() => base);

  const average = weights.reduce((a, b) => a + b, 0) / weights.length;
  const all = lists.map((l) => (l.weight > 0 ? l.weight : average));
  const sum = all.reduce((a, b) => a + b, 0);
  const total = base * lists.reduce((n, l) => n + l.topics.length, 0);
  return lists.map((l, i) => Math.max(30, Math.round((total * all[i]) / sum / l.topics.length / 15) * 15));
}

// Intercala as matérias (ciclo de estudos), espalhando cada uma por todo o período.
function buildQueue(subjects, settings) {
  const lists = subjects.map((subject) => ({
    name: subject.name,
    weight: subject.weight,
    topics: subject.topics.length
      ? subject.topics
      : Array.from(
          { length: settings.sessionsWithoutTopics },
          (_, i) => `Estudo geral (sessão ${i + 1} de ${settings.sessionsWithoutTopics})`
        ),
  }));
  const minutes = minutesPerTopic(lists, settings);

  return lists
    .flatMap((list, order) =>
      list.topics.map((topic, i) => ({
        position: (i + 0.5) / list.topics.length,
        order,
        entry: { subject: list.name, topic, minutes: minutes[order] },
      })))
    .sort((a, b) => a.position - b.position || a.order - b.order)
    .map(({ entry }) => ({
      ...entry,
      id: newId(),
      topicId: newId(),
      type: 'study',
      done: false,
      doneAt: null,
      interval: null,
    }));
}

/** Minutos disponíveis numa data: o fim de semana pode ter carga própria (vazio = igual aos outros dias). */
export function capacityOf(date, settings) {
  const weekend = [0, 6].includes(weekdayOf(date));
  return Math.round(((weekend && settings.weekendHours) || settings.hoursPerDay) * 60);
}

/**
 * Distribui a fila pelos dias permitidos, dividindo um assunto quando ele não cabe no dia.
 * `occupied` informa os minutos já usados por data (itens concluídos).
 */
function distribute(queue, settings, start, occupied = new Map()) {
  const result = [];
  let date = nextStudyDay(start, settings.weekdays);
  let used = occupied.get(date) ?? 0;

  for (const entry of queue) {
    let remaining = entry.minutes;
    let firstPart = true;
    while (remaining > 0) {
      const capacity = capacityOf(date, settings);
      if (used >= capacity) {
        date = nextStudyDay(addDays(date, 1), settings.weekdays);
        used = occupied.get(date) ?? 0;
        continue;
      }
      const minutes = Math.min(remaining, capacity - used);
      // Partes do mesmo assunto que voltam a cair no mesmo dia são unificadas.
      const previous = result[result.length - 1];
      if (previous && previous.topicId === entry.topicId && previous.date === date) {
        previous.minutes += minutes;
      } else {
        result.push({ ...entry, id: firstPart ? entry.id : newId(), date, minutes });
      }
      firstPart = false;
      used += minutes;
      remaining -= minutes;
      if (result.length > MAX_ITEMS) {
        throw new Error('O cronograma ficou grande demais. Aumente as horas por dia ou reduza a quantidade de assuntos.');
      }
    }
  }
  return result;
}

export function generateSchedule(subjects, settings, today = todayISO()) {
  const queue = buildQueue(subjects, settings);
  if (!queue.length) throw new Error('Informe ao menos uma matéria.');
  if (queue.length > MAX_ITEMS) throw new Error('Há assuntos demais (limite de 5.000). Revise o texto.');
  return distribute(queue, settings, settings.startDate || today);
}

/**
 * "Não estudei hoje": empurra tudo que está pendente para depois de hoje.
 * Só age se houver pendência de hoje ou atrasada.
 */
export function reschedule(items, settings, today = todayISO()) {
  const moved = items.filter((i) => !i.done && i.date <= today).length;
  if (!moved) return { items, moved: 0 };

  const start = addDays(today, 1);
  const done = items.filter((i) => i.done);
  const occupied = new Map();
  for (const item of done) {
    if (item.type !== 'study') continue;
    occupied.set(item.date, (occupied.get(item.date) ?? 0) + item.minutes);
  }

  const pendingStudy = items.filter((i) => !i.done && i.type === 'study').sort(byDate);
  const reviews = items
    .filter((i) => !i.done && i.type === 'review')
    .map((i) => (i.date <= today ? { ...i, date: nextStudyDay(start, settings.weekdays) } : i));

  const redistributed = distribute(pendingStudy, settings, start, occupied);
  return { items: [...done, ...redistributed, ...reviews].sort(byDate), moved };
}

/**
 * Marca/desmarca um item. Quando todas as partes de um assunto são concluídas,
 * registra as revisões de 24h, 7d e 30d; ao desmarcar, remove as pendentes.
 */
export function setDone(items, id, done, settings, today = todayISO()) {
  const target = items.find((i) => i.id === id);
  if (!target) return { items, added: 0 };

  let next = items.map((i) => (i.id === id ? { ...i, done, doneAt: done ? today : null } : i));
  if (target.type !== 'study') return { items: next, added: 0 };

  const sameTopic = (i) => i.topicId === target.topicId;
  if (!done) {
    next = next.filter((i) => !(sameTopic(i) && i.type === 'review' && !i.done));
    return { items: next, added: 0 };
  }

  const complete = next.filter((i) => sameTopic(i) && i.type === 'study').every((i) => i.done);
  if (!complete || !settings.autoReview || !settings.weekdays.length) return { items: next, added: 0 };

  const existing = new Set(next.filter((i) => sameTopic(i) && i.type === 'review').map((i) => i.interval));
  const reviews = REVIEW_INTERVALS.filter((n) => !existing.has(n)).map((interval) => ({
    id: newId(),
    topicId: target.topicId,
    type: 'review',
    date: nextStudyDay(addDays(today, interval), settings.weekdays),
    subject: target.subject,
    topic: target.topic,
    minutes: REVIEW_MINUTES,
    done: false,
    doneAt: null,
    interval,
  }));
  return { items: [...next, ...reviews].sort(byDate), added: reviews.length };
}

/** Indicadores do cronograma (datas, carga e progresso consideram o estudo; revisões à parte). */
export function summarize(items) {
  const study = items.filter((i) => i.type === 'study');
  const reviews = items.filter((i) => i.type === 'review');
  const dates = study.map((i) => i.date).sort();
  const total = study.reduce((sum, i) => sum + i.minutes, 0);
  const completed = study.reduce((sum, i) => sum + (i.done ? i.minutes : 0), 0);
  return {
    start: dates[0] ?? null,
    end: dates[dates.length - 1] ?? null,
    days: new Set(dates).size,
    minutes: total,
    percent: total ? Math.floor((completed / total) * 100) : 0,
    studyDone: study.filter((i) => i.done).length,
    studyTotal: study.length,
    reviewsDone: reviews.filter((i) => i.done).length,
    reviewsTotal: reviews.length,
  };
}

/** Rótulo "parte x de y" para assuntos divididos em mais de um dia. */
export function partLabels(items) {
  const groups = new Map();
  for (const item of [...items].sort(byDate)) {
    if (item.type !== 'study') continue;
    if (!groups.has(item.topicId)) groups.set(item.topicId, []);
    groups.get(item.topicId).push(item.id);
  }
  const labels = new Map();
  for (const ids of groups.values()) {
    if (ids.length > 1) ids.forEach((id, i) => labels.set(id, `parte ${i + 1} de ${ids.length}`));
  }
  return labels;
}

/**
 * Compara o cronograma com a data da prova.
 * `daysLeft`: dias de estudo entre hoje e a véspera; `perDay`: minutos por dia para dar conta.
 */
export function examPace(items, weekdays, examDate, today = todayISO()) {
  const daysToExam = Math.round((Date.parse(examDate) - Date.parse(today)) / 86400000);
  let daysLeft = 0;
  for (let i = 0; i < Math.min(daysToExam, 3660); i += 1) {
    if (weekdays.includes(weekdayOf(addDays(today, i)))) daysLeft += 1;
  }
  const pending = items.filter((i) => i.type === 'study' && !i.done);
  const minutes = pending.reduce((sum, i) => sum + i.minutes, 0);
  return {
    daysToExam,
    daysLeft,
    perDay: daysLeft ? Math.ceil(minutes / daysLeft) : null,
    fits: pending.every((i) => i.date < examDate),
  };
}

/**
 * Simula o cronograma sem salvar, para mostrar antes de gerar se ele cabe até a prova.
 * `neededHours`: horas por dia (de meia em meia) para caber; null quando já cabe ou não há como.
 */
export function estimatePlan(subjects, settings, today = todayISO()) {
  const items = generateSchedule(subjects, settings, today);
  const summary = summarize(items);
  const { examDate, weekdays } = settings;
  const estimate = { ...summary, fits: null, neededHours: null, past: false };
  if (!examDate) return estimate;
  // Edital antigo: não há prazo a cumprir.
  if (examDate < today) return { ...estimate, past: true };

  estimate.fits = summary.end < examDate;
  if (!estimate.fits) {
    const start = settings.startDate && settings.startDate > today ? settings.startDate : today;
    const { perDay } = examPace(items, weekdays, examDate, start);
    const hours = perDay === null ? null : Math.ceil(perDay / 30) / 2;
    estimate.neededHours = hours !== null && hours <= 16 ? hours : null;
  }
  return estimate;
}

/** Segunda-feira da semana de uma data. */
export const weekStart = (iso) => addDays(iso, -((weekdayOf(iso) + 6) % 7));
