// Simulado de prova de certo ou errado: erro desconta e há mínimo por área.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from './helpers/dom.mjs';

installDom();
console.warn = () => {};
localStorage.setItem('edital-planner-pages:v1', JSON.stringify({
  exam: { name: 'Cargo', penalty: true, minTotal: 34, parts: [
    { name: 'Conhecimentos Básicos', questions: 40, points: 1, min: 10 },
    { name: 'Conhecimentos Específicos', questions: 50, points: 1, min: 12 },
  ] },
}));
await import('../js/app.js');

const $ = (selector) => document.querySelector(selector);
const answer = (...values) => {
  document.querySelectorAll('#mock-fields input').forEach((input, i) => { input.value = values[i]; });
  $('#mock-form').fire('submit');
  return $('#mock-history').children[0].textContent;
};

test('calcula a nota líquida e aplica os mínimos do edital', () => {
  assert.match($('#mock-rule').textContent, /Nota mínima: 34 de 90 pontos.*cada erro desconta/);
  assert.match(answer(30, 5, 30, 5), /50 \/ 90Acima do corte/);
  assert.match(answer(15, 8, 45, 0), /Não atingiu o mínimo/); // básicos: 7 pontos líquidos
  assert.match(answer(20, 10, 30, 12), /28 \/ 90Abaixo do corte/);
  answer(30, 20, 0, 0);
  assert.match($('#toasts').textContent, /passam de 40/);
  // Formulário em branco não vira um simulado com nota zero.
  const registered = $('#mock-history').children.length;
  answer('', '', '', '');
  assert.equal($('#mock-history').children.length, registered);
  assert.match($('#toasts').textContent, /Preencha os acertos/);
});
