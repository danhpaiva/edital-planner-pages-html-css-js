// Regressão com editais reais: o texto em fixtures/editais é o que o próprio site extraiu dos PDFs.
//
// Duas proteções complementares:
//   1. fatos conferidos à mão no PDF (abaixo) — dizem o que é o certo;
//   2. um retrato de todos os cargos (snapshot.json) — acusa qualquer mudança.
// Mudou de propósito? Rode com UPDATE_SNAPSHOTS=1 e revise o diff antes de commitar.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { analyzeDocuments, buildCargoPlan } from '../js/edital/index.js';

const ROOT = new URL('fixtures/editais/', import.meta.url);
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';

/**
 * cargos: total no seletor; questions/points: soma do quadro de prova do cargo de referência.
 * `gaps` é o que o site admite não ter lido.
 */
const FACTS = {
  'santa-luzia-mg': { cargos: 72, examDate: '2027-03-14', enrollment: '' },
  'paraguacu-mg': { cargos: 23, examDate: '2027-02-28', enrollment: '28/12/2026 a 27/01/2027' },
  'sao-goncalo-rj': { cargos: 2, examDate: '2027-01-24', enrollment: '28/09/2026 a 18/11/2026' },
  'camara-bh-mg': { cargos: 17, examDate: '2024-04-28', enrollment: '19/02/2024 a 19/03/2024', questions: 60 },
  'coren-sp': { cargos: 9, examDate: '2027-03-07', enrollment: '26/11/2026 a 11/01/2027', points: 120 },
  'corumbaiba-go': { cargos: 45, examDate: '2027-03-07', enrollment: '04/01/2027 a 26/01/2027' },
  'angra-dos-reis-rj': { cargos: 1, examDate: '2027-01-24', enrollment: '18/11/2026 a 21/12/2026', questions: 60, points: 80 },
};

function load(folder) {
  const dir = new URL(`${folder}/`, ROOT);
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.txt'))
    .sort()
    .map((name) => ({ name, text: readFileSync(new URL(name, dir), 'utf8') }));
  const analysis = analyzeDocuments(files);
  const plans = analysis.cargos.map((cargo) => ({ cargo, plan: buildCargoPlan(analysis, cargo.code) }));
  return { dir, analysis, plans };
}

const digest = (value) => createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 10);
const show = (value) => value ?? '-';

// Uma linha por matéria, para o diff de uma regressão ser legível.
function picture({ analysis, plans }) {
  return {
    documentos: analysis.docs.map((d) => `${d.file}: ${d.type}`),
    prova: analysis.examDate,
    inscricoes: analysis.enrollment,
    cargos: plans.map(({ cargo, plan }) => ({
      cargo: `${cargo.code} ${cargo.name}`,
      materias: plan.subjects.map(
        (s) => `${s.name} | ${s.topics.length} assuntos ${digest(s.topics)} | questões ${show(s.questions)} pontos ${show(s.points)} peso ${show(s.weight)}`
      ),
      prova: (plan.parts ?? []).map((p) => `${p.name} | ${p.questions} × ${p.points} | mínimo ${show(p.min)}`),
      regras: `erro ${show(plan.penalty)} | total mínimo ${show(plan.minTotal)} | sem zerar ${show(plan.noZero)} | fração ${show(plan.minShare)}`,
      lacunas: plan.gaps,
      avisos: plan.warnings,
      atribuicoes: plan.attributions ? digest(plan.attributions) : '',
    })),
  };
}

const sum = (parts, value) => Math.round(parts.reduce((total, p) => total + value(p), 0) * 100) / 100;

test('toda pasta de edital tem fatos conferidos', () => {
  const folders = readdirSync(ROOT, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  assert.deepEqual(folders.sort(), Object.keys(FACTS).sort());
});

for (const [folder, facts] of Object.entries(FACTS)) {
  test(`edital real: ${folder}`, async (t) => {
    const loaded = load(folder);
    const { analysis, plans, dir } = loaded;

    await t.test('fatos conferidos à mão', () => {
      assert.equal(analysis.cargos.length, facts.cargos, 'número de cargos');
      assert.equal(analysis.examDate, facts.examDate, 'data da prova');
      assert.equal(analysis.enrollment, facts.enrollment, 'inscrições');
      for (const { cargo, plan } of plans) {
        assert.ok(plan.subjects.length, `${cargo.name}: sem matérias`);
        for (const s of plan.subjects) assert.ok(s.topics.length, `${cargo.name}: ${s.name} sem assuntos`);
      }
      const [{ plan }] = plans;
      // Sem quadro por partes, o simulado usa as questões de cada matéria (como a tela faz).
      const parts = plan.parts ?? plan.subjects.filter((s) => s.questions);
      if (facts.questions) assert.equal(sum(parts, (p) => p.questions), facts.questions, 'questões');
      if (facts.points) assert.equal(sum(parts, (p) => p.questions * p.points), facts.points, 'pontos');
    });

    await t.test('retrato de todos os cargos', () => {
      const file = new URL('snapshot.json', dir);
      const actual = JSON.parse(JSON.stringify(picture(loaded)));
      if (UPDATE) writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
      // Sem retrato o teste falha: criar um sozinho aprovaria qualquer erro.
      assert.ok(existsSync(file), 'snapshot.json não existe; gere com UPDATE_SNAPSHOTS=1');
      assert.deepEqual(actual, JSON.parse(readFileSync(file, 'utf8')));
    });
  });
}

test('Corumbaíba: o cargo de Enfermeiro confere com o quadro do PDF', () => {
  const { plans } = load('corumbaiba-go');
  const { plan } = plans.find((p) => p.cargo.name === 'ENFERMEIRO');
  assert.deepEqual(plan.parts.map((p) => [p.name, p.questions, p.points]), [
    ['Língua Portuguesa', 10, 2],
    ['Matemática', 5, 1],
    ['Conhecimentos Específicos e Legislação', 20, 2.5],
    ['Conhecimentos Gerais e Noções Básicas de Informática', 5, 1],
  ]);
  assert.equal(plan.minTotal, 30);
  const specific = plan.subjects.at(-1).topics.join(' ');
  for (const start of ['Estatuto dos Servidores', 'Exercício profissional da Enfermagem', 'Registros e proteção de dados', 'LGPD']) {
    assert.ok(specific.includes(start), start);
  }
  assert.ok(!specific.includes('Deverão ser observadas'));
  // Nada do cargo vizinho.
  assert.ok(!specific.includes('população adscrita'));
});
