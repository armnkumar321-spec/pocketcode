import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useForm, type FieldError } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { QueryClientProvider } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
// zod/mini form schemas (small); the server re-validates with its full API schemas.
import { forgotForm, loginForm, resetForm, signupForm } from '@pocketcode/shared';
import { useT } from '../../app/prefs';
import { ApiError, api } from '../../data/api';
import { queryClient } from '../../data/queryClient';
import type { MessageKey } from '../../i18n';
import { Button } from '../../ui/Button';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { inputClass, standaloneLink } from '../../ui/styles';
import { safeNext, setMe } from './session';

/** Wraps a screen in the query client (this chunk is lazy, so TanStack Query is too). */
const withQuery = (Screen: () => ReactNode) =>
  function Routed() {
    return (
      <QueryClientProvider client={queryClient}>
        <Screen />
      </QueryClientProvider>
    );
  };

function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <ScreenHeader title={title} />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-sm flex-col gap-4 p-4 pb-10">{children}</div>
      </main>
    </>
  );
}

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string | undefined;
  hint?: string;
  children: (ids: { id: string; describedBy: string | undefined }) => ReactNode;
}) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({ id, describedBy: error || hint ? msgId : undefined })}
      {error ? (
        <p id={msgId} className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Password input with a show/hide toggle (Blueprint §11 sign-up screen). */
function PasswordInput({
  id,
  describedBy,
  autoComplete,
  register,
}: {
  id: string;
  describedBy: string | undefined;
  autoComplete: 'current-password' | 'new-password';
  register: ReturnType<ReturnType<typeof useForm>['register']>;
}) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return (
    <div className="flex gap-2">
      <input
        id={id}
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-describedby={describedBy}
        className={inputClass}
        {...register}
      />
      <Button
        variant="secondary"
        className="px-3"
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        {t(shown ? 'auth.hidePassword' : 'auth.showPassword')}
      </Button>
    </div>
  );
}

const FIELD_ERRORS: Record<string, MessageKey> = {
  email: 'auth.errorEmail',
  password: 'auth.errorPasswordShort',
  displayName: 'auth.errorRequired',
};
const fieldError = (t: ReturnType<typeof useT>, name: string, err: FieldError | undefined) =>
  err ? t(FIELD_ERRORS[name] ?? 'auth.errorRequired') : undefined;

function serverMessage(t: ReturnType<typeof useT>, err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'NETWORK') return t('editor.needsConnection');
    if (err.code === 'INVALID_TOKEN') return t('auth.invalidLink');
    return err.message;
  }
  return t('console.runFailed');
}

function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="rounded-lg border border-danger p-3 text-sm text-danger">
      {message}
    </p>
  ) : null;
}

export const LoginRoute = withQuery(function LoginScreen() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(loginForm),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      setMe(await api.login(values));
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (err) {
      setError(serverMessage(t, err));
    }
  });

  return (
    <AuthLayout title={t('auth.loginTitle')}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError message={error} />
        <Field label={t('auth.email')} error={fieldError(t, 'email', errors.email)}>
          {({ id, describedBy }) => (
            <input
              id={id}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-describedby={describedBy}
              aria-invalid={errors.email ? true : undefined}
              className={inputClass}
              {...form.register('email')}
            />
          )}
        </Field>
        <Field
          label={t('auth.password')}
          error={errors.password ? t('auth.errorRequired') : undefined}
        >
          {({ id, describedBy }) => (
            <PasswordInput
              id={id}
              describedBy={describedBy}
              autoComplete="current-password"
              register={form.register('password')}
            />
          )}
        </Field>
        <Button type="submit" disabled={isSubmitting}>
          {t('auth.submitLogin')}
        </Button>
      </form>
      <Link to="/forgot" className={`${standaloneLink} text-sm text-accent`}>
        {t('auth.forgotLink')}
      </Link>
      <Link
        to={`/signup${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`}
        className={`${standaloneLink} text-sm text-accent`}
      >
        {t('auth.noAccount')}
      </Link>
      <Link to="/" className={`${standaloneLink} text-sm text-muted`}>
        {t('auth.continueLocal')}
      </Link>
    </AuthLayout>
  );
});

