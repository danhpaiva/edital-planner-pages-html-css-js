// Exportações, backup e limpeza dos dados.
import { exportIcs, exportCsv, exportBackup, exportMarkdown, readBackup, printSchedule } from '../exporter.js';
import { defaultState, clearState } from '../storage.js';
import { $, notify, confirmAction } from './dom.js';
import { state, persist, replaceState, redraw } from './store.js';
import { toMarkdown, fromMarkdown } from '../markdown.js';
import { showTab } from './tabs.js';

async function handleImport(event) {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    const imported = await readBackup(file);
    const ok = await confirmAction('Importar o backup substitui todos os dados atuais.', 'Importar');
    if (!ok) return;
    replaceState(imported);
    persist();
    redraw();
    notify('Backup importado com sucesso.', 'success');
  } catch (error) {
    notify(error.message, 'error');
  }
}

const describe = (schedule) => `${schedule.length} item(ns), ${schedule.filter((i) => i.done).length} concluído(s)`;

async function handleMarkdown(event) {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Arquivo muito grande (limite de 5 MB).');
    const { state: next, warnings } = fromMarkdown(await file.text(), state);
    const message = [`Arquivo: ${describe(next.schedule)}.`];
    if (state.schedule.length) message.push(`Cronograma atual, que será substituído: ${describe(state.schedule)}.`);
    if (warnings.length) {
      message.push(`${warnings.length} aviso(s):`, ...warnings.slice(0, 5));
      if (warnings.length > 5) message.push('...');
    }
    if (!(await confirmAction(message.join('\n'), 'Importar'))) return;
    replaceState(next);
    persist();
    redraw();
    showTab('schedule');
    notify('Cronograma importado do .md.', 'success');
  } catch (error) {
    notify(error.message, 'error');
  }
}

async function handleClear() {
  const ok = await confirmAction('Apagar matérias, configurações, cronograma e progresso deste navegador?', 'Apagar tudo');
  if (!ok) return;
  clearState();
  replaceState(defaultState());
  redraw();
  notify('Dados apagados.');
}

export function init() {
  $('#export-pdf').addEventListener('click', printSchedule);
  $('#export-ics').addEventListener('click', () => exportIcs(state.schedule));
  $('#export-csv').addEventListener('click', () => exportCsv(state.schedule));
  $('#export-md').addEventListener('click', () => exportMarkdown(toMarkdown(state)));
  $('#import-md').addEventListener('click', () => $('#import-md-file').click());
  $('#import-md-file').addEventListener('change', handleMarkdown);
  $('#export-json').addEventListener('click', () => exportBackup(state));
  $('#import-json').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', handleImport);
  $('#clear-data').addEventListener('click', handleClear);
}
