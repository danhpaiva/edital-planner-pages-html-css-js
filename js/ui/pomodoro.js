// Timer Pomodoro com alerta sonoro via Web Audio API.
import { $, notify } from './dom.js';
import { state, persist } from './store.js';

const timer = { mode: 'focus', remaining: 0, endsAt: null, interval: null, audio: null };
const baseTitle = document.title;
const modeSeconds = () => (timer.mode === 'focus' ? state.pomodoro.focus : state.pomodoro.rest) * 60;

function renderTimer() {
  const total = Math.max(0, Math.round(timer.remaining));
  const display = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  $('#timer-display').textContent = display;
  // Com o timer em outra tela, o menu mostra o tempo enquanto ele corre.
  $('#nav-timer').textContent = timer.endsAt ? display : '';
  $('#timer-mode').textContent = timer.mode === 'focus' ? 'Foco' : 'Pausa';
  $('#timer-toggle').textContent = timer.endsAt ? 'Pausar' : 'Iniciar';
  $('#timer-ring').style.setProperty('--done', `${100 - (timer.remaining / modeSeconds()) * 100}%`);
  document.title = timer.endsAt ? `${display} | ${baseTitle}` : baseTitle;
}

function beep() {
  const ctx = timer.audio;
  if (!ctx) return;
  [0, 0.35, 0.7].forEach((offset) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + offset;
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.25);
  });
}

function stopTimer() {
  clearInterval(timer.interval);
  timer.endsAt = null;
}

export function resetTimer(mode = timer.mode) {
  stopTimer();
  timer.mode = mode;
  timer.remaining = modeSeconds();
  renderTimer();
}

// O tempo é calculado pelo horário de término: não atrasa com a aba em segundo plano.
function tick() {
  timer.remaining = (timer.endsAt - Date.now()) / 1000;
  if (timer.remaining > 0) {
    renderTimer();
    return;
  }
  const finishedFocus = timer.mode === 'focus';
  beep();
  resetTimer(finishedFocus ? 'rest' : 'focus');
  $('#pomodoro').classList.add('is-alert');
  notify(finishedFocus ? 'Foco concluído. Hora da pausa!' : 'Pausa encerrada. De volta aos estudos!', 'success');
}

function toggleTimer() {
  $('#pomodoro').classList.remove('is-alert');
  if (timer.endsAt) {
    timer.remaining = (timer.endsAt - Date.now()) / 1000;
    stopTimer();
  } else {
    // O AudioContext precisa nascer de um clique do usuário.
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      timer.audio ??= new AudioContext();
      timer.audio.resume();
    }
    timer.endsAt = Date.now() + timer.remaining * 1000;
    timer.interval = setInterval(tick, 250);
  }
  renderTimer();
}

function handlePomodoroConfig(event) {
  const input = event.target;
  const value = Math.round(Number(input.value));
  const key = input.id === 'focus-minutes' ? 'focus' : 'rest';
  if (value >= Number(input.min) && value <= Number(input.max)) {
    state.pomodoro[key] = value;
    persist();
    if (timer.mode === key) resetTimer();
  } else {
    input.value = state.pomodoro[key];
  }
}

export function init() {
  $('#timer-toggle').addEventListener('click', toggleTimer);
  $('#timer-reset').addEventListener('click', () => resetTimer());
  $('#timer-skip').addEventListener('click', () => resetTimer(timer.mode === 'focus' ? 'rest' : 'focus'));
  $('#focus-minutes').addEventListener('change', handlePomodoroConfig);
  $('#rest-minutes').addEventListener('change', handlePomodoroConfig);
}
