// Leitura de arquivos, armazenamento, backup e os erros que o usuário pode encontrar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from './helpers/dom.mjs';

const dom = installDom();
const { readFile, setPdfLoader, cleanText } = await import('../js/parser.js');
const storage = await import('../js/storage.js');
const { readBackup, exportBackup, formatDuration } = await import('../js/exporter.js');
const { generateSchedule, nextStudyDay } = await import('../js/scheduler.js');

const fragment = (str, x, y, width = str.length * 5) => ({ str, transform: [1, 0, 0, 1, x, y], width });

/** PDF.js falso: cada página é uma lista de fragmentos posicionados. */
const fakePdfJs = (pages, failure) => async () => ({
  getDocument: () => ({
    promise: failure ? Promise.reject(failure) : Promise.resolve({
      numPages: pages.length,
      getPage: async (n) => ({ getTextContent: async () => ({ items: pages[n - 1] }) }),
    }),
    destroy() {},
  }),
});

const pdf = () => new File(['%PDF'], 'edital.pdf', { type: 'application/pdf' });

test('lê .txt em UTF-8 e em Windows-1252, removendo marcas d’água', async () => {
  const utf8 = new File(['Português\r\n\r\n\tCrase  \nwww.pciconcursos.com.br'], 'a.txt');
  assert.equal(await readFile(utf8), 'Português\n  Crase');
  const latin = new File([new Uint8Array([0x41, 0xe7, 0xe3, 0x6f])], 'b.txt');
  assert.equal(await readFile(latin), 'Ação');
  assert.equal(cleanText('a\u00a0b\n\n'), 'a b');
});

test('recusa arquivo vazio, grande demais ou de outro tipo', async () => {
  await assert.rejects(readFile(new File([''], 'a.txt')), /vazio/);
  await assert.rejects(readFile(new File(['x'], 'a.docx')), /não suportado/);
  await assert.rejects(readFile({ name: 'a.txt', size: 30 * 1024 * 1024 }), /muito grande/);
  await assert.rejects(readFile({ name: 'a.txt', size: 1, arrayBuffer: () => Promise.reject(new Error('x')) }), /ler o arquivo/);
});

test('reconstrói linhas e recuo a partir das posições do PDF', async (t) => {
  t.after(() => setPdfLoader());
  setPdfLoader(fakePdfJs([[
    fragment('Crase', 110, 680),
    fragment('Portuguesa', 110, 700),
    fragment('Língua', 72, 700.5, 30),
    fragment('  ', 0, 690),
    { type: 'marcador' },
  ]]));
  assert.equal(await readFile(pdf()), 'Língua Portuguesa\n  Crase');
});

test('traduz as falhas do PDF em mensagens para o usuário', async (t) => {
  t.after(() => setPdfLoader());
  const password = Object.assign(new Error('x'), { name: 'PasswordException' });
  const cases = [
    [fakePdfJs([], password), /senha/],
    [fakePdfJs([], new Error('x')), /corrompido/],
    [fakePdfJs([[]]), /Nenhum texto/],
    [async () => { throw new Error('offline'); }, /carregar o leitor/],
  ];
  for (const [loader, message] of cases) {
    setPdfLoader(loader);
    await assert.rejects(readFile(pdf()), message);
  }
});

test('salva, carrega e limpa o estado, tolerando falhas do navegador', (t) => {
  t.mock.method(console, 'warn', () => {});
  const state = { ...storage.defaultState(), subjectsText: 'Direito' };
  assert.equal(storage.saveState(state), true);
  assert.equal(storage.loadState().subjectsText, 'Direito');
  storage.clearState();
  assert.equal(storage.loadState().subjectsText, '');

  t.mock.method(globalThis.localStorage, 'getItem', () => '{quebrado');
  t.mock.method(globalThis.localStorage, 'setItem', () => { throw new Error('cota'); });
  t.mock.method(globalThis.localStorage, 'removeItem', () => { throw new Error('bloqueado'); });
  assert.equal(storage.loadState().subjectsText, '');
  assert.equal(storage.saveState(state), false);
  assert.doesNotThrow(() => storage.clearState());
});

test('normaliza dados inválidos de um backup', () => {
  const state = storage.sanitizeState({
    theme: 'rosa',
    settings: { weekdays: [1, 1, 9], hoursPerDay: 99 },
    exam: { name: 'X', parts: [{ name: 'A', questions: 2.4, points: 3 }, { name: '' }, null] },
    mocks: [{ date: '2027-01-01', score: 5, max: 10 }, { date: 'ontem' }, { date: '2027-01-01' }],
    schedule: [null, { date: '2027-01-01' }],
  });
  assert.deepEqual(state.settings.weekdays, [1]);
  assert.equal(state.settings.hoursPerDay, 16);
  assert.equal(state.theme, 'auto');
  assert.equal(state.exam.parts.length, 1);
  assert.equal(state.mocks.length, 1);
  assert.equal(state.schedule.length, 0);
  assert.equal(storage.sanitizeState('texto').schedule.length, 0);
});

test('exporta o backup e recusa arquivos que não são backup', async () => {
  exportBackup({ ...storage.defaultState(), subjectsText: 'Direito' });
  assert.match(dom.downloads.at(-1), /^backup-edital-planner-pages-.*\.json$/);
  const restored = await readBackup(new File([await dom.blobs.at(-1).text()], 'b.json'));
  assert.equal(restored.subjectsText, 'Direito');
  await assert.rejects(readBackup(new File(['{'], 'b.json')), /JSON válido/);
  await assert.rejects(readBackup(new File(['{"app":"outro"}'], 'b.json')), /não é um backup/);
});

test('recusa cronogramas impossíveis', () => {
  const settings = { ...storage.defaultState().settings };
  assert.throws(() => generateSchedule([], settings), /ao menos uma matéria/);
  assert.throws(() => nextStudyDay('2027-01-01', []), /dia da semana/);
  const many = [{ name: 'A', topics: Array.from({ length: 5001 }, (_, i) => `t${i}`) }];
  assert.throws(() => generateSchedule(many, settings), /assuntos demais/);
  assert.throws(
    () => generateSchedule([{ name: 'A', topics: many[0].topics.slice(0, 4000) }], { ...settings, hoursPerDay: 0.5, hoursPerTopic: 8 }),
    /grande demais/
  );
  assert.equal(formatDuration(45), '45min');
});
