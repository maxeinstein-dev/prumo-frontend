/**
 * Texts of the server's refusals (P49, erros por código). The screen never shows the server's sentence: utils/apiError.ts
 * picks one of these by the error code. Keys:
 * - base sentences (generic, generic with the code, the validation sentences);
 * - `errField_<field>`: the name of a form field in the validation sentence ("Confira estes campos: Valor, Data.");
 * - `err_<CODE>`: the text of a code the backend sends (copy of its catalog in tests/backend-error-codes.json).
 * The same keys are in i18n/pt-BR.json and i18n/en-US.json; the other locales fall back to Portuguese here. No React:
 * outside React the language comes from appLocale(). Placeholders are written as {name}; money in reais as {name:money}.
 */
import enUS from '../i18n/en-US.json';
import { appLocale, moneyPlain } from './locale';

export const ERROR_TEXTS_PT = {
  // base sentences
  errGeneric: 'Não foi possível concluir.',
  errWithCode: '{text} (código {code})',
  errCheckFields: 'Confira estes campos: {fields}.',
  errCheckData: 'Confira os dados e tente de novo.',

  // field names of the validation sentence (the last non-numeric part of the path the server names)
  errField_amount: 'Valor',
  errField_date: 'Data',
  errField_description: 'Descrição',
  errField_name: 'Nome',
  errField_accountId: 'Conta',
  errField_fromAccountId: 'Conta de origem',
  errField_toAccountId: 'Conta de destino',
  errField_sourceAccountId: 'Conta de origem',
  errField_categoryName: 'Categoria',
  errField_month: 'Mês',
  errField_dueDate: 'Vencimento',
  errField_dueDay: 'Dia do vencimento',
  errField_installments: 'Parcelas',
  errField_totalInstallments: 'Parcelas',
  errField_percent: 'Percentual',
  errField_paidByPersonId: 'Pessoa',
  errField_personId: 'Pessoa',
  errField_targetAmount: 'Valor da meta',
  errField_monthlyLimit: 'Teto',
  errField_creditLimit: 'Limite',
  errField_notes: 'Observação',
  errField_email: 'E-mail',
  errField_password: 'Senha',

  // generic codes (they never show the code: it helps nobody report anything)
  err_BAD_REQUEST: 'O servidor recusou os dados. Confira e tente de novo.',
  err_CONFLICT: 'Isso mudou ou já existe. Atualize a tela e tente de novo.',
  err_NOT_FOUND: 'Isso não existe mais.',
  err_UNAUTHORIZED: 'Sua sessão terminou. Entre de novo.',
  err_INVALID_TOKEN: 'Sua sessão terminou. Entre de novo.',
  err_EMAIL_NOT_VERIFIED: 'Confirme seu e-mail antes de entrar.',
  err_FORBIDDEN: 'Você não tem permissão para isso.',
  err_INSUFFICIENT_ROLE: 'Só quem edita a casa pode fazer isso.',
  err_TOO_MANY_REQUESTS: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
  err_RATE_LIMIT_EXCEEDED: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
  err_PAYLOAD_TOO_LARGE: 'O arquivo ou os dados são grandes demais.',
  err_UNSUPPORTED_MEDIA_TYPE: 'Esse tipo de arquivo não é aceito.',
  err_INTERNAL_ERROR: 'Erro no servidor. Tente de novo em instantes.',
  err_TEXT_HAS_NUL: 'Um dos textos tem um caractere invisível que não pode ser salvo. Confira o arquivo ou o texto e tente de novo.',
  err_REGISTRATION_DISABLED: 'O cadastro está fechado neste servidor.',

  // specific codes the backend already sends (the sentences the screens already had are reused)
  err_PERSON_IS_SELF: 'Você não pode dividir um gasto com você mesmo.',
  err_CATEGORY_IN_USE: 'Esta categoria ainda é usada em transações, recorrências ou orçamentos. Una com outra categoria para movê-los.',
  err_CATEGORY_NAME_TAKEN: 'Já existe uma categoria com esse nome (maiúsculas, acentos e espaços não contam). Escolha outro nome ou una as duas.',
  err_CATEGORY_MERGE_SELF: 'Escolha outra categoria: não dá para unir uma categoria com ela mesma.',
  err_CATEGORY_MERGE_TYPE_MISMATCH: 'Só é possível unir categorias do mesmo tipo (receita com receita, despesa com despesa).',
  err_CATEGORY_MERGE_TARGET_INVALID: 'Esta categoria não pode ser o destino de uma união.',
  err_CATEGORY_MERGE_BUDGET_UNRESOLVABLE: 'Não dá para somar os orçamentos: um deles é um percentual da renda-base e a renda-base ainda não foi definida nesse mês. Defina a renda-base em Gastos e tente de novo.',
  err_CATEGORY_MERGE_SHARE_OVER_LIMIT: 'Não dá para unir: os percentuais dos dois orçamentos somariam mais de 100% da renda-base. Reduza um deles em Gastos e tente de novo.',
  err_SIMILAR_SALARY_RECURRENCE: 'Já existe uma recorrência parecida com este salário.',
  err_CAPTURE_INCOMPLETE: 'Faltam dados nesta captura: confira na tela de confirmação.',
  err_CAPTURE_OWN_TRANSFER: 'Esta captura parece uma transferência entre suas contas: confira na tela de confirmação.',
  err_CAPTURE_INVESTMENT: 'Esta captura parece um investimento: confira na tela de confirmação.',
  err_CAPTURE_OVER_LIMIT: 'Esta captura passa do valor da confirmação rápida: confira na tela de confirmação.',
  err_CAPTURE_BILL_PAYMENT: 'Esta captura parece o pagamento de uma conta: confira na tela de confirmação.',
  err_OPEN_FINANCE_NOT_CONFIGURED: 'O Open Finance não está configurado no servidor (faltam as chaves da Pluggy).',
  err_OPEN_FINANCE_AUTH_FAILED: 'A Pluggy recusou as chaves do servidor. Confira se o segredo venceu.',
  err_OPEN_FINANCE_UNAVAILABLE: 'A Pluggy não respondeu agora. Tente de novo em instantes.',

  // P49 ticket 20: Ajustes > Conexões (register and renew a connection, link its accounts, the savings boxes). The two
  // texts the card had for the Pluggy failures (invOfNotConfigured, invOfAuthFailed) were the ones above: moved here.
  err_OPEN_FINANCE_LINK_TAKEN: 'Esta conexão já está cadastrada: confira o id copiado do Meu Pluggy.',
  err_OPEN_FINANCE_LINK_REPEATED: 'A mesma conta aparece em dois vínculos: escolha uma conta do Prumo diferente para cada vínculo.',
  err_OPEN_FINANCE_SAVINGS_NAME_REPEATED: 'O nome "{name}" aparece duas vezes nos cofrinhos: use cada nome uma vez só, contando os outros nomes.',
  err_OPEN_FINANCE_ITEM_NOT_FOUND: 'Essa conexão não existe mais. Atualize a tela.',
  // P49 ticket 21: o motivo da última importação (lastErrorCode de GET /open-finance/links), nunca lançados
  err_OPEN_FINANCE_AUTHORIZATION_EXPIRED: 'A autorização deste banco venceu: reconecte no Meu Pluggy.',
  err_OPEN_FINANCE_WAITING_USER_ACTION: 'O banco espera uma ação no Meu Pluggy antes de atualizar.',

  // "not found" by resource (P49 ticket 02 sends them; the texts come first so that ticket needs no frontend PR)
  err_ACCOUNT_NOT_FOUND: 'Essa conta não existe mais.',
  err_TRANSACTION_NOT_FOUND: 'Essa transação não existe mais.',
  err_RECURRING_NOT_FOUND: 'Essa recorrência não existe mais.',
  // P48 07: "Lançar a partir deste" in the Fluxo
  err_RECURRING_OCCURRENCE_MOVED: 'Essa conta já foi lançada, paga ou pulada. Atualize o Fluxo.',
  err_RECURRING_OCCURRENCE_HELD: 'Este mês já tem um lançamento ligado a esta recorrência.',
  err_PAYROLL_EVENT_COVERED: 'Esse evento já tem um lançamento. Atualize o Fluxo.',
  err_PAYROLL_EVENT_UNKNOWN: 'Esse evento não existe mais no vínculo. Atualize o Fluxo.',
  err_PAYROLL_EVENT_NOT_PLAIN_INCOME: 'Só uma receita comum (sem estorno e sem recorrência) pode cobrir esse evento.',
  err_SAVINGS_GOAL_NOT_FOUND: 'Essa meta não existe mais.',
  err_PERSON_NOT_FOUND: 'Essa pessoa não existe mais.',
  err_USER_NOT_FOUND: 'Esse usuário não existe mais.',
  err_EMPLOYMENT_NOT_FOUND: 'Esse trabalho não existe mais.',
  err_CATEGORY_NOT_FOUND: 'Essa categoria não existe mais.',
  err_CATEGORY_GROUP_NOT_FOUND: 'Esse grupo de gastos não existe mais.',
  err_POSITION_NOT_FOUND: 'Essa posição não existe mais.',
  err_HOUSEHOLD_NOT_FOUND: 'Essa casa não existe mais.',
  err_CAPTURE_NOT_FOUND: 'Essa captura não existe mais.',
  err_BUDGET_NOT_FOUND: 'Esse teto não existe mais.',
  err_MEMBER_NOT_FOUND: 'Esse membro da casa não existe mais.',
  err_INVITE_NOT_FOUND: 'Esse convite não existe mais.',
  err_SETTLEMENT_NOT_FOUND: 'Esse acerto não existe mais.',

  // "Quem pagou" (P49 ticket 03: the refusals of PUT /transactions/:id/payer, the baixa and the payer of a recurrence)
  err_PAYER_FROM_BANK: 'Esta compra veio do banco ou de uma notificação: o dinheiro saiu da sua conta, então não dá para dizer que outra pessoa pagou. Se foi para ela, use Dividir e marque que ela te deve.',
  err_PAYER_LINKED_TO_SETTLEMENT: 'Esta despesa está ligada a um acerto: desfaça o vínculo antes de escolher quem pagou.',
  err_PAYER_HAS_SPLIT: 'Tire a divisão desta despesa antes de escolher quem pagou ou de dar baixa.',
  err_PAYER_SPLIT_NOT_ALLOWED: 'Despesa paga por outra pessoa não pode ser dividida também: escolha uma das duas.',
  err_PAYER_ONLY_EXPENSE: 'Só despesa pode ser paga por outra pessoa.',
  err_PAYER_NO_ACCOUNT: 'Despesa paga por outra pessoa não sai de nenhuma conta: deixe a conta em branco.',
  err_PAYER_INSTALLMENT: 'Compra parcelada não pode ser paga por outra pessoa.',
  err_PAYER_REFUND: 'Estorno não pode ser pago por outra pessoa.',
  err_PAYER_INVOICE_PAYMENT: 'Pagamento de fatura não pode ser pago por outra pessoa.',
  err_PAYER_CARD_PURCHASE: 'Compra no cartão ainda não pode ser paga por outra pessoa.',
  err_PAYER_BACK_TO_CARD: 'Uma despesa paga por outra pessoa não pode voltar para um cartão: escolha uma conta.',
  err_PAYER_ACCOUNT_REQUIRED: 'Para voltar a "Eu", escolha a conta que pagou.',
  err_PAYER_ALREADY_SELF: 'Esta despesa já é paga por você. Para trocar a conta, edite o lançamento.',
  err_PAYER_PERSON_INACTIVE: 'A pessoa {name} está inativa: reative-a em Pessoas antes de escolher quem pagou.',
  err_PAYER_SETTLE_ON_CARD: 'Quando você paga, a baixa não pode ir para um cartão de crédito: escolha uma conta.',
  err_PAYER_NOTHING_TO_SETTLE: 'Esta despesa não tem outra pessoa como pagadora, então não há baixa a dar. Atualize a tela.',
  err_RECURRING_PAYER_ONLY_EXPENSE: 'Só recorrência de despesa pode ter alguém que paga.',
  err_RECURRING_PAYER_WITH_DEFAULT_SPLIT: 'Recorrência paga por outra pessoa não pode ter divisão padrão: tire uma das duas.',
  err_RECURRING_PAYER_ON_CARD: 'Recorrência paga por outra pessoa não pode usar cartão de crédito como conta de referência: escolha uma conta.',

  // Creating, editing and deleting a transaction: refund, installments, transfers, splits (P49 ticket 04)
  err_HOUSEHOLD_REQUIRED: 'Não deu para saber de qual casa é este lançamento. Atualize a tela e tente de novo.',
  err_TRANSACTION_REFUND_ONLY_INCOME: 'Estorno só vale para receita: lance como receita ou desmarque "É estorno".',
  // P48 ticket 01: the refund linked to its purchase (params.remaining is money in reais)
  err_TRANSACTION_REFUND_LINK_NOT_REFUND: 'Só um estorno pode ficar ligado a uma compra: marque "É estorno" ou lance sem a compra.',
  err_TRANSACTION_REFUND_TARGET_NOT_FOUND: 'A compra deste estorno não foi encontrada. Atualize o Extrato e tente de novo.',
  err_TRANSACTION_REFUND_TARGET_NOT_PURCHASE: 'Só uma compra comum pode ser estornada (não transferência, pagamento de fatura, outro estorno nem despesa paga por outra pessoa).',
  err_TRANSACTION_REFUND_OVER_PURCHASE: 'O estorno passa do valor da compra. Ainda pode ser estornado até {remaining:money}.',
  err_TRANSACTION_PURCHASE_BELOW_REFUNDED: 'O valor da compra não pode ficar abaixo do que já foi estornado ({minimum:money}).',
  err_TRANSACTION_REFUNDED_PURCHASE_TYPE: 'Esta compra tem estorno ligado e continua sendo uma compra. Desligue ou apague os estornos antes.',
  err_TRANSACTION_PURCHASE_HAS_REFUNDS: 'Esta compra tem {count} estorno(s) ligado(s). Exclua pelo Extrato, que pergunta o que fazer com eles.',
  err_TRANSACTION_COMPETENCE_TYPE: 'Mês de referência só vale para receita e despesa.',
  err_TRANSACTION_COMPETENCE_OUT_OF_RANGE: 'O mês de referência precisa ficar a até {months} meses da data do lançamento.',
  err_TRANSACTION_TYPE_CHANGE_NOT_ALLOWED: 'Transferência não pode virar receita ou despesa, nem o contrário. Apague e lance de novo.',
  err_TRANSACTION_BATCH_UNKNOWN_ACCOUNT: 'Uma das contas não existe mais. Atualize a tela e tente de novo.',
  err_TRANSACTION_NOT_SPLIT: 'Este lançamento não está dividido. Atualize a tela.',
  err_TRANSACTION_BUSY: 'Este lançamento está sendo alterado em outro lugar agora. Tente de novo.',
  err_TRANSACTION_CHANGED_ELSEWHERE: 'Este lançamento foi alterado em outra tela ou por outra pessoa. Atualize a tela e tente de novo.',
  err_CATEGORY_UNAVAILABLE: 'Esta categoria não existe mais. Escolha outra.',
  err_INVOICE_PAYMENT_BY_PAY_ROUTE: 'Pagamento de fatura se lança pelo botão de pagar fatura, em Cartões.',
  err_INSTALLMENT_AMOUNT_TOO_SMALL: 'O valor é pequeno demais para tantas parcelas. Diminua o número de parcelas.',
  err_INSTALLMENT_ONLY_CARD: 'Compra parcelada só vale no cartão de crédito. Escolha um cartão ou lance à vista.',
  // P48 04: a card purchase in cash that becomes installments (PUT /transactions/:id/installment-plan)
  err_INSTALLMENT_PLAN_NOT_PURCHASE: 'Só uma compra comum, paga e à vista no cartão pode virar parcelada.',
  err_INSTALLMENT_PLAN_ALREADY_INSTALLMENTS: 'Esta compra já é parcelada.',
  err_INSTALLMENT_PLAN_SPLIT_NOT_PROPORTIONAL: 'A divisão desta compra foi feita em valores exatos. Desfaça a divisão antes de parcelar.',
  err_INSTALLMENT_PLAN_PAID_INVOICE: 'A fatura {month} já foi paga e mudaria de valor. Confira o aviso das parcelas e confirme para salvar.',
  err_INSTALLMENT_PLAN_REF_TAKEN: 'Uma parcela desta compra já veio do banco. Concilie a parcela em vez de parcelar de novo.',
  err_INSTALLMENT_PLAN_TOTAL_CHANGE: 'As parcelas do banco mudam o total da compra mais que alguns centavos. Confira a prévia e confirme para salvar.',
  // P48 05: a purchase in installments that cannot be redone (which installment and why)
  err_INSTALLMENT_PLAN_SERIES_INCOMPLETE: 'Falta a parcela {missing}/{total} desta compra (a história começa no meio). Não dá para refazer as parcelas.',
  err_INSTALLMENT_PLAN_SERIES_MIXED: 'A parcela {number} está em outra conta, categoria ou divisão. Iguale as parcelas antes de mudar o número.',
  err_INSTALLMENT_PLAN_INSTALLMENT_BANK_LINE: 'O banco já mostrou a parcela {number}/{total}. Não dá para tirá-la da compra.',
  err_INSTALLMENT_PLAN_INSTALLMENT_CAPTURE: 'A parcela {number}/{total} veio de uma captura. Não dá para tirá-la da compra.',
  err_INSTALLMENT_PLAN_INSTALLMENT_SETTLEMENT: 'A parcela {number}/{total} está num acerto com uma pessoa. Desfaça o acerto antes.',
  err_TRANSFER_SAME_ACCOUNT: 'A conta de origem e a de destino são a mesma. Escolha outra.',
  err_TRANSFER_CURRENCY_MISMATCH: 'As duas contas usam moedas diferentes: a transferência precisa ser entre contas da mesma moeda.',
  err_TRANSFER_INCOME_CATEGORY: 'A categoria de uma transferência precisa ser de despesa.',
  err_SPLIT_USER_NOT_MEMBER: 'Uma das pessoas da divisão não é membro desta casa.',
  err_SPLIT_USER_ROLE: 'Só quem edita a casa pode entrar numa divisão.',
  err_SPLIT_USER_NO_HOUSEHOLD: 'Uma das pessoas da divisão não tem casa pessoal no Prumo.',
  err_SPLIT_USER_NO_SHARED_ACCOUNT: 'Uma das pessoas da divisão não compartilhou nenhuma conta ou cartão. Ela precisa compartilhar uma nas configurações da conta.',
  err_SPLIT_NOT_YOURS: 'Só a própria pessoa pode marcar a parte dela na divisão.',
  err_ACCOUNT_USE_NOT_ALLOWED: 'Você não tem permissão para usar esta conta.',
  err_ACCOUNT_OWNER_NOT_SHARING: 'O dono desta conta não liberou o uso das contas pessoais dele.',
  // P49 ticket 10: accounts and balances (money in params is written {name:money})
  err_ACCOUNT_HOUSEHOLD_REQUIRED: 'Não deu para saber de qual casa são as contas. Atualize a tela e tente de novo.',
  err_ACCOUNT_LINK_NOT_BANK: 'O cartão só pode ser vinculado a uma conta de banco, não a outro cartão.',
  err_ACCOUNT_OWNER_ONLY_INVESTMENT: 'Só conta de investimento tem dono do investimento.',
  err_ACCOUNT_OWNER_NOT_MEMBER: 'O dono do investimento precisa ser alguém da casa.',
  err_ACCOUNT_VALUATION_ONLY_INVESTMENT: 'Só conta de investimento tem valor de mercado.',
  err_ACCOUNT_INSUFFICIENT_BALANCE: 'Saldo insuficiente nesta conta: o disponível é {available:money}. Atualize a tela e confira o valor.',
  err_ACCOUNT_INSUFFICIENT_ALLOCATED: 'O valor reservado nesta conta não basta: há {allocated:money} reservado.',
  err_ACCOUNT_UNAVAILABLE: 'Esta conta não existe mais. Atualize a tela.',
  err_ACCOUNT_SOURCE_UNAVAILABLE: 'A conta de origem não existe mais ou foi desativada. Atualize a tela.',
  err_ACCOUNT_DESTINATION_UNAVAILABLE: 'A conta de destino não existe mais ou foi desativada. Atualize a tela.',
  err_ACCOUNT_CARD_UNAVAILABLE: 'O cartão não existe mais ou foi desativado. Atualize a tela.',
  err_ACCOUNT_NOT_CREDIT_CARD: 'Esta conta não é um cartão de crédito.',
  err_ACCOUNT_BALANCE_INCONSISTENT: 'O saldo desta conta ficou inconsistente. Use Ajustar saldo para corrigir.',

  // P49 ticket 09: cards and invoices (pay, undo and edit a payment) and the purchase simulator. "Not a card" is
  // err_ACCOUNT_NOT_CREDIT_CARD (ticket 10); "less than a cent per installment" is err_INSTALLMENT_AMOUNT_TOO_SMALL (04).
  // err_REQUEST_INCOMPLETE: a field the app always sends is missing (a slip of the app, not of the person); later tickets reuse it
  err_REQUEST_INCOMPLETE: 'Faltou uma informação no pedido. Atualize a tela e tente de novo.',
  err_INVOICE_PAYMENT_DATE_FUTURE: 'A data do pagamento não pode ser futura: use hoje ou um dia que já passou.',
  err_INVOICE_PAY_FROM_CARD: 'A fatura é paga de uma conta de banco, não de um cartão: escolha outra conta.',
  err_INVOICE_PAYMENT_ZERO: 'O valor do pagamento precisa ser maior que zero. Se a fatura já está paga, não há o que pagar.',
  err_INVOICE_NOT_A_PAYMENT: 'Este lançamento não é um pagamento da fatura deste cartão. Atualize a tela.',
  err_INVOICE_PAYMENT_KEEPS_TYPE: 'Este lançamento é o pagamento de uma fatura e continua sendo: para mudar o tipo, a categoria ou o mês, desfaça o pagamento antes.',
  err_PURCHASE_SIM_AMOUNT_INVALID: 'Informe um valor de compra maior que zero, com no máximo os centavos.',
  err_PURCHASE_SIM_INSTALLMENTS_OUT_OF_RANGE: 'A compra pode ter de 1 a {max} parcelas.',
  err_PURCHASE_SIM_FIRST_MONTH_PAST: 'A primeira parcela não pode ficar num mês que já passou.',
  err_PURCHASE_SIM_FIRST_MONTH_TOO_FAR: 'A primeira parcela pode ficar no máximo {max} meses à frente.',

  // Splitting a transaction with people (P49 ticket 07: PUT and preview of /transactions/:id/shares, the split sent with a
  // new transaction, the edit of a split transaction). `{x:money}` shows a param in reais with the app's money format
  err_SPLIT_FIELD_REQUIRED: 'Falta o valor de uma das pessoas da divisão (linha {position}).',
  err_SPLIT_PERCENT_OUT_OF_RANGE: 'O percentual da linha {position} precisa ser maior que 0 e no máximo 100.',
  err_SPLIT_PERCENT_DECIMALS: 'O percentual da linha {position} pode ter no máximo 2 casas decimais.',
  err_SPLIT_SHARES_OUT_OF_RANGE: 'As cotas da linha {position} precisam ser um número inteiro de 1 a {max}.',
  err_SPLIT_TOTAL_INVALID: 'Só dá para dividir um lançamento com valor maior que zero.',
  err_SPLIT_STRATEGY_UNKNOWN: 'Este jeito de dividir não existe. Atualize o app e tente de novo.',
  err_SPLIT_TOO_MANY_PEOPLE: 'Uma divisão aceita no máximo {max} pessoas.',
  err_SPLIT_PERSON_REPEATED: 'A mesma pessoa aparece duas vezes na divisão: deixe uma linha só para ela.',
  err_SPLIT_PERCENT_OVER_100: 'Os percentuais somam mais de 100%.',
  err_SPLIT_MY_SHARES_OUT_OF_RANGE: 'As suas cotas precisam ser um número inteiro de 0 a {max}.',
  err_SPLIT_PART_TOO_SMALL: 'A parte da linha {position} ficou abaixo de 1 centavo: tire alguém da divisão ou mude os valores.',
  err_SPLIT_SUM_OVER_TOTAL: 'As partes somam {sum:money}, mais que o valor do lançamento ({total:money}).',
  err_SPLIT_NOT_ALLOWED_FOR_TYPE: 'Só receita e despesa podem ser divididas: transferência e pagamento de fatura não.',
  err_SPLIT_PERSON_INACTIVE: 'A pessoa {name} está inativa: reative-a em Pessoas antes de dividir com ela.',
  err_SPLIT_PAID_BY_OTHER: 'Esta despesa foi paga por outra pessoa, e a divisão dela fica por conta do app. Troque quem pagou ou apague a despesa.',
  err_SPLIT_NEW_ONLY_EXPENSE: 'Só despesa pode ser dividida ao lançar.',
  err_SPLIT_EXPENSE_TO_INCOME: 'Este lançamento está dividido, então não pode virar receita. Tire a divisão antes.',
  err_SPLIT_AMOUNT_TOO_SMALL: 'O novo valor ({amount:money}) é pequeno demais para as {parts} partes desta divisão, que precisam de pelo menos 1 centavo cada. Tire a divisão antes.',
  err_SPLIT_AMOUNT_BELOW_SHARES: 'O novo valor ({amount:money}) é menor que as partes deste lançamento ({shares:money}). Diminua as partes antes.',
  err_SPLIT_CHANGED_MEANWHILE: 'A divisão deste lançamento mudou enquanto você salvava. Tente de novo.',
  err_SETTLEMENT_LINK_KEEPS_INCOME: 'Este lançamento está ligado a um acerto que você recebeu, então continua receita. Apague o acerto antes.',
  err_SETTLEMENT_LINK_KEEPS_EXPENSE: 'Este lançamento está ligado a um acerto que você pagou, então continua despesa. Apague o acerto antes.',
  err_AMOUNT_NOT_A_NUMBER: 'Um dos valores não é um número. Confira e tente de novo.',
  err_AMOUNT_TOO_MANY_DECIMALS: 'Um dos valores tem mais de 2 casas decimais: use no máximo os centavos.',
  err_PERSON_NAME_NO_LETTERS: 'O nome precisa ter pelo menos uma letra ou um número.',
  err_PERSON_LABEL_TOO_LONG: '"{label}" fica longo demais (limite de {max} caracteres). Use um nome mais curto.',

  // P49 ticket 05: the capture box and the confirm from the statement. Its installments reuse err_INSTALLMENT_ONLY_CARD
  // and err_INSTALLMENT_AMOUNT_TOO_SMALL (ticket 04). errParam_<name>_<value>: a param value the app translates (the
  // capture's state in params.status).
  err_CAPTURE_NOT_PENDING: 'Esta captura não está mais pendente: ela está {status}.',
  err_CAPTURE_NOT_DISMISSED: 'Só uma captura descartada pode voltar para a Caixa de capturas: esta está {status}.',
  err_CAPTURE_CHANGED_ELSEWHERE: 'Esta captura acabou de mudar em outro aparelho ou aba: confira a lista atualizada.',
  err_CAPTURE_CONFIRMED_AS_OTHER: 'Esta captura já foi confirmada com outro lançamento.',
  err_CAPTURE_TRANSACTION_REMOVED: 'O lançamento criado por esta captura foi apagado. A captura continua confirmada e não pode ser confirmada de novo.',
  err_CAPTURE_IS_XP: 'Captura da XP é confirmada como movimento de investimento, não como lançamento.',
  err_CAPTURE_REFUND_NOT_SETTLEMENT: 'Estorno não pode ser um acerto com uma pessoa.',
  err_CAPTURE_SETTLEMENT_PERSON_INACTIVE: 'A pessoa {name} está inativa: reative-a em Pessoas antes de registrar um acerto com ela.',
  err_CAPTURE_INSTALLMENTS_ONLY_EXPENSE: 'Só despesa pode ser parcelada.',
  err_CAPTURE_INSTALLMENTS_NO_REFERENCE_MONTH: 'Compra parcelada não tem um mês de referência só: cada parcela fica no seu mês. Deixe o mês de referência em branco.',
  err_CAPTURE_LINK_ONLY_INCOME_OR_EXPENSE: 'Só uma receita ou uma despesa pode ser ligada a uma captura.',
  err_CAPTURE_LINK_INSTALLMENT_OR_REFUND: 'Parcela de compra parcelada ou estorno não pode ser ligado a uma captura.',
  err_CAPTURE_LINK_MISMATCH: 'Este lançamento não parece a captura: o valor, o tipo ou o dia são diferentes.',
  err_CAPTURE_LINK_TAKEN: 'Este lançamento já está ligado a outra captura.',
  err_CAPTURE_TRANSFER_NOT_PENDING: 'As duas capturas precisam estar pendentes para virar uma transferência, e uma delas já mudou.',
  err_CAPTURE_TRANSFER_PAIR_INVALID: 'Essas capturas não são uma saída e uma entrada sua do mesmo valor, então não viram uma transferência.',
  err_CAPTURE_IS_ADJUST: 'Esta compra já está no Prumo: use "Virar parcelada", "Usar o valor do banco" ou "Deixar como está".',
  err_CAPTURE_IS_SAVINGS_MOVE: 'Isto é dinheiro guardado ou retirado do cofrinho de uma meta, não um gasto: use "Confirmar" na caixa de capturas.',
  err_CAPTURE_NOT_SAVINGS_MOVE: 'Esta captura não é de um cofrinho.',
  err_CAPTURE_SAVINGS_GONE: 'O cofrinho desta captura foi removido ou voltou para o saldo da conta. Descarte a captura.',
  err_CAPTURE_SAVINGS_BALANCE_UNSETTLED: 'Descartar deixaria o patrimônio errado. Confirme, ou acerte antes o saldo da conta. Se não aparecer essa pergunta, atualize o app.',
  err_TRANSACTION_SAVINGS_MOVE_LOCKED: 'O valor e a conta deste lançamento vêm do banco. Para desfazer, exclua: ele volta para a caixa de capturas.',
  err_OPEN_FINANCE_SAVINGS_GOAL_IN_ACCOUNT: 'O cofrinho "{name}" está no saldo da conta, então não pode também fazer parte de uma meta.',
  err_OPEN_FINANCE_SAVINGS_GOAL_NEEDS_BALANCE: 'Informe o saldo de "{name}" e a data dele para ligar à meta.',
  err_CAPTURE_NOT_ADJUST: 'Esta captura não é uma compra que o banco mostra diferente.',
  err_CAPTURE_ADJUST_BLOCKED: 'O valor desta compra não pode ser trocado pelo do banco (ela está dividida com pessoas, é parcela ou vem de uma recorrência): deixe como está ou ajuste pelo Extrato.',
  // P49 ticket 08: the register of people, settlements and "Organizar divisões" (a custom category that is gone reuses
  // err_CATEGORY_UNAVAILABLE). The organize refusals also send `position` (the manual line), which the screen does not
  // show: the user never sees that order.
  err_PERSON_NAME_TAKEN: '"{name}" já é o nome ou apelido de outra pessoa. Use outro nome.',
  err_PERSON_NAME_TAKEN_MEANWHILE: 'Já existe uma pessoa com este nome ou apelido.',
  err_PERSON_LIMIT_REACHED: 'Uma casa pode ter no máximo {max} pessoas. Exclua quem você não usa mais.',
  err_PERSON_ALREADY_LINKED: 'Esta pessoa já está vinculada a outro usuário.',
  err_PERSON_OWNS_EMPLOYMENT: 'Esta pessoa é dona de um trabalho em Renda: mova ou apague o trabalho antes, ou só desative a pessoa.',
  err_PERSON_LEDGER_CURSOR_INVALID: 'Não deu para carregar mais do extrato desta pessoa. Feche e abra de novo.',
  err_EMPLOYMENT_OWNER_REQUIRED: 'Não deu para saber de quem é este trabalho. Escolha a pessoa dona e tente de novo.',
  err_SETTLEMENT_CATEGORY_WRONG_TYPE: 'Esta categoria não serve para este acerto: acerto recebido usa categoria de receita, e acerto pago, de despesa.',
  err_SETTLEMENT_AMOUNT_INVALID: 'O valor do acerto precisa ser de pelo menos 1 centavo.',
  err_SETTLEMENT_LINK_PAID_BY_OTHER: 'Esta despesa foi paga por outra pessoa: ela já entra no saldo da pessoa e não pode ser vinculada a um acerto.',
  err_SETTLEMENT_LINK_NEEDS_INCOME: 'Acerto recebido só pode ser vinculado a uma receita.',
  err_SETTLEMENT_LINK_NEEDS_EXPENSE: 'Acerto pago só pode ser vinculado a uma despesa.',
  err_SETTLEMENT_LINK_TAKEN: 'Este lançamento já está vinculado a outro acerto.',
  err_SETTLEMENT_PERSON_REMOVED: 'Esta pessoa foi excluída enquanto você registrava o acerto. Atualize a tela.',
  err_ORGANIZE_DATE_RANGE_INVALID: 'A data inicial do período é depois da data final.',
  err_ORGANIZE_LINE_TRANSACTION_UNAVAILABLE: 'Um dos lançamentos marcados não existe mais.',
  err_ORGANIZE_LINE_NOT_SPLITTABLE: 'Um dos lançamentos marcados não pode ser dividido: só receita e despesa podem.',
  err_ORGANIZE_LINE_PERSON_UNAVAILABLE: 'A pessoa de uma das linhas marcadas não existe nesta casa.',
  err_ORGANIZE_LINE_PERSON_INACTIVE: 'A pessoa {name} está inativa: reative-a em Pessoas antes de dividir com ela.',
  err_ORGANIZE_LINE_AMOUNT_INVALID: 'Um dos valores ajustados ficou abaixo de 1 centavo.',
  err_ORGANIZE_LINE_COVERED_BY_PROPOSAL: 'Uma linha da revisão repete uma divisão marcada: desmarque a divisão para ajustar o valor à mão.',
  err_ORGANIZE_LINE_REPEATED: 'A mesma pessoa aparece duas vezes, no mesmo sentido, num dos lançamentos.',
  err_ORGANIZE_LINE_OVER_TOTAL: 'As partes de um dos lançamentos passam do valor dele.',
  errParam_status_pending: 'pendente',
  errParam_status_confirmed: 'confirmada',
  errParam_status_dismissed: 'descartada',
  errParam_status_ignored: 'ignorada',
  errParam_status_study: 'em estudo',

  // P49 ticket 06: the capture as the payment of bills, the XP confirmation and the yields (they reuse
  // err_CAPTURE_NOT_PENDING and err_CAPTURE_CHANGED_ELSEWHERE). params.difference is money in reais; params.direction
  // (more, less) is translated by errParam_direction_<value>.
  err_CAPTURE_BILLS_SUM_MISMATCH: 'As contas marcadas somam {difference:money} {direction} que o valor da captura. Ajuste os valores ou as contas marcadas.',
  err_CAPTURE_BILL_ALREADY_PAID: 'Uma das contas marcadas já foi paga por outra captura. Confira a lista atualizada.',
  err_CAPTURE_BILL_NOT_PAID_YET: 'Uma das contas marcadas ainda não foi paga no app. Atualize a tela e marque de novo.',
  err_CAPTURE_BILL_NOT_PAYABLE: 'Só uma fatura ou uma conta de recorrência pode ser paga por uma captura.',
  err_CAPTURE_PAYMENT_NOT_OUTFLOW: 'Só uma saída da conta, com valor, pode pagar contas: compra no cartão não paga contas.',
  err_CAPTURE_PAYMENT_ACCOUNT_REQUIRED: 'Escolha a conta de onde saiu o pagamento.',
  err_CAPTURE_PAYMENT_FROM_CARD: 'As contas são pagas de uma conta de banco, não de um cartão de crédito: escolha outra conta.',
  err_CAPTURE_XP_NOT_INVESTMENT: 'Esta captura não é um movimento de investimento da XP.',
  err_CAPTURE_MERGED: 'Esta linha do banco foi juntada a outra captura (a da notificação) e não volta para a Caixa.',
  err_CAPTURE_MOVEMENT_REMOVED: 'O movimento criado por esta captura foi apagado. A captura continua confirmada e não pode ser confirmada de novo.',
  err_CAPTURE_XP_POSITION_REQUIRED: 'Escolha uma posição existente ou uma posição nova, só uma das duas.',
  err_CAPTURE_XP_INCOME_NO_QUANTITY: 'Rendimento leva só o valor, sem quantidade.',
  err_CAPTURE_XP_QUANTITY_REQUIRED: 'Informe a quantidade comprada.',
  err_CAPTURE_XP_TICKER_MISMATCH: 'Esta captura é de {ticker}: escolha uma posição desse ativo.',
  err_CAPTURE_XP_POSITION_CLOSED: 'Esta posição está encerrada: escolha outra ou reabra a posição.',
  errParam_direction_more: 'a mais',
  errParam_direction_less: 'a menos',

  // P49 ticket 12: goals and provisions (create and edit the plan, "Guardar agora"); the decimals of the amount reuse
  // err_AMOUNT_TOO_MANY_DECIMALS (ticket 07). params.max is what still fits in the goal, in reais. The two texts that
  // savingsGoalsTexts had for the refusals read by regex (goalsErrNoAccount, goalsErrNothingPlanned) moved here.
  err_GOAL_PROVISION_NEEDS_DUE_MONTH: 'Provisão precisa do mês de vencimento: informe o mês.',
  err_GOAL_RETIREMENT_INCOMPLETE: 'Informe a renda por mês, o juro e a data da aposentadoria.',
  err_GOAL_NO_ACCOUNT: 'Esta meta precisa de uma conta onde o dinheiro fica: escolha a conta na meta.',
  err_GOAL_NEEDS_CONTRIBUTION_DAY: 'Informe o dia do mês do aporte.',
  err_GOAL_DUE_MONTH_ONLY_PROVISION: 'Só provisão tem mês de vencimento: tire o mês ou troque o tipo para Provisão.',
  err_GOAL_CURRENT_OVER_TARGET: 'O valor guardado não pode passar do valor da meta.',
  err_GOAL_HELD_IN_POSITIONS: 'Esta meta vale o que valem os investimentos e cofrinhos ligados a ela: não recebe aporte e o guardado não é editado à mão.',
  err_GOAL_CONTRIBUTION_DATE_INVALID: 'A data do aporte não é válida. Confira e tente de novo.',
  err_GOAL_CONTRIBUTION_DUPLICATE: 'Esta meta já recebeu um aporte neste mês.',
  err_GOAL_NOTHING_PLANNED: 'Nada planejado para este mês: informe o valor.',
  err_GOAL_CONTRIBUTION_EXCEEDS_TARGET: 'O valor passa da meta. O máximo é {max:money}.',
  // P49 ticket 13: spending (ceilings of Gastos, spending groups and "essential" in Ajustes, the review's "Cancelei" and
  // "Reduzir", the cash flow). A missing household is err_REQUEST_INCOMPLETE (ticket 09). params.type of
  // BUDGET_CATEGORY_WRONG_TYPE (EXPENSE, INCOME) is translated by errParam_type_<value>; the months in params are not shown.
  err_BUDGET_AMOUNT_OR_PERCENT: 'Informe o teto em reais ou em percentual da renda-base, só um dos dois.',
  err_BUDGET_CATEGORY_WRONG_TYPE: 'Esta categoria não é de {type}: escolha uma categoria de {type} para este teto.',
  err_BUDGET_EXISTS: 'Esta categoria já tem um teto neste mês: edite o teto que já existe.',
  err_BUDGET_OWN_SHARE_ONLY_EXPENSE: 'Só teto de despesa pode contar apenas a sua parte.',
  err_BUDGET_END_BEFORE_START: 'O último mês do teto não pode vir antes do mês em que ele começa.',
  err_CATEGORY_GROUP_NAME_RESERVED: '"Outros" é o grupo das categorias sem grupo: escolha outro nome.',
  err_CATEGORY_GROUP_NAME_TAKEN: 'Já existe um grupo de gastos com esse nome: escolha outro nome.',
  err_CATEGORY_GROUP_ONLY_EXPENSE: 'Só categoria de despesa entra num grupo de gastos.',
  err_CATEGORY_ESSENTIAL_ONLY_EXPENSE: 'Só categoria de despesa pode ser marcada como essencial.',
  err_REVIEW_KIND_NOT_CANCELLABLE: 'Só conta fixa e gasto pequeno repetido podem ser marcados como cancelados.',
  err_REVIEW_MONTH_OUT_OF_RANGE: 'Este mês não pode mais ser revisado: escolha um dos últimos 12 meses. Atualize a tela.',
  err_REVIEW_ESSENTIAL_NOT_CANCELLABLE: 'Esta é uma categoria essencial: dá para renegociar, não para marcar como cancelada.',
  err_REVIEW_NOTHING_TO_CANCEL: 'Esta sugestão não custa nada no mês: não há o que cancelar.',
  err_REVIEW_REDUCE_ONLY_EXPENSE: 'Só categoria de despesa pode ser reduzida.',
  err_REVIEW_LATER_BUDGET: 'Esta categoria já tem um teto que começa num mês mais à frente e passaria a valer dali em diante: mude esse teto.',
  err_REVIEW_RAISE_NEEDS_CONFIRM: 'O teto de hoje é menor que o da redução: confirme para subir o teto.',
  err_CASH_FLOW_ACCOUNT_NOT_CASH: 'O Fluxo é das contas de dinheiro (corrente, poupança ou carteira), não de cartão nem de investimento: escolha outra conta.',
  err_CASH_FLOW_CURRENCIES_DIFFER: 'As contas usam moedas diferentes: escolha uma conta para ver o Fluxo.',
  errParam_type_EXPENSE: 'despesa',
  errParam_type_INCOME: 'receita',

  // P49 ticket 16: the Income screen (the job and its salary recurrence, payslip items, vacations, 13th, FGTS, the
  // simulator and the forecast). One regex of utils/income.ts, one code, with the same text: the incomeErr* texts the
  // server's refusals alone used (incomeErrRecurrenceIncome, incomeErrVacationChoose, incomeErrDateTaken,
  // incomeSimErrOutOfReach) moved here; the others stay in incomeTexts for the checks of the forms and are repeated here.
  err_PAYROLL_ACCOUNT_IS_CARD: 'A conta não pode ser de cartão de crédito.',
  err_PAYROLL_RECURRENCE_NOT_INCOME: 'A recorrência vinculada precisa ser de receita.',
  err_PAYROLL_RECURRENCE_IN_USE: 'Esta recorrência já alimenta outro trabalho ou benefício.',
  err_PAYROLL_UF_INVALID: 'A UF precisa ter duas letras, como SP.',
  err_PAYROLL_CITY_NEEDS_UF: 'Para usar a cidade, informe a UF.',
  err_PAYROLL_END_BEFORE_ADMISSION: 'A saída não pode vir antes da admissão.',
  err_PAYROLL_THIRTEENTH_ORDER: 'A 1ª parcela do 13º não pode vir depois da 2ª.',
  err_PAYROLL_RECURRENCE_CREATE_OR_LINK: 'Crie a recorrência do salário ou vincule uma que já existe, não as duas coisas.',
  err_PAYROLL_RECURRENCE_NEEDS_ACCOUNT: 'Escolha a conta que recebe o salário para criar a recorrência.',
  err_PAYROLL_RECURRENCE_NEEDS_GROSS: 'Informe o salário bruto para criar a recorrência.',
  err_PAYROLL_SALARY_RECURRENCE_EXISTS: 'Este trabalho já tem uma recorrência de salário.',
  err_PAYROLL_REMOVED_MEANWHILE: 'Algo que este registro usa foi apagado enquanto você salvava. Atualize a tela e tente de novo.',
  err_PAYROLL_DATE_TAKEN: 'Já existe um registro com essa data. Escolha outro dia.',
  err_PAYROLL_FGTS_BIRTHDAY_MONTH: 'Escolha o mês do aniversário.',
  err_PAYROLL_FGTS_TERMINATION_EXTRAS: 'A modalidade rescisão não tem mês de aniversário nem valor esperado.',
  err_PAYROLL_VACATION_CHOOSE_ONE: 'Informe a data de início das férias ou só o mês, não os dois.',
  err_PAYROLL_VACATION_OVER_30_DAYS: 'Dias de férias mais dias vendidos não podem passar de {max}.',
  err_PAYROLL_CALC_ONLY_PER_DAY: 'Margem, dia de pagamento, conta e recorrência só valem para verba paga por dia útil.',
  err_PAYROLL_PER_DAY_MUST_BE_EARNING: 'Verba paga por dia útil é sempre um provento.',
  err_PAYROLL_PER_DAY_OUTSIDE_BASES: 'Verba paga por dia útil fica fora das bases de INSS, IRRF e FGTS.',
  err_PAYROLL_PAY_DAY_REQUIRED: 'Informe o dia do pagamento da verba.',
  err_PAYROLL_RECURRENCE_NOT_CASH: 'Um benefício que não é dinheiro disponível não pode alimentar uma recorrência.',
  err_PAYROLL_SIMULATION_OUT_OF_REACH: 'Esse líquido não é alcançável com estas verbas e dependentes. Confira o valor e as verbas.',
  err_PAYROLL_EVENTS_RANGE_INVALID: 'O período da previsão começa depois de terminar. Atualize a tela e tente de novo.',
  err_PAYROLL_FORECAST_ONLY_CLT: 'Só trabalho CLT tem previsão de salário.',

  // codes only the demonstration emits (src/demo/demoApi.ts)
  err_DEMO_READ_ONLY: 'Na demonstração nada é salvo. Os dados são fictícios.',
  err_DEMO_NOT_AVAILABLE: 'Esta parte não está na demonstração.',
  // P49 ticket 11: recurrences ("Já paguei", "Lançar agora", skip and its undo, link an entry, the early-payment
  // discount, the business-day forecast, the default split). "Already entered" reuses err_RECURRING_OCCURRENCE_MOVED/_HELD
  // (P48 07), the default split the err_SPLIT_* of ticket 07. err_REQUEST_INCOMPLETE is the one of ticket 09, declared in its block.
  err_RECURRING_INACTIVE: 'Esta recorrência está pausada: reative-a em Recorrentes antes de lançar ou pular uma conta.',
  err_RECURRING_ENDED: 'Esta recorrência já terminou: não há mais conta para lançar, pagar ou pular.',
  err_RECURRING_NEXT_TOO_FAR: 'A próxima conta desta recorrência vence daqui a mais de um mês: a deste mês já foi paga. Atualize a tela.',
  err_RECURRING_SKIP_NOT_LATEST: 'Só dá para desfazer o último mês pulado: a recorrência já passou deste mês.',
  err_RECURRING_LINK_TAKEN: 'Este lançamento já está vinculado a uma recorrência.',
  err_RECURRING_LINK_KIND_MISMATCH: 'Este lançamento não é do mesmo tipo da recorrência: receita só se vincula a recorrência de receita, e despesa, a de despesa.',
  err_RECURRING_LINK_NOT_ALLOWED: 'Estorno, parcela de compra parcelada ou pagamento de fatura não pode ser a conta de uma recorrência.',
  err_RECURRING_LINK_PAYER_MISMATCH: 'Quem pagou este lançamento não é quem paga a recorrência, então os dois não se vinculam.',
  err_RECURRING_LINK_TOO_FAR: 'Este lançamento está longe demais do vencimento: ele não é a conta deste mês.',
  err_RECURRING_DISCOUNT_INCOMPLETE: 'Para o desconto por pagar antes, informe o dia, o tipo e o valor juntos, ou deixe os três em branco.',
  err_RECURRING_DISCOUNT_DAY_INVALID: 'O dia limite do desconto precisa ser de 1 a 31.',
  err_RECURRING_DISCOUNT_NEEDS_AMOUNT: 'Para ter desconto, a recorrência precisa de um valor maior que zero.',
  err_RECURRING_DISCOUNT_PERCENT_INVALID: 'O percentual de desconto precisa ser maior que 0 e menor que 100.',
  err_RECURRING_DISCOUNT_FIXED_INVALID: 'O desconto fixo precisa ser maior que zero.',
  err_RECURRING_DISCOUNT_OVER_AMOUNT: 'O desconto fixo precisa ser menor que o valor da recorrência.',
  err_RECURRING_DISCOUNT_NO_EFFECT: 'Com esse desconto o valor ficaria zerado ou igual ao de sempre: ajuste o desconto.',
  err_RECURRING_DAILY_RATE_REQUIRED: 'Para prever por dia útil, informe o valor por dia, maior que zero.',
  err_RECURRING_DAILY_RATE_MONTHLY_ONLY: 'A previsão por dia útil só vale para recorrência mensal.',
  err_RECURRING_SPLIT_PERCENT_OR_AMOUNT: 'Na linha {position} da divisão padrão, informe um percentual ou um valor, só um dos dois.',
  err_RECURRING_SPLIT_AMOUNT_INVALID: 'O valor da linha {position} da divisão padrão precisa ser maior que zero.',
  err_RECURRING_SPLIT_MIXED_KINDS: 'Na divisão padrão, use percentual para todos ou valor para todos.',

  // P49 ticket 14: investment positions and movements (create and edit a position, buy, sell, income, the manual quote,
  // close a position, delete a movement). Moved from utils/investTexts.ts where the screen had the sentence. params.holds is
  // a quantity (shown as it comes); params.assetClass and params.kind are put in the app's words by errParam_<name>_<value>.
  err_POSITION_ACCOUNT_NOT_INVESTMENT: 'Só conta de investimento tem posições: escolha uma conta de investimento.',
  err_POSITION_ACCOUNT_INACTIVE: 'A conta está inativa: reative a conta para mexer nos investimentos.',
  err_POSITION_FIXED_INCOME_NO_TICKER: 'Posição de renda fixa não tem código: deixe o código em branco.',
  err_POSITION_FIXED_INCOME_FIELDS: 'Posição de renda fixa precisa do indexador e da taxa.',
  err_POSITION_TICKER_REQUIRED: 'Posição de bolsa precisa do código do ativo.',
  err_POSITION_COIN_CODE_INVALID: 'Informe o código da moeda só com letras e números, como BTC.',
  err_POSITION_ONLY_FIXED_INCOME_FIELDS: 'Indexador, taxa, vencimento e valor informado são só de renda fixa.',
  err_POSITION_EXISTS: 'Já existe uma posição aberta com este código na conta.',
  err_POSITION_CLASS_MISMATCH: 'A classe {assetClass} não combina com uma posição de {kind}: escolha outra classe.',
  err_POSITION_NOT_EMPTY: 'Não dá para encerrar: a posição ainda tem cotas ou valor aplicado. Venda ou resgate tudo antes (lance a venda ou o resgate) e encerre depois.',
  err_POSITION_CLOSED: 'Esta posição está encerrada: reabra a posição para lançar movimentos ou informar a cotação.',
  err_POSITION_SELL_TOO_MUCH: 'A venda é maior do que a quantidade que a posição tem: nessa data ela tinha {holds}.',
  err_POSITION_QUANTITY_TOO_LARGE: 'A quantidade passa do máximo que uma posição pode ter. Confira a quantidade digitada.',
  err_MOVEMENT_CRYPTO_NO_INCOME: 'Cripto não paga provento: lance uma compra ou uma venda.',
  err_MOVEMENT_ONLY_AMOUNT: 'Provento e movimento de renda fixa levam só o valor, sem quantidade nem preço.',
  err_MOVEMENT_AMOUNT_REQUIRED: 'Informe o valor.',
  err_MOVEMENT_QUANTITY_REQUIRED: 'Informe a quantidade.',
  err_MOVEMENT_PRICE_REQUIRED: 'Informe o valor total ou o preço por cota.',
  err_MOVEMENT_AMOUNT_ROUNDS_TO_ZERO: 'O valor do movimento dá menos de um centavo: confira a quantidade e o preço.',
  err_MOVEMENT_EXISTS: 'Este movimento já foi registrado.',
  err_MOVEMENT_DELETE_BREAKS_SALE: 'Não dá para apagar este movimento: uma venda posterior ficaria sem as cotas que a sustentam. Apague ou ajuste a venda primeiro.',
  err_QUOTE_ONLY_STOCK_EXCHANGE: 'Só posição de bolsa ou de cripto recebe cotação.',
  // P49 ticket 15: the portfolio by person (the plan by type, the questions and notes of FIIs and stocks, "Registrar
  // compras" and the study list). The five texts of the study list were moved here from investTexts.ts. The type of the
  // plan comes in params.assetClass, put in the app's words by errParam_assetClass_<value> (the same of ticket 14).
  err_ALLOCATION_TYPE_NOT_PLANNABLE: 'O tipo {assetClass} não entra no plano: escolha outro tipo.',
  err_ALLOCATION_TYPE_REPEATED: 'O tipo {assetClass} aparece duas vezes no plano: deixe só uma linha dele.',
  err_ALLOCATION_SHARE_OUT_OF_RANGE: 'Cada tipo do plano vai de 0 a 100%.',
  err_ALLOCATION_SHARE_TOO_MANY_DECIMALS: 'Use no máximo duas casas decimais em cada tipo do plano.',
  err_ALLOCATION_SUM_NOT_100: 'A soma do plano precisa dar 100%.',
  err_PORTFOLIO_OWNER_NOT_MEMBER: 'Esta pessoa não faz parte da casa: atualize a tela e escolha outra pessoa.',
  err_PORTFOLIO_OWNER_ONLY: 'Só o dono da casa muda o plano, as perguntas e a lista de estudo de outra pessoa.',
  err_RATING_QUESTIONS_TYPE_UNSUPPORTED: 'Só FIIs, ações, Tesouro Direto e CDB, LCA e LCI têm perguntas.',
  err_RATING_QUESTIONS_TOO_MANY: 'São até {max} perguntas por tipo.',
  err_RATING_QUESTION_EMPTY: 'Escreva a pergunta ou apague a linha vazia.',
  err_RATING_QUESTION_TOO_LONG: 'Cada pergunta tem até {max} letras.',
  err_RATING_QUESTION_REPEATED: 'A pergunta "{question}" está repetida.',
  err_RATING_QUESTION_OTHER_TYPE: 'Uma das perguntas não é deste tipo de ativo: atualize a tela e tente de novo.',
  err_RATING_RULE_TYPE_UNSUPPORTED: 'Só as perguntas de FIIs e de ações podem ser respondidas pelos dados públicos.',
  err_RATING_RULE_INVALID: 'A resposta automática de uma pergunta não está completa: confira o dado, a comparação e o limite.',
  err_RATING_ASSET_CLASS_UNSUPPORTED: 'ETFs, BDRs e cripto não têm nota: só FIIs e ações recebem nota.',
  err_GORDON_PREMISES_INVALID: 'Os pontos acima do Tesouro vão de 0 a 30 e o crescimento, de -20 a 20.',
  err_POSITION_ANALYSIS_TYPE_INVALID: 'Este tipo de análise não serve para este ativo: escolha um da lista.',
  err_RATING_OUT_OF_RANGE: 'A nota vai de 0 a 10, só em números inteiros.',
  err_CONTRIBUTION_AMOUNT_INVALID: 'O aporte precisa ser maior que zero.',
  err_CONTRIBUTION_PURCHASE_AMOUNT_INVALID: 'Cada compra precisa de um valor acima de zero.',
  err_CONTRIBUTION_PURCHASE_WHOLE_QUOTAS: 'Compra na bolsa é de cotas inteiras: use um número inteiro de cotas.',
  err_CONTRIBUTION_PURCHASE_REPEATED: 'O mesmo ativo aparece duas vezes nas compras: deixe uma linha só.',
  err_STUDY_TICKER_INVALID: 'Digite o código da B3, como TEST11.',
  err_STUDY_TYPE_UNSUPPORTED: 'A lista de estudo aceita só FIIs e ações.',
  err_STUDY_NAME_TOO_LONG: 'O nome tem até {max} letras.',
  err_STUDY_NEEDS_INVESTMENT_ACCOUNT: 'Cadastre uma conta de investimento antes.',
  err_STUDY_CHOOSE_ACCOUNT: 'Escolha a conta de investimento.',
  err_STUDY_ALREADY_IN_LIST: 'Esse ticker já está na lista.',
  err_STUDY_ALREADY_HELD: 'Você já tem esse ativo na carteira.',
  err_STUDY_LIST_FULL: 'A lista tem no máximo {max} ativos.',
  err_STUDY_REMOVE_NOT_STUDY: 'Só um ativo da lista de estudo pode sair dela: este já tem movimentos na carteira.',
  errParam_assetClass_STOCK: 'Ações',
  errParam_assetClass_REAL_ESTATE_FUND: 'FIIs',
  errParam_assetClass_TREASURY: 'Tesouro Direto',
  errParam_assetClass_FIXED_INCOME: 'CDB, LCA e LCI',
  errParam_assetClass_OTHER: 'Outros',
  errParam_assetClass_ETF: 'ETFs',
  errParam_assetClass_BDR: 'BDRs',
  errParam_assetClass_CRYPTO: 'Cripto',
  errParam_kind_STOCK_EXCHANGE: 'bolsa',
  errParam_kind_FIXED_INCOME: 'renda fixa',
  errParam_kind_CRYPTO: 'cripto',
  // P49 ticket 17: importing the card bill by OFX (preview, confirm), the review of the bill and the statement import by
  // OFX or CSV. Reused: err_ACCOUNT_NOT_CREDIT_CARD, err_ACCOUNT_SOURCE_UNAVAILABLE, err_ACCOUNT_DESTINATION_UNAVAILABLE (ticket
  // 10) and err_INVOICE_PAY_FROM_CARD (ticket 09). err_IMPORT_ALREADY_RUNNING is the old impStatementBusy (moved). The
  // reason the amount of a row cannot change (split, installment, recurrence) is translated by errParam_block_<value>.
  err_IMPORT_FILE_MISSING: 'Escolha um arquivo para importar.',
  err_IMPORT_FILE_NOT_OFX: 'A fatura do cartão precisa ser um arquivo .ofx: exporte a fatura do banco nesse formato.',
  err_IMPORT_FILE_TYPE_UNSUPPORTED: 'O extrato aceita só arquivos .ofx e .csv.',
  err_IMPORT_FILE_EMPTY: 'Nenhum lançamento foi lido do arquivo: confira se é o arquivo certo.',
  err_IMPORT_FILE_NOT_CARD_OFX: 'Este arquivo não é uma fatura de cartão. Extrato de conta se importa como extrato, na conta do banco.',
  err_IMPORT_FILE_IS_CARD_INVOICE: 'Este arquivo é uma fatura de cartão: importe-o como fatura, no cartão, para conciliar com o que já está lá. Nada foi lido.',
  err_IMPORT_FILE_MIXED_OFX: 'Este OFX traz um extrato de conta e uma fatura de cartão juntos: exporte cada um num arquivo separado. Nada foi lido.',
  err_IMPORT_ALREADY_RUNNING: 'Já existe uma importação em andamento nesta conta. Espere ela terminar e pré-visualize o arquivo de novo.',
  err_IMPORT_CSV_MAPPING_INVALID: 'A escolha das colunas do CSV chegou incompleta: escolha as colunas de novo.',
  err_IMPORT_CSV_COLUMNS_REPEATED: 'Escolha colunas diferentes do cabeçalho para data, descrição e valor (e para o débito, se houver).',
  err_IMPORT_CSV_HEADER_MISSING: 'Este CSV não tem linha de cabeçalho, então não dá para escolher as colunas: use um arquivo com os nomes das colunas na primeira linha.',
  err_CARD_OFX_TOO_MANY_LINES: 'A fatura tem {count} lançamentos e dá para importar no máximo {max} de uma vez.',
  err_CARD_OFX_PREVIEW_STALE: 'A conferência não bate mais com a pré-visualização da fatura: pré-visualize a fatura de novo.',
  err_CARD_OFX_SELECTION_INVALID: 'As marcações da fatura não combinam entre si: pré-visualize a fatura de novo e marque outra vez.',
  err_CARD_OFX_OTHER_PERSON_KIND: 'Só compra nova e pagamento antecipado podem ficar para outra pessoa.',
  err_CARD_OFX_PERSON_INACTIVE: 'A pessoa {name} está inativa: reative-a em Pessoas antes de passar lançamentos da fatura para ela.',
  err_CARD_OFX_PAYMENT_ACCOUNT_REQUIRED: 'Escolha a conta de onde saiu o pagamento da fatura anterior.',
  err_CARD_OFX_AMOUNT_UPDATE_BLOCKED: 'O valor de "{description}" não pode ser trocado pelo da fatura porque {block}: ajuste pelo Extrato, lance como compra nova ou deixe como está.',
  err_CARD_OFX_REVIEW_TOO_MANY: 'Dá para aplicar no máximo {max} decisões de uma vez: aplique em partes.',
  err_CARD_OFX_REVIEW_ACTION_REPEATED: 'O mesmo lançamento recebeu duas decisões: atualize a lista e decida de novo.',
  err_CARD_OFX_REVIEW_MOVE_NEEDS_ACCOUNT: 'Escolha para qual conta mover o lançamento.',
  err_CARD_OFX_REVIEW_MOVE_TO_CARD: 'Lançamento da revisão não vai para cartão de crédito: escolha uma conta que não seja cartão.',
  errParam_block_split: 'é dividido com outras pessoas',
  errParam_block_installment: 'é parcela de uma compra parcelada',
  errParam_block_recurrence: 'vem de uma recorrência',
  // P49 ticket 18: the MaxFin importer (the month tab as .csv, the whole spreadsheet as .xlsx, the confirm and the
  // realignment) and the .xlsx reader. IMPORT_FILE_MISSING and IMPORT_FILE_EMPTY are the texts of ticket 17 (the same
  // codes). params.sheet and params.key are the person's own words (a tab, a category key of the sheet), shown as text;
  // params.type of MAXFIN_CATEGORY_INVALID is translated by errParam_type_<value> (ticket 13).
  err_XLSX_NOT_A_WORKBOOK: 'Este arquivo não é uma planilha .xlsx: envie a planilha inteira como .xlsx ou a aba do mês como .csv.',
  err_XLSX_CORRUPT: 'Não deu para ler a planilha: o arquivo parece danificado. Baixe a planilha de novo e tente outra vez.',
  err_XLSX_TOO_LARGE: 'A planilha é grande demais para importar: remova as abas que não são meses ou envie cada mês como .csv.',
  err_XLSX_TOO_MANY_SHEETS: 'A planilha tem mais de {max} abas: remova as abas que não são meses ou envie cada mês como .csv.',
  err_XLSX_CELL_TOO_LONG: 'A célula {cell} da aba "{sheet}" tem mais de {max} letras: encurte o texto dela e tente de novo.',
  err_XLSX_TOO_MUCH_TEXT: 'A planilha tem mais texto do que a importação lê ({max} letras): remova as abas que não são meses.',
  err_MAXFIN_FILE_NOT_CSV: 'Este arquivo não é .csv: envie a aba do mês exportada como .csv ou a planilha inteira como .xlsx.',
  err_MAXFIN_ACCOUNTS_MIXED_HOUSEHOLDS: 'As contas escolhidas para os blocos da planilha precisam ser da mesma casa.',
  err_MAXFIN_NOTHING_TO_IMPORT: 'Nenhuma linha marcada para importar: marque ao menos uma linha.',
  err_MAXFIN_PREVIEW_STALE: 'A conferência não bate mais com a pré-visualização da planilha: pré-visualize a planilha de novo.',
  err_MAXFIN_NO_MONTH_TAB: 'Nenhuma aba da planilha foi lida como mês (a primeira é "{sheet}"): confira se é a planilha certa ou envie a aba do mês como .csv.',
  err_MAXFIN_MONTH_NOT_IN_WORKBOOK: 'Um dos meses escolhidos não é mais uma aba desta planilha: pré-visualize a planilha de novo.',
  err_MAXFIN_TOO_MANY_ROWS: 'Os meses escolhidos têm {count} linhas, mais do que cabem numa pré-visualização ({max}): escolha menos meses.',
  err_MAXFIN_CATEGORY_INVALID: 'Uma categoria escolhida não existe mais ou não é de {type}: escolha outra categoria para essa chave da planilha.',
  err_MAXFIN_CATEGORY_NAME_EMPTY: 'Escreva o nome da categoria nova para "{key}".',
  err_MAXFIN_REALIGN_TOO_MANY: 'Dá para realinhar no máximo {max} blocos de uma vez: desmarque alguns e realinhe em partes.',
  // P49 ticket 19: the household and its members, the invites (in both roles: who sent and who received), the local
  // sign-up and the device whose owner left the household. HOUSEHOLD_MEMBER_LIMIT takes params.max and params.current
  // (the server's sentence is in Portuguese and stays as the contract). err_AUTH_EMAIL_TAKEN is the same sentence as
  // localAuthEmailTaken: the login page picks its text by the status (all 8 languages), the rest of the app by the code.
  err_HOUSEHOLD_SHARED_LIMIT: 'Você já participa de uma casa compartilhada. Por enquanto, cada pessoa pode ter só uma.',
  err_HOUSEHOLD_ALREADY_MEMBER: 'Esta pessoa já é membro da casa.',
  err_HOUSEHOLD_INVITE_PENDING: 'Esta pessoa já tem um convite pendente para esta casa: espere a resposta ou cancele o convite.',
  err_HOUSEHOLD_MEMBER_LIMIT: 'Uma casa pode ter no máximo {max} membros, e esta já tem {current}.',
  err_HOUSEHOLD_OWNER_ROLE_FIXED: 'O papel do dono da casa não pode ser trocado.',
  err_HOUSEHOLD_ROLE_OWNER_BY_TRANSFER: 'Para tornar alguém dono da casa, transfira a propriedade em vez de trocar o papel.',
  err_HOUSEHOLD_MEMBER_SETTING_NOT_YOURS: 'Só o próprio membro pode mudar quais contas pessoais dele a casa usa.',
  err_HOUSEHOLD_PERSONAL_MISSING: 'Não encontramos a sua casa pessoal, de onde vêm as contas a compartilhar. Atualize a tela e tente de novo.',
  err_HOUSEHOLD_SHARED_ACCOUNTS_INVALID: 'Uma das contas escolhidas não existe mais ou não é da sua casa pessoal. Atualize a tela e escolha de novo.',
  err_HOUSEHOLD_OWNER_CANNOT_BE_REMOVED: 'O dono da casa não pode ser removido.',
  err_HOUSEHOLD_ALREADY_OWNER: 'Esta pessoa já é dona da casa.',
  err_HOUSEHOLD_NOT_OWNER: 'Só o dono da casa pode fazer isso.',
  err_HOUSEHOLD_OWNER_CANNOT_LEAVE: 'O dono não pode sair da casa: transfira a propriedade para outro membro ou exclua a casa.',
  err_INVITE_NOT_YOURS: 'Este convite não é seu: só quem enviou pode cancelar, e só quem recebeu pode aceitar ou recusar.',
  err_INVITE_NOT_PENDING: 'Este convite já foi respondido ou cancelado. Atualize a tela.',
  err_INVITE_EXPIRED: 'Este convite venceu. Peça ao dono da casa um convite novo.',
  err_AUTH_EMAIL_TAKEN: 'Este e-mail já está cadastrado.',
  err_DEVICE_OWNER_LEFT: 'Quem vinculou este aparelho não pode mais lançar nesta casa: vincule o aparelho de novo com uma conta que edita a casa.',
} as const;

