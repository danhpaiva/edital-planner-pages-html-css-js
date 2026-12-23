// Leitor do formato padrão .txt, para quando o edital de uma banca não é reconhecido.
// O modelo para preencher está em data/modelo-edital.txt.

import { isValidDate } from '../storage.js';
import { linesOf } from './text.js';

const SIGNATURE = /^EDITAL PLANNER\b/i;
const FIELD = /^(Concurso|Data da prova|Inscrições|Zerar matéria elimina)\s*:\s*(.*)$/i;
const CARGO = /^CARGO\s*:\s*(.+)$/i;
const SUBJECT = /^MAT[ÉE]RIA\s*:\s*(.+)$/i;
const TOPIC = /^[-–*•]\s*(.+)$/;

// Assistentes de IA costumam cercar a resposta com ```: essas linhas não são conteúdo.
const content = (text) => linesOf(text).filter((l) => !l.startsWith('#') && !l.startsWith('```'));

export const isTemplate = (text) => SIGNATURE.test(content(text)[0] ?? '');

function toISO(value) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : '';
  return isValidDate(iso) ? iso : '';
}

// "Língua Portuguesa | 10 questões | 3 pontos | discursiva"
function readSubject(declaration, warnings) {
  const [name, ...details] = declaration.split('|').map((part) => part.trim());
  const subject = { name, topics: [], questions: null, points: null, essay: false };
  for (const detail of details) {
    const amount = detail.match(/^(\d+(?:[.,]\d+)?)\s*(quest|ponto)/i);
    if (amount) {
      const number = Number(amount[1].replace(',', '.'));
      subject[amount[2].toLowerCase() === 'ponto' ? 'points' : 'questions'] = number;
    } else if (/^discursiva$/i.test(detail)) {
      subject.essay = true;
    } else if (detail) {
      warnings.push(`Matéria "${name}": não entendi "${detail}".`);
    }
  }
  return subject;
}

/** Interpreta o arquivo; o que não for reconhecido vira aviso, nunca é descartado em silêncio. */
export function parseTemplate(text) {
  const result = { title: '', examDate: '', enrollment: '', noZero: false, cargos: [], warnings: [] };
  let cargo = null;
  let subject = null;

  for (const line of content(text).slice(1)) {
    const field = line.match(FIELD);
    const newCargo = line.match(CARGO);
    const newSubject = line.match(SUBJECT);
    const topic = line.match(TOPIC);

    if (field) {
      const [, label, value] = field;
      const key = label.toLowerCase();
      if (key === 'concurso') result.title = value;
      else if (key === 'inscrições') result.enrollment = value;
      else if (key.startsWith('zerar')) result.noZero = /^s/i.test(value);
      else if (value) {
        result.examDate = toISO(value);
        if (!result.examDate) result.warnings.push(`Data da prova inválida: "${value}". Use dd/mm/aaaa.`);
      }
    } else if (newCargo) {
      cargo = { name: newCargo[1], subjects: [] };
      subject = null;
      result.cargos.push(cargo);
    } else if (newSubject) {
      // Sem uma linha CARGO, o arquivo vale para um cargo só.
      if (!cargo) result.cargos.push((cargo = { name: 'Cargo do edital', subjects: [] }));
      subject = readSubject(newSubject[1], cargo.warnings ?? (cargo.warnings = []));
      cargo.subjects.push(subject);
    } else if (topic && subject) {
      subject.topics.push(topic[1]);
    } else {
      result.warnings.push(`Linha ignorada: "${line.slice(0, 80)}".`);
    }
  }
  result.cargos = result.cargos.filter((c) => c.subjects.length);
  return result;
}
