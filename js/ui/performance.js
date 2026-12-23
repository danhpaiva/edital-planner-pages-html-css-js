// Aba de desempenho: progresso por matéria e simulados.
import { todayISO } from '../scheduler.js';
import { formatDate, formatDuration } from '../exporter.js';
import { $, el, notify } from './dom.js';
import { state, persist } from './store.js';
import { subjectColors } from './colors.js';

export function renderSubjectsProgress() {
  const rows = [...subjectColors()].map(([name, color]) => {
    const study = state.schedule.filter((i) => i.subject === name && i.type === 'study');
    const total = study.reduce((sum, i) => sum + i.minutes, 0);
    const done = study.reduce((sum, i) => sum + (i.done ? i.minutes : 0), 0);
    const percent = total ? Math.floor((done / total) * 100) : 0;
    const row = el('div', { className: 'subject' },
      el('div', { className: 'subject__head' },
        el('strong', { textContent: name }),
        el('span', { textContent: `${percent}% (${formatDuration(done)} de ${formatDuration(total)})` })),
      el('progress', { max: 100, value: percent, ariaLabel: name }));
    row.style.setProperty('--subject', color);
    return row;
  });
  $('#subjects-progress').replaceChildren(
    ...(rows.length ? rows : [el('p', { className: 'hint', textContent: 'Gere um cronograma para acompanhar cada matéria.' })])
  );
}

/* ---------- Simulados ---------- */

// Nota de corte do edital pronto: 50% dos pontos da prova objetiva.
// Alguns editais fixam a nota mínima; nos demais, vale metade dos pontos.
const cutOf = () => state.exam.minTotal ?? objectiveMax() / 2;

const objectiveMax = () =>
  state.exam.parts.filter((p) => !p.essay).reduce((sum, p) => sum + p.questions * p.points, 0);

export function renderMocks() {
  const { exam, mocks } = state;
  $('#mock-form').hidden = !exam;
  $('#mock-empty').hidden = Boolean(exam);
  if (exam) {
    const byArea = exam.parts.filter((p) => p.min !== null && p.min !== undefined)
      .map((p) => `${p.min} em ${p.name.toLowerCase()}`);
    $('#mock-rule').textContent = [
      exam.name + '.',
      `Nota mínima: ${cutOf()} de ${objectiveMax()} pontos na objetiva.`,
      byArea.length ? `Mínimos por área: ${byArea.join(', ')}.` : '',
      exam.penalty ? 'Prova de certo ou errado: cada erro desconta 1 ponto.' : '',
      exam.noZero ? 'Zerar qualquer disciplina também elimina.' : '',
      exam.minShare ? `Menos de ${Math.round(exam.minShare * 100)}% em qualquer disciplina também elimina.` : '',
    ].filter(Boolean).join(' ');
    $('#mock-fields').replaceChildren(
      ...exam.parts.flatMap((part, index) => {
        if (exam.penalty && !part.essay) {
          return ['acertos', 'erros'].map((kind) => {
            const input = el('input', { type: 'number', min: '0', max: String(part.questions), step: '1' });
            input.dataset.part = String(index);
            input.dataset.kind = kind;
            return el('label', { className: 'field' }, el('span', { textContent: `${part.name}: ${kind} (até ${part.questions})` }), input);
          });
        }
        const max = part.essay ? part.points : part.questions;
        const input = el('input', { type: 'number', min: '0', max: String(max), step: part.essay ? '0.5' : '1' });
        input.dataset.part = String(index);
        const label = part.essay
          ? `${part.name}: nota (0 a ${max})`
          : `${part.name}: acertos (0 a ${max}, ${part.points} pts cada)`;
        return el('label', { className: 'field' }, el('span', { textContent: label }), input);
      })
    );
  }
  $('#mock-history').replaceChildren(
    ...[...mocks].reverse().map((mock) => {
      const passed = mock.score >= (mock.cut ?? mock.max / 2) && !mock.zeroed;
      const essay = mock.essay === null ? '' : `, redação ${mock.essay}`;
      return el('li', { className: passed ? 'is-pass' : 'is-fail' },
        el('span', { textContent: formatDate(mock.date) }),
        el('strong', { textContent: `${mock.score} / ${mock.max}` }),
        el('span', { textContent: `${passed ? 'Acima do corte' : mock.zeroed ? 'Não atingiu o mínimo de uma disciplina' : 'Abaixo do corte'}${essay}` }));
    })
  );
}

function handleMock(event) {
  event.preventDefault();
  let score = 0;
  let essay = null;
  let zeroed = false;
  if ([...document.querySelectorAll('#mock-fields input')].every((input) => input.value === '')) {
    notify('Preencha os acertos antes de registrar o simulado.', 'error');
    return;
  }
  const byPart = new Map(); // pontos líquidos de cada parte
  for (const input of document.querySelectorAll('#mock-fields input')) {
    const part = state.exam.parts[Number(input.dataset.part)];
    if (!input.checkValidity()) {
      notify(`Valor inválido em ${part.name}.`, 'error');
      input.focus();
      return;
    }
    if (part.essay) essay = input.value === '' ? null : Number(input.value);
    else {
      const sign = input.dataset.kind === 'erros' ? -1 : 1;
      const previous = byPart.get(part) ?? { net: 0, answered: 0 };
      byPart.set(part, { net: previous.net + sign * Number(input.value), answered: previous.answered + Number(input.value) });
    }
  }
  for (const [part, { net, answered }] of byPart) {
    if (answered > part.questions) {
      notify(`Em ${part.name}, acertos mais erros passam de ${part.questions}.`, 'error');
      return;
    }
    score += net * part.points;
    if ((state.exam.noZero && net <= 0) || net < (state.exam.minShare ?? 0) * part.questions || net * part.points < (part.min ?? -Infinity)) {
      zeroed = true;
    }
  }
  state.mocks.push({ date: todayISO(), score, max: objectiveMax(), essay, zeroed, cut: cutOf() });
  persist();
  renderMocks();
  notify(`Simulado registrado: ${score} de ${objectiveMax()} pontos.`, 'success');
}

export function init() {
  $('#mock-form').addEventListener('submit', handleMock);
}
