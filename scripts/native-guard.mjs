/* eslint-env node */

// The rule behind the versionCode guard of tests/t102 (P42 L3), as pure functions so the test can prove it with example
// states instead of by editing files: a change in what is compiled into the APK needs a higher versionCode, because
// the screens published over the air (minNative in the manifest) only run on an APK that has that native code.

// Native code: @capacitor/* and Capgo's Capacitor plugins (@capgo/capacitor-*). @capacitor/cli, @capgo/cli and its helper
// packages are build tools that run on the machine that builds the site; they put nothing in the APK.
const NATIVE_PACKAGE = /^@(?:capacitor\/(?!cli$)|capgo\/capacitor-)/;
const NATIVE_LOCK_ENTRY = /^node_modules\/(@(?:capacitor\/(?!cli$)|capgo\/capacitor-)[^/]+)$/;

/** Declared native dependencies of package.json (name -> range). */
export function nativeDeclared(packageJson) {
  const out = new Map();
  if (!packageJson) return out;
  const pkg = JSON.parse(packageJson);
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(pkg[section] ?? {})) {
      if (NATIVE_PACKAGE.test(name)) out.set(name, String(version));
    }
  }
  return out;
}

/** Resolved versions of node_modules/@capacitor/* and node_modules/@capgo/* in package-lock.json (name -> version). */
export function nativeResolved(lockJson) {
  const out = new Map();
  if (!lockJson) return out;
  const lock = JSON.parse(lockJson);
  for (const [path, entry] of Object.entries(lock.packages ?? {})) {
    const m = NATIVE_LOCK_ENTRY.exec(path);
    if (m && entry && typeof entry.version === 'string') out.set(m[1], entry.version);
  }
  return out;
}

function differences(before, now, label) {
  const out = [];
  for (const name of new Set([...before.keys(), ...now.keys()])) {
    if (before.get(name) !== now.get(name)) out.push(`${name} (${label}: ${before.get(name) ?? 'ausente'} -> ${now.get(name) ?? 'ausente'})`);
  }
  return out;
}

/**
 * `changedFiles`: files changed under android/ and capacitor.config.ts since the base (without version.properties).
 * package.json and package-lock.json are given as text (null when the base has none). The lock is compared only when
 * both sides have it: a missing lock is not a native change.
 */
export function nativeGuard({ changedFiles, packageBefore, packageNow, lockBefore, lockNow, codeBefore, codeNow }) {
  if (codeNow < codeBefore) {
    return { ok: false, changed: [], message: `versionCode diminuiu (${codeBefore} -> ${codeNow}) em android/version.properties` };
  }
  const changed = [
    ...changedFiles,
    ...differences(nativeDeclared(packageBefore), nativeDeclared(packageNow), 'package.json'),
    ...(lockBefore && lockNow ? differences(nativeResolved(lockBefore), nativeResolved(lockNow), 'package-lock.json') : []),
  ];
  const unique = [...new Set(changed)];
  if (unique.length > 0 && codeNow <= codeBefore) {
    return {
      ok: false,
      changed: unique,
      message: `mudou ${unique.join(', ')} sem subir o versionCode (base ${codeBefore}, agora ${codeNow}): suba android/version.properties`,
    };
  }
  return { ok: true, changed: unique };
}

/**
 * Refs to compare with, first that exists wins. A pull request compares with its base branch; a push to the main branch
 * (no base ref) with the previous commit, so the guard still looks at what the push brought; locally, fork/main and then
 * origin/main.
 */
export function baseCandidates(env) {
  if (env.GITHUB_BASE_REF) return [`origin/${env.GITHUB_BASE_REF}`];
  if (env.GITHUB_ACTIONS) return ['HEAD~1'];
  return ['fork/main', 'origin/main'];
}
