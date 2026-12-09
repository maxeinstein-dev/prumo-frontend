import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { check, frontSrc } from './harness.mts';

// Inglês, fase 4: o resto do app (importadores, investimentos, pessoas, gastos, contas, capturas, cadastro). A guarda
// da fase 3 passa a valer para todo o src: nenhum texto com acento escrito direto no código, fora das traduções, dos
// *Texts.ts (o português de reserva), do demo (dados inventados em português, traduzidos por localizeDemo) e dos
// arquivos de EXEMPT, cada um com o motivo. Uma linha que lê texto de banco ou planilha em português (não é texto de
// tela) termina com `// pt-data: <motivo>` e fica de fora.

console.log('\n[idioma] o resto do app em inglês');

/** Files allowed to hold Portuguese literals, with the reason. Keep it short: every entry is a screen text risk. */
export const EXEMPT: Record<string, string> = {};

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const rel = (file: string) => file.split(String.fromCharCode(92)).join('/').split('/src/').pop() as string;

check('guarda: nenhum arquivo do app escreve texto em português direto no código', () => {
  const accent = /[áàâãéêíóôõúçÁÉÍÓÚÃÕÇ]/;
  const literal = /'[^'\n]*'|"[^"\n]*"|`[^`]*`|>[^<>{}\n]+</g;
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    const r = rel(file);
    if (!/\.(ts|tsx)$/.test(r) || r.startsWith('i18n/') || r.startsWith('demo/') || /Texts\.ts$/.test(r) || r in EXEMPT) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const s = line.trim();
      if (s.startsWith('//') || s.startsWith('*') || s.startsWith('/*') || s.startsWith('import')) return;
      if (/\/\/ pt-data: \S.{8,}$/.test(s)) return;
      for (const m of line.matchAll(literal)) if (accent.test(m[0])) hits.push(`${r}:${i + 1}: ${m[0].slice(0, 60)}`);
    });
  }
  assert.deepEqual(hits.slice(0, 40), [], `${hits.length} textos em português no código`);
});

// A guarda acima só vê acento: na prévia em inglês ainda apareciam "Ontem", "Valor aplicado", "da carteira", "2 mil" e
// as mensagens de erro. Esta pega o português sem acento pelas palavras de ligação ("de", "da", "para", "com"...) e
// por palavras de tela que abrem um texto ("Ontem", "Valor", "Cancelar"...).
check('guarda: nenhum texto em português sem acento escrito direto no código', () => {
  const literal = /'[^'\n]*'|"[^"\n]*"|`[^`]*`|>[^<>{}\n]+</g;
  const words = / (de|do|da|dos|das|para|com|sem|por|pelo|pela|no|na|nos|nas|um|uma|ao|aos|seu|sua|ou|mais|ainda|foram|todas|todos|ontem|hoje|mil)[ .,:;!?'"`<]/i;
  const startWords = /^['"`>]\s*(Ontem|Hoje|Valor|Ganho|Ativos|Investido|Estimado|Todas|Todos|Carregar|Mostrar|Salvar|Cancelar|Fechar|Editar|Excluir|Adicionar|Nova|Novo|Sem|Conta|Pendente|Vence|Pago|Recebido)\b/;
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    const r = rel(file);
    if (!/\.(ts|tsx)$/.test(r) || r.startsWith('i18n/') || r.startsWith('demo/') || /Texts\.ts$/.test(r) || r in EXEMPT) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const s = line.trim();
      if (/^(\/\/|\*|\/\*|import)/.test(s) || /\/\/ pt-data: \S.{8,}$/.test(s)) return;
      for (const m of line.matchAll(literal)) {
        const t = m[0];
        if (/^['"`]\s*[\w./@#:-]*\s*['"`]$/.test(t)) continue;
        if (words.test(t) || startWords.test(t)) hits.push(`${r}:${i + 1}: ${t.slice(0, 60)}`);
      }
    });
  }
  assert.deepEqual(hits.slice(0, 40), [], `${hits.length} textos em português sem acento no código`);
});

check('EXEMPT só lista arquivos que existem e dizem o motivo', () => {
  for (const [r, why] of Object.entries(EXEMPT)) {
    assert.ok(statSync(frontSrc(r)).isFile(), r);
    assert.ok(why.trim().length > 20, `${r}: motivo curto demais`);
  }
});

check('as telas mostram a categoria do sistema pelas traduções, não pela tabela em português', () => {
  const hits = walk(frontSrc('components'))
    .concat(walk(frontSrc('pages')))
    .filter((f) => /CATEGORY_NAME_DISPLAY\[/.test(readFileSync(f, 'utf8')))
    .map(rel);
  assert.deepEqual(hits, []);
});
