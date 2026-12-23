// Tela de colagem por matéria: a pessoa escolhe os trechos do edital, o site separa os assuntos.
import { topicsFromPaste, planFromPaste } from '../edital/paste.js';
import { PASTE_KEY, isValidDate } from '../storage.js';
import { $, el, notify } from './dom.js';
import { applyPlan } from './importer.js';

const emptyDraft = () => ({ cargo: '', examDate: '', noZero: false, subjects: [] });
let draft = emptyDraft();

// O rascunho sobrevive a um recarregamento: colar dez matérias de novo seria penoso.
function loadDraft() {
  try {
    const stored = JSON.parse(localStorage.getItem(PASTE_KEY) ?? 'null');
    return Array.isArray(stored?.subjects) ? { ...emptyDraft(), ...stored } : emptyDraft();
  } catch (error) {
    console.warn(error);
    return emptyDraft();
  }
}

function saveDraft() {
  try {
    localStorage.setItem(PASTE_KEY, JSON.stringify(draft));
  } catch (error) {
    console.warn(error);
  }
}

const size = (s) => [
  `${topicsFromPaste(s.text).length} assunto(s)`,
  s.questions && `${s.questions} questão(ões)`,
  s.points && `${String(s.points).replace('.', ',')} ponto(s)`,
  s.essay && 'discursiva',
].filter(Boolean).join(', ');

function subjectItem(subject, index) {
  const edit = el('button', { type: 'button', className: 'btn', textContent: 'Editar' });
  const remove = el('button', { type: 'button', className: 'btn', textContent: 'Remover' });
  edit.addEventListener('click', () => {
    // Volta para o formulário; sai da lista até ser adicionada de novo.
    fillForm(subject);
    draft.subjects.splice(index, 1);
    saveDraft();
    render();
  });
  remove.addEventListener('click', () => {
    draft.subjects.splice(index, 1);
    saveDraft();
    render();
  });
  return el('li', {},
    el('div', { className: 'review__head' },
      el('strong', { textContent: subject.name }),
      el('span', { textContent: size(subject) })),
    el('details', {},
      el('summary', { textContent: 'Ver assuntos' }),
      el('ol', {}, ...topicsFromPaste(subject.text).map((t) => el('li', { textContent: t })))),
    el('div', { className: 'buttons' }, edit, remove));
}

function render() {
  $('#paste-list').replaceChildren(...draft.subjects.map(subjectItem));
  $('#paste-apply').disabled = !draft.subjects.length;
}

function fillForm({ name = '', questions = '', points = '', essay = false, text = '' } = {}) {
  $('#paste-subject').value = name;
  $('#paste-questions').value = questions ?? '';
  $('#paste-points').value = points ?? '';
  $('#paste-essay').checked = essay;
  $('#paste-text').value = text;
  countTopics();
}

function countTopics() {
  const count = topicsFromPaste($('#paste-text').value).length;
  $('#paste-count').textContent = count ? `${count} assunto(s) serão criados.` : '';
}

function addSubject() {
  const name = $('#paste-subject').value.trim();
  const text = $('#paste-text').value;
  if (!name || !topicsFromPaste(text).length) {
    notify('Informe o nome da matéria e cole o texto dos assuntos.', 'error');
    return;
  }
  const number = (selector) => Number($(selector).value) || null;
  const subject = {
    name, text, questions: number('#paste-questions'), points: number('#paste-points'), essay: $('#paste-essay').checked,
  };
  // Mesmo nome é a mesma matéria: o texto se soma (conteúdo comum + conteúdo da área).
  const same = draft.subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (same) Object.assign(same, subject, { name: same.name, text: `${same.text}\n${text}`, questions: subject.questions ?? same.questions, points: subject.points ?? same.points });
  else draft.subjects.push(subject);
  saveDraft();
  fillForm();
  render();
  $('#paste-subject').focus();
}

function readHeader() {
  draft.cargo = $('#paste-cargo').value.trim();
  const date = $('#paste-date').value;
  draft.examDate = isValidDate(date) ? date : '';
  draft.noZero = $('#paste-nozero').checked;
  saveDraft();
}

function open() {
  draft = loadDraft();
  $('#paste-cargo').value = draft.cargo;
  $('#paste-date').value = draft.examDate;
  $('#paste-nozero').checked = draft.noZero;
  render();
  $('#paste-dialog').showModal();
}

async function apply() {
  readHeader();
  if ($('#paste-text').value.trim()) {
    notify('Há um texto ainda não adicionado: clique em "Adicionar matéria" ou apague-o.', 'error');
    return;
  }
  const plan = planFromPaste(draft);
  $('#paste-dialog').close();
  await applyPlan(plan, draft.cargo || 'Meu cargo');
}

export function init() {
  $('#open-paste').addEventListener('click', open);
  $('#paste-add').addEventListener('click', addSubject);
  $('#paste-apply').addEventListener('click', apply);
  $('#paste-close').addEventListener('click', () => $('#paste-dialog').close());
  $('#paste-text').addEventListener('input', countTopics);
  for (const id of ['#paste-cargo', '#paste-date', '#paste-nozero']) $(id).addEventListener('change', readHeader);
}
