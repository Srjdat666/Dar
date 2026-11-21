import { getTranslations, setRequestLocale } from 'next-intl/server';
import { formatDate, formatPrice, locales, pick, type Locale } from '@realestate/i18n';
import { Link } from '@/i18n/navigation';
import { api, type EditableListing } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { approveListing, rejectListing } from '../../listing-actions';

const LANG_NAME: Record<Locale, string> = { ar: 'العربية', en: 'English' };

export default async function ReviewQueuePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token } = await requireUser(locale, ['admin']);
  const [t, te] = await Promise.all([getTranslations('review'), getTranslations('editor')]);
  const r = await api<{ items: EditableListing[] }>('/v1/admin/listings?status=pending_review', locale, { token });
  const items = r.ok ? r.data.items : [];

  return (
    <div className="py-10">
      <h1 className="text-3xl font-bold">
        {t('title')} <span className="text-muted">({items.length})</span>
      </h1>

      {items.length === 0 && <p className="mt-8 rounded-2xl border border-dashed border-line p-8 text-center text-muted">{t('empty')}</p>}

      <div className="mt-8 flex flex-col gap-6">
        {items.map((l) => {
          const blocked = l.needsReview.length > 0;
          return (
            <article key={l.id} className="overflow-hidden rounded-2xl border border-line bg-card">
              <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-surface px-5 py-3 text-sm text-muted">
                <span>
                  {t('agent')}: <span className="font-medium text-ink"><bdi>{pick(l.owner?.fullNameI18n, locale)}</bdi></span>
                </span>
                <span>{pick(l.cityNameI18n, locale)}</span>
                <span className="font-semibold text-brand-ink">
                  <bdi>{formatPrice(l.price.amount, l.price.currency, locale)}</bdi>
                </span>
                {l.review.submittedAt && <span>{t('submitted', { date: formatDate(l.review.submittedAt, locale) })}</span>}
                <Link href={`/dashboard/listings/${l.id}`} className="ms-auto font-medium text-brand hover:underline">
                  {t('fix')}
                </Link>
              </header>

              {l.media.length > 0 && (
                <div className="flex gap-2 overflow-x-auto px-5 pt-4">
                  {l.media.map((m) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={m.id} src={m.url} alt="" className="h-20 w-28 shrink-0 rounded-lg object-cover" />
                  ))}
                </div>
              )}

              {/* Side-by-side: each column keeps its own language and direction. */}
              <div className="grid gap-px bg-line md:grid-cols-2">
                {locales.map((lang) => (
                  <section key={lang} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="bg-card p-5">
                    <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
                      <span className="rounded bg-line px-1.5 py-0.5 text-ink">{lang.toUpperCase()}</span>
                      {LANG_NAME[lang]}
                      {l.needsReview.includes(lang) && <span className="rounded-full bg-accent/40 px-2 py-0.5 text-ink">{te('machineBadge')}</span>}
                    </p>
                    <h2 className="text-lg font-bold">{l.titleI18n[lang]}</h2>
                    {l.addressI18n && <p className="text-sm text-muted">{l.addressI18n[lang]}</p>}
                    <p className="mt-2 whitespace-pre-line">{l.descriptionI18n[lang]}</p>
                  </section>
                ))}
              </div>

              <footer className="flex flex-col gap-3 border-t border-line p-5 md:flex-row md:items-end">
                <form action={approveListing} className="flex flex-col gap-1">
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={l.id} />
                  <button
                    type="submit"
                    disabled={blocked}
                    className="rounded-xl bg-brand px-5 py-2.5 font-medium text-white hover:bg-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('approve')}
                  </button>
                  {blocked && <p className="max-w-xs text-xs text-muted">{t('blocked')}</p>}
                </form>
                <form action={rejectListing} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end">
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={l.id} />
                  <label className="flex-1 text-sm">
                    <span className="mb-1 block font-medium">{t('note')}</span>
                    <input
                      name="note"
                      required
                      minLength={3}
                      dir="auto"
                      placeholder={t('notePlaceholder')}
                      className="w-full rounded-xl border border-line px-3.5 py-2.5 outline-none focus:border-brand"
                    />
                  </label>
                  <button type="submit" className="rounded-xl border border-line px-5 py-2.5 font-medium hover:border-red-400 hover:text-red-600">
                    {t('reject')}
                  </button>
                </form>
              </footer>
            </article>
          );
        })}
      </div>
    </div>
  );
}