export const SignupRoute = withQuery(function SignupScreen() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(signupForm),
    defaultValues: { email: '', password: '', displayName: undefined },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api.signup(values);
      // The server answers the same for new and existing emails; signing in tells them apart.
      setMe(await api.login({ email: values.email, password: values.password }));
      navigate(
        `/verify?sent=${encodeURIComponent(values.email)}&next=${encodeURIComponent(safeNext(params.get('next')))}`,
        {
          replace: true,
        },
      );
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'INVALID_CREDENTIALS'
          ? t('auth.checkEmail', { email: values.email })
          : serverMessage(t, err),
      );
    }
  });

  return (
    <AuthLayout title={t('auth.signupTitle')}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError message={error} />
        <Field label={t('auth.displayName')}>
          {({ id }) => (
            <input
              id={id}
              autoComplete="name"
              className={inputClass}
              {...form.register('displayName', {
                setValueAs: (v: string) => v.trim() || undefined,
              })}
            />
          )}
        </Field>
        <Field label={t('auth.email')} error={fieldError(t, 'email', errors.email)}>
          {({ id, describedBy }) => (
            <input
              id={id}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-describedby={describedBy}
              aria-invalid={errors.email ? true : undefined}
              className={inputClass}
              {...form.register('email')}
            />
          )}
        </Field>
        <Field
          label={t('auth.password')}
          error={fieldError(t, 'password', errors.password)}
          hint={t('auth.passwordHint')}
        >
          {({ id, describedBy }) => (
            <PasswordInput
              id={id}
              describedBy={describedBy}
              autoComplete="new-password"
              register={form.register('password')}
            />
          )}
        </Field>
        <p className="text-xs text-muted">
          {t('legal.agreePrefix')}{' '}
          <Link to="/terms" className="text-accent">
            {t('legal.terms')}
          </Link>{' '}
          {t('legal.and')}{' '}
          <Link to="/privacy" className="text-accent">
            {t('legal.privacy')}
          </Link>
          .
        </p>
        <Button type="submit" disabled={isSubmitting}>
          {t('auth.submitSignup')}
        </Button>
      </form>
      <Link to="/login" className={`${standaloneLink} text-sm text-accent`}>
        {t('auth.haveAccount')}
      </Link>
    </AuthLayout>
  );
});

export const VerifyRoute = withQuery(function VerifyScreen() {
  const t = useT();
  const [params] = useSearchParams();
  const token = params.get('token');
  const sentTo = params.get('sent');
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'failed'>(
    token ? 'working' : 'idle',
  );
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api.verifyEmail(token).then(
      () => {
        setState('done');
        void queryClient.invalidateQueries({ queryKey: ['me'] });
      },
      () => setState('failed'),
    );
  }, [token]);

  return (
    <AuthLayout title={t('auth.verifyTitle')}>
      <p role="status" className="text-sm">
        {state === 'working'
          ? t('auth.verifying')
          : state === 'done'
            ? t('auth.verified')
            : state === 'failed'
              ? t('auth.invalidLink')
              : t('auth.checkEmail', { email: sentTo ?? '' })}
      </p>
      <Link to={safeNext(params.get('next'))} className={`${standaloneLink} text-sm text-accent`}>
        {t('home.continueButton')}
      </Link>
    </AuthLayout>
  );
});

export const ForgotRoute = withQuery(function ForgotScreen() {
  const t = useT();
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm({ resolver: zodResolver(forgotForm), defaultValues: { email: '' } });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async ({ email }) => {
    setError(null);
    try {
      await api.forgotPassword(email);
      setSent(email);
    } catch (err) {
      setError(serverMessage(t, err));
    }
  });

  return (
    <AuthLayout title={t('auth.forgotTitle')}>
      {sent ? (
        <p role="status" className="text-sm">
          {t('auth.forgotSent', { email: sent })}
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-muted">{t('auth.forgotHint')}</p>
          <FormError message={error} />
          <Field label={t('auth.email')} error={fieldError(t, 'email', errors.email)}>
            {({ id, describedBy }) => (
              <input
                id={id}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="off"
                aria-describedby={describedBy}
                className={inputClass}
                {...form.register('email')}
              />
            )}
          </Field>
          <Button type="submit" disabled={isSubmitting}>
            {t('auth.forgotSubmit')}
          </Button>
        </form>
      )}
      <Link to="/login" className={`${standaloneLink} text-sm text-accent`}>
        {t('auth.loginTitle')}
      </Link>
    </AuthLayout>
  );
});

export const ResetRoute = withQuery(function ResetScreen() {
  const t = useT();
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(resetForm),
    defaultValues: { token: params.get('token') ?? '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async ({ token, password }) => {
    setError(null);
    try {
      await api.resetPassword(token, password);
      setMe(null);
      setDone(true);
    } catch (err) {
      setError(serverMessage(t, err));
    }
  });

  return (
    <AuthLayout title={t('auth.resetTitle')}>
      {done ? (
        <p role="status" className="text-sm">
          {t('auth.resetDone')}
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormError message={error ?? (errors.token ? t('auth.invalidLink') : null)} />
          <Field
            label={t('auth.newPassword')}
            error={fieldError(t, 'password', errors.password)}
            hint={t('auth.passwordHint')}
          >
            {({ id, describedBy }) => (
              <PasswordInput
                id={id}
                describedBy={describedBy}
                autoComplete="new-password"
                register={form.register('password')}
              />
            )}
          </Field>
          <Button type="submit" disabled={isSubmitting}>
            {t('auth.resetSubmit')}
          </Button>
        </form>
      )}
      <Link to="/login" className={`${standaloneLink} text-sm text-accent`}>
        {t('auth.loginTitle')}
      </Link>
    </AuthLayout>
  );
});
