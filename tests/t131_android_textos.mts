import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check } from './harness.mts';

// Inglês, fase 5 (specs/estudo-ingles.md): os textos do app Android (aviso da captura, botões, canal) saem do Kotlin
// para res/values/strings.xml (português) e res/values-en/strings.xml (inglês). O Android escolhe pelo idioma do
// aparelho; o A55 segue em português. Esta guarda roda no CI (os testes JVM do android/ não rodam lá).

console.log('\n[android] textos da captura em strings.xml, português e inglês');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf8');
const RES = 'android/app/src/main/res/';
const CAPTURE = 'android/app/src/main/java/dev/maxsueleinstein/prumo/capture/';

function strings(rel: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of read(rel).matchAll(/<string name="([^"]+)"[^>]*>([\s\S]*?)<\/string>/g)) out.set(m[1]!, m[2]!);
  return out;
}

const REQUIRED = [
  'capture_title_purchase', 'capture_title_pix', 'capture_title_other', 'capture_body_open',
  'capture_button_confirm', 'capture_button_dismiss', 'capture_button_edit', 'capture_button_complete',
  'capture_pending_confirmed', 'capture_pending_dismissed', 'capture_button_undo',
  'capture_locked_title', 'capture_locked_text', 'capture_summary_title', 'capture_summary_text',
  'capture_channel_name', 'capture_channel_description',
];

check('há strings.xml em português (values) e em inglês (values-en), com as mesmas chaves da captura', () => {
  assert.ok(existsSync(root + RES + 'values-en/strings.xml'), 'falta res/values-en/strings.xml');
  const pt = strings(RES + 'values/strings.xml');
  const en = strings(RES + 'values-en/strings.xml');
  for (const key of REQUIRED) {
    assert.ok(pt.get(key)?.trim(), `português sem ${key}`);
    assert.ok(en.get(key)?.trim(), `inglês sem ${key}`);
  }
  const capture = (m: Map<string, string>) => [...m.keys()].filter((k) => k.startsWith('capture_')).sort();
  assert.deepEqual(capture(en), capture(pt), 'as chaves capture_* dos dois idiomas diferem');
});

check('o inglês não ficou com texto em português e os formatos têm o mesmo argumento do valor', () => {
  const pt = strings(RES + 'values/strings.xml');
  const en = strings(RES + 'values-en/strings.xml');
  for (const key of REQUIRED) {
    const text = en.get(key)!;
    assert.doesNotMatch(text, /[ãõçáéíóúâêô]|\b(Compra|confirmar|Toque|Desfazer|capturad)/i, `${key} em português: ${text}`);
    assert.equal((text.match(/%1\$s/g) ?? []).length, (pt.get(key)!.match(/%1\$s/g) ?? []).length, `${key}: argumento diferente`);
  }
});

check('o Kotlin da captura não tem mais texto de tela fixo (só nomes de pacote, rotas e mensagens de erro técnicas)', () => {
  const words = /\b(Confirmar|Descartar|Editar|Completar|Confirmado|Descartado|Desfazer|Desbloqueie|Toque|Capturas|Compras?|Avisa|Saída|Pix de)\b/;
  for (const file of readdirSync(root + CAPTURE).filter((f) => f.endsWith('.kt'))) {
    const code = read(CAPTURE + file)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    for (const literal of code.match(/"(?:[^"\\n]|\.)*"/g) ?? []) {
      assert.doesNotMatch(literal, words, `${file}: ${literal}`);
      assert.doesNotMatch(literal, /[ãõçáéíóúâêô]/i, `${file}: ${literal}`);
    }
  }
});
