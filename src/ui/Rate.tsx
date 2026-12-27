import { useEffect, useState } from 'react';
import { caseTotals, cloudEnabled, myCaseRating, myRating, rateCase, rateTask, type Totals } from '../community/cloud';
import { Icon } from './Icon';
import { Rating } from './SectionPage';
import { useSettings } from './settings';

/**
 * Five buttons from 1 to 5, for a built-in case or a teacher's task. Rating needs no sign-up: the
 * first rating signs this browser in anonymously, with no name or e-mail address.
 */
export function RateButtons({
  kind,
  id,
  totals,
  onRated,
}: {
  kind: 'case' | 'task';
  id: string;
  totals: Totals;
  onRated: (next: Totals) => void;
}) {
  const { t } = useSettings();
  const [mine, setMine] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    (kind === 'case' ? myCaseRating(id) : myRating(id))
      .then((v) => live && setMine(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [kind, id]);

  if (!cloudEnabled) return null;

  const rate = async (value: number) => {
    setBusy(true);
    setError('');
    try {
      onRated(await (kind === 'case' ? rateCase(id, value) : rateTask(id, value)));
      setMine(value);
    } catch {
      setError(t('rating.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="rate">
      <Rating task={totals} />
      <span className="rate-buttons" role="group" aria-label={t('rating.ask')}>
        <span className="rate-label" aria-hidden="true">
          {t('rating.ask')}
        </span>
        {[1, 2, 3, 4, 5].map((v) => (
          <button
            key={v}
            type="button"
            className={`rate-star${v <= mine ? ' on' : ''}`}
            aria-label={t('rating.value', { n: v })}
            aria-pressed={v === mine}
            disabled={busy}
            onClick={() => void rate(v)}
          >
            <Icon name="star" size={18} />
          </button>
        ))}
      </span>
      {error && (
        <span className="rate-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

/** The rating row under a solved built-in case. */
export function CaseRate({ caseId }: { caseId: string }) {
  const { t } = useSettings();
  const [totals, setTotals] = useState<Totals>({ ratingSum: 0, ratingCount: 0 });
  useEffect(() => {
    let live = true;
    caseTotals([caseId])
      .then((x) => live && x[caseId] && setTotals(x[caseId]))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [caseId]);
  if (!cloudEnabled) return null;
  return (
    <div className="case-rate">
      <p className="small muted">{t('rating.caseLead')}</p>
      <RateButtons kind="case" id={caseId} totals={totals} onRated={setTotals} />
    </div>
  );
}
