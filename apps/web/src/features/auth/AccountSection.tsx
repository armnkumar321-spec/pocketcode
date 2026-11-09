import { useState } from 'react';
import { Link } from 'react-router';
import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import { api } from '../../data/api';
import { Button } from '../../ui/Button';
import { buttonClass } from '../../ui/styles';
import { SyncSection } from '../sync/SyncSection';
import { AccountDataSection } from './AccountDataSection';
import { setMe, useMe } from './session';
import { errorMessage } from '../../lib/errorMessage';

/** Settings → Account: who is signed in, or why signing in is worth it. Never required. */
export function AccountSection() {
  const t = useT();
  const me = useMe();
  const toast = useUiStore((s) => s.toast);
  const [busy, setBusy] = useState(false);

  if (me.isPending) return <p className="text-sm text-muted">…</p>;
  if (me.isError) return <p className="text-sm text-muted">{t('editor.needsConnection')}</p>;

  if (!me.data) {
    return (
      <>
        <p className="text-sm text-muted">{t('auth.accountPitch')}</p>
        <div className="flex flex-wrap gap-2">
          <Link to="/login?next=/settings" className={buttonClass('primary')}>
            {t('auth.submitLogin')}
          </Link>
          <Link to="/signup?next=/settings" className={buttonClass('secondary')}>
            {t('auth.submitSignup')}
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="text-sm" data-testid="signed-in-as">
        {t('auth.signedInAs', { email: me.data.email })}
      </p>
      {!me.data.emailVerified ? (
        <p className="text-xs text-muted">{t('auth.notVerified')}</p>
      ) : null}
      <SyncSection />
      <div>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api.logout();
              setMe(null);
            } catch (err) {
              toast({ message: errorMessage(err, t) });
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('auth.signOut')}
        </Button>
      </div>
      <AccountDataSection email={me.data.email} />
    </>
  );
}
