// Leitor do formato padrão .txt, para quando o edital de uma banca não é reconhecido.
// O modelo para preencher está em data/modelo-edital.txt.

import { isValidDate } from '../storage.js';
import { isUpper, key, linesOf } from './text.js';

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
    } else if (detail && !/^objetiva$/i.test(detail)) {
      warnings.push(`Matéria "${name}": não entendi "${detail}".`);
    }
  }
  return subject;
}

// Nome sem a observação entre parênteses, para comparar com um título de seção.
const bare = (name) => key(name.replace(/\([^)]*\)?/g, ' ')).replace(/\s+/g, ' ').trim();

/**
 * Assistentes de IA às vezes declaram as matérias primeiro e põem os assuntos depois, sob um
 * título com o nome de cada uma. O título pode vir abreviado ou com um complemento.
 */
function subjectOfHeading(cargo, line) {
  const heading = bare(line.replace(/:$/, ''));
  // Só um título em maiúsculas: uma frase solta nunca é engolida em silêncio.
  if (heading.length < 6 || !cargo || !isUpper(line)) return null;
  return cargo.subjects.find((s) => bare(s.name) === heading)
    ?? cargo.subjects.find((s) => heading.startsWith(`${bare(s.name)} `) || bare(s.name).startsWith(`${heading} `))
    ?? null;
}

// A mesma matéria declarada duas vezes é uma só: a segunda completa a primeira.
function declare(cargo, subject) {
  const same = cargo.subjects.find((s) => bare(s.name) === bare(subject.name));
  if (!same) {
    cargo.subjects.push(subject);
    return subject;
  }
  same.questions ??= subject.questions;
  same.points ??= subject.points;
  same.essay ||= subject.essay;
  return same;
}

/**
 * No modelo os pontos são por questão. Se a soma dos valores escritos é o total que o próprio
 * arquivo declara, eles são o total de cada matéria: divide pelas questões.
 */
function fixPoints(cargo, declared, warnings) {
  const scored = cargo.subjects.filter((s) => !s.essay && s.questions && s.points);
  const sum = (value) => Math.round(scored.reduce((total, s) => total + value(s), 0) * 100) / 100;
  if (declared && sum((s) => s.points) === declared && sum((s) => s.questions * s.points) !== declared) {
    for (const s of scored) s.points = Math.round((s.points / s.questions) * 100) / 100;
    warnings.push('Os pontos vieram como total de cada matéria; converti para pontos por questão. Confira.');
  } else if (scored.filter((s) => s.questions > 1 && s.points === s.questions).length > 1) {
    warnings.push('Em várias matérias os pontos são iguais ao número de questões: confira se são pontos por questão, e não o total.');
  }
}

/** Interpreta o arquivo; o que não for reconhecido vira aviso, nunca é descartado em silêncio. */
export function parseTemplate(text) {
  const result = { title: '', examDate: '', enrollment: '', noZero: false, cargos: [], warnings: [] };
  let cargo = null;
  let subject = null;
  let area = '';
  let declaredPoints = null;

  for (const line of content(text).slice(1)) {
    // Um resumo de conferência no fim não traz conteúdo novo.
    if (/^CONFERÊNCIA:?$/i.test(line)) break;
    const field = line.match(FIELD);
    const newCargo = line.match(CARGO);
    const newSubject = line.match(SUBJECT);
    const topic = line.match(TOPIC);

    if (field) {
      const [, label, value] = field;
      const name = label.toLowerCase();
      if (name === 'concurso') result.title = value;
      else if (name === 'inscrições') result.enrollment = value;
      else if (name.startsWith('zerar')) result.noZero = /^s/i.test(value);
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
      subject = declare(cargo, readSubject(newSubject[1], cargo.warnings ?? (cargo.warnings = [])));
    } else if (topic && subject) {
      subject.topics.push(topic[1]);
    } else if (/^ÁREA\s*:/i.test(line)) {
      area = line.slice(line.indexOf(':') + 1).trim();
    } else if (/^TOTAL\b/i.test(line)) {
      declaredPoints = Number(line.match(/(\d+) pontos? objetivos?/i)?.[1]) || declaredPoints;
    } else if (subjectOfHeading(cargo, line)) {
      subject = subjectOfHeading(cargo, line);
    } else if (!/^(CONTEÚDO PROGRAMÁTICO|MATÉRIAS E QUANTIDADE DE QUESTÕES):?$/i.test(line)) {
      result.warnings.push(`Linha ignorada: "${line.slice(0, 80)}".`);
    }
  }
  result.cargos = result.cargos.filter((c) => c.subjects.length);
  for (const c of result.cargos) fixPoints(c, declaredPoints, result.warnings);
  if (area && result.cargos.length === 1) result.cargos[0].name += `, área ${area}`;
  return result;
}
