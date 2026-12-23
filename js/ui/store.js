// Estado da aplicação: fonte única, persistida no localStorage.
import { loadState, saveState } from '../storage.js';
import { notify } from './dom.js';

export let state = loadState();

let refresh = () => {};
/** Registra quem redesenha a tela quando o estado é substituído por inteiro. */
export const onStateReplaced = (listener) => { refresh = listener; };
export const redraw = () => refresh();
export function replaceState(next) {
  state = next;
}

let storageWarned = false;
export function persist() {
  if (!saveState(state) && !storageWarned) {
    storageWarned = true;
    notify('O navegador não permitiu salvar os dados. Exporte um backup para não perder o progresso.', 'error');
  }
}

let saveTimer;
export function persistSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 300);
}
window.addEventListener('pagehide', persist);
