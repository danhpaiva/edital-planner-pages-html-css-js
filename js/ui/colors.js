// Cores das matérias no cronograma e no desempenho.
import { state } from './store.js';

// Cores das matérias, harmonizadas com a Aqua Splash.
const SUBJECT_COLORS = ['#1f2f7a', '#0f6b70', '#7a2f63', '#6b5200', '#1f6b4a', '#4a3f8f', '#1c5d8c', '#4f5d63'];

export function subjectColors() {
  const names = [...new Set(state.schedule.map((i) => i.subject))].sort();
  return new Map(names.map((name, i) => [name, SUBJECT_COLORS[i % SUBJECT_COLORS.length]]));
}
