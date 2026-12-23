// QA da importação: todo caminho sem saída precisa explicar o problema e oferecer o modelo .txt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, until } from './helpers/dom.mjs';

installDom();
console.warn = () => {};
await import('../js/app.js');

const $ = (selector) => document.querySelector(selector);
const txt = (content, name = 'edital.txt') => new File([content], name, { type: 'text/plain' });
const help = () => $('#edital-help').textContent;

async function send(...files) {
  $('#clear-edital').click();
  $('#edital-files').files = files;
  $('#edital-files').fire('change');
  await until(() => $('#edital-status').textContent && !$('#edital-status').textContent.startsWith('Lendo'), 'leitura');
}

function pickFirstCargo() {
  const select = $('#cargo-select');
  select.value = select.children[1].value;
  select.fire('change');
}

const offersModel = (box) => {
  const link = $(`${box} a`);
  assert.equal(link.getAttribute('href'), 'data/modelo-edital.txt');
  assert.equal(link.getAttribute('download'), 'modelo-edital.txt');
};

test('edital em formato desconhecido', async () => {
  await send(txt('EDITAL Nº 9\nDISPOSIÇÕES PRELIMINARES\nTexto corrido sem programa.'));
  assert.match(help(), /não está num formato que o site reconhece/);
  assert.match(help(), /envie-o junto/);
  // Sem contradição na lista nem controles inúteis.
  assert.match($('#edital-docs').textContent, /edital\.txt, não usado/);
  assert.equal($('#cargo-field').hidden, true);
  assert.equal($('#apply-cargo').hidden, true);
  offersModel('#edital-help');
});

test('arquivo que não abre: tipo errado ou vazio', async () => {
  await send(new File(['x'], 'foto.png'), txt('', 'vazio.txt'));
  assert.match(help(), /Não consegui ler/);
  assert.match(help(), /foto\.png: Formato não suportado/);
  assert.match(help(), /vazio\.txt: O arquivo está vazio/);
  offersModel('#edital-help');
});

test('modelo .txt preenchido errado mostra a linha com problema', async () => {
  await send(txt('EDITAL PLANNER\nCARGO: Analista\nMateria Portugues sem dois pontos'));
  assert.match(help(), /modelo .txt foi recebido, mas está incompleto/);
  assert.match(help(), /Linha ignorada: "Materia Portugues sem dois pontos"/);
});

test('modelo sem a primeira linha é apontado', async () => {
  await send(txt('CARGO: Analista\nMATÉRIA: Português\n- Crase'));
  assert.match(help(), /falta a primeira linha: EDITAL PLANNER/);
});

test('leitura incompleta avisa no cargo e oferece o modelo', async () => {
  await send(txt('ANEXO IV - PROGRAMA\n● ANALISTA - 01\nPROVAS: Língua Portuguesa.\nLÍNGUA PORTUGUESA\nCrase. Pontuação.'));
  assert.equal(help(), '');
  pickFirstCargo();
  const preview = $('#cargo-preview').textContent;
  assert.match(preview, /leitura deste edital ficou incompleta/);
  assert.match(preview, /Só uma matéria/);
  assert.match(preview, /Data da prova não encontrada/);
  offersModel('#cargo-preview');
});

test('leitura completa não mostra aviso nenhum', async () => {
  const model = await (await fetch(new URL('../data/modelo-edital.txt', import.meta.url))).text();
  await send(txt(model));
  pickFirstCargo();
  assert.equal(help(), '');
  assert.equal($('#cargo-preview .help'), null);
});

test('um arquivo ruim junto de um bom não esconde o que funcionou', async () => {
  const model = await (await fetch(new URL('../data/modelo-edital.txt', import.meta.url))).text();
  await send(txt(model), new File(['x'], 'foto.png'));
  assert.match(help(), /Alguns arquivos não foram lidos/);
  assert.equal($('#cargo-select').children.length, 2);
  $('#clear-edital').click();
  assert.equal(help(), '');
});
