import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { check, frontSrc } from './harness.mts';

// O aviso amarelo "Versão Web: nosso app mobile não está pronto" vinha do projeto anterior, com um botão de bordão
// ("de boas Primo"). O Prumo já tem o app Android e telas feitas para o celular; quem abria o site ou o demo no navegador
// do celular via um aviso falso. Ele sai inteiro (decisão do usuário, 09/12/2026).

console.log('\n[layout] sem o aviso de versão web do projeto anterior');

check('o aviso de versão web não existe mais nem é montado pelo Layout', () => {
  assert.ok(!existsSync(frontSrc('components/MobileBanner.tsx')), 'components/MobileBanner.tsx ainda existe');
  assert.doesNotMatch(readFileSync(frontSrc('components/Layout.tsx'), 'utf8'), /MobileBanner/);
});

check('os textos do aviso saíram das traduções e do tipo', () => {
  for (const file of readdirSync(frontSrc('i18n'))) {
    assert.doesNotMatch(readFileSync(frontSrc(`i18n/${file}`), 'utf8'), /mobileBanner/, file);
  }
  assert.doesNotMatch(readFileSync(frontSrc('context/I18nContext.tsx'), 'utf8'), /mobileBanner/);
});
