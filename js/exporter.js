// Exportação do cronograma (.ics, .csv, backup .json e impressão/PDF).

import { addDays, todayISO, weekdayOf, partLabels } from './scheduler.js';
import { sanitizeState } from './storage.js';

const APP_ID = 'edital-planner-pages';
export const WEEKDAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const formatDate = (iso) => iso.split('-').reverse().join('/');

export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

export function describeItem(item, labels) {
  if (item.type === 'review') {
    const when = item.interval === 1 ? '24h' : `${item.interval}d`;
    return `Revisão ${when}: ${item.topic}`;
  }
  const part = labels.get(item.id);
  return part ? `${item.topic} (${part})` : item.topic;
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- iCalendar (RFC 5545) ---------- */

const escapeIcs = (value) =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Linhas com no máximo 75 octetos; continuações começam com um espaço.
function fold(line) {
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

/** Um evento de dia inteiro por data de estudo, com os assuntos na descrição. */
export function buildIcs(items, now = new Date()) {
  const labels = partLabels(items);
  const days = new Map();
  for (const item of items) {
    if (!days.has(item.date)) days.set(item.date, []);
    days.get(item.date).push(item);
  }

  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const compact = (iso) => iso.replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${APP_ID}//PT-BR`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const [date, list] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const minutes = list.reduce((sum, i) => sum + i.minutes, 0);
    const subjects = [...new Set(list.map((i) => i.subject))].join(', ');
    const details = list
      .map((i) => `${i.done ? '[x]' : '[ ]'} ${i.subject} - ${describeItem(i, labels)} (${formatDuration(i.minutes)})`)
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${date}@${APP_ID}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(date, 1))}`,
      `SUMMARY:${escapeIcs(`Estudo (${formatDuration(minutes)}): ${subjects}`)}`,
      `DESCRIPTION:${escapeIcs(details)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export function exportIcs(items) {
  download(`cronograma-${todayISO()}.ics`, buildIcs(items), 'text/calendar;charset=utf-8');
}

/* ---------- CSV ---------- */

function csvCell(value) {
  let cell = String(value);
  if (/^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`; // evita execução de fórmulas na planilha
  return /[;"\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

export function buildCsv(items) {
  const labels = partLabels(items);
  const rows = [['Data', 'Dia', 'Materia', 'Assunto', 'Horas', 'Status']];
  for (const item of items) {
    rows.push([
      formatDate(item.date),
      WEEKDAY_NAMES[weekdayOf(item.date)],
      item.subject,
      describeItem(item, labels),
      String(Math.round((item.minutes / 60) * 100) / 100).replace('.', ','),
      item.done ? 'Concluído' : 'Pendente',
    ]);
  }
  return rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
}

export function exportCsv(items) {
  // O BOM faz o Excel reconhecer a acentuação.
  download(`cronograma-${todayISO()}.csv`, `\ufeff${buildCsv(items)}`, 'text/csv;charset=utf-8');
}

/* ---------- Backup JSON ---------- */

export function exportBackup(state) {
  const payload = { app: APP_ID, version: 1, exportedAt: new Date().toISOString(), state };
  download(`backup-${APP_ID}-${todayISO()}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

export async function readBackup(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  if (data?.app !== APP_ID || typeof data.state !== 'object') {
    throw new Error('Este arquivo não é um backup do Edital Planner.');
  }
  return sanitizeState(data.state);
}

export function exportMarkdown(content) {
  download(`cronograma-${todayISO()}.md`, content, 'text/markdown;charset=utf-8');
}

export const printSchedule = () => window.print();
