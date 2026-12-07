import { useRef, useState } from 'react';
import { useSaveRatingQuestions } from '../../hooks/api/usePortfolio';
import { useToastContext } from '../../context/ToastContext';
import { CLASS_LABEL, questionsBody, type PlanClass } from '../../utils/portfolio';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS, LINK_CLS } from '../people/ui';

/**
 * The user's own yes/no questions for one type (P29 L16b, optional): the rating of an asset that answers them is the
 * share of "sim" x 10. Prumo brings no question: it does not choose investment criteria for the user. Changing the
 * questions recalculates the ratings of the type.
 */
export default function RatingQuestionsDialog({
  householdId,
  owner,
  assetClass,
  initial,
  onClose,
}: {
  householdId?: string;
  owner?: string;
  assetClass: PlanClass;
  initial: ReadonlyArray<{ id: string; text: string }>;
  onClose: () => void;
}) {
  const { success } = useToastContext();
  const save = useSaveRatingQuestions({ householdId, owner });
  const [lines, setLines] = useState<Array<{ key: string; id?: string; text: string }>>(() =>
    initial.length > 0 ? initial.map((q) => ({ key: q.id, id: q.id, text: q.text })) : [{ key: 'new-0', text: '' }],
  );
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const counter = useRef(1);

  const submit = async () => {
    if (sending.current) return;
    const result = questionsBody(assetClass, lines);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    sending.current = true;
    try {
      await save.mutateAsync(result.body);
      success(result.body.questions.length === 0 ? 'Perguntas apagadas.' : 'Perguntas salvas.');
      onClose();
    } catch {
      setError('Não deu para salvar. Tente de novo.');
    } finally {
      sending.current = false;
    }
  };

  const label = CLASS_LABEL[assetClass];
  return (
    <DialogShell open onClose={onClose} canClose={!save.isPending} titleId="questions-title" title={`Perguntas de ${label}`} widthClass="max-w-md" zClass="z-[70]">
      <div className="space-y-4">
        <p className="text-sm text-rc-ink2">
          Opcional. Escreva perguntas de sim ou não; a nota de cada ativo vira a proporção de "sim" × 10. As perguntas são suas: o Prumo não traz critério pronto.
        </p>
        <ol className="space-y-2">
          {lines.map((l, i) => (
            <li key={l.key} className="flex items-center gap-2">
              <label htmlFor={`q-${l.key}`} className="sr-only">{`Pergunta ${i + 1}`}</label>
              <input
                id={`q-${l.key}`}
                autoComplete="off"
                maxLength={200}
                className={`${INPUT_CLS} min-w-0`}
                value={l.text}
                placeholder="Escreva uma pergunta de sim ou não"
                onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, text: e.target.value } : x)))}
              />
              <button type="button" className={`${LINK_CLS} min-h-[44px] flex-none px-2`} aria-label={`Tirar a pergunta ${i + 1}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>
                Tirar
              </button>
            </li>
          ))}
        </ol>
        {lines.length < 20 && (
          <button type="button" className={`${LINK_CLS} min-h-[44px]`} onClick={() => setLines([...lines, { key: `new-${counter.current++}`, text: '' }])}>
            + Pergunta
          </button>
        )}
        {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={save.isPending}>Cancelar</button>
          <button type="button" className={BTN_PRIMARY} onClick={submit} disabled={save.isPending}>{save.isPending ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </DialogShell>
  );
}
