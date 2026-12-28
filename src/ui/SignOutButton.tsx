import { useState } from 'react';
import { signOutAndSave } from './profileSync';
import { useSettings } from './settings';

/** Signs out after the last changes are saved, which can take a few seconds: says so meanwhile. */
export function SignOutButton() {
  const { t } = useSettings();
  const [leaving, setLeaving] = useState(false);
  const leave = async () => {
    setLeaving(true);
    try {
      await signOutAndSave();
    } finally {
      setLeaving(false);
    }
  };
  return (
    <button type="button" className="secondary" disabled={leaving} aria-busy={leaving} onClick={() => void leave()}>
      {leaving ? t('profile.leaving') : t('teach.signOut')}
    </button>
  );
}
