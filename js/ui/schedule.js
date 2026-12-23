// Aba do cronograma: resumo, cartões, conclusão, reagendamento e contagem regressiva.
import {
  reschedule, setDone, summarize, partLabels, todayISO, weekdayOf, examPace, weekStart, addDays,
} from '../scheduler.js';
import { formatDate, formatDuration, describeItem, WEEKDAY_NAMES } from '../exporter.js';
import { $, el, notify } from './dom.js';
import { state, persist } from './store.js';
import { subjectColors } from './colors.js';
import { renderSubjectsProgress } from './performance.js';
import { readSettings } from './settings.js';

function renderSummary() {
  const s = summarize(state.schedule);
  const stats = [
    ['Concluído', `${s.percent}%`],
    ['Início', formatDate(s.start)],
    ['Fim previsto', formatDate(s.end)],
    ['Dias de estudo', String(s.days)],
    ['Carga horária', formatDuration(s.minutes)],
  ];
  $('#summary').replaceChildren(
    ...stats.map(([label, value]) =>
      el('div', { className: 'stat' },
        el('span', { className: 'stat__label', textContent: label }),
        el('strong', { className: 'stat__value', textContent: value }))
    )
  );
  $('#progress').value = s.percent;
  const reviews = s.reviewsTotal ? `. Revisões: ${s.reviewsDone} de ${s.reviewsTotal}` : '';
  $('#progress-label').textContent =
    `${s.percent}% concluído (${s.studyDone} de ${s.studyTotal} blocos de estudo)${reviews}`;
}

function renderCard(item, labels, today, colors) {
  const late = !item.done && item.date < today;
  const checkbox = el('input', { type: 'checkbox', checked: item.done });
  checkbox.dataset.id = item.id;
  const card = el('label', {
    className: ['card', `card--${item.type}`, item.done && 'is-done', late && 'is-late']
      .filter(Boolean).join(' '),
  },
    checkbox,
    el('span', { className: 'card__body' },
      el('span', { className: 'card__meta', textContent: `${formatDate(item.date)}, ${WEEKDAY_NAMES[weekdayOf(item.date)]}` }),
      el('strong', { className: 'card__subject', textContent: item.subject }),
      el('span', { className: 'card__topic', textContent: describeItem(item, labels) }),
      el('span', { className: 'card__time', textContent: `${formatDuration(item.minutes)}${item.done ? ', feito' : late ? ', atrasado' : ''}` }))
  );
  card.style.setProperty('--subject', colors.get(item.subject));
  return card;
}

const groupBy = (items, keyOf) => {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
};

const shortDate = (iso) => formatDate(iso).slice(0, 5);

// Semanas que o usuário abriu ou fechou à mão continuam como ele deixou.
const openWeeks = new Map();

/** O que fazer agora: pendências de hoje e atrasadas ou, sem elas, o próximo dia. */
function renderToday(labels, today, colors) {
  const pending = state.schedule.filter((i) => !i.done);
  let items = pending.filter((i) => i.date <= today);
  let title = 'Para hoje';
  if (!items.length && pending.length) {
    const next = pending.map((i) => i.date).sort()[0];
    items = pending.filter((i) => i.date === next);
    title = `Nada pendente hoje. Próximo: ${WEEKDAY_NAMES[weekdayOf(next)]}, ${formatDate(next)}`;
  }
  const late = items.filter((i) => i.date < today).length;

  const rows = items.map((item) => {
    const checkbox = el('input', { type: 'checkbox', checked: item.done });
    checkbox.dataset.id = item.id;
    const row = el('label', { className: 'today__item' }, checkbox,
      el('span', {},
        el('strong', { textContent: item.subject }),
        el('span', { textContent: `${describeItem(item, labels)} (${formatDuration(item.minutes)}${item.date < today ? ', atrasado' : ''})` })));
    row.style.setProperty('--subject', colors.get(item.subject));
    return row;
  });

  $('#today').replaceChildren(
    el('h3', { textContent: pending.length ? title : 'Tudo concluído. Parabéns!' }),
    ...rows,
    ...(late ? [el('p', { className: 'hint', textContent: `${late} item(ns) atrasado(s). Use "Reagendar" para redistribuir.` })] : []));
}

function renderDay(date, items, labels, today, colors) {
  const total = items.reduce((sum, i) => sum + i.minutes, 0);
  const title = `${WEEKDAY_NAMES[weekdayOf(date)]}, ${formatDate(date)}${date === today ? ' (hoje)' : ''}`;
  return el('section', {
    className: ['day', date === today && 'day--today', items.every((i) => i.done) && 'day--done']
      .filter(Boolean).join(' '),
  },
    el('h3', {}, el('span', { textContent: title }), el('small', { textContent: formatDuration(total) })),
    // Cabeçalho visual das colunas; cada linha já é lida por inteiro pelo leitor de tela.
    el('div', { className: 'day__head', ariaHidden: 'true' },
      el('div', {}, ...['Assunto', 'Matéria', 'Tempo'].map((name) => el('span', { textContent: name })))),
    el('div', { className: 'day__cards' }, ...items.map((i) => renderCard(i, labels, today, colors))));
}

