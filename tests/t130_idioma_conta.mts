import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// Inglês, fase 5 (specs/estudo-ingles.md): com login, a escolha do idioma também vai para o `locale` da conta (a API
// escreve as notificações e os avisos nele); ao entrar, o idioma da conta vale se o aparelho ainda não escolheu. O demo
// nunca lê nem grava a conta (a conta inventada do demo é em português e não pode desfazer o idioma do navegador).

console.log('\n[idioma da conta] escolha gravada na conta e lida ao entrar');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/accountLocale.ts')).href);
const read = (rel: string) => readFileSync(frontSrc(rel), 'utf8');

check('ao entrar: o idioma da conta vale quando o aparelho ainda não escolheu', () => {
  assert.equal(A.accountLocaleToApply({ saved: null, account: 'en-US', demo: false }), 'en-US');
  assert.equal(A.accountLocaleToApply({ saved: null, account: 'pt-BR', demo: false }), 'pt-BR');
});

check('ao entrar: a escolha do aparelho vence a conta; conta sem idioma válido não muda nada', () => {
  assert.equal(A.accountLocaleToApply({ saved: 'pt-BR', account: 'en-US', demo: false }), null);
  assert.equal(A.accountLocaleToApply({ saved: 'en-US', account: 'pt-BR', demo: false }), null);
  assert.equal(A.accountLocaleToApply({ saved: null, account: null, demo: false }), null);
  assert.equal(A.accountLocaleToApply({ saved: null, account: 'fr-FR', demo: false }), null);
  assert.equal(A.accountLocaleToApply({ saved: 'xx', account: 'en-US', demo: false }), 'en-US', 'escolha salva inválida não conta');
});

check('no demo, a conta inventada nunca muda o idioma', () => {
  assert.equal(A.accountLocaleToApply({ saved: null, account: 'pt-BR', demo: true }), null);
});

await checkAsync('escolher com login grava na conta e só depois busca os dados de novo (os textos da API já vêm no idioma novo)', async () => {
  const calls: string[] = [];
  await A.persistLocaleChoice({
    next: 'en-US',
    signedIn: true,
    demo: false,
    account: 'pt-BR',
    save: async (locale: string) => {
      calls.push(`save:${locale}`);
    },
    refresh: async () => {
      calls.push('refresh');
    },
  });
  assert.deepEqual(calls, ['save:en-US', 'refresh']);
});

await checkAsync('sem login, no demo ou com a conta já no idioma: não grava, só busca de novo', async () => {
  for (const ctx of [
    { signedIn: false, demo: false, account: null },
    { signedIn: true, demo: true, account: 'pt-BR' },
    { signedIn: true, demo: false, account: 'en-US' },
  ]) {
    const calls: string[] = [];
    await A.persistLocaleChoice({
      next: 'en-US',
      ...ctx,
      save: async () => {
        calls.push('save');
      },
      refresh: async () => {
        calls.push('refresh');
      },
    });
    assert.deepEqual(calls, ['refresh'], JSON.stringify(ctx));
  }
});

await checkAsync('falha ao gravar na conta (sem rede) não impede a troca: os dados são buscados de novo mesmo assim', async () => {
  const calls: string[] = [];
  await A.persistLocaleChoice({
    next: 'pt-BR',
    signedIn: true,
    demo: false,
    account: 'en-US',
    save: async () => {
      throw new Error('offline');
    },
    refresh: async () => {
      calls.push('refresh');
    },
  });
  assert.deepEqual(calls, ['refresh']);
});

check('o provedor de idioma usa as duas regras com a conta logada', () => {
  const src = read('context/I18nContext.tsx');
  assert.match(src, /accountLocaleToApply\(/, 'lê o idioma da conta ao entrar');
  assert.match(src, /persistLocaleChoice\(/, 'grava a escolha na conta');
  assert.match(src, /isDemoActive\(\)/, 'o demo fica de fora');
});
