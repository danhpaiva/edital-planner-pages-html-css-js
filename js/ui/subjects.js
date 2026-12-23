// Campos de revisão de matérias e assuntos (entrada manual).
import { readFile, buildSubjects, asSubjectBlock, normalize } from '../parser.js';
import { $, el, bindDropZone } from './dom.js';
import { state, persist, persistSoon } from './store.js';

// A lista detectada e a prévia pedem o mesmo resultado; interpretar o texto uma vez basta.
let parsed = { key: null, subjects: [] };
export function currentSubjects() {
  const key = [state.subjectsText, state.topicsText, state.topicsSubject].join('\u0000');
  if (key !== parsed.key) {
    parsed = { key, subjects: buildSubjects(state.subjectsText, state.topicsText, state.topicsSubject) };
  }
  return parsed.subjects;
}

// Textos grandes são recalculados numa pausa da digitação, não a cada tecla.
const LARGE_TEXT = 4000;
let pendingRender;
function renderSoon(length) {
  clearTimeout(pendingRender);
  if (length < LARGE_TEXT) renderDetected();
  else pendingRender = setTimeout(renderDetected, 200);
}

let changed = () => {};
/** Registra quem precisa saber quando as matérias mudam. */
export const onSubjectsChanged = (listener) => { changed = listener; };

export function renderDetected() {
  const subjects = currentSubjects();
  const topicCount = subjects.reduce((sum, s) => sum + s.topics.length, 0);
  $('#detected-summary').textContent = subjects.length
    ? `Detectado: ${subjects.length} matéria(s) e ${topicCount} assunto(s). Clique para conferir.`
    : 'Nenhuma matéria detectada ainda.';
  $('#detected-list').replaceChildren(
    ...subjects.map((s) =>
      el('li', {},
        el('strong', { textContent: s.weight ? `${s.name} (peso ${s.weight})` : s.name }),
        el('span', { textContent: s.topics.length ? `: ${s.topics.join(' • ')}` : ' (sem assuntos)' }))
    )
  );

  // Opções de vínculo baseadas nas matérias do primeiro campo.
  const names = buildSubjects(state.subjectsText).map((s) => s.name);
  const linked = names.find((n) => normalize(n) === normalize(state.topicsSubject)) ?? '';
  state.topicsSubject = linked;
  $('#topics-subject').replaceChildren(
    el('option', { value: '', textContent: 'Detectar automaticamente' }),
    ...names.map((name) => el('option', { value: name, textContent: name }))
  );
  $('#topics-subject').value = linked;
  changed();
}

async function handleUpload(file, target) {
  if (!file) return;
  const status = $(`#${target}-status`);
  status.textContent = 'Lendo arquivo...';
  status.className = 'status';
  try {
    const content = await readFile(file);
    if (target === 'subjects') {
      state.subjectsText = content;
    } else if (state.topicsSubject) {
      const block = asSubjectBlock(state.topicsSubject, content);
      state.topicsText = [state.topicsText.trim(), block].filter(Boolean).join('\n');
      state.topicsSubject = '';
    } else {
      state.topicsText = content;
    }
    $('#subjects-text').value = state.subjectsText;
    $('#topics-text').value = state.topicsText;
    status.textContent = `"${file.name}" carregado. Revise o texto abaixo antes de gerar.`;
    status.className = 'status status--ok';
    renderDetected();
    persist();
  } catch (error) {
    console.warn(error);
    status.textContent = error.message || 'Não foi possível ler o arquivo.';
    status.className = 'status status--error';
  }
}

export function init() {
  for (const target of ['subjects', 'topics']) {
    $(`#${target}-file`).addEventListener('change', (e) => {
      const [file] = e.target.files;
      e.target.value = '';
      if (file) handleUpload(file, target);
    });
    bindDropZone($(`[data-drop="${target}"]`), ([file]) => handleUpload(file, target));
    $(`#${target}-text`).addEventListener('input', (e) => {
      state[`${target}Text`] = e.target.value;
      renderSoon(e.target.value.length);
      persistSoon();
    });
  }
  $('#topics-subject').addEventListener('change', (e) => {
    state.topicsSubject = e.target.value;
    renderDetected();
    persist();
  });
}
