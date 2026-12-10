/**
 * P36 L4: the amount of a row of an account statement. When the list is filtered by an account the server sends
 * `accountAmount` with a sign (the transfer leaves the origin as -amount and enters the destination as +amount), so
 * the sum of the rows closes with the balance. Without it (any other list) the row looks as it always did. Pure.
 */

export interface StatementAmount {
  sign: '+' | '-' | '';
  tone: 'in' | 'out' | 'transfer';
  /** Absolute value, in the money of the row (reais). */
  value: number;
}

export function statementAmount(row: { type: string; amount?: number | null; accountAmount?: number | null }): StatementAmount {
  const value = Math.abs(Number(row.amount) || 0);
  const signed = row.accountAmount;
  if (typeof signed === 'number' && Number.isFinite(signed) && signed !== 0) {
    return signed > 0 ? { sign: '+', tone: 'in', value: Math.abs(signed) } : { sign: '-', tone: 'out', value: Math.abs(signed) };
  }
  if (row.type === 'INCOME') return { sign: '+', tone: 'in', value };
  if (row.type === 'TRANSFER' || row.type === 'ALLOCATION') return { sign: '', tone: 'transfer', value };
  return { sign: '-', tone: 'out', value };
}
