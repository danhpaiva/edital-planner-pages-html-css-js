// Colagem por matéria: separação dos assuntos e a tela inteira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, until } from './helpers/dom.mjs';
import { topicsFromPaste } from '../js/edital/paste.js';

const dom = installDom();
console.warn = () => {};
await import('../js/app.js');
const $ = (selector) => document.querySelector(selector);
const toast = () => $('#toasts').children.at(-1).textContent;

test('separa um parágrafo copiado do PDF, sem cabeçalhos nem sílabas partidas', () => {
  const copied = [
    '1 Criminalística. 1.1 Conceito e objetivos. 1.2 Locais de cri-', 'Edital X – página 47 de 71', '48',
    'ESTADO DO ACRE', 'SECRETARIA DE ESTADO DE ADMINISTRAÇÃO',
    'me: isolamento. 2 Balística forense. 3 Perícia (arts. 158 e 159 do CPP).',
  ].join('\n');
  assert.deepEqual(topicsFromPaste(copied), [
    'Criminalística', 'Conceito e objetivos', 'Locais de crime: isolamento', 'Balística forense', 'Perícia (arts. 158 e 159 do CPP)',
  ]);
});

test('texto sem numeração é cortado em frases; linhas marcadas são respeitadas', () => {
  assert.deepEqual(topicsFromPaste('Crase. Pontuação e acentuação.'), ['Crase', 'Pontuação e acentuação']);
  assert.deepEqual(topicsFromPaste('- Um tema. Com ponto.\n* Outro tema'), ['Um tema. Com ponto.', 'Outro tema']);
  assert.deepEqual(topicsFromPaste('  \n12\n'), []);
});

function fill(name, text, questions = '', points = '') {
  $('#paste-subject').value = name;
  $('#paste-text').value = text;
  $('#paste-text').fire('input');
  $('#paste-questions').value = questions;
  $('#paste-points').value = points;
  $('#paste-add').click();
}

test('adiciona, edita, remove e monta o plano', async () => {
  $('#open-paste').click();
  assert.equal($('#paste-dialog').open, true);
  assert.equal($('#paste-apply').disabled, true);
  fill('', 'Crase.');
  assert.match(toast(), /Informe o nome/);

  fill('Português', 'Crase. Pontuação.', '10', '1');
  fill('Específicos', '1 Criminalística. 2 Balística. 3 Documentoscopia.', '60', '2');
  // Mesmo nome soma o texto e mantém os números.
  fill('específicos', 'Redes. Criptografia.');
  fill('Sobra', 'Tema.');
  assert.match($('#paste-list').textContent, /5 assunto\(s\), 60 questão\(ões\), 2 ponto\(s\)/);

  const button = (item, label) => [...$('#paste-list').children[item].querySelectorAll('button')].find((b) => b.textContent === label);
  button(2, 'Remover').click();
  button(0, 'Editar').click();
  assert.equal($('#paste-subject').value, 'Português');
  assert.equal($('#paste-list').children.length, 1);

  $('#paste-cargo').value = 'Perito Criminal';
  $('#paste-date').value = '2027-01-24';
  $('#paste-nozero').checked = true;
  $('#paste-apply').click();
  assert.match(toast(), /ainda não adicionado/);
  $('#paste-add').click();
  $('#paste-apply').click();
  await until(() => $('#subjects-text').value.includes('Português'), 'plano');
  assert.equal($('#paste-dialog').open, false);
  assert.equal($('#subjects-text').value, 'Específicos (peso 120)\nPortuguês (peso 10)');
  assert.match($('#topics-text').value, /Documentoscopia/);
  assert.equal($('#exam-date').value, '2027-01-24');
});

test('o rascunho volta ao reabrir e some ao apagar os dados', () => {
  $('#open-paste').click();
  assert.equal($('#paste-cargo').value, 'Perito Criminal');
  assert.equal($('#paste-list').children.length, 2);
  $('#paste-close').click();
  dom.storage.set('edital-planner-pages:paste', 'isto não é JSON');
  $('#open-paste').click();
  assert.equal($('#paste-list').children.length, 0);
});
