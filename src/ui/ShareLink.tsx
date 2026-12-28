import { useEffect, useState } from 'react';
import { STATUSES, type Status } from '../community/task';
import { Icon } from './Icon';
import { useSettings } from './settings';

/** The full address of a page of the site, to send to someone. */
export const shareUrl = (href: string) => `${window.location.origin}${window.location.pathname}${href}`;

/** A button that copies a page's address, and says so for a moment. */
export function CopyLink({ href, label, className = 'secondary' }: { href: string; label?: string; className?: string }) {
  const { t } = useSettings();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = window.setTimeout(() => setState('idle'), 2400);
    return () => window.clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(href));
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <button type="button" className={className} onClick={() => void copy()} aria-live="polite">
      <Icon name={state === 'copied' ? 'check' : 'link'} size={16} />{' '}
      {state === 'copied' ? t('share.copied') : state === 'failed' ? t('share.failed') : (label ?? t('share.copy'))}
    </button>
  );
}

/** After saving: the address to send, ready to copy or to select by hand. */
export function ShareLink({ href, status }: { href: string; status: Status }) {
  const { t } = useSettings();
  const url = shareUrl(href);
  return (
    <div className="share-link">
      <p className="muted small">{status === 'link' ? t('share.linkLead') : t('share.publicLead')}</p>
      <div className="share-row">
        <input readOnly value={url} aria-label={t('share.address')} onFocus={(e) => e.currentTarget.select()} />
        <CopyLink href={href} />
      </div>
    </div>
  );
}

/** The three ways to publish, as one radio group, with what each one means below it. */
export function StatusPicker({
  value,
  onChange,
  hints,
}: {
  value: Status;
  onChange: (s: Status) => void;
  /** What each choice means for this kind of thing. */
  hints: Record<Status, string>;
}) {
  const { t } = useSettings();
  return (
    <>
      <div className="segmented wide" role="radiogroup" aria-label={t('editor.publish')}>
        {STATUSES.map((s) => (
          <label key={s} className={value === s ? 'on' : ''}>
            <input type="radio" name="status" checked={value === s} onChange={() => onChange(s)} />
            {t(`status.${s}`)}
          </label>
        ))}
      </div>
      <p className="muted small">{hints[value]}</p>
    </>
  );
}
