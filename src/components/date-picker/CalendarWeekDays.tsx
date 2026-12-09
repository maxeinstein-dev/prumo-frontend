import { useAppTx, type AppTextKey } from '../../utils/appTexts';
import { format, eachDayOfInterval, Locale } from 'date-fns';
import { useI18n } from '../../context/I18nContext';

interface CalendarWeekDaysProps {
  calendarStart: Date;
  currentLocale: Locale;
}

export const CalendarWeekDays = ({
  calendarStart,
  currentLocale,
}: CalendarWeekDaysProps) => {
  const { locale } = useI18n();
  const tx = useAppTx();

  const weekDays = [0, 1, 2, 3, 4, 5, 6].map((day) => tx(`appWeekdayShort${day}` as AppTextKey));
  if (locale !== 'pt-BR') {
    const weekDayNames = eachDayOfInterval({
      start: calendarStart,
      end: new Date(calendarStart.getTime() + 6 * 24 * 60 * 60 * 1000),
    });
    weekDays.forEach((_, index) => {
      weekDays[index] = format(weekDayNames[index], 'EEE', { locale: currentLocale });
    });
  }

  return (
    <div className="grid grid-cols-7 gap-1 mb-2">
      {weekDays.map((day, index) => (
        <div
          key={index}
          className="text-center text-xs font-medium text-gray-500 dark:text-gray-400 py-1"
        >
          {day}
        </div>
      ))}
    </div>
  );
};
