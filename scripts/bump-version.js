#!/usr/bin/env node
/* eslint-env node */

// Sobe a versão do package.json. Todo PR do frontend sobe a versão: feat = minor, fix/chore = patch.
//   npm run bump-version -- --patch     0.6.0 -> 0.6.1
//   npm run bump-version -- --minor     0.6.1 -> 0.7.0
//   npm run bump-version -- --major     0.7.0 -> 1.0.0
// Sem flag, em terminal, pergunta; sem terminal (agente, CI, gancho), não pergunta, não muda nada e avisa como usar.
// --file <caminho> bumpa outro package.json (usado pelos testes). O sufixo (-beta) cai no primeiro bump.

import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import readline from 'readline';
import { bumpVersion } from './version-lib.mjs';

const args = process.argv.slice(2);
const fileIndex = args.indexOf('--file');
const packageJsonPath = fileIndex >= 0 ? args[fileIndex + 1] : join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
const flags = args.filter((a, i) => a.startsWith('--') && a !== '--file' && !(fileIndex >= 0 && i === fileIndex + 1));

const KINDS = { '--major': 'major', '--minor': 'minor', '--patch': 'patch' };
const unknown = flags.filter((f) => !(f in KINDS));
if (unknown.length > 0 || flags.length > 1 || !packageJsonPath) {
  console.error(`Uso: npm run bump-version -- --patch | --minor | --major${unknown.length ? ` (flag desconhecida: ${unknown.join(' ')})` : ''}`);
  process.exit(1);
}

function apply(kind) {
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  const current = packageJson.version;
  let next;
  try {
    next = bumpVersion(current, kind);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  packageJson.version = next;
  writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`, 'utf8');
  console.log(`Versão: ${current} -> ${next}. Commite o package.json.`);
}

if (flags.length === 1) {
  apply(KINDS[flags[0]]);
} else if (!process.stdin.isTTY) {
  console.warn('Nenhuma flag e sem terminal: a versão não mudou. Use npm run bump-version -- --patch (correção) ou -- --minor (funcionalidade nova).');
} else {
  const current = JSON.parse(readFileSync(packageJsonPath, 'utf8')).version;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log(`\nVersão atual: ${current}\n1. Major (x.0.0)\n2. Minor (0.x.0)\n3. Patch (0.0.x)\n4. Pular`);
  rl.question('\nEscolha (1-4): ', (answer) => {
    rl.close();
    const kind = { 1: 'major', 2: 'minor', 3: 'patch' }[answer.trim()];
    if (kind) apply(kind);
    else console.log('Versão não alterada.');
  });
}
