#!/usr/bin/env node
/* eslint-env node */

// Confere se a versão do package.json subiu em relação à base (fork/main ou origin/main; no CI, a regra mora em
// tests/t175_versao_visivel.mts). O gancho de pre-commit roda com --warn: só avisa, nunca bloqueia o commit.
//   node scripts/check-version.mjs --warn
//   node scripts/check-version.mjs --base-version 0.6.0   (compara com um número, sem git; usado nos testes)

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseCandidates } from './native-guard.mjs';
import { versionCheck } from './version-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const warnOnly = args.includes('--warn');
const given = args.indexOf('--base-version');

function baseVersion() {
  if (given >= 0) return args[given + 1];
  for (const ref of baseCandidates(process.env)) {
    try {
      return JSON.parse(execFileSync('git', ['show', `${ref}:package.json`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).version;
    } catch {
      // próxima candidata
    }
  }
  return null;
}

const base = baseVersion();
if (base === null) {
  console.warn('Versão: sem fork/main nem origin/main para comparar (git fetch); não deu para conferir.');
  process.exit(0);
}
const current = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const result = versionCheck({ base, current });
if (result.ok) {
  console.log(`Versão ok: ${result.message}`);
  process.exit(0);
}
console.warn(`Aviso de versão: ${result.message}`);
process.exit(warnOnly ? 0 : 1);
