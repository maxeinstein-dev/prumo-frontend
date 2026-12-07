/**
 * Limit figures of one card, for the carousel, the statement and the options sheet (celular e computador).
 * Extracted as it was in pages/CreditCards.tsx, to be tested.
 */
import { TransactionType } from '../lib/enums';

export interface CardLimitAccount {
  balance?: number;
  totalLimit?: number;
  creditLimit?: number;
  availableLimit?: number;
}

export interface CardLimitTransaction {
  accountId?: string | null;
  type?: string;
  amount?: number;
  paid?: boolean;
  attachmentUrl?: string | null;
}

export interface CardLimitFigures {
  totalDebt: number;
  limit: number;
  available: number;
  usagePercent: number;
}

export function cardLimitFigures(accountId: string, account: CardLimitAccount, transactions: readonly CardLimitTransaction[]): CardLimitFigures {
  // Para cartões de crédito, o limite usado deve considerar:
  // 1. Saldo atual (account.balance) - que reflete transações pagas
  // 2. Transações não pagas - que também consomem o limite
  const paidDebt = typeof account.balance === 'number' ? account.balance : 0;

  // Adicionar transações não pagas deste cartão
  // Excluir transações de pagamento de fatura (elas têm attachmentUrl e são da conta bancária)
  const unpaidTransactions = transactions.filter((trans) => {
    if (!trans.accountId || trans.accountId !== accountId) return false;
    if (trans.type === TransactionType.TRANSFER || trans.type === TransactionType.ALLOCATION) return false;
    if (trans.attachmentUrl) return false; // Excluir pagamentos de fatura
    return trans.paid === false;
  });

  // Calculate unpaid debt: EXPENSE increases debt, INCOME decreases debt
  const unpaidAmount = unpaidTransactions.reduce((acc, trans) => {
    const amount = trans.amount || 0;
    if (trans.type === TransactionType.EXPENSE) {
      return acc + Math.abs(amount); // Expenses increase debt
    } else if (trans.type === TransactionType.INCOME) {
      return acc - Math.abs(amount); // Income decreases debt
    }
    return acc;
  }, 0);

  // Dívida total = saldo atual (transações pagas) + transações não pagas
  // Garantir que totalDebt nunca seja negativo
  const totalDebt = Math.max(0, paidDebt + unpaidAmount);

  const limit = account.totalLimit || account.creditLimit || 0;
  const available = Math.max(0, limit - totalDebt);
  // Garantir que a porcentagem de uso não seja negativa (caso de pagamento antecipado/crédito)
  const usagePercent = limit > 0 ? Math.max(0, Math.min(100, (totalDebt / limit) * 100)) : 0;

  return { totalDebt, limit, available, usagePercent };
}
