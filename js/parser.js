// Leitura de arquivos (.txt / .pdf) e interpretação do texto em matérias e assuntos.

const PDFJS_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38';
const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Erro com mensagem pronta para ser exibida ao usuário. */
export class ParseError extends Error {}

/** Remove linhas vazias e espaços excedentes, preservando a indentação. */
export function cleanText(raw) {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/\t/g, '  ').replace(/\s+$/, ''))
    // Descarta linhas vazias e marcas d'água de sites que redistribuem editais.
    .filter((line) => line.trim() !== '' && !/^\s*(pcimarkpci |www\.pciconcursos)/.test(line))
    .join('\n');
}

export async function readFile(file) {
  const name = file.name.toLowerCase();
  const isPdf = name.endsWith('.pdf') || file.type === 'application/pdf';
  const isTxt = name.endsWith('.txt') || file.type === 'text/plain';
  if (!isPdf && !isTxt) throw new ParseError('Formato não suportado. Envie um arquivo .txt ou .pdf.');
  if (file.size > MAX_FILE_BYTES) throw new ParseError('Arquivo muito grande (limite de 25 MB).');

  const buffer = await readAsArrayBuffer(file);
  const content = cleanText(isPdf ? await extractPdf(buffer) : decodeText(buffer));
  if (!content) {
    throw new ParseError(
      isPdf
        ? 'Nenhum texto encontrado no PDF. Se ele for digitalizado (imagem), copie o texto de outra fonte e cole no campo.'
        : 'O arquivo está vazio.'
    );
  }
  return content;
}

function readAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new ParseError('Não foi possível ler o arquivo.'));
    reader.readAsArrayBuffer(file);
  });
}

// UTF-8 com fallback para Windows-1252 (comum em .txt salvos no Bloco de Notas antigo).
function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

async function loadFromCdn() {
  const pdfjs = await import(`${PDFJS_BASE}/pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/pdf.worker.min.mjs`;
  return pdfjs;
}

let loadPdfJs = loadFromCdn;

/** Permite trocar o carregador do PDF.js (usado pelos testes, que não acessam a rede). */
export function setPdfLoader(loader = loadFromCdn) {
  loadPdfJs = loader;
}

async function extractPdf(buffer) {
  let pdfjs;
  try {
    pdfjs = await loadPdfJs();
  } catch {
    throw new ParseError('Não foi possível carregar o leitor de PDF. Verifique sua conexão com a internet.');
  }

  let task;
  try {
    task = pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false });
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      pages.push(itemsToLines(items));
    }
    return pages.join('\n');
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new ParseError('Este PDF é protegido por senha. Remova a proteção e tente novamente.');
    }
    throw new ParseError('Não foi possível ler o PDF. O arquivo pode estar corrompido.');
  } finally {
    task?.destroy();
  }
}

// Reagrupa os fragmentos do PDF em linhas e transforma recuo horizontal em indentação.
function itemsToLines(items) {
  // Ordena de cima para baixo: a ordem interna do PDF nem sempre segue a leitura (tabelas).
  const parts = items
    .filter((item) => typeof item.str === 'string' && item.str.trim())
    .map((item) => ({ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width }))
    .sort((a, b) => b.y - a.y);

  const rows = [];
  for (const part of parts) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row.y - part.y) <= 3) row.parts.push(part);
    else rows.push({ y: part.y, parts: [part] });
  }

  const filled = rows.map(({ parts: row }) => {
    row.sort((a, b) => a.x - b.x);
    let text = '';
    let end = null;
    for (const part of row) {
      if (end !== null && part.x - end > 1.5 && !text.endsWith(' ')) text += ' ';
      text += part.str;
      end = part.x + part.width;
    }
    return { x: row[0].x, text };
  });
  const margin = Math.min(...filled.map((l) => l.x));
  return filled.map((l) => (l.x - margin > 14 ? '  ' : '') + l.text.trim()).join('\n');
}

/* ---------- Interpretação do texto ---------- */

