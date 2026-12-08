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

Para conferir: `curl https://prumo.maxsueleinstein.dev/app-update/manifest.json` mostra o commit publicado; no app,
Ajustes › Avançado › Sobre o app mostra a versão do APK e a da tela, e tem "Procurar atualização".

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
