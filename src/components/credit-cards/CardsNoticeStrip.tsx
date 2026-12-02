import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useOpenFinanceCards } from '../../hooks/api/useOpenFinance';
import { cardNotices, cardsStrip } from '../../utils/bankNotices';
import { BankNoticeStrip } from '../BankNoticeStrip';

/**
 * Cartões: ONE strip for the cards whose bill or installments differ from the bank's, joining the two ("Fatura e parcelas
 * diferentes do banco") and counting the other cards with "+N". It names the selected card when that one differs. Tapping
 * it brings the card named and opens "Opções do cartão", where the check with the bank has the detail. Nothing when
 * nothing differs (the check stays in the options).
 */
export default function CardsNoticeStrip({ selectedCardId, onOpen }: { selectedCardId: string | null; onOpen: (cardId: string) => void }) {
  const { householdId } = useDefaultHousehold();
  const query = useOpenFinanceCards(householdId ?? undefined);
  const strip = cardsStrip(cardNotices(query.data ?? []), selectedCardId);
  if (!strip) return null;
  return <BankNoticeStrip strip={strip} onOpen={() => onOpen(strip.cardId)} testId="cards-notice" />;
}
