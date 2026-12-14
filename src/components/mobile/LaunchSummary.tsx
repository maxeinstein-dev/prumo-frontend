import { useEffect } from 'react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useAppTx } from '../../utils/appTexts';

interface LaunchSummaryProps {
  /** Despesa, Receita or Estorno. */
  kind: string;
  /** The amount, already formatted in the user's currency. */
  amountText: string;
  accountLabel: string;
  categoryLabel: string;
  dateLabel: string;
  /** Pago / Pendente (or Recebido / A receber). */
  situationLabel: string;
  /** "Fatura de janeiro de 2027" for a card, null otherwise. */
  invoiceLine: string | null;
  /** P44: "Pago por Ana, você deve Ana" when a person paid: replaces the account and the situation rows. */
  payerLine?: string | null;
  /** The request is on its way: "Confirmar" waits, so a double tap does not launch twice. */
  saving: boolean;
  onConfirm: () => void;
  /** Back to the sheet with everything filled in. */
  onBack: () => void;
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-4 py-2 text-[14px]">
    <dt className="text-rc-ink3">{label}</dt>
    <dd className="min-w-0 break-words text-right font-medium text-rc-ink">{value}</dd>
  </div>
);

/**
 * The check before the quick sheet sends: what is about to be launched, to read once. It is its own back layer, so the
 * Android back button answers "Voltar" (the sheet below keeps its own layer), and Esc does the same.
 */
const LaunchSummary = ({ kind, amountText, accountLabel, categoryLabel, dateLabel, situationLabel, invoiceLine, payerLine = null, saving, onConfirm, onBack }: LaunchSummaryProps) => {
  const tx = useAppTx();
  useBackLayer(true, onBack);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={saving ? undefined : onBack} aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="launch-summary-title"
        className="relative w-full max-w-sm rounded-2xl bg-rc-card p-5 text-rc-ink shadow-xl"
      >
        <h2 id="launch-summary-title" className="text-[13px] font-medium text-rc-ink3">{kind}</h2>
        <p className="mt-1 text-[34px] font-bold leading-tight tracking-tight tabular-nums">{amountText}</p>
        <dl className="mt-3 divide-y divide-rc-line border-y border-rc-line">
          {!payerLine && <Row label={tx('appSumAccount')} value={accountLabel} />}
          <Row label={tx('appSumCategory')} value={categoryLabel} />
          <Row label={tx('appSumDate')} value={dateLabel} />
          <Row label={tx('appSumSituation')} value={payerLine ?? situationLabel} />
          {invoiceLine && <Row label={tx('appSumFallsIn')} value={invoiceLine} />}
        </dl>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            autoFocus
            onClick={onConfirm}
            disabled={saving}
            className="min-h-[48px] w-full rounded-xl bg-rc-accent px-4 text-[15px] font-semibold text-rc-onAccent disabled:opacity-60"
          >
            {tx('appSumConfirm')}
          </button>
          <button
            type="button"
            onClick={onBack}
            disabled={saving}
            className="min-h-[48px] w-full rounded-xl border border-rc-line px-4 text-[15px] font-medium text-rc-ink disabled:opacity-60"
          >
            {tx('appSumBack')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default LaunchSummary;
