// Roda os testes medindo a cobertura de todo o js/ e falha abaixo do mínimo.
// Uso: node tests/coverage.mjs   (Node 22.8 ou superior)

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MINIMUM = 80;

const { status } = spawnSync(process.execPath, [
  '--test',
  '--experimental-test-coverage',
  '--test-coverage-include=js/**/*.js',
  `--test-coverage-lines=${MINIMUM}`,
  `--test-coverage-branches=${MINIMUM}`,
  `--test-coverage-functions=${MINIMUM}`,
  'tests/*.test.mjs',
], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' });

process.exit(status ?? 1);
