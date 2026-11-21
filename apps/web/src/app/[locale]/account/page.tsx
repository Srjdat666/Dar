import { getTranslations, setRequestLocale } from 'next-intl/server';
import { formatPrice, locales, type Locale } from '@realestate/i18n';
import { Link, redirect } from '@/i18n/navigation';
import { api, type AgentListing, type User } from '@/lib/api';
import { getAccessToken, getCurrentUser } from '@/lib/session';
import { signOut, updatePreferredLocale } from '../auth-actions';

const LANGUAGE_NAMES: Record<Locale, string> = { ar: 'العربية', en: 'English' };

export default async function AccountPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) return redirect({ href: '/sign-in', locale });

  const t = await getTranslations('account');
  const token = (await getAccessToken())!;
  const canList = user.role === 'agent' || user.role === 'admin';
  const [listings, users] = await Promise.all([
    canList ? api<{ items: AgentListing[] }>('/v1/agent/listings', locale, { token }) : null,
    user.role === 'admin' ? api<{ items: User[] }>('/v1/admin/users', locale, { token }) : null,
  ]);

  return (
    <div className="py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{t('title')}</h1>
        <span className="rounded-full bg-brand/10 px-3 py-1 text-sm font-medium text-brand-ink">{t(`roles.${user.role}`)}</span>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[340px_1fr]">
        <aside className="flex h-fit flex-col gap-6 rounded-2xl border border-line bg-card p-6">
          <div>
            <p className="text-lg font-semibold">{user.fullName}</p>
            <p className="text-sm text-muted">
              <bdi dir="ltr">{user.email}</bdi>
            </p>
          </div>

          <form action={updatePreferredLocale} className="flex flex-col gap-3">
            <input type="hidden" name="locale" value={locale} />
            <p className="font-medium">{t('language')}</p>
            <div className="grid grid-cols-2 gap-2">
              {locales.map((l) => (
                <label
                  key={l}
                  lang={l}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/5"
                >
                  <input type="radio" name="preferredLocale" value={l} defaultChecked={user.preferredLocale === l} className="accent-brand" />
                  {LANGUAGE_NAMES[l]}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted">{t('languageHint')}</p>
            <button type="submit" className="rounded-xl bg-ink px-4 py-2 text-sm font-medium text-white hover:opacity-90">
              {t('save')}
            </button>
          </form>

          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="w-full rounded-xl border border-line px-4 py-2 text-sm font-medium hover:border-red-400 hover:text-red-600">
              {t('signOut')}
            </button>
          </form>
        </aside>

        <div className="flex flex-col gap-6">
          {listings && (
            <section className="rounded-2xl border border-line bg-card p-6">
              <h2 className="text-lg font-bold">{t('myListings')}</h2>
              {listings.ok && listings.data.items.length ? (
                <ul className="mt-4 divide-y divide-line">
                  {listings.data.items.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                      <div className="min-w-0 flex-1">
                        {l.status === 'published' ? (
                          <Link href={`/listings/${l.slug}`} className="font-medium hover:text-brand">
                            {l.title}
                          </Link>
                        ) : (
                          <span className="font-medium">{l.title}</span>
                        )}
                        <p className="text-sm text-muted">
                          {l.city} · <bdi>{formatPrice(l.price.amount, l.price.currency, locale)}</bdi>
                        </p>
                      </div>
                      {l.needsReview.length > 0 && (
                        <span className="rounded-full bg-accent/30 px-2.5 py-1 text-xs text-ink">
                          {t('needsReview')} ({l.needsReview.map((x) => LANGUAGE_NAMES[x]).join('، ')})
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          l.status === 'published' ? 'bg-brand/10 text-brand-ink' : 'bg-line text-muted'
                        }`}
                      >
                        {t(`statuses.${l.status}`)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-muted">{t('noListings')}</p>
              )}
            </section>
          )}

          {users?.ok && (
            <section className="rounded-2xl border border-line bg-card p-6">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-bold">
                  {t('users')} ({users.data.items.length})
                </h2>
                <span className="text-xs text-muted">{t('adminOnly')}</span>
              </div>
              <ul className="mt-4 divide-y divide-line text-sm">
                {users.data.items.slice(0, 8).map((u) => (
                  <li key={u.id} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate">{u.fullName}</span>
                    <bdi dir="ltr" className="hidden text-muted sm:inline">
                      {u.email}
                    </bdi>
                    <span className="rounded-full bg-line px-2 py-0.5 text-xs">{t(`roles.${u.role}`)}</span>
                    <span className="w-8 text-xs text-muted uppercase">{u.preferredLocale}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
