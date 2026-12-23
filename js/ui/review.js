// Tela de conferência: mostra o que foi lido, o que merece atenção e de onde veio.
import { $, el } from './dom.js';

function totalMessage({ status, read, declared }) {
  if (status === 'ok') {
    return { tone: 'ok', text: `Somei ${read} questões, e o edital declara ${read}.`, evidence: declared };
  }
  if (status === 'ambiguous') {
    const values = declared.map((d) => d.value).sort((a, b) => a - b).join(', ');
    return { tone: 'warn', text: `Somei ${read} questões. O edital declara totais diferentes (${values}): confira se ${read} é o do seu cargo.`, evidence: declared };
  }
  if (status === 'mismatch') {
    const values = declared.map((d) => d.value).sort((a, b) => a - b).join(', ');
    return { tone: 'warn', text: `Somei ${read} questões, mas o edital fala em ${values}. Confira o quadro de provas.`, evidence: declared };
  }
  if (status === 'unknown') {
    return { tone: 'warn', text: `Somei ${read} questões, mas não achei o total declarado no edital para comparar.`, evidence: [] };
  }
  return { tone: 'warn', text: 'O número de questões não foi lido: não há total para conferir.', evidence: [] };
}

function subjectItem(subject) {
  const size = `${subject.topics.length} assunto(s)${subject.questions ? `, ${subject.questions} questão(ões)` : ''}`;
  return el('li', { className: subject.flags.length ? 'review__item review__item--warn' : 'review__item' },
    el('div', { className: 'review__head' },
      el('strong', { textContent: subject.name }),
      el('span', { textContent: size })),
    ...subject.flags.map((flag) => el('p', { className: 'warning', textContent: flag })),
    subject.topics.length && el('details', {},
      el('summary', { textContent: 'Ver assuntos lidos' }),
      el('ol', {}, ...subject.topics.map((t) => el('li', { textContent: t })))),
    subject.excerpt && el('details', {},
      el('summary', { textContent: 'Ver trecho do edital' }),
      el('pre', { tabIndex: 0, textContent: subject.excerpt })));
}

/**
 * @param {{total: object, subjects: object[]}} report de reviewPlan
 * @param {string} cargo
 * @returns {Promise<boolean>} true quando o usuário confirma
 */
export function openReview(report, cargo) {
  const dialog = $('#review-dialog');
  const total = totalMessage(report.total);
  const flagged = report.subjects.filter((s) => s.flags.length).length;

  $('#review-title').textContent = `Confira a leitura: ${cargo}`;
  $('#review-summary').textContent = flagged
    ? `${flagged} de ${report.subjects.length} matérias merecem atenção. Compare com o trecho do edital.`
    : 'Nenhum alerta automático. Ainda assim, compare uma ou duas matérias com o edital.';
  $('#review-total').replaceChildren(...[
    report.note && el('p', { textContent: report.note }),
    el('p', { className: total.tone === 'ok' ? 'review__ok' : 'warning', textContent: total.text }),
    total.evidence.length && el('details', {},
      el('summary', { textContent: 'Ver a linha do edital' }),
      el('pre', { textContent: total.evidence.map((d) => d.line).join('\n') })),
  ].filter(Boolean));
  // As matérias com alerta vêm primeiro.
  $('#review-subjects').replaceChildren(
    ...[...report.subjects].sort((a, b) => b.flags.length - a.flags.length).map(subjectItem));

  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}
