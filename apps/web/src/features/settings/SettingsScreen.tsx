import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { FONT_SIZE_MAX, FONT_SIZE_MIN, type EditorPrefs, type Locale } from '@pocketcode/shared';
import { usePrefs, useT } from '../../app/prefs';
import { prefsRepo } from '../../data/prefsRepo';
import { LOCALE_NAMES } from '../../i18n';
import { isIOS, isStandalone } from '../../lib/media';
import {
  formatBytes,
  requestPersistentStorage,
  storageStatus,
  type StorageStatus,
} from '../../lib/storage';
import { Button } from '../../ui/Button';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { DEFAULT_TOOLBAR_KEY_IDS, TOOLBAR_KEY_META } from '../editor/toolbarKeyMeta';
import { useInstallPrompt } from '../pwa/installPrompt';
import { AccountSection } from '../auth/AccountSection';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import { standaloneLink } from '../../ui/styles';

/** Lazy route: the Account section needs the query client, which stays out of the shell. */
export function SettingsRoute() {
  return (
    <QueryClientProvider client={queryClient}>
      <SettingsScreen />
    </QueryClientProvider>
  );
}

const LINE_HEIGHTS = [1.3, 1.45, 1.55, 1.7, 1.9];
const PREVIEW = 'for (int i = 0; i < n; i++) {\n    sum += a[i];\n}';

