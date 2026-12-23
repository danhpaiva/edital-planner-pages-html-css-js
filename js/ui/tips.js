// Card de dica do dia.
import { todayISO } from '../scheduler.js';
import { $ } from './dom.js';

let tips = [];
let tipIndex = 0;

function showTip() {
  const tip = tips[tipIndex % tips.length];
  $('#tip-title').textContent = tip.titulo;
  $('#tip-text').textContent = tip.texto;
}

async function loadTips() {
  try {
    const response = await fetch(new URL('../../data/dicas.json', import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    tips = await response.json();
    // A dica inicial muda a cada dia.
    tipIndex = Math.floor(Date.parse(todayISO()) / 86400000) % tips.length;
    showTip();
    $('#next-tip').disabled = false;
  } catch (error) {
    console.warn(error);
    $('#tip-text').textContent = 'Não foi possível carregar as dicas.';
  }
}

export function init() {
  $('#next-tip').addEventListener('click', () => { tipIndex += 1; showTip(); });
  loadTips();
}
