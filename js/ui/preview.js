// Prévia do plano, atualizada enquanto o usuário ajusta a rotina.
import { estimatePlan, todayISO } from '../scheduler.js';
import { suggestRoutine, recommendRoutine } from '../routine.js';
import { formatDate, formatDuration } from '../exporter.js';
import { $, el, notify } from './dom.js';
import { state, persist } from './store.js';
import { currentSubjects, onSubjectsChanged } from './subjects.js';
import { fillSettings, readSettings } from './settings.js';
import { renderCountdown } from './schedule.js';

export function renderPreview() {
  const box = $('#plan-preview');
  const subjects = currentSubjects();
  if (!subjects.length || !state.settings.weekdays.length) {
    box.className = 'preview-box';
    box.replaceChildren(el('p', {
      textContent: subjects.length ? 'Marque ao menos um dia de estudo.' : 'Adicione o edital para ver uma prévia do plano.',
    }));
    return;
  }

  let plan;
  try {
    plan = estimatePlan(subjects, state.settings);
  } catch (error) {
    box.className = 'preview-box preview-box--warn';
    box.replaceChildren(el('p', { textContent: error.message }));
    return;
  }

  const totals = `${formatDuration(plan.minutes)} de estudo em ${plan.days} dia(s), terminando em ${formatDate(plan.end)}.`;
  const verdict = plan.past
    ? `A prova deste edital foi em ${formatDate(state.settings.examDate)}. O plano sai sem prazo.`
    : plan.fits === null
    ? 'Informe a data da prova para saber se dá tempo.'
    : plan.fits
      ? `Cabe antes da prova (${formatDate(state.settings.examDate)}).`
      : `Não cabe antes da prova (${formatDate(state.settings.examDate)}).`;

  const routine = plan.past ? null : suggestRoutine(subjects, state.settings);
  box.className = `preview-box preview-box--${plan.fits === false ? 'warn' : 'ok'}`;
  box.replaceChildren(...[
    el('strong', { textContent: verdict }),
    el('p', { textContent: totals }),
    ...(routine ? routineNodes(routine) : []),
  ]);
}

const DAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const daysLabel = (weekdays) => (weekdays.length === 7
  ? 'todos os dias'
  : [...weekdays].sort((a, b) => (a || 7) - (b || 7)).map((d) => DAY_NAMES[d]).join(', '));
const hoursLabel = (hours) => `${String(hours).replace('.', ',')}h`;

const TITLES = { hours: 'Estudar mais por dia', days: 'Estudar em mais dias', topic: 'Estudo mais enxuto', both: 'Todos os dias e mais enxuto' };

function apply(option) {
  state.settings.weekdays = [...option.weekdays];
  state.settings.hoursPerDay = option.hoursPerDay;
  state.settings.weekendHours = option.weekendHours ?? null;
  state.settings.hoursPerTopic = option.hoursPerTopic;
  fillSettings();
  readSettings();
  persist();
  renderCountdown();
  renderPreview();
}

/** Carga de conteúdo novo, separando o fim de semana quando ele é diferente. */
function dayLoad({ weekdays, hoursPerDay, weekendHours }) {
  const split = weekendHours && weekendHours !== hoursPerDay
    && weekdays.some((d) => d === 0 || d === 6) && weekdays.some((d) => d > 0 && d < 6);
  return split
    ? `${hoursLabel(hoursPerDay)} de conteúdo novo por dia na semana e ${hoursLabel(weekendHours)} no fim de semana`
    : `${hoursLabel(weekendHours && weekdays.every((d) => d === 0 || d === 6) ? weekendHours : hoursPerDay)} de conteúdo novo por dia`;
}

const loadLabel = ({ average, peak }) =>
  `Com as revisões: em média ${formatDuration(average)} por dia, chegando a ${formatDuration(peak)} nos dias mais cheios.`;

function optionNode(option) {
  const button = el('button', { type: 'button', className: 'btn', textContent: 'Usar esta rotina' });
  button.addEventListener('click', () => apply(option));
  return el('li', {},
    el('div', {},
      el('strong', { textContent: TITLES[option.kind] }),
      el('span', {
        textContent: `${dayLoad(option)} (${daysLabel(option.weekdays)}), `
          + `${formatDuration(Math.round(option.hoursPerTopic * 60))} por assunto. Termina em ${formatDate(option.end)}.`,
      }),
      el('span', { textContent: loadLabel(option.load) })),
    button);
}

