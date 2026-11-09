import { useState } from 'react';
import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import { ApiError, api } from '../../data/api';
import { downloadText } from '../../lib/download';
import { syncControl } from '../../lib/syncControl';
import { Button } from '../../ui/Button';
import { FormSheet } from '../../ui/FormSheet';
import { inputClass } from '../../ui/styles';
import { setMe } from './session';
import { errorMessage } from '../../lib/errorMessage';

/** Your data (Blueprint §16, DPDP): download everything as JSON, or delete the account for good. */
export function AccountDataSection({ email }: { email: string }) {
  const t = useT();
  const toast = useUiStore((s) => s.toast);
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const download = async () => {
    setExporting(true);
    try {
      const data = await api.exportAccount();
      const day = data.exportedAt.slice(0, 10);
      downloadText(`pocketcode-export-${day}.json`, JSON.stringify(data, null, 2));
    } catch (err) {
      toast({ message: errorMessage(err, t) });
    } finally {
      setExporting(false);
    }
  };

  const erase = async () => {
    if (!password) return setError(t('auth.errorRequired'));
    setDeleting(true);
    setError(null);
    try {
      await api.deleteAccount(password);
      await syncControl.forgetAccount();
      setMe(null);
      setOpen(false);
      toast({ message: t('account.deleted') });
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'INVALID_CREDENTIALS'
          ? t('account.wrongPassword')
          : errorMessage(err, t),
      );
    } finally {
      setDeleting(false);
    }
  };

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setPassword('');
      setError(null);
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="account-data">
      <p className="text-sm text-muted">{t('account.dataHint')}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={exporting} onClick={() => void download()}>
          {t('account.export')}
        </Button>
        <Button variant="secondary" className="!text-danger" onClick={() => setOpen(true)}>
          {t('account.delete')}
        </Button>
      </div>
      <FormSheet
        open={open}
        onOpenChange={change}
        title={t('account.deleteTitle')}
        description={t('account.deleteBody', { email })}
        submitLabel={t('account.deleteConfirm')}
        submitVariant="danger"
        busy={deleting}
        onSubmit={() => void erase()}
        error={error}
      >
        <label className="flex flex-col gap-1 text-sm">
          {t('account.passwordLabel')}
          <input
            autoFocus
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            aria-invalid={error ? true : undefined}
          />
        </label>
      </FormSheet>
    </div>
  );
}
