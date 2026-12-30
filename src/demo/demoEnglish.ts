/**
 * The demo in English: the invented texts of the demo (descriptions, names, messages) translated after the answer is
 * built, so the data stays one set (tests/t113_idioma.mts). Ids and category keys are not texts and do not change.
 */
import type { AppLocale } from '../utils/locale';

const EN: Record<string, string> = {
  'Salário': 'Salary',
  // P47 #09: Renda and the groups of Gastos
  'Empresa de exemplo': 'Sample company',
  'Vale-refeição': 'Meal voucher',
  'Casa': 'Home',
  'Dia a dia': 'Everyday',
  'Lazer e assinaturas': 'Leisure and subscriptions',
  'Moradia': 'Housing',
  'Contas': 'Utilities',
  'Combustível': 'Fuel',
  'Lazer': 'Entertainment',
  'Assinaturas': 'Subscriptions',
  'Compras Online': 'Online Shopping',
  'Saúde': 'Healthcare',
  'Projeto freelance': 'Freelance project',
  'Aluguel': 'Rent',
  'Conta de luz': 'Electricity bill',
  'Energia da casa': 'Household electricity',
  'Energia da casa (Júlia pagou)': 'Household electricity (Julia paid)',
  'Mala de viagem (metade)': 'Suitcase (half)',
  'Feira da semana (metade)': 'Weekly groceries (half)',
  'Supermercado': 'Supermarket',
  'Feira': 'Farmers market',
  'Posto de combustível': 'Gas station',
  'Farmácia': 'Pharmacy',
  'Restaurante': 'Restaurant',
  'Pizzaria': 'Pizzeria',
  'Padaria': 'Bakery',
  'Streaming de vídeo': 'Video streaming',
  'Streaming de música': 'Music streaming',
  'Loja online': 'Online store',
  'Livraria de exemplo': 'Sample bookstore',
  'Cinema': 'Movies',
  'Academia': 'Gym',
  'Pagamento da fatura do cartão': 'Credit card bill payment',
  'Fatura do cartão': 'Credit card bill',
  'Conta corrente': 'Checking account',
  'Reserva de emergência': 'Emergency fund',
  'Cartão de crédito': 'Credit card',
  'Corretora': 'Brokerage',
  'Casa de exemplo': 'Sample household',
  'Visitante': 'Visitor',
  'Viagem de férias': 'Vacation trip',
  'Seis meses de despesas': 'Six months of expenses',
  'Aposentadoria': 'Retirement',
  'Tesouro Selic': 'Brazilian Treasury (Selic)',
  'CDB 110% do CDI (exemplo)': 'Bank CD at 110% of CDI (sample)',
  'Fundo imobiliário de exemplo': 'Sample real estate fund',
  'Renda fixa': 'Fixed income',
  'Logística': 'Logistics',
  'Júlia (exemplo)': 'Julia (sample)',
  'Tiago (exemplo)': 'Tiago (sample)',
  'Pizzaria (metade)': 'Pizzeria (half)',
  'Cinema (metade)': 'Movies (half)',
  'Pix recebido': 'Pix received',
  'Pix enviado': 'Pix sent',
  'Feira (Tiago pagou)': 'Farmers market (Tiago paid)',
  'Na demonstração nada é salvo. Os dados são fictícios.': 'Nothing is saved in the demo. The data is fictitious.',
  'Esta parte não está na demonstração.': 'This part is not in the demo.',
  'Cartão não encontrado': 'Card not found',
  'Conta não encontrada': 'Account not found',
  'Posição não encontrada': 'Position not found',
};

/** The same value with every invented Portuguese text in English (only when the language is English). */
export function localizeDemo<T>(value: T, locale: AppLocale): T {
  if (locale !== 'en-US') return value;
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return EN[v] ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value) as T;
}