export function renderSchedule() {
  const hasSchedule = state.schedule.length > 0;
  $('#schedule-section').hidden = !hasSchedule;
  $('[data-empty]').hidden = hasSchedule;
  renderCountdown();
  renderSubjectsProgress();
  document.querySelectorAll('[data-needs-schedule]').forEach((b) => { b.disabled = !hasSchedule; });
  if (!hasSchedule) {
    openWeeks.clear();
    $('#schedule').replaceChildren();
    $('#today').replaceChildren();
    return;
  }

  renderSummary();
  const labels = partLabels(state.schedule);
  const today = todayISO();
  const colors = subjectColors();
  renderToday(labels, today, colors);

  const weeks = groupBy(state.schedule, (i) => weekStart(i.date));
  // Abre a semana atual; se não houver, a primeira com algo pendente.
  const current = weeks.find(([start]) => start === weekStart(today))
    ?? weeks.find(([, items]) => items.some((i) => !i.done))
    ?? weeks[0];

  $('#schedule').replaceChildren(
    ...weeks.map(([start, items]) => {
      const done = items.filter((i) => i.done).length;
      const total = items.reduce((sum, i) => sum + i.minutes, 0);
      const week = el('details', {
        className: ['week', done === items.length && 'week--done'].filter(Boolean).join(' '),
        open: openWeeks.get(start) ?? start === current[0],
      },
        el('summary', {},
          el('strong', { textContent: `Semana de ${shortDate(start)} a ${shortDate(addDays(start, 6))}` }),
          el('span', { textContent: `${done} de ${items.length} feitos, ${formatDuration(total)} no total` })));
      // Os cartões só são criados quando a semana é aberta: um plano longo tem milhares de elementos.
      week.fill = () => {
        if (week.filled) return;
        week.filled = true;
        week.append(...groupBy(items, (i) => i.date).map(([date, list]) => renderDay(date, list, labels, today, colors)));
      };
      if (week.open) week.fill();
      week.addEventListener('toggle', () => {
        openWeeks.set(start, week.open);
        if (week.open) week.fill();
      });
      return week;
    })
  );
}

// O PDF precisa do cronograma inteiro: abre as semanas só durante a impressão.
let closedForPrint = [];
function beforePrint() {
  closedForPrint = [...document.querySelectorAll('.week')].filter((week) => !week.open);
  // O evento "toggle" é assíncrono; a impressão precisa do conteúdo já.
  closedForPrint.forEach((week) => {
    week.fill();
    week.open = true;
  });
}
function afterPrint() {
  closedForPrint.forEach((week) => { week.open = false; });
  closedForPrint = [];
}

export function renderCountdown() {
  const { examDate, weekdays } = state.settings;
  const today = todayISO();
  const box = $('#countdown');
  box.hidden = !examDate || examDate < today;
  if (box.hidden) return;

  const pace = examPace(state.schedule, weekdays, examDate, today);
  $('#countdown-verb').textContent = pace.daysToExam === 1 ? 'Falta' : 'Faltam';
  $('#countdown-days').textContent = pace.daysToExam;
  $('#countdown-unit').textContent = pace.daysToExam === 1 ? 'dia' : 'dias';
  $('#countdown-title').textContent = `para a prova em ${formatDate(examDate)}`;

  let message = `${pace.daysLeft} dia(s) de estudo até lá. Gere o cronograma para ver se o conteúdo cabe.`;
  if (state.schedule.length) {
    // Este número não inclui revisões nem folga: o texto diz isso para não competir com a rotina sugerida.
    const needed = pace.perDay === null ? '' : ` Só o conteúdo novo pede ${formatDuration(pace.perDay)} por dia de estudo, sem contar revisões.`;
    message = pace.fits
      ? `O conteúdo cabe antes da prova.${needed}`
      : `Atenção: o cronograma passa da data da prova.${needed} Ajuste as horas e gere de novo.`;
  }
  $('#countdown-pace').textContent = message;
}

function handleCheck(event) {
  const { id } = event.target.dataset;
  if (!id) return;
  const done = event.target.checked;
  const result = setDone(state.schedule, id, done, state.settings);
  state.schedule = result.items;
  const fromToday = event.currentTarget?.id === 'today';
  persist();
  renderSchedule();
  // Mantém o foco onde o usuário estava; na lista de hoje o item marcado sai, então vai ao próximo.
  const target = fromToday ? '#today input' : `#schedule input[data-id="${CSS.escape(id)}"]`;
  $(target)?.focus({ preventScroll: true });
  if (result.added) notify('Assunto concluído! Revisões agendadas para 24h, 7 dias e 30 dias.', 'success');
}

function handleReschedule() {
  readSettings();
  if (!state.settings.weekdays.length) {
    notify('Selecione ao menos um dia da semana.', 'error');
    return;
  }
  try {
    const { items, moved } = reschedule(state.schedule, state.settings);
    if (!moved) {
      notify('Não há itens pendentes de hoje ou atrasados para reagendar.');
      return;
    }
    const previous = state.schedule;
    state.schedule = items;
    persist();
    renderSchedule();
    notify(`${moved} item(ns) reagendado(s). Novo fim previsto: ${formatDate(summarize(items).end)}.`, 'success', {
      label: 'Desfazer',
      run: () => {
        state.schedule = previous;
        persist();
        renderSchedule();
      },
    });
  } catch (error) {
    notify(error.message, 'error');
  }
}

export function init() {
  $('#schedule').addEventListener('change', handleCheck);
  $('#today').addEventListener('change', handleCheck);
  window.addEventListener('beforeprint', beforePrint);
  window.addEventListener('afterprint', afterPrint);
  $('#reschedule').addEventListener('click', handleReschedule);
  $('#filter').addEventListener('change', (e) => { $('#schedule').dataset.filter = e.target.value; });
}
