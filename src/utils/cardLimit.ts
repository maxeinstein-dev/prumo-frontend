/**
 * Limit figures of one card, for the carousel, the statement and the options sheet (celular e computador).
 *
 * The free limit is the server's (`availableLimit` of the account: limit minus what is owed, pending purchases and future
 * installments included), so every screen shows the same number. Counting the unpaid purchases here depended on which
 * transactions the screen happened to have loaded (a page of 25), and the same card showed R$ 2.045,40 on the phone and
 * R$ 2.810,30 on the computer. Only an older backend, that does not send it, falls back to the local count.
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
  /** The debt is above the limit: `usagePercent` is then above 100 and `totalDebt` the real debt. */
  overLimit: boolean;
}

export const OVER_LIMIT_TEXT = 'Acima do limite';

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
  const serverAvailable = typeof account.availableLimit === 'number' && Number.isFinite(account.availableLimit) ? account.availableLimit : null;
  if (serverAvailable !== null && limit > 0) {
    const available = Math.min(limit, Math.max(0, serverAvailable));
    // The server's free limit stops at zero: over the limit the debt is the card balance it also sends (never the loaded rows)
    const owed = available > 0 ? limit - available : Math.max(limit, typeof account.balance === 'number' ? account.balance : 0);
    const used = Math.round(owed * 100) / 100;
    return { totalDebt: used, limit, available, usagePercent: Math.max(0, Math.round((used / limit) * 10000) / 100), overLimit: used > limit };
  }
  const available = Math.max(0, limit - totalDebt);
  // Garantir que a porcentagem de uso não seja negativa (caso de pagamento antecipado/crédito)
  const usagePercent = limit > 0 ? Math.max(0, Math.min(100, (totalDebt / limit) * 100)) : 0;

  return { totalDebt, limit, available, usagePercent, overLimit: limit > 0 && totalDebt > limit };
}
