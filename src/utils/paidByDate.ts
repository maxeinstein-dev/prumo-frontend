import { dayKeyOf } from './currentDay';

/**
 * Whether a lançamento on `date` starts paid: today and the past are, a day after today is not (it has not happened
 * yet, so it must not leave the balance). `todayKey` is the app's own "today" (yyyy-MM-dd, see hooks/useToday).
 */
export const paidForDay = (date: Date, todayKey: string): boolean => dayKeyOf(date) <= todayKey;

/**
 * The "Pago/Recebido" box after the date changed in the full form. While the user has not touched the box the date
 * decides (a later date unmarks it, coming back to today marks it again); once the user chose, the date never changes it.
 */
export function paidAfterDateChange(o: { date: Date; todayKey: string; userChose: boolean; current: boolean }): boolean {
  return o.userChose ? o.current : paidForDay(o.date, o.todayKey);
}