/** Grouped list; every change applies instantly (Blueprint §11). */
export function SettingsScreen() {
  const t = useT();
  const prefs = usePrefs();
  const { editor } = prefs;
  const install = useInstallPrompt();
  const [storage, setStorage] = useState<StorageStatus | null>(null);

  useEffect(() => {
    void storageStatus().then(setStorage);
  }, []);

  const setEditor = (patch: Partial<EditorPrefs>) => void prefsRepo.update({ editor: patch });
  const enabledKeys = editor.toolbarKeys ?? DEFAULT_TOOLBAR_KEY_IDS;
  const toggleKey = (id: string) => {
    const on = new Set(enabledKeys);
    if (on.has(id)) on.delete(id);
    else on.add(id);
    // Stored in default order so the toolbar layout stays predictable.
    setEditor({ toolbarKeys: DEFAULT_TOOLBAR_KEY_IDS.filter((k) => on.has(k)) });
  };

  return (
    <>
      <ScreenHeader title={t('settings.title')} />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 p-4 pb-10">
          <Group title={t('settings.editor')}>
            <Row label={t('settings.fontSize')} htmlFor="font-size" value={`${editor.fontSize}px`}>
              <input
                id="font-size"
                type="range"
                min={FONT_SIZE_MIN}
                max={FONT_SIZE_MAX}
                step={1}
                value={editor.fontSize}
                onChange={(e) => setEditor({ fontSize: Number(e.target.value) })}
                className="h-11 w-full accent-[var(--pc-accent)]"
              />
            </Row>
            <figure className="rounded-lg border border-line bg-surface-2 p-3">
              <figcaption className="mb-1 text-xs text-muted">{t('settings.preview')}</figcaption>
              <pre
                className="whitespace-pre-wrap break-words font-mono"
                style={{ fontSize: editor.fontSize, lineHeight: editor.lineHeight }}
                data-testid="font-preview"
              >
                {PREVIEW}
              </pre>
            </figure>
            <Row label={t('settings.lineHeight')} htmlFor="line-height">
              <select
                id="line-height"
                value={editor.lineHeight}
                onChange={(e) => setEditor({ lineHeight: Number(e.target.value) })}
                className="h-11 rounded-lg border border-line bg-surface-2 px-2 text-base"
              >
                {[...new Set([...LINE_HEIGHTS, editor.lineHeight])].sort().map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </Row>
            <Segmented
              label={t('settings.theme')}
              value={editor.theme}
              onChange={(theme) => setEditor({ theme })}
              options={[
                ['system', t('settings.themeSystem')],
                ['light', t('settings.themeLight')],
                ['dark', t('settings.themeDark')],
              ]}
            />
            <Segmented
              label={t('settings.tabSize')}
              value={String(editor.tabSize)}
              onChange={(v) => setEditor({ tabSize: Number(v) as EditorPrefs['tabSize'] })}
              options={[
                ['2', '2'],
                ['4', '4'],
                ['8', '8'],
              ]}
            />
            <Segmented
              label={t('settings.wordWrap')}
              value={editor.wordWrap === null ? 'default' : editor.wordWrap ? 'on' : 'off'}
              onChange={(v) => setEditor({ wordWrap: v === 'default' ? null : v === 'on' })}
              options={[
                ['default', t('settings.deviceDefault')],
                ['on', t('settings.on')],
                ['off', t('settings.off')],
              ]}
            />
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">{t('settings.toolbarKeys')}</legend>
              <p className="text-xs text-muted">{t('settings.toolbarKeysHint')}</p>
              <div className="flex flex-wrap gap-1" data-testid="toolbar-key-settings">
                {TOOLBAR_KEY_META.map((k) => {
                  const on = enabledKeys.includes(k.id);
                  return (
                    <button
                      key={k.id}
                      type="button"
                      aria-pressed={on}
                      aria-label={k.ariaLabel}
                      onClick={() => toggleKey(k.id)}
                      className={`h-11 min-w-11 rounded-lg border px-2 font-mono ${
                        on
                          ? 'border-accent bg-surface-2 text-fg'
                          : 'border-line text-muted line-through'
                      }`}
                    >
                      {k.label}
                    </button>
                  );
                })}
              </div>
              <div>
                <Button
                  variant="ghost"
                  className="px-0"
                  onClick={() => setEditor({ toolbarKeys: null })}
                >
                  {t('settings.resetToolbar')}
                </Button>
              </div>
            </fieldset>
          </Group>

          <Group title={t('settings.language')}>
            <Segmented
              label={t('settings.language')}
              hideLabel
              value={prefs.locale}
              onChange={(locale: Locale) => void prefsRepo.update({ locale })}
              options={(Object.keys(LOCALE_NAMES) as Locale[]).map((l) => [l, LOCALE_NAMES[l]])}
            />
          </Group>

          <Group title={t('auth.accountTitle')}>
            <AccountSection />
          </Group>

          <Group title={t('settings.data')}>
            {storage?.usage != null && storage.quota ? (
              <p className="text-sm">
                {t('settings.storageUsed', {
                  used: formatBytes(storage.usage, prefs.locale),
                  quota: formatBytes(storage.quota, prefs.locale),
                })}
              </p>
            ) : null}
            <p className="text-sm text-muted" data-testid="persist-status">
              {storage?.persisted
                ? t('settings.storagePersisted')
                : t('settings.storageNotPersisted')}
            </p>
            {storage && !storage.persisted ? (
              <div>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    await requestPersistentStorage();
                    setStorage(await storageStatus());
                  }}
                >
                  {t('settings.persist')}
                </Button>
              </div>
            ) : null}
            {install ? (
              <div>
                <Button onClick={() => void install()}>{t('settings.install')}</Button>
              </div>
            ) : isIOS() && !isStandalone() ? (
              <p className="text-sm text-muted">{t('settings.installIOS')}</p>
            ) : null}
          </Group>

          <Group title={t('settings.about')}>
            <p className="text-sm text-muted">
              {t('settings.version', { version: __APP_VERSION__ })}
            </p>
            <div className="flex gap-4 text-sm">
              <Link to="/privacy" className={`${standaloneLink} text-accent`}>
                {t('legal.privacy')}
              </Link>
              <Link to="/terms" className={`${standaloneLink} text-accent`}>
                {t('legal.terms')}
              </Link>
            </div>
          </Group>
        </div>
      </main>
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xs font-semibold uppercase tracking-wide text-muted">
        {title}
      </h2>
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
        {children}
      </div>
    </section>
  );
}

function Row({
  label,
  htmlFor,
  value,
  children,
}: {
  label: string;
  htmlFor: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-sm font-medium">
        <label htmlFor={htmlFor}>{label}</label>
        {value ? <span className="text-muted">{value}</span> : null}
      </div>
      {children}
    </div>
  );
}

/** Radio group drawn as a segmented control. */
function Segmented<V extends string>({
  label,
  value,
  onChange,
  options,
  hideLabel = false,
}: {
  label: string;
  value: V;
  onChange: (v: V) => void;
  options: [V, string][];
  hideLabel?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className={hideLabel ? 'sr-only' : 'mb-1 text-sm font-medium'}>{label}</legend>
      <div className="flex rounded-full border border-line bg-surface-2 p-0.5">
        {options.map(([v, text]) => (
          <label
            key={v}
            className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full px-2 text-center text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
              value === v ? 'bg-surface font-semibold text-fg shadow-sm' : 'text-muted'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
              className="sr-only"
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
