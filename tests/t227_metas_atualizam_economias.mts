import assert from 'node:assert/strict';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { build } from 'esbuild';
import { checkAsync, frontSrc } from './harness.mts';

// Defeito de 29/12/2026: a meta foi excluída, mas a tela Economias (['dashboard', ...]) seguiu somando o valor dela por
// até 5 minutos (staleTime), porque as mutações de meta só invalidavam ['savings-goals'].
//
// Roda os hooks de verdade. utils/api e AuthContext dependem do Vite (import.meta.env), então entram de mentira.
const stubs: Record<string, string> = {
  api: "const ok = async () => ({ success: true, data: { id: 'g1', name: 'Meta' } }); export const apiClient = { get: ok, post: ok, patch: ok, delete: ok };",
  AuthContext: 'export const useAuth = () => ({ currentUser: { id: "u1" } });',
};
// Dentro de node_modules para que os pacotes externos (react, react-query) sejam os mesmos do teste.
const dir = fileURLToPath(new URL('../node_modules/.cache/t227/', import.meta.url));
const outfile = `${dir}goals-${process.pid}.mjs`;
mkdirSync(dir, { recursive: true });
await build({
  entryPoints: [frontSrc('hooks/api/useSavingsGoals.ts')],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
  logLevel: 'silent',
  plugins: [
    {
      name: 'stubs',
      setup(b) {
        b.onResolve({ filter: /\/(utils\/api|context\/AuthContext)$/ }, (a) => ({ path: a.path.split('/').pop()!, namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path] }));
      },
    },
  ],
});
type Hook = () => { mutateAsync: (input: unknown) => Promise<unknown> };
const goals = (await import(pathToFileURL(outfile).href)) as Record<string, Hook>;
rmSync(outfile, { force: true });
const { savingsScreenKey } = await import(pathToFileURL(frontSrc('utils/economiasKeys.ts')).href);

console.log('\n[metas] a tela Economias se atualiza quando uma meta muda');

const cases: Array<[string, string, unknown]> = [
  ['criar', 'useCreateSavingsGoal', { name: 'Meta', targetAmount: 100 }],
  ['editar', 'useUpdateSavingsGoal', { id: 'g1', name: 'Outra' }],
  ['somar a', 'useAddToSavingsGoal', { goalId: 'g1', amount: 10 }],
  ['excluir', 'useDeleteSavingsGoal', 'g1'],
];

for (const [verb, hook, input] of cases) {
  await checkAsync(`${verb} uma meta deixa a leitura de Economias vencida`, async () => {
    const client = new QueryClient();
    try {
      const key = savingsScreenKey('casa', '2026-12');
      client.setQueryData(key, { ok: true });
      let mutate: ReturnType<Hook>['mutateAsync'] | undefined;
      const Probe = () => {
        mutate = goals[hook]!().mutateAsync;
        return null;
      };
      renderToString(createElement(QueryClientProvider, { client }, createElement(Probe)));
      await mutate!(input);
      assert.equal(client.getQueryState(key)?.isInvalidated, true, 'a leitura de Economias continuou valendo no cache');
    } finally {
      client.clear();
    }
  });
}
