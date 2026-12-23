// Aviso para quando um edital não é lido por inteiro: diz o que houve e oferece o modelo .txt.
import { el } from './dom.js';
import { aiButton } from './ai-prompt.js';

const MODEL_URL = 'data/modelo-edital.txt';

const STEPS = [
  'Copie as instruções, cole num assistente de IA, anexe o edital e diga o seu cargo (se não disser, a IA lista os cargos para você escolher). O edital vai para o serviço que você escolher.',
  'Salve a resposta num arquivo .txt.',
  'Envie o .txt no campo acima sem limpar os arquivos, para o site comparar a resposta com o edital.',
  'Sem IA: use "Colar o texto por matéria", logo abaixo. Ou baixe o modelo e preencha à mão.',
];

/**
 * @param {{title: string, details?: string[], steps?: string[]}} problem
 * @returns {HTMLElement}
 */
export function helpCard({ title, details = [], steps = STEPS }) {
  const link = el('a', { className: 'btn', textContent: 'Baixar o modelo .txt' });
  link.setAttribute('href', MODEL_URL);
  link.setAttribute('download', 'modelo-edital.txt');
  return el('div', { className: 'help' },
    el('strong', { textContent: title }),
    details.length && el('ul', {}, ...details.map((text) => el('li', { textContent: text }))),
    el('p', { textContent: 'Como resolver:' }),
    el('ol', {}, ...steps.map((text) => el('li', { textContent: text }))),
    el('div', { className: 'buttons' }, aiButton(), link));
}

const looksLikeModel = (text) => /^\s*(MAT[ÉE]RIA|CARGO)\s*:/im.test(text) && !/^\s*EDITAL PLANNER\b/im.test(text);

/**
 * O que dizer sobre os arquivos enviados; null quando está tudo certo.
 * @param {{errors: string[], analysis: object, texts: string[]}} result
 */
export function fileProblem({ errors, analysis, texts }) {
  if (analysis.cargos.length) {
    return errors.length
      ? { title: 'Alguns arquivos não foram lidos', details: errors }
      : null;
  }
  if (analysis.docs.some((d) => d.type === 'modelo')) {
    return {
      title: 'O modelo .txt foi recebido, mas está incompleto',
      details: [...errors, ...analysis.problems, 'Nenhuma linha "MATÉRIA:" com assuntos foi encontrada.'],
    };
  }
  if (!analysis.docs.length) return { title: 'Não consegui ler o arquivo enviado', details: errors };

  const details = [...errors, 'Nenhum cargo com conteúdo programático foi identificado.'];
  if (texts.some(looksLikeModel)) {
    details.push('Um dos arquivos parece ser o modelo, mas falta a primeira linha: EDITAL PLANNER.');
  }
  details.push('Se o programa está em outro arquivo (um anexo), envie-o junto.');
  return { title: 'Este edital não está num formato que o site reconhece', details };
}
