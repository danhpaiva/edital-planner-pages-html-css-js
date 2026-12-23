// Exportação e importação do cronograma em Markdown, para editar à mão ou com um assistente de IA.

import { isValidDate, sanitizeState } from './storage.js';
import { buildSubjects, normalize } from './parser.js';
import { weekdayOf } from './scheduler.js';
import { formatDate, formatDuration, WEEKDAY_NAMES } from './exporter.js';

const TITLE = '# Edital Planner';

const INSTRUCTIONS = `<!--
Instruções para quem for editar este arquivo (pessoa ou IA):
- Mantenha os títulos "##" e "###" e o formato das linhas. Devolva o arquivo inteiro.
- Cada dia é um "### dd/mm/aaaa". Cada bloco de estudo é uma linha:
  - [ ] Matéria | Assunto | duração (ex.: 45min, 1h, 1h30)
- Revisões começam com o tipo: - [ ] Revisão 24h | Matéria | Assunto | 15min (ou 7d, 30d).
- [x] significa concluído. Não desmarque o que já foi concluído.
- Para incluir, mover ou remover estudo, inclua, mova ou apague linhas.
- Não use o caractere | dentro de nomes; se precisar, escreva \\|.
-->`;

const oneLine = (value) => String(value).replace(/\s+/g, ' ').trim();
const escape = (value) => oneLine(value).replace(/\|/g, '\\|');
const dayOrder = [1, 2, 3, 4, 5, 6, 0];
const shortDay = (day) => WEEKDAY_NAMES[day].slice(0, 3);
const yesNo = (value) => (value ? 'sim' : 'não');

/* ---------- Exportação ---------- */

export function toMarkdown(state) {
  const { settings, schedule, exam } = state;
  const weights = new Map(buildSubjects(state.subjectsText).map((s) => [normalize(s.name), s.weight]));
  const names = [...new Set(schedule.map((i) => i.subject))];

  const lines = [
    TITLE,
    '',
    INSTRUCTIONS,
    '',
    '## Configuração',
    '',
    `- Data da prova: ${settings.examDate ? formatDate(settings.examDate) : ''}`,
    `- Dias de estudo: ${dayOrder.filter((d) => settings.weekdays.includes(d)).map(shortDay).join(', ')}`,
    `- Horas por dia: ${settings.hoursPerDay}`,
    `- Horas no fim de semana: ${settings.weekendHours ?? 'igual'}`,
    `- Horas por assunto: ${settings.hoursPerTopic}`,
    `- Revisões automáticas: ${yesNo(settings.autoReview)}`,
    '',
    '## Matérias',
    '',
    ...names.map((name) => {
      const weight = weights.get(normalize(name));
      return `- ${oneLine(name)}${weight ? ` (peso ${weight})` : ''}`;
    }),
  ];

  if (exam) {
    lines.push('', '## Prova', '', `- Concurso: ${oneLine(exam.name)}`, `- Zerar matéria elimina: ${yesNo(exam.noZero)}`,
      `- Mínimo por matéria: ${Math.round((exam.minShare ?? 0) * 100)}%`,
      `- Erro desconta ponto: ${yesNo(exam.penalty)}`,
      `- Nota mínima: ${exam.minTotal ?? ''}`, '',
      '| Matéria | Questões | Pontos | Discursiva | Mínimo |', '|---|---|---|---|---|',
      ...exam.parts.map((p) => `| ${escape(p.name)} | ${p.questions} | ${p.points} | ${yesNo(p.essay)} | ${p.min ?? ''} |`));
  }

  lines.push('', '## Cronograma');
  let date = '';
  for (const item of [...schedule].sort((a, b) => a.date.localeCompare(b.date))) {
    if (item.date !== date) {
      date = item.date;
      lines.push('', `### ${formatDate(date)} (${WEEKDAY_NAMES[weekdayOf(date)]})`, '');
    }
    const cells = [item.subject, item.topic].map(escape);
    if (item.type === 'review') cells.unshift(`Revisão ${item.interval === 1 ? '24h' : `${item.interval}d`}`);
    cells.push(formatDuration(item.minutes));
    if (item.doneAt) cells.push(`feito em ${formatDate(item.doneAt)}`);
    lines.push(`- [${item.done ? 'x' : ' '}] ${cells.join(' | ')}`);
  }
  return `${lines.join('\n')}\n`;
}

/* ---------- Importação ---------- */

function parseDate(value) {
  const match = value.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : '';
  return isValidDate(iso) ? iso : '';
}

/** "45min", "1h", "1h30", "1,5h" ou "1h 30min" → minutos. */
function parseDuration(value) {
  const text = value.toLowerCase().replace(/\s+/g, '').replace(',', '.');
  const minutes = text.match(/^(\d+)(min|m)$/);
  if (minutes) return Number(minutes[1]);
  const hours = text.match(/^(\d+(?:\.\d+)?)h(\d{1,2})?(min|m)?$/);
  return hours ? Math.round(Number(hours[1]) * 60) + Number(hours[2] ?? 0) : null;
}

// Divide nas barras não escapadas e remove o negrito que assistentes costumam acrescentar.
const cellsOf = (text) =>
  text.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').replace(/\*\*/g, '').trim());

function readSetting(label, value, settings) {
  const key = normalize(label);
  const number = Number(value.replace(',', '.'));
  if (key === 'data da prova') settings.examDate = parseDate(value);
  else if (key === 'dias de estudo') {
    const wanted = value.split(/[,;]|\se\s/).map((d) => normalize(d).slice(0, 3));
    const days = dayOrder.filter((d) => wanted.includes(normalize(shortDay(d))));
    if (days.length) settings.weekdays = days;
  } else if (key === 'horas por dia' && number > 0) settings.hoursPerDay = number;
  else if (key === 'horas no fim de semana') settings.weekendHours = number > 0 ? number : null;
  else if (key === 'horas por assunto' && number > 0) settings.hoursPerTopic = number;
  else if (key === 'revisoes automaticas') settings.autoReview = /^s/i.test(value);
}

