# Instruções para agentes neste repositório

## Atualização do app Android: não sugerir APK para mudança de tela

O app Android recebe as mudanças de tela pelo ar desde 08/12/2026: o merge no `main` publica a tela nova junto com o
site, e o celular a baixa sozinho. **Não gere nem sugira instalar APK para levar uma correção de tela ao celular.**
APK novo só para mudança nativa (`android/`, `capacitor.config.ts`, dependências `@capacitor/*` e
`@capgo/capacitor-*`), subindo `versionCode` em `android/version.properties`.

Detalhes, conferência e como voltar atrás: [`docs/atualizacao-do-app.md`](docs/atualizacao-do-app.md).

## Modo demonstração (/demo): responda às rotas novas

O `/demo` responde no lugar da API com `src/demo/demoApi.ts`, com dados inventados. Ao fazer uma tela ler uma rota GET
nova, responda a ela em `DEMO_ROUTES` ou ponha em `OUTSIDE_DEMO` com o motivo (`tests/t109_demo_guard.mts` barra o
esquecimento). As respostas do demo são tipadas com as interfaces das telas e o `scripts/tsc-ceiling.mjs` não aceita erro
de tipo em `src/demo`: um campo novo que a tela exige precisa entrar no demo também.
