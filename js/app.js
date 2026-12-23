// Ponto de entrada: inicializa os módulos de interface e desenha a tela.
import { $ } from './ui/dom.js';
import { state, onStateReplaced } from './ui/store.js';
import * as backup from './ui/backup.js';
import * as generator from './ui/generator.js';
import * as importer from './ui/importer.js';
import * as paste from './ui/paste.js';
import * as performance from './ui/performance.js';
import * as pomodoro from './ui/pomodoro.js';
import * as preview from './ui/preview.js';
import * as schedule from './ui/schedule.js';
import { fillSettings } from './ui/settings.js';
import * as subjects from './ui/subjects.js';
import * as tabs from './ui/tabs.js';
import * as theme from './ui/theme.js';
import * as tips from './ui/tips.js';

function renderAll() {
  theme.applyTheme();
  $('#subjects-text').value = state.subjectsText;
  $('#topics-text').value = state.topicsText;
  fillSettings();
  subjects.renderDetected();
  schedule.renderSchedule();
  performance.renderMocks();
  $('#focus-minutes').value = state.pomodoro.focus;
  $('#rest-minutes').value = state.pomodoro.rest;
  pomodoro.resetTimer('focus');
}

[backup, generator, importer, paste, performance, pomodoro, schedule, subjects, tabs, theme, tips, preview]
  .forEach((module) => module.init());
onStateReplaced(renderAll);
renderAll();
if (state.schedule.length) tabs.showTab('schedule');