function parseSections(text, current) {
  const settings = { ...current.settings };
  const subjects = []; // { name, weight }
  const exam = { name: '', noZero: false, parts: [] };
  const items = [];
  const warnings = [];
  let section = '';
  let date = '';

  const source = text.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('```') || line.startsWith('# ')) continue;
    const ignore = () => warnings.push(`Linha ignorada: "${line.slice(0, 90)}"`);

    if (line.startsWith('### ')) {
      date = parseDate(line);
      if (!date) warnings.push(`Data inválida: "${line.slice(4)}". Os itens abaixo dela foram ignorados.`);
    } else if (line.startsWith('## ')) {
      section = normalize(line.slice(3));
    } else if (section === 'configuracao') {
      const field = line.match(/^[-*]\s*([^:]+):\s*(.*)$/);
      if (field) readSetting(field[1], field[2].trim(), settings);
      else ignore();
    } else if (section === 'materias') {
      const entry = line.match(/^[-*]\s*(.+)$/);
      if (!entry) { ignore(); continue; }
      const [subject] = buildSubjects(entry[1].replace(/\*\*/g, ''));
      if (subject) subjects.push({ name: subject.name, weight: subject.weight });
    } else if (section === 'prova') {
      const field = line.match(/^[-*]\s*([^:]+):\s*(.*)$/);
      if (field) {
        if (normalize(field[1]) === 'concurso') exam.name = field[2].trim();
        else if (normalize(field[1]) === 'minimo por materia') exam.minShare = (parseFloat(field[2]) || 0) / 100;
        else if (normalize(field[1]) === 'erro desconta ponto') exam.penalty = /^s/i.test(field[2].trim());
        else if (normalize(field[1]) === 'nota minima') exam.minTotal = field[2].trim() ? parseFloat(field[2]) : null;
        else exam.noZero = /^s/i.test(field[2].trim());
      } else if (line.startsWith('|')) {
        const [name, questions, points, essay, min] = cellsOf(line.replace(/^\||\|$/g, ''));
        if (Number(questions) > 0 && Number(points) >= 0) {
          exam.parts.push({ name, questions: Number(questions), points: Number(points), essay: /^s/i.test(essay ?? ''), min: min ? Number(min) : null });
        }
      } else ignore();
    } else if (section === 'cronograma') {
      const entry = line.match(/^[-*]\s*\[([ xX]?)\]\s*(.+)$/);
      if (!entry) { ignore(); continue; }
      if (!date) continue;
      const cells = cellsOf(entry[2]);
      const review = cells[0]?.match(/^Revisão\s+(24h|\d+\s*d)/i);
      if (review) cells.shift();
      const [subject, topic = '', ...rest] = cells;
      if (!subject) { ignore(); continue; }
      const minutes = parseDuration(rest[0] ?? '');
      if (rest[0] && minutes === null) warnings.push(`Duração não entendida em "${line.slice(0, 90)}".`);
      const interval = review ? (review[1] === '24h' ? 1 : parseInt(review[1], 10)) : null;
      const done = entry[1].toLowerCase() === 'x';
      items.push({
        type: review ? 'review' : 'study',
        interval,
        date,
        subject,
        topic,
        minutes: minutes ?? (review ? 15 : Math.round(settings.hoursPerTopic * 60)),
        done,
        doneAt: done ? parseDate(rest.find((c) => /^feito em/i.test(c)) ?? '') || date : null,
      });
    }
  }
  return { settings, subjects, exam, items, warnings };
}

/**
 * Lê um .md exportado (e possivelmente editado) e devolve o novo estado.
 * O que o arquivo não traz (tema, Pomodoro, simulados feitos) é preservado.
 */
export function fromMarkdown(text, current) {
  if (!text.includes(TITLE)) throw new Error('Este arquivo não é um cronograma do Edital Planner.');
  const { settings, subjects, exam, items, warnings } = parseSections(text, current);
  if (!items.length) throw new Error('Nenhum item de estudo encontrado na seção "## Cronograma".');

  // Partes e revisões do mesmo assunto compartilham o identificador.
  const topics = new Map();
  const schedule = items
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item, index) => {
      const key = `${normalize(item.subject)}|${normalize(item.topic)}`;
      if (!topics.has(key)) topics.set(key, `md-t${topics.size + 1}`);
      return { ...item, id: `md-${index + 1}`, topicId: topics.get(key) };
    });

  // Reconstrói os campos de revisão para que gerar de novo mantenha o que foi acrescentado.
  const names = [...new Set([...subjects.map((s) => s.name), ...schedule.map((i) => i.subject)])];
  const weightOf = (name) => subjects.find((s) => normalize(s.name) === normalize(name))?.weight;
  const subjectsText = names.map((n) => (weightOf(n) ? `${n} (peso ${weightOf(n)})` : n)).join('\n');
  const topicsText = names
    .map((name) => {
      const list = [...new Set(schedule.filter((i) => i.subject === name && i.type === 'study').map((i) => i.topic))]
        .filter(Boolean);
      return list.length ? [`${name}:`, ...list.map((t) => `  - ${t}`)].join('\n') : '';
    })
    .filter(Boolean)
    .join('\n');

  const state = sanitizeState({
    ...current,
    subjectsText,
    topicsText,
    topicsSubject: '',
    settings,
    exam: exam.parts.length ? exam : current.exam,
    schedule,
  });
  return { state, warnings };
}
