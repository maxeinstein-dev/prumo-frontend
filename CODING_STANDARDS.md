# Padrões de código — frontend do Prumo

Este arquivo é lido na **revisão** de um diff, não durante a implementação. Ele guarda só o que pede julgamento. O que
uma ferramenta já barra está listado no fim e não deve ser repetido como achado.

## 1. Dinheiro

- **A tela mostra, o servidor calcula.** Soma, saldo, sobra, teto, percentual e previsão vêm prontos da API. Achado:
  qualquer conta de dinheiro nova feita num componente, hook ou `utils/`.
- **Exceção: prévia enquanto o usuário digita** (divisão entre pessoas, parcelas). Ela espelha a regra do servidor em
  centavos inteiros, mora em `src/utils/`, e tem teste. O valor gravado é sempre o que o servidor devolve.
- **O mesmo número, o mesmo nome, em todas as telas.** Se duas telas mostram a mesma coisa, leem o mesmo campo da
  mesma rota. Achado: um total recalculado na tela a partir de uma lista.
- Valor estimado aparece com "≈"; valor firme, sem.

## 2. Quanto a tela mostra (mobile-first, 390 px)

- **Um número por cartão.** O segundo número só aparece quando é diferente do primeiro.
- **Explicação no toque.** Frase de ajuda não fica fixa: vai para o "i" ou para a área que abre.
- **Uma linha por item.** A segunda linha só existe quando diz algo que a primeira não diz.
- **Uma visão por vez.** Duas formas de ver a mesma coisa viram abas, não blocos empilhados.
- **Bloco vazio não aparece.**
- Teto de blocos: 4 no Início, 5 nas demais telas (faixa de aviso e cabeçalho não contam). Bloco novo no Início só
  entra tirando outro.
- Toda tela é pensada primeiro para o celular; a versão larga é a mesma informação com mais respiro, não mais dados.

## 3. Texto

- Usa os termos do glossário do jeito que estão lá. Achado: dois nomes para a mesma coisa, ou um
  nome novo para algo que já tem nome.
- Curto, na voz do usuário ("Paguei todas as contas?"), sem jargão de sistema ("pendente", "registro", "sincronizado").
- Toda chave nova tem português e inglês no mesmo PR, e o inglês é tradução de verdade, não cópia.

## 4. Onde o código mora

- **Lógica pura em `src/utils/`**, sem React, testada por `tests/`. Componente não esconde regra.
- **Chamada de API em `src/hooks/api/`**, uma função de opções por consulta. A chave do react-query começa pelo recurso
  (`['transactions', ...]`) para a invalidação pegar.
- **Componente novo em `src/components/<área>/`.** Não engordar página: `pages/CreditCards.tsx` e
  `pages/Transactions.tsx` já passam de mil linhas; mudança nelas extrai, não acrescenta.
- A versão de celular de uma tela é o componente `Mobile*` da área; regra de negócio não se duplica entre a versão de
  celular e a larga.

## 5. Carregamento, erro e sem internet

- Com dado em cache, a tela mostra o dado e avisa que está desatualizado; **não troca dado por mensagem de erro**.
- Erro diz o que aconteceu e o que fazer ("Tentar de novo"), sem código nem texto técnico.
- Ação que muda dinheiro mostra o resultado que o servidor confirmou, não o que a tela supôs.

## 6. Testes

- Testam **comportamento pela interface**: a função pública de `utils/` ou o diálogo real no simulador
  (`tests/dialog-sim`). Achado: teste que espia estado interno ou que quebraria numa refatoração sem mudar o resultado.
- O valor esperado vem de um exemplo escrito à mão, nunca recalculado do mesmo jeito que o código.
- O teste entra no mesmo PR e falhava antes da mudança; a descrição do PR diz qual.
- Regra que não pode regredir vira guarda (`tests/tNNN_*.mts`), provada por sabotagem.
- **Todos os dados são inventados.** O repositório é público: nenhum valor, nome, estabelecimento ou coordenada real.

## 7. App Android (`android/`)

- Nada do que o leitor de notificações lê vai para log (título, texto, valor, localização).
- A lista de aplicativos lidos fica num lugar só (`AllowedPackages`); pacote novo entra junto com o leitor dele.
- A captura nunca se perde nem atrasa por causa de um recurso opcional (rede, localização, permissão negada).
- Tela que depende de algo nativo novo confere a versão nativa antes de usar.

## 8. Compatibilidade

- A tela chega ao celular sozinha depois do merge; o backend correspondente já tem de estar publicado.
- Uma tela não pode quebrar com a resposta antiga da API durante a troca: campo novo é opcional até o backend subir.

## Já barrado por ferramenta (não reportar)

| Regra | Onde |
|---|---|
| Português direto no código | `tests/t116` |
| Valor digitado lido à mão; campo de dinheiro fora da máscara | `tests/t117`, `t118` |
| Rota GET nova sem resposta no `/demo` | `tests/t109` |
| Mudança nativa sem subir `versionCode` | `tests/t102`, `scripts/native-guard.mjs` |
| PR sem subir a versão | `tests/t175`, `scripts/check-version.mjs` |
| Erros de tipo acima do teto | `scripts/tsc-ceiling.mjs` |
| Regras de largura no celular já medidas (tabelas, avisos, casca) | `tests/t160` |
| Nome antigo do projeto | `tests/t106` |
| Estilo e imports | `npm run lint` |
