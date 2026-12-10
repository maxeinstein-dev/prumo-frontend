import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { check, frontSrc } from './harness.mts';

// Defeito de 10/12/2026: o ToastProvider envolvia o I18nProvider em App.tsx, e o ToastContainer (montado pelo
// ToastProvider, fora do I18nProvider) chama useAppTx. Qualquer toast lançava "useI18n must be used within
// I18nProvider" e a tela ficava em branco. Guarda: nenhum provider montado por fora do I18nProvider pode renderizar,
// nem ele mesmo, um componente que lê os textos traduzidos.
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const usesI18n = (src: string): boolean => /\buse\w*Tx\(\)|\buseI18n\(/.test(src);

console.log('\n[providers + i18n] App.tsx');

const app = read('App.tsx');
const i18nAt = app.indexOf('<I18nProvider');

check('App.tsx monta o I18nProvider', () => {
  assert.ok(i18nAt > 0, 'sem <I18nProvider> em App.tsx');
});

// Só a árvore raiz (do QueryClientProvider até o I18nProvider); wrappers de rota acima no arquivo não contam.
const rootAt = app.lastIndexOf('<QueryClientProvider', i18nAt);
const outside = [...app.slice(rootAt, i18nAt).matchAll(/<(\w+Provider)\b/g)].map((m) => m[1]);

check('o ToastProvider fica dentro do I18nProvider (o ToastContainer usa textos traduzidos)', () => {
  assert.ok(!outside.includes('ToastProvider'), `ToastProvider por fora do I18nProvider: ${outside.join(' > ')}`);
});

check('nenhum provider por fora do I18nProvider renderiza componente que lê textos traduzidos', () => {
  for (const name of outside) {
    const rel = `context/${name.replace(/Provider$/, '')}Context.tsx`;
    if (!existsSync(frontSrc(rel))) continue;
    const ctx = read(rel);
    assert.ok(!usesI18n(ctx), `${rel} usa textos traduzidos, mas ${name} fica por fora do I18nProvider`);
    for (const m of ctx.matchAll(/from '\.\.\/components\/([\w/]+)'/g)) {
      const comp = `components/${m[1]}.tsx`;
      if (existsSync(frontSrc(comp))) {
        assert.ok(!usesI18n(read(comp)), `${comp} (montado por ${name}) usa textos traduzidos, mas fica por fora do I18nProvider`);
      }
    }
  }
});
