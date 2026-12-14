# Atualização do app Android (pelo ar)

Desde 08/12/2026 o app Android do Prumo (`dev.maxsueleinstein.prumo`) recebe as mudanças de tela sozinho, sem APK
novo. **Mudança de tela não pede APK.** Não gere nem sugira instalar APK para levar uma correção de tela ao celular.

## Como uma mudança de tela chega ao celular

1. O PR é mesclado no `main`.
2. O Cloudflare Pages roda `npm run build`. No deploy de produção (`CF_PAGES_BRANCH=main`) o
   `scripts/build-app-update.mjs` gera, junto com o site:
   - `/app-update/<versão>.zip`: a tela do app, com a API pública embutida;
   - `/app-update/manifest.json`: versão, commit, SHA-256 do zip e `minNative`.
3. O app (`src/native/liveUpdate*`, plugin `@capgo/capacitor-updater` em modo manual) lê o manifesto ao abrir e ao
   voltar do segundo plano (no máximo a cada 10 min), baixa o zip, confere o SHA-256 e troca a tela quando o app vai
   para o segundo plano (ou na abertura seguinte). Na primeira vez que a tela nova aparece visível, mostra "Tela
   atualizada".
4. Sem internet, o app abre com a última tela baixada.

Para conferir: `curl https://prumo.maxsueleinstein.dev/app-update/manifest.json` mostra a versão publicada (campo
`version`, como "0.6.0"); no app, Ajustes › Avançado › Sobre o app mostra "Versão 0.6.0" em destaque, a data da
publicação (no fuso do aparelho), a versão do APK, e tem "Procurar atualização". A conferência é pelo número da versão,
não pelo commit.

## Como a versão sobe

A versão é a do `package.json` (`x.y.z`, sem `-beta`). **Todo PR do frontend sobe a versão**, e o CI barra o PR que não
subir (`tests/t175_versao_visivel.mts` compara com a versão do `main`):

- `feat` (funcionalidade nova): `npm run bump-version -- --minor` (0.6.3 vira 0.7.0);
- `fix`, `chore`, ajuste: `npm run bump-version -- --patch` (0.6.3 vira 0.6.4);
- `--major` só quando o usuário decidir. Commite o `package.json` no mesmo PR.

O script não pergunta nada quando recebe a flag (nem sem terminal). Sem flag e sem terminal ele não muda a versão. O
gancho de pre-commit só avisa se a versão ainda não subiu; quem barra é o CI. O manifesto leva `version` (a do
`package.json`) e `build` (`0.6.0-b<carimbo UTC>`, o nome do zip e o id do pacote no plugin, que garante um zip novo a
cada deploy). O app compara pelo commit, e a versão mais nova vale sobre as antigas `0.5.0-b...`.

## Quando ainda é preciso APK

Só para mudança **nativa**:

- arquivos em `android/` (Kotlin, manifesto, recursos, Gradle), como o leitor de notificações das capturas;
- `capacitor.config.ts`;
- dependências nativas: `@capacitor/*` (menos `@capacitor/cli`) e `@capgo/capacitor-*`, no `package.json` ou nas
  versões resolvidas do `package-lock.json`.

Nesses casos:

1. Suba `versionCode` em `android/version.properties`. O teste `tests/t102_apk_version_code.mts` falha no CI se um
   arquivo nativo mudar sem isso.
2. Se a tela nova depender da mudança nativa, ela só vale em APK com esse `versionCode`: o manifesto leva
   `minNative` igual ao número do arquivo, e um APK mais velho não baixa a tela (Ajustes avisa que precisa de APK
   novo).
3. Gere o APK (`npm run android:sync` e `./gradlew assembleDebug` em `android/`) e instale por cima do app
   (`adb install -r`): login e dados ficam.

## Voltar atrás

- **Tela quebrada que não abre:** volta sozinha para a anterior em 30 s e não é baixada de novo.
- **Reverter o merge** no GitHub: publica a tela anterior como versão nova, e os celulares a baixam.
- **"Rollback" no painel do Cloudflare:** também volta os celulares (o app segue o commit do manifesto publicado).
  Exceção: um APK gerado depois do deploy revertido fica com a própria tela.
- **Chave de emergência sem código:** no ambiente de produção do Pages, `APP_UPDATE_DISABLED=1` (para de distribuir) ou
  `APP_UPDATE_ROLLBACK=builtin` (volta para a tela embutida no APK) e um novo deploy.
- **No aparelho:** Ajustes › Avançado › Sobre o app › "Voltar para a tela original".

Spec e decisões: `specs/atualizacao-pelo-ar.md` e `specs/planos/P42-atualizacao-pelo-ar.md` (pasta de projeto, fora
deste repositório).