// Indicadores de subtópico: recuo, marcadores, numeração composta (1.1) e alíneas (a).
const TOPIC_MARK = /^(\s+|[-–—*•◦▪‣·>]\s*|\d+(\.\d+)+[.)]?\s+|[a-z]\)\s+)/;
const PREFIX = /^\s*([-–—*•◦▪‣·>]+|\d+(\.\d+)+[.)]?(?=\s)|\d+[.)\-–](?=\s)|[IVXL]+\s*[.)\-–](?=\s)|[a-z]\)(?=\s))\s*/;

export const stripPrefix = (line) => line.replace(PREFIX, '').trim();

const WEIGHT = /\s*[([]\s*peso\s*:?\s*(\d+(?:[.,]\d+)?)\s*[)\]]/i;

export const normalize = (name) =>
  stripPrefix(name.replace(WEIGHT, ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[:.;]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const cleanName = (line) => stripPrefix(line.replace(WEIGHT, '')).replace(/[:;.]+$/, '').trim();

/** "Matéria: assunto 1; assunto 2" na mesma linha. */
function splitInline(line) {
  const match = line.match(/^([^:]{2,80}):\s+(.+)$/);
  if (!match) return null;
  return { name: cleanName(match[1]), topics: match[2].split(';').map(cleanName).filter(Boolean) };
}

/**
 * Monta a lista [{ name, topics[], weight }] ("Matéria (peso 30)" define o peso) a partir dos dois campos de texto.
 * @param {string} subjectsText matérias (podem trazer subtópicos indentados)
 * @param {string} topicsText assuntos opcionais
 * @param {string} linkedSubject matéria que recebe os assuntos sem cabeçalho
 */
export function buildSubjects(subjectsText, topicsText = '', linkedSubject = '') {
  const subjects = new Map();

  const getSubject = (name) => {
    const key = normalize(name);
    if (!subjects.has(key)) subjects.set(key, { name, topics: [], weight: null });
    return subjects.get(key);
  };
  const addTopic = (subject, topic) => {
    if (topic && !subject.topics.includes(topic)) subject.topics.push(topic);
  };

  // 1) Matérias. Se todas as linhas têm marcador, a própria lista usa marcadores.
  const subjectLines = cleanText(subjectsText).split('\n').filter(Boolean);
  const hasPlainSubject = subjectLines.some((l) => !TOPIC_MARK.test(l));
  let current = null;
  for (const line of subjectLines) {
    if (hasPlainSubject && TOPIC_MARK.test(line) && current) {
      addTopic(current, stripPrefix(line));
      continue;
    }
    const inline = splitInline(stripPrefix(line));
    const name = inline ? inline.name : cleanName(line);
    if (!name) continue;
    current = getSubject(name);
    const weight = line.match(WEIGHT);
    if (weight) current.weight = Number(weight[1].replace(',', '.')) || null;
    inline?.topics.forEach((t) => addTopic(current, t));
  }

  // 2) Assuntos. Cabeçalho = matéria já conhecida, linha terminada em ":"
  //    ou, em textos com marcadores, qualquer linha sem marcador.
  const topicLines = cleanText(topicsText).split('\n').filter(Boolean);
  const usesMarks = topicLines.some((l) => TOPIC_MARK.test(l));
  current = null;
  for (const line of topicLines) {
    const marked = TOPIC_MARK.test(line);
    const bare = cleanName(line);
    if (!bare) continue;

    const isKnown = subjects.has(normalize(line));
    const isHeader = isKnown || (!marked && (line.endsWith(':') || usesMarks));
    if (isHeader) {
      current = getSubject(bare);
      continue;
    }
    const inline = !marked && splitInline(line);
    if (inline && subjects.has(normalize(inline.name))) {
      current = getSubject(inline.name);
      inline.topics.forEach((t) => addTopic(current, t));
      continue;
    }
    addTopic(current ?? getSubject(linkedSubject || 'Geral'), stripPrefix(line));
  }

  return [...subjects.values()];
}

/** Envolve o texto de um arquivo de assuntos no cabeçalho da matéria escolhida. */
export function asSubjectBlock(subject, content) {
  const lines = cleanText(content)
    .split('\n')
    .filter((l) => normalize(l) !== normalize(subject))
    .map((l) => `  - ${stripPrefix(l)}`);
  return [`${subject}:`, ...lines].join('\n');
}
