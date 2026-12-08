# Instruções para agentes neste repositório

## Atualização do app Android: não sugerir APK para mudança de tela

O app Android recebe as mudanças de tela pelo ar desde 08/12/2026: o merge no `main` publica a tela nova junto com o
site, e o celular a baixa sozinho. **Não gere nem sugira instalar APK para levar uma correção de tela ao celular.**
APK novo só para mudança nativa (`android/`, `capacitor.config.ts`, dependências `@capacitor/*` e
`@capgo/capacitor-*`), subindo `versionCode` em `android/version.properties`.

Detalhes, conferência e como voltar atrás: [`docs/atualizacao-do-app.md`](docs/atualizacao-do-app.md).
