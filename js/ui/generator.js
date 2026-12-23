// Geração do cronograma a partir do formulário.
import { generateSchedule } from '../scheduler.js';
import { suggestRoutine } from '../routine.js';
import { $, notify, confirmAction } from './dom.js';
import { state, persist } from './store.js';
import { currentSubjects } from './subjects.js';
import { readSettings } from './settings.js';
import { renderSchedule, renderCountdown } from './schedule.js';
import { showTab } from './tabs.js';

async function handleGenerate(event) {
  event.preventDefault();
  readSettings();
  if (!state.settings.weekdays.length) {
    notify('Selecione ao menos um dia da semana.', 'error');
    return;
  }
  let schedule;
  let routine;
  try {
    schedule = generateSchedule(currentSubjects(), state.settings);
    routine = suggestRoutine(currentSubjects(), state.settings);
  } catch (error) {
    notify(error.message, 'error');
    return;
  }
  // Uma rotina curta demais só é gerada se a pessoa souber o que vai ficar de fora.
  if (routine && !routine.fits) {
    const ok = await confirmAction(
      `Com essa rotina, ${routine.total - routine.covered} de ${routine.total} assuntos ficam para depois da prova. `
        + 'Cancele para ver as rotinas sugeridas acima do botão.',
      'Gerar mesmo assim'
    );
    if (!ok) return;
  }
  if (state.schedule.some((i) => i.done)) {
    const ok = await confirmAction(
      'Gerar um novo cronograma apaga o progresso atual. Se quiser guardá-lo, cancele e exporte um backup.',
      'Substituir'
    );
    if (!ok) return;
  }
  state.schedule = schedule;
  persist();
  renderSchedule();
  showTab('schedule');
  $('main').scrollIntoView({ behavior: 'smooth' });
  notify('Cronograma gerado!', 'success');
}

export function init() {
  $('#settings-form').addEventListener('submit', handleGenerate);
  $('#settings-form').addEventListener('change', () => { readSettings(); persist(); renderCountdown(); });
}