export type ErrorTextKey = keyof typeof ERROR_TEXTS_PT;
export type ErrorTextVars = Record<string, string | number>;

/** Codes the backend sends that have their own rule instead of an `err_<CODE>` text (the validation sentence). */
export const CODES_WITH_OWN_RULE = ['VALIDATION_ERROR'] as const;

/** `{name}` puts the value as it came; `{name:money}` reads it as reais and writes it as money in the app's language. */
const fill = (template: string, vars?: ErrorTextVars): string =>
  vars
    ? template.replace(/\{(\w+)(:money)?\}/g, (whole, name: string, money?: string) => {
      if (!(name in vars)) return whole;
      const value = vars[name];
      return money && typeof value === 'number' && Number.isFinite(value) ? moneyPlain(Math.round(value * 100)) : String(value);
    })
    : template;

/** A text in the language in effect now (English from the en-US file, else Portuguese). */
export function errorText(key: ErrorTextKey, vars?: ErrorTextVars): string {
  const value = appLocale() === 'en-US' ? (enUS as Record<string, unknown>)[key] : undefined;
  return fill(typeof value === 'string' && value ? value : ERROR_TEXTS_PT[key], translatedParams(vars));
}

/** A param value the app has a text for (`errParam_<name>_<value>`, e.g. the capture's state) is put in the app's words. */
function translatedParams(vars?: ErrorTextVars): ErrorTextVars | undefined {
  if (!vars) return vars;
  const out: ErrorTextVars = {};
  for (const [name, value] of Object.entries(vars)) {
    const key = typeof value === 'string' ? errorTextKey(`errParam_${name}_${value}`) : null;
    out[name] = key ? errorText(key) : value;
  }
  return out;
}

/** The key of a text of the app by its name (a code or a field), or null when the app has none. */
export function errorTextKey(name: string): ErrorTextKey | null {
  return Object.prototype.hasOwnProperty.call(ERROR_TEXTS_PT, name) ? (name as ErrorTextKey) : null;
}