function routineNodes(routine) {
  if (routine.fits) {
    return state.settings.autoReview ? [el('p', { textContent: loadLabel(routine.load) })] : [];
  }
  const missing = routine.missing.slice(0, 4).map((m) => `${m.subject} (${m.count})`).join(', ');
  const percent = Math.floor((routine.covered / routine.total) * 100);
  const nodes = [el('p', {
    textContent: `Com a rotina atual, você estuda ${routine.covered} de ${routine.total} assuntos (${percent}%) até a prova. `
      + `Ficam de fora, por matéria: ${missing}${routine.missing.length > 4 ? ' e outras' : ''}.`,
  })];
  if (routine.options.length) {
    const margin = routine.reserveDays
      ? `deixando ${routine.reserveDays} dia(s) livres antes da prova`
      : 'sem folga antes da prova';
    nodes.push(
      el('p', { textContent: `Para cobrir tudo, ${margin}, escolha uma rotina:` }),
      el('ul', { className: 'routines' }, ...routine.options.map(optionNode)));
  } else {
    const first = routine.priority.length ? ` Priorize o que pesa mais: ${routine.priority.join(', ')}.` : '';
    nodes.push(el('p', {
      textContent: `Não há rotina de até 6h por dia que cubra o edital inteiro até a prova.${first}`,
    }));
  }
  return nodes;
}

// Rotinas prontas: os dias são fixos e as horas saem do mesmo cálculo da sugestão.
const PRESETS = {
  weekdays: { name: 'Segunda a sexta', weekdays: [1, 2, 3, 4, 5] },
  six: { name: 'Segunda a sábado', weekdays: [1, 2, 3, 4, 5, 6] },
  daily: { name: 'Todos os dias', weekdays: [1, 2, 3, 4, 5, 6, 0] },
  alternate: { name: 'Dia sim, dia não', weekdays: [1, 3, 5] },
  tuesdays: { name: 'Ter, Qui e Sáb', weekdays: [2, 4, 6] },
  weekend: { name: 'Só fim de semana', weekdays: [6, 0] },
  boost: { name: 'Fim de semana em dobro', weekdays: [1, 2, 3, 4, 5, 6, 0], weekendRatio: 2 },
};

// Um aviso de rotina por vez: o "Desfazer" de um aviso antigo voltaria a um estado que já passou.
let lastNotice = null;
function announce(...args) {
  lastNotice?.remove();
  lastNotice = notify(...args);
}

/** Preenche dias, horas e tempo por assunto (sugestão livre ou rotina pronta), com volta atrás. */
function suggest(preset = null) {
  readSettings();
  const { weekdays, hoursPerDay, weekendHours, hoursPerTopic, examDate } = state.settings;
  const restore = () => {
    $('#preset').value = '';
    apply({ weekdays, hoursPerDay, weekendHours, hoursPerTopic });
  };
  const undo = { label: 'Desfazer', run: restore };
  if (!preset) $('#preset').value = '';
  // Numa rotina pronta, os dias escolhidos valem mesmo quando não dá para calcular as horas.
  const keepDays = (reason) => {
    if (!preset) return announce(reason, 'error');
    apply({ weekdays: preset.weekdays, hoursPerDay, weekendHours, hoursPerTopic });
    return announce(`${preset.name}: marquei os dias. ${reason}`, 'error', undo);
  };

  const subjects = currentSubjects();
  if (!subjects.length) return keepDays('Carregue o edital ou digite as matérias para eu calcular as horas.');
  if (!examDate || examDate <= todayISO()) {
    $('#exam-date').focus();
    return keepDays('Informe a data da prova, ainda no futuro, para eu calcular as horas.');
  }
  const option = recommendRoutine(subjects, state.settings, todayISO(), preset?.weekdays, preset?.weekendRatio);
  if (!option) return keepDays('Não há rotina de até 6h por dia que cubra tudo até a prova. Veja no quadro o que fica de fora.');

  apply(option);
  return announce(
    `${preset?.name ?? 'Rotina preenchida'}: ${dayLoad(option)} `
      + `(${daysLabel(option.weekdays)}), ${formatDuration(Math.round(option.hoursPerTopic * 60))} por assunto.`,
    'success',
    undo
  );
}

export function init() {
  $('#suggest-routine').addEventListener('click', () => suggest());
  // Horas de fim de semana sem sábado nem domingo marcados seriam ignoradas: marca os dois.
  // Este aviso ao campo chega antes do aviso ao formulário, que então já lê os dias marcados.
  $('#weekend-hours').addEventListener('change', (event) => {
    const weekend = [...document.querySelectorAll('#weekdays input')].filter((i) => ['0', '6'].includes(i.value));
    if (event.target.value === '' || weekend.some((i) => i.checked)) return;
    for (const input of weekend) input.checked = true;
    notify('Marquei sábado e domingo como dias de estudo.');
  });
  $('#preset').addEventListener('change', (event) => {
    const preset = PRESETS[event.target.value];
    if (preset) suggest(preset);
  });
  onSubjectsChanged(renderPreview);
  $('#settings-form').addEventListener('change', (event) => {
    if (event.target !== $('#preset')) $('#preset').value = '';
    renderPreview();
  });
}
