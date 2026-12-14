/* eslint-env node */

// Regras da versão do app (package.json), puras, para o bump, o gancho de pre-commit e o teste do CI
// (tests/t175_versao_visivel.mts). A versão é x.y.z, sem sufixo: todo PR do frontend a sobe (feat: minor, fix/chore:
// patch), e é ela que aparece em Ajustes › Avançado › Sobre o app.

const SHAPE = /^(\d+)\.(\d+)\.(\d+)(?:-.*)?$/;

/** [x, y, z] de "x.y.z" ou "x.y.z-sufixo" (o sufixo, como o antigo "-beta", não conta); null fora do formato. */
export function parseSemver(version) {
  const m = SHAPE.exec(String(version ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Positivo se a é mais nova que b, negativo se mais velha, 0 se iguais; null se alguma está fora do formato. */
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/** A próxima versão, sempre sem sufixo. kind: 'major' | 'minor' | 'patch'. */
export function bumpVersion(current, kind) {
  const parts = parseSemver(current);
  if (!parts) throw new Error(`versão fora do formato x.y.z: ${current}`);
  const [major, minor, patch] = parts;
  if (kind === 'major') return `${major + 1}.0.0`;
  if (kind === 'minor') return `${major}.${minor + 1}.0`;
  if (kind === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`tipo de bump desconhecido: ${kind} (use major, minor ou patch)`);
}

/** A versão do PR tem de ser maior que a da base (main). A mensagem diz o comando que resolve. */
export function versionCheck({ base, current }) {
  const order = compareSemver(current, base);
  if (order === null) {
    return { ok: false, message: `a versão do package.json (${current}) ou a da base (${base}) está fora do formato x.y.z` };
  }
  if (order > 0) return { ok: true, message: `versão ${base} -> ${current}` };
  return {
    ok: false,
    message:
      `a versão do package.json (${current}) não é maior que a do main (${base}). Todo PR sobe a versão: ` +
      'npm run bump-version -- --minor (funcionalidade nova) ou npm run bump-version -- --patch (correção, ajuste), e commite o package.json.',
  };
}
