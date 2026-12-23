// Leitor do formato com "CONHECIMENTOS GERAIS" e "CONHECIMENTOS ESPECÍFICOS", cada matéria
// num título terminado em ":", e um quadro com questões e pesos no edital (ex.: IDIB).

import { isUpper, key, splitTopics, titleCase } from './text.js';

const GENERAL = /^CONHECIMENTOS GERAIS$/;
const SPECIFIC = /^CONHECIMENTOS ESPECÍFICOS$/;

/** Cabeçalhos e rodapés se repetem a cada página; títulos de matéria terminam em ":". */
function clean(lines) {
  const count = new Map();
  for (const line of lines) count.set(line, (count.get(line) ?? 0) + 1);
  return lines.filter((l) => !/^(pcimarkpci |www\.|\d{1,3}$)/.test(l) && !(count.get(l) >= 3 && isUpper(l) && !l.endsWith(':')));
}

/** Título de matéria em maiúsculas, às vezes com uma observação que quebra a linha. */
function headingAt(lines, index) {
  const start = lines[index].match(/^(\p{Lu}[\p{Lu} -]{3,}?)\s*(:|\(.*)$/u);
  if (!start || !isUpper(start[1])) return null;
  let end = index;
  while (!lines[end].endsWith(':') && end < index + 2 && lines[end + 1]) end += 1;
  return lines[end].endsWith(':') ? { name: start[1].trim(), end } : null;
}

/** { general: [{name, text}], cargos: [{name, text}] } */
function readProgram(lines) {
  const text = clean(lines);
  const result = { general: [], cargos: [] };
  let list = null;
  for (let i = 0; i < text.length; i += 1) {
    if (GENERAL.test(text[i])) list = result.general;
    else if (SPECIFIC.test(text[i])) list = result.cargos;
    else if (list) {
      const heading = headingAt(text, i);
      if (heading) {
        list.push({ name: heading.name, text: '' });
        i = heading.end;
      } else if (list.length) {
        list[list.length - 1].text += ` ${text[i]}`;
      }
    }
  }
  return result;
}

/** Linhas do quadro: "questões [peso] pontos", na ordem das matérias. */
function readTable(examLines) {
  const text = clean(examLines);
  const start = text.findIndex((l) => /Área de Conhecimento\s+Disciplina/i.test(l));
  const end = text.findIndex((l, i) => i > start && /^Totais\b/i.test(l));
  if (start < 0 || end < 0) return [];
  const table = text.slice(start, end).filter((l) => !/^(PREFEITURA|SECRETARIA|CONCURSO|DE |EDITAL)/.test(l)).join(' ');
  return [...table.matchAll(/(?<![\d,])(\d{1,3})\s+(?:\d,\d\s+)?(\d{1,3}(?:,\d)?)(?![\d,])/g)]
    .map(([, questions, total]) => ({ questions: Number(questions), points: Number(total.replace(',', '.')) / Number(questions) }))
    .filter((r) => r.questions > 0 && r.points >= 0.5 && r.points <= 10);
}

// "Noções de Direito Administrativo" e "... Constitucional" ocupam uma linha só no quadro.
function groupToRows(subjects, rows) {
  const groups = subjects.map((s) => [s]);
  const family = (s) => key(s.name).split(' ').slice(0, 3).join(' ');
  for (let i = 0; groups.length > rows.length && i < groups.length - 1; i += 1) {
    if (family(groups[i][0]) === family(groups[i + 1][0])) groups.splice(i, 2, [...groups[i], ...groups[i + 1]]);
  }
  return groups.length === rows.length ? groups : null;
}

const groupName = (group) => {
  const [first, ...rest] = group.map((s) => titleCase(s.name));
  const shared = first.split(' ').slice(0, 3).join(' ');
  return [first, ...rest.map((n) => n.replace(`${shared} `, ''))].join(' e ');
};

// "no mínimo, 1,0 (um) ponto em cada disciplina ... Gerais"
function minimumOf(text, area) {
  const match = text.match(new RegExp(`no mínimo, ([\\d,]+) \\([^)]*\\) pontos? [^;.]{0,60}?Conhecimentos ${area}`, 'i'));
  return match ? Number(match[1].replace(',', '.')) : null;
}

/* ---------- API ---------- */

export const matches = (lines) => {
  const program = readProgram(lines);
  return program.general.length >= 2 && program.cargos.length >= 1;
};

export const listCargos = (programLines) =>
  readProgram(programLines).cargos.map((c, i) => ({ name: c.name, code: i + 1, showCode: false }));

export function readCargo({ program, exams }, code) {
  const { general, cargos } = readProgram(program);
  const cargo = cargos[code - 1];
  if (!cargo) return null;

  const list = [...general, { name: 'CONHECIMENTOS ESPECÍFICOS', text: cargo.text }];
  const rows = readTable(exams);
  const groups = rows.length ? groupToRows(list, rows) : null;
  const rules = exams.join(' ');
  const weights = new Map();
  groups?.forEach((group, i) => {
    group.forEach((s) => weights.set(s, Math.round(((rows[i].questions * rows[i].points) / group.length) * 10) / 10));
  });

  return {
    subjects: list.map((s) => ({
      name: titleCase(s.name),
      topics: splitTopics(s.text),
      questions: null,
      points: null,
      weight: weights.get(s) ?? null,
      essay: false,
    })),
    extras: [],
    hasSpec: Boolean(groups),
    parts: groups?.map((group, i) => ({
      name: groupName(group),
      questions: rows[i].questions,
      points: rows[i].points,
      essay: false,
      min: minimumOf(rules, group[0].name === 'CONHECIMENTOS ESPECÍFICOS' ? 'Específicos' : 'Gerais'),
    })) ?? null,
    warnings: /prova(s)? (de redação|discursiva)|OBJETIVAS E (DE )?REDAÇÃO/i.test(rules)
      ? ['O edital também tem redação ou prova discursiva, que não entra no plano: reserve um tempo para treinar.']
      : [],
    attributions: '',
  };
}
