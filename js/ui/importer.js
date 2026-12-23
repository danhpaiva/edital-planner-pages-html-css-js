// Importação do edital (vários arquivos) e edital de exemplo.
import { readFile } from '../parser.js';
import { analyzeDocuments, buildCargoPlan, titleCase, DOC_LABELS, USED_TYPES } from '../edital/index.js';
import { formatDate } from '../exporter.js';
import { reviewPlan } from '../edital/review.js';
import { openReview } from './review.js';
import { $, el, notify, confirmAction, bindDropZone } from './dom.js';
import { helpCard, fileProblem } from './import-help.js';
import { state, persist, redraw } from './store.js';

const PRESET_URL = '../../data/editais/santa-luzia-mg-01-2026-analista-sistemas.json';

const imported = new Map(); // nome do arquivo → texto extraído (só em memória)
let analysis = null;
let cargoPlan = null;

async function handleEditalFiles(files) {
  const status = $('#edital-status');
  const errors = [];
  for (const [index, file] of files.entries()) {
    status.className = 'status';
    status.textContent = `Lendo ${index + 1} de ${files.length}: ${file.name}...`;
    try {
      imported.set(file.name, await readFile(file));
    } catch (error) {
      console.warn(error);
      errors.push(`${file.name}: ${error.message}`);
    }
  }
  try {
    analysis = analyzeDocuments([...imported].map(([name, text]) => ({ name, text })));
  } catch (error) {
    console.warn(error);
    errors.push('Os arquivos foram abertos, mas não consegui interpretar o conteúdo.');
    analysis = { docs: [], cargos: [], problems: [] };
  }
  renderImport();
  const problem = fileProblem({ errors, analysis, texts: [...imported.values()] });
  $('#edital-help').replaceChildren(...(problem ? [helpCard(problem)] : []));
  status.textContent = errors.length ? errors.join(' ') : `${imported.size} arquivo(s) lido(s).`;
  status.className = `status status--${errors.length ? 'error' : 'ok'}`;
}

function cargoLabel(cargo) {
  const code = cargo.showCode ? ` (${cargo.localCode})` : '';
  const edital = cargo.edital ? `, edital ${cargo.edital}` : '';
  return `${titleCase(cargo.name)}${code}${edital}`;
}

function renderImport() {
  const docs = analysis?.docs ?? [];
  $('#edital-docs').replaceChildren(
    ...docs.map((doc) => {
      const annex = doc.annex ? `Anexo ${doc.annex}: ` : '';
      const version = doc.version ? ` (${doc.version}ª retificação)` : '';
      const label = doc.type === 'retificacao' ? `Retificação nº ${doc.version}` : annex + DOC_LABELS[doc.type] + version;
      let note = USED_TYPES.includes(doc.type) ? 'usado' : 'reconhecido, não usado';
      if (doc.outdated) note = 'ignorado: há versão mais nova';
      // Sem nenhum cargo reconhecido, nada foi de fato aproveitado.
      if (!doc.outdated && (doc.type === 'desconhecido' || !analysis.cargos.length)) note = 'não usado';
      // Com um .txt, o edital que o site não soube ler vira a base da comparação.
      const onlyTemplate = analysis.cargos.length && analysis.cargos.every((c) => c.contest.template);
      if (onlyTemplate && doc.type !== 'modelo' && !doc.outdated) note = 'usado para conferir o .txt';
      return el('li', {}, el('strong', { textContent: label }), el('span', { textContent: `${doc.file}, ${note}` }));
    })
  );

  const select = $('#cargo-select');
  const cargos = analysis?.cargos ?? [];
  $('#cargo-picker').hidden = !docs.length;
  select.replaceChildren(
    el('option', { value: '', textContent: cargos.length ? `Escolha entre ${cargos.length} cargos` : 'Nenhum cargo encontrado' }),
    ...cargos.map((c) => el('option', { value: String(c.code), textContent: cargoLabel(c) }))
  );
  select.disabled = !cargos.length;
  // Sem cargo, não há o que escolher: fica só o "Limpar arquivos".
  $('#cargo-field').hidden = !cargos.length;
  $('#apply-cargo').hidden = !cargos.length;
  previewCargo();
}

