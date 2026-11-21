'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '@/i18n/navigation';
import { register, signIn, type FormState } from '@/app/[locale]/auth-actions';

function Field({
  name,
  label,
  type = 'text',
  error,
  hint,
  defaultValue,
  autoComplete,
  ltr,
}: {
  name: string;
  label: string;
  type?: string;
  error?: string;
  hint?: string;
  defaultValue?: string;
  autoComplete?: string;
  /** Emails & passwords are always typed left-to-right, even in the Arabic UI. */
  ltr?: boolean;
}) {
  const id = `f-${name}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        dir={ltr ? 'ltr' : undefined}
        defaultValue={defaultValue}
        autoComplete={autoComplete}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={`rounded-xl border bg-card px-3.5 py-2.5 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 ${
          ltr ? 'text-start' : ''
        } ${error ? 'border-red-500' : 'border-line'}`}
      />
      {error ? (
        <p id={`${id}-err`} className="text-sm text-red-600">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function AuthForm({ mode }: { mode: 'signIn' | 'register' }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'signIn' ? signIn : register, undefined);
  const f = state?.fields ?? {};
  const v = state?.values ?? {};

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />

      {state?.message && !Object.keys(f).length && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {state.message}
        </p>
      )}

      {mode === 'register' && (
        <Field name="fullName" label={t('fullName')} error={f.fullName} defaultValue={v.fullName} autoComplete="name" />
      )}
      <Field name="email" label={t('email')} type="email" error={f.email} defaultValue={v.email} autoComplete="email" ltr />
      <Field
        name="password"
        label={t('password')}
        type="password"
        error={f.password}
        hint={mode === 'register' ? t('passwordHint') : undefined}
        autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
        ltr
      />

      {mode === 'register' && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium">{t('role')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['buyer', 'agent'] as const).map((role) => (
              <label
                key={role}
                className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/5"
              >
                <input type="radio" name="role" value={role} defaultChecked={(v.role ?? 'buyer') === role} className="accent-brand" />
                {role === 'buyer' ? t('roleBuyer') : t('roleAgent')}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-xl bg-brand px-5 py-3 font-medium text-white transition hover:bg-brand-ink disabled:opacity-60"
      >
        {pending ? t('pending') : mode === 'signIn' ? t('submitSignIn') : t('submitRegister')}
      </button>

      <p className="text-center text-sm text-muted">
        {mode === 'signIn' ? t('noAccount') : t('haveAccount')}{' '}
        <Link href={mode === 'signIn' ? '/register' : '/sign-in'} className="font-medium text-brand hover:underline">
          {mode === 'signIn' ? t('toRegister') : t('toSignIn')}
        </Link>
      </p>
    </form>
  );
}
