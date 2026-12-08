import { useRef, useState } from 'react';
import { useSaveRatingQuestions } from '../../hooks/api/usePortfolio';
import { useToastContext } from '../../context/ToastContext';
import { CLASS_LABEL, questionsBody, ruleIndicatorsFor, RULE_OPS, type PlanClass, type QuestionRule, type RuleIndicator, type RuleOp } from '../../utils/portfolio';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS, LINK_CLS } from '../people/ui';
import { appLocale } from '../../utils/locale';

type LineRule = { indicator: RuleIndicator; op: RuleOp; limit: string };
type Line = { key: string; id?: string; text: string; rule: LineRule | null };

const limitText = (n: number): string => new Intl.NumberFormat(appLocale(), { maximumFractionDigits: 6 }).format(n);

/**
 * The user's own yes/no questions for one type (P29 L16b, optional): the rating of an asset that answers them is the
 * share of "sim" x 10. Prumo brings no question: it does not choose investment criteria for the user. Changing the
 * questions recalculates the ratings of the type.
 *
 * L19: a question of FIIs may be answered from public data (informes of the CVM, quotes of the B3): an indicator of a
 * fixed list, a comparison and a limit the user writes. It answers only when the data answers exactly; otherwise the
 * question stays pending for the user.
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
  initial: ReadonlyArray<{ id: string; text: string; rule?: QuestionRule | null }>;
  onClose: () => void;
}) {
  const { success } = useToastContext();
  const save = useSaveRatingQuestions({ householdId, owner });
  const [lines, setLines] = useState<Line[]>(() =>
    initial.length > 0
      ? initial.map((q) => ({ key: q.id, id: q.id, text: q.text, rule: q.rule ? { indicator: q.rule.indicator, op: q.rule.op, limit: limitText(q.rule.limit) } : null }))
      : [{ key: 'new-0', text: '', rule: null }],
  );
  // FIIs (L19) and stocks (L21) have public data, each with its own indicators.
  const indicators = ruleIndicatorsFor(assetClass);
  const canUseData = indicators.length > 0;
  const patch = (key: string, change: Partial<Line>) => setLines((all) => all.map((x) => (x.key === key ? { ...x, ...change } : x)));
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
        {canUseData && (
          <p className="text-xs text-rc-ink3">
            Uma pergunta pode ser respondida pelos dados públicos ({assetClass === 'STOCK' ? 'demonstrações e cadastro da CVM e cotações da B3' : 'informes da CVM e cotações da B3'}), e a nota se atualiza a cada dado novo. Só responde quando o dado responde exatamente o que você escolheu; senão, fica para você responder.
          </p>
        )}
        <ol className="space-y-2">
          {lines.map((l, i) => (
            <li key={l.key} className="space-y-1">
              <div className="flex items-center gap-2">
                <label htmlFor={`q-${l.key}`} className="sr-only">{`Pergunta ${i + 1}`}</label>
                <input
                  id={`q-${l.key}`}
                  autoComplete="off"
                  maxLength={200}
                  className={`${INPUT_CLS} min-w-0`}
                  value={l.text}
                  placeholder="Escreva uma pergunta de sim ou não"
                  onChange={(e) => patch(l.key, { text: e.target.value })}
                />
                <button type="button" className={`${LINK_CLS} min-h-[44px] flex-none px-2`} aria-label={`Tirar a pergunta ${i + 1}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>
                  Tirar
                </button>
              </div>
              {canUseData && !l.rule && (
                <button
                  type="button"
                  className={`${LINK_CLS} min-h-[44px] text-xs`}
                  onClick={() => patch(l.key, { rule: { indicator: indicators[0]!.value, op: '>', limit: '' } })}
                >
                  Responder pelos dados públicos
                </button>
              )}
              {canUseData && l.rule && (
                <fieldset className="space-y-2 rounded-xl bg-rc-card2 p-2">
                  <legend className="sr-only">{`Dado que responde a pergunta ${i + 1}`}</legend>
                  <label className="block text-xs text-rc-ink3" htmlFor={`qi-${l.key}`}>Responde com</label>
                  <select
                    id={`qi-${l.key}`}
                    className={`${INPUT_CLS} min-w-0`}
                    value={l.rule.indicator}
                    onChange={(e) => patch(l.key, { rule: { ...l.rule!, indicator: e.target.value as RuleIndicator } })}
                  >
                    {indicators.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2">
                    <label className="sr-only" htmlFor={`qo-${l.key}`}>{`Comparação da pergunta ${i + 1}`}</label>
                    <select
                      id={`qo-${l.key}`}
                      className={INPUT_CLS}
                      value={l.rule.op}
                      onChange={(e) => patch(l.key, { rule: { ...l.rule!, op: e.target.value as RuleOp } })}
                    >
                      {RULE_OPS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <label className="sr-only" htmlFor={`ql-${l.key}`}>{`Limite da pergunta ${i + 1}`}</label>
                    <input
                      id={`ql-${l.key}`}
                      inputMode="decimal"
                      autoComplete="off"
                      className={`${INPUT_CLS} min-w-0`}
                      value={l.rule.limit}
                      placeholder="limite, ex.: 1.000.000.000"
                      onChange={(e) => patch(l.key, { rule: { ...l.rule!, limit: e.target.value } })}
                    />
                  </div>
                  <button type="button" className={`${LINK_CLS} min-h-[44px] text-xs`} onClick={() => patch(l.key, { rule: null })}>
                    Responder eu mesmo
                  </button>
                </fieldset>
              )}
            </li>
          ))}
        </ol>
        {lines.length < 20 && (
          <button type="button" className={`${LINK_CLS} min-h-[44px]`} onClick={() => setLines([...lines, { key: `new-${counter.current++}`, text: '', rule: null }])}>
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