function previewCargo() {
  const code = Number($('#cargo-select').value);
  const box = $('#cargo-preview');
  let failure = false;
  try {
    cargoPlan = code ? buildCargoPlan(analysis, code) : null;
  } catch (error) {
    console.warn(error);
    cargoPlan = null;
    failure = true;
  }
  $('#apply-cargo').disabled = !cargoPlan;
  if (!cargoPlan) {
    box.replaceChildren(...(failure ? [helpCard({ title: 'Não consegui montar o plano deste cargo' })] : []));
    return;
  }
  box.replaceChildren(...[
    el('ul', { className: 'preview' },
      ...cargoPlan.subjects.map((s) => el('li', {},
        el('strong', { textContent: s.name }),
        el('span', {
          textContent: `${s.topics.length} assunto(s)${s.questions ? `, ${s.questions} questão(ões) × ${s.points} pts` : ''}`,
        })))),
    cargoPlan.examDate && el('p', { textContent: `Prova em ${formatDate(cargoPlan.examDate)}.` }),
    cargoPlan.enrollment && el('p', { textContent: `Inscrições: ${cargoPlan.enrollment}.` }),
    ...cargoPlan.warnings.map((w) => el('p', { className: 'warning', textContent: w })),
    cargoPlan.gaps.length && helpCard({ title: 'A leitura deste edital ficou incompleta', details: cargoPlan.gaps }),
    cargoPlan.attributions && el('details', {},
      el('summary', { textContent: 'Atribuições do cargo' }),
      el('p', { textContent: cargoPlan.attributions })),
  ].filter(Boolean));
}

/** Só monta o plano depois de a pessoa conferir a leitura. */
async function reviewAndApply() {
  if (!cargoPlan) return;
  const plan = cargoPlan;
  const code = Number($('#cargo-select').value);
  let report;
  try {
    report = reviewPlan(analysis, code, plan);
  } catch (error) {
    // A conferência é uma ajuda: se falhar, o plano continua disponível.
    console.warn(error);
    notify('Não consegui montar a conferência. Revise as matérias antes de gerar o cronograma.', 'error');
  }
  if (report && !(await openReview(report, plan.cargo.title))) return;
  await applyPlan(plan, plan.cargo.title);
}

/** Preenche os campos de revisão, a data da prova e o simulado. */
export async function applyPlan(plan, name) {
  if (state.subjectsText.trim() || state.topicsText.trim()) {
    const ok = await confirmAction('Substituir as matérias e assuntos atuais por este edital?', 'Substituir');
    if (!ok) return;
  }
  const weightOf = (s) => s.weight ?? (s.questions && s.points ? s.questions * s.points : null);
  // A redação sem nota não pode anular o peso das outras; sem peso próprio, ela recebe o tempo médio.
  const weighted = plan.subjects.filter((s) => !s.essay).every(weightOf);
  state.subjectsText = plan.subjects
    .map((s) => (weighted && weightOf(s) ? `${s.name} (peso ${weightOf(s)})` : s.name))
    .join('\n');
  state.topicsText = plan.subjects
    .filter((s) => s.topics.length)
    .map((s) => [`${s.name}:`, ...s.topics.map((t) => `  - ${t}`)].join('\n'))
    .join('\n');
  state.topicsSubject = '';
  state.settings.useWeights = true;
  if (plan.examDate) state.settings.examDate = plan.examDate;
  const parts = plan.parts ?? plan.subjects.filter((s) => s.questions && s.points)
    .map(({ name: part, questions, points, essay }) => ({ name: part, questions, points, essay }));
  state.exam = parts.length
    ? { name, parts, noZero: plan.noZero === true, minShare: plan.minShare ?? 0, penalty: plan.penalty === true, minTotal: plan.minTotal ?? null }
    : null;
  persist();
  redraw();
  notify('Edital carregado. Revise os assuntos, ajuste seus horários e gere o cronograma.', 'success');
  $('#step-settings').scrollIntoView({ behavior: 'smooth' });
}

/* ---------- Edital pronto ---------- */

async function loadPreset() {
  try {
    const response = await fetch(new URL(PRESET_URL, import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const preset = await response.json();
    await applyPlan({
      examDate: preset.dataProva,
      subjects: preset.partes.map((p) => ({
        name: p.materia, topics: p.assuntos, questions: p.questoes, points: p.pontos, essay: p.discursiva === true,
      })),
    }, `${preset.cargo}, ${preset.nome}`);
  } catch (error) {
    console.warn(error);
    notify('Não foi possível carregar o edital pronto. Verifique sua conexão.', 'error');
  }
}

export function init() {
  $('#edital-files').addEventListener('change', (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) handleEditalFiles(files);
  });
  bindDropZone($('[data-drop="edital"]'), handleEditalFiles);
  $('#cargo-select').addEventListener('change', previewCargo);
  $('#apply-cargo').addEventListener('click', reviewAndApply);
  $('#clear-edital').addEventListener('click', () => {
    imported.clear();
    analysis = null;
    $('#edital-status').textContent = '';
    $('#edital-help').replaceChildren();
    renderImport();
  });
  $('#load-preset').addEventListener('click', loadPreset);
}
