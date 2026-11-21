'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { locales, type Locale } from '@realestate/i18n';
import { saveListing, type EditorState } from '@/app/[locale]/listing-actions';
import type { EditableListing, Lookups } from '@/lib/api';

const LANG_NAME: Record<Locale, string> = { ar: 'العربية', en: 'English' };
const KINDS = ['apartment', 'villa', 'land', 'office', 'shop', 'building'] as const;

const inputCls =
  'w-full rounded-xl border bg-card px-3.5 py-2.5 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:opacity-60';

function ErrorText({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-sm text-red-600">{msg}</p> : null;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-5 flex flex-col gap-5">{children}</div>
    </section>
  );
}

/**
 * One text field in BOTH languages, side by side. Each input carries its own lang/dir so typing
 * Arabic in the English UI (and vice versa) behaves correctly regardless of the page direction.
 */
function BilingualField({
  name,
  label,
  multiline,
  optional,
  value,
  machine,
  errors,
  disabled,
}: {
  name: string;
  label: string;
  multiline?: boolean;
  optional?: string;
  value?: { ar: string; en: string } | null;
  machine: Locale[];
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  const t = useTranslations('editor');
  return (
    <fieldset>
      <legend className="mb-2 font-medium">
        {label} {optional && <span className="text-sm font-normal text-muted">({optional})</span>}
      </legend>
      <div className="grid gap-3 md:grid-cols-2">
        {locales.map((l) => {
          const key = `${name}.${l}`;
          const props = {
            id: key,
            name: key,
            lang: l,
            dir: l === 'ar' ? 'rtl' : 'ltr',
            defaultValue: value?.[l] ?? '',
            disabled,
            'aria-invalid': !!errors[key],
            className: `${inputCls} ${errors[key] ? 'border-red-500' : 'border-line'} ${machine.includes(l) ? 'bg-accent/10' : ''}`,
          } as const;
          return (
            <div key={l}>
              <label htmlFor={key} className="mb-1 flex items-center gap-2 text-xs font-medium text-muted">
                <span className="rounded bg-line px-1.5 py-0.5 text-ink">{l.toUpperCase()}</span>
                <span lang={l}>{LANG_NAME[l]}</span>
                {machine.includes(l) && <span className="rounded-full bg-accent/40 px-2 py-0.5 text-ink">{t('machineBadge')}</span>}
              </label>
              {multiline ? <textarea rows={5} {...props} /> : <input type="text" {...props} />}
              <ErrorText msg={errors[key]} />
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ListingForm({ listing, lookups, readOnly }: { listing?: EditableListing; lookups: Lookups; readOnly?: boolean }) {
  const t = useTranslations('editor');
  const tl = useTranslations('listing');
  const locale = useLocale();
  const [state, dispatch] = useActionState<EditorState, FormData>(saveListing, undefined);
  const [pending, startTransition] = useTransition();
  const errors = state?.fields ?? {};
  const machine = listing?.needsReview ?? [];

  const firstCity = lookups.cities[0];
  const [cityCode, setCityCode] = useState(listing?.cityCode ?? firstCity?.code ?? '');
  const [coords, setCoords] = useState(
    listing?.location ?? lookups.cities.find((c) => c.code === cityCode)?.center ?? { lat: 32.8872, lng: 13.1913 },
  );
  const [coordsTouched, setCoordsTouched] = useState(!!listing);

  // Dispatch manually: React resets uncontrolled forms after an `action` prop submission,
  // which would wipe the agent's text on a validation error.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {listing && <input type="hidden" name="id" value={listing.id} />}

      {state?.message && !state.saved && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {state.message}
        </p>
      )}

      {/* Re-mount only the inputs when the server copy changes (e.g. auto-translate filled a language),
          so uncontrolled fields pick up the new values while the form's action state ("Saved.") survives. */}
      <div key={listing?.updatedAt ?? 'new'} className="contents">
      <Section title={t('basics')}>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="cityCode" className="mb-1 block text-sm font-medium">
              {t('city')}
            </label>
            <select
              id="cityCode"
              name="cityCode"
              value={cityCode}
              disabled={readOnly}
              onChange={(e) => {
                setCityCode(e.target.value);
                const center = lookups.cities.find((c) => c.code === e.target.value)?.center;
                if (center && !coordsTouched) setCoords(center);
              }}
              className={`${inputCls} border-line`}
            >
              {lookups.cities.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            <ErrorText msg={errors.cityCode} />
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">{t('type')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['sale', 'rent'] as const).map((v) => (
                <label
                  key={v}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/5"
                >
                  <input
                    type="radio"
                    name="listingType"
                    value={v}
                    defaultChecked={(listing?.listingType ?? 'sale') === v}
                    disabled={readOnly}
                    className="accent-brand"
                  />
                  {v === 'sale' ? tl('forSale') : tl('forRent')}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="kind" className="mb-1 block text-sm font-medium">
              {t('kind')}
            </label>
            <select id="kind" name="kind" defaultValue={listing?.kind ?? 'apartment'} disabled={readOnly} className={`${inputCls} border-line`}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Section>

      <Section title={t('texts')} hint={t('textsHint')}>
        <BilingualField name="titleI18n" label={t('title')} value={listing?.titleI18n} machine={machine} errors={errors} disabled={readOnly} />
        <BilingualField
          name="descriptionI18n"
          label={t('description')}
          multiline
          value={listing?.descriptionI18n}
          machine={machine}
          errors={errors}
          disabled={readOnly}
        />
        <BilingualField
          name="addressI18n"
          label={t('address')}
          optional={t('optional')}
          value={listing?.addressI18n}
          machine={machine}
          errors={errors}
          disabled={readOnly}
        />

        {!readOnly && (
          <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="autoTranslate" className="mt-1 accent-brand" />
              <span>
                <span className="font-medium">{t('autoTranslate')}</span>
                <span className="block text-muted">{t('autoTranslateHint')}</span>
              </span>
            </label>
            {machine.map((l) => (
              <label key={l} className="flex items-center gap-3 text-sm font-medium">
                <input type="checkbox" name="approve" value={l} className="accent-brand" />
                {t('reviewTranslation', { lang: LANG_NAME[l] })}
              </label>
            ))}
          </div>
        )}
      </Section>

      <Section title={t('details')}>
        <div className="grid gap-4 sm:grid-cols-4">
          {(
            [
              ['price', t('price'), listing?.price.amount ? String(Number(listing.price.amount)) : ''],
              ['areaSqm', t('area'), listing?.areaSqm ? String(Number(listing.areaSqm)) : ''],
              ['bedrooms', t('bedrooms'), listing?.bedrooms ?? ''],
              ['bathrooms', t('bathrooms'), listing?.bathrooms ?? ''],
            ] as const
          ).map(([name, label, value]) => (
            <div key={name}>
              <label htmlFor={name} className="mb-1 block text-sm font-medium">
                {label}
              </label>
              <input
                id={name}
                name={name}
                type="number"
                inputMode="decimal"
                dir="ltr"
                min={0}
                defaultValue={value}
                disabled={readOnly}
                className={`${inputCls} text-start ${errors[name] ? 'border-red-500' : 'border-line'}`}
              />
              <ErrorText msg={errors[name]} />
            </div>
          ))}
        </div>

        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t('location')}</legend>
          <p className="mb-2 text-xs text-muted">{t('locationHint')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {(['lat', 'lng'] as const).map((k) => (
              <div key={k}>
                <label htmlFor={k} className="mb-1 block text-xs text-muted">
                  {t(k)}
                </label>
                <input
                  id={k}
                  name={k}
                  type="number"
                  step="0.000001"
                  dir="ltr"
                  value={coords[k]}
                  disabled={readOnly}
                  onChange={(e) => {
                    setCoordsTouched(true);
                    setCoords({ ...coords, [k]: Number(e.target.value) });
                  }}
                  className={`${inputCls} text-start ${errors[`location.${k}`] ? 'border-red-500' : 'border-line'}`}
                />
                <ErrorText msg={errors[`location.${k}`]} />
              </div>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('amenities')}</legend>
          <div className="flex flex-wrap gap-2">
            {lookups.amenities.map((a) => (
              <label
                key={a.code}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/5"
              >
                <input
                  type="checkbox"
                  name="amenities"
                  value={a.code}
                  defaultChecked={listing?.amenities.includes(a.code)}
                  disabled={readOnly}
                  className="accent-brand"
                />
                {a.name}
              </label>
            ))}
          </div>
          <ErrorText msg={errors.amenities} />
        </fieldset>
      </Section>
      </div>

      {!readOnly && (
        <div className="sticky bottom-4 flex items-center gap-4 rounded-2xl border border-line bg-card/95 p-3 shadow-lg backdrop-blur">
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand px-6 py-2.5 font-medium text-white hover:bg-brand-ink disabled:opacity-60"
          >
            {pending ? t('saving') : t('save')}
          </button>
          {state?.saved && !pending && (
            <span role="status" className="text-sm font-medium text-brand-ink">
              {t('saved')}
            </span>
          )}
        </div>
      )}
    </form>
  );
}
