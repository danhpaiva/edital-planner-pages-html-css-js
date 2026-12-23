// Persistência em localStorage e validação do estado (usada também na importação de backup).

const STORAGE_KEY = 'edital-planner-pages:v1';
/** Rascunho da colagem por matéria. */
export const PASTE_KEY = 'edital-planner-pages:paste';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function defaultState() {
  return {
    subjectsText: '',
    topicsText: '',
    topicsSubject: '',
    settings: {
      weekdays: [1, 2, 3, 4, 5], // 0 = domingo ... 6 = sábado
      hoursPerDay: 3,
      weekendHours: null, // null = a mesma carga dos outros dias
      hoursPerTopic: 1,
      sessionsWithoutTopics: 4,
      startDate: '', // vazio = hoje
      autoReview: true,
      useWeights: true,
      examDate: '',
    },
    pomodoro: { focus: 25, rest: 5 },
    theme: 'auto',
    schedule: [],
    exam: null, // { name, parts: [{ name, questions, points, essay }] }
    mocks: [], // simulados registrados
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 500000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, min, max, fallback) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export function isValidDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function sanitizeItem(raw) {
  if (!isObject(raw) || !isValidDate(raw.date)) return null;
  const id = text(raw.id, 80);
  const subject = text(raw.subject, 300);
  if (!id || !subject) return null;
  const type = raw.type === 'review' ? 'review' : 'study';
  return {
    id,
    topicId: text(raw.topicId, 80) || id,
    type,
    date: raw.date,
    subject,
    topic: text(raw.topic, 1000),
    minutes: num(raw.minutes, 1, 1440, 60),
    done: raw.done === true,
    doneAt: isValidDate(raw.doneAt) ? raw.doneAt : null,
    interval: type === 'review' ? num(raw.interval, 1, 365, 1) : null,
  };
}

function sanitizeExam(raw) {
  if (!isObject(raw) || !Array.isArray(raw.parts)) return null;
  const parts = raw.parts.filter(isObject).slice(0, 30).map((part) => ({
    name: text(part.name, 300),
    questions: Math.round(num(part.questions, 1, 500, 1)),
    points: num(part.points, 0, 1000, 1),
    essay: part.essay === true,
    min: num(part.min, 0, 100000, null),
  })).filter((part) => part.name);
  return parts.length
    ? {
      name: text(raw.name, 300),
      parts,
      noZero: raw.noZero === true,
      minShare: num(raw.minShare, 0, 1, 0),
      penalty: raw.penalty === true,
      minTotal: num(raw.minTotal, 0, 100000, null),
    }
    : null;
}

function sanitizeMock(raw) {
  if (!isObject(raw) || !isValidDate(raw.date)) return null;
  // Na prova de certo ou errado a nota pode ser negativa.
  const score = num(raw.score, -100000, 100000, null);
  const max = num(raw.max, 1, 100000, null);
  if (score === null || max === null) return null;
  return { date: raw.date, score, max, essay: num(raw.essay, 0, 1000, null), zeroed: raw.zeroed === true, cut: num(raw.cut, 0, 100000, null) };
}

/** Converte qualquer entrada em um estado válido; campos inválidos voltam ao padrão. */
export function sanitizeState(raw) {
  const base = defaultState();
  if (!isObject(raw)) return base;
  const s = isObject(raw.settings) ? raw.settings : {};
  const p = isObject(raw.pomodoro) ? raw.pomodoro : {};
  const weekdays = Array.isArray(s.weekdays)
    ? [...new Set(s.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    : base.settings.weekdays;

  return {
    subjectsText: text(raw.subjectsText),
    topicsText: text(raw.topicsText),
    topicsSubject: text(raw.topicsSubject, 300),
    settings: {
      weekdays,
      hoursPerDay: num(s.hoursPerDay, 0.5, 16, base.settings.hoursPerDay),
      weekendHours: Number(s.weekendHours) > 0 ? num(s.weekendHours, 0.5, 16, null) : null,
      hoursPerTopic: num(s.hoursPerTopic, 0.25, 8, base.settings.hoursPerTopic),
      sessionsWithoutTopics: Math.round(num(s.sessionsWithoutTopics, 1, 100, 4)),
      startDate: isValidDate(s.startDate) ? s.startDate : '',
      autoReview: s.autoReview !== false,
      useWeights: s.useWeights !== false,
      examDate: isValidDate(s.examDate) ? s.examDate : '',
    },
    pomodoro: {
      focus: Math.round(num(p.focus, 1, 180, 25)),
      rest: Math.round(num(p.rest, 1, 60, 5)),
    },
    theme: ['auto', 'light', 'dark'].includes(raw.theme) ? raw.theme : 'auto',
    schedule: Array.isArray(raw.schedule)
      ? raw.schedule.slice(0, 20000).map(sanitizeItem).filter(Boolean)
      : [],
    exam: sanitizeExam(raw.exam),
    mocks: Array.isArray(raw.mocks) ? raw.mocks.slice(-200).map(sanitizeMock).filter(Boolean) : [],
  };
}

export function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? sanitizeState(JSON.parse(stored)) : defaultState();
  } catch (error) {
    console.warn('Não foi possível ler os dados salvos:', error);
    return defaultState();
  }
}

/** Retorna false se o navegador recusar a gravação (cota cheia, modo privado etc.). */
export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('Não foi possível salvar:', error);
    return false;
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(PASTE_KEY);
  } catch (error) {
    console.warn('Não foi possível limpar os dados:', error);
  }
}
