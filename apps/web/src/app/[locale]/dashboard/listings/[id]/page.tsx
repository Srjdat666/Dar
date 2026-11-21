import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pick, type Locale } from '@realestate/i18n';
import { ListingForm } from '@/components/ListingForm';
import { PhotoManager } from '@/components/PhotoManager';
import { StatusBadge } from '@/components/StatusBadge';
import { Link } from '@/i18n/navigation';
import { api, type EditableListing, type Lookups } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { archiveListing, submitListing } from '../../../listing-actions';

export default async function EditListingPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { token } = await requireUser(locale, ['agent', 'admin']);
  const t = await getTranslations('editor');

  const [listing, lookups] = await Promise.all([
    api<EditableListing>(`/v1/agent/listings/${id}`, locale, { token }),
    api<Lookups>('/v1/listings/lookups', locale),
  ]);
  if (!listing.ok) {
    if (listing.status === 404) notFound();
    throw new Error(listing.message);
  }
  if (!lookups.ok) throw new Error(lookups.message);
  const l = listing.data;
  const archived = l.status === 'archived';

  const info = { draft: t('draftInfo'), pending_review: t('pendingInfo'), published: t('publishedInfo'), archived: t('archivedInfo') }[l.status];

  return (
    <div className="py-10">
      <Link href="/dashboard" className="text-sm text-brand hover:underline">
        <span className="inline-block rtl:rotate-180">←</span> {t('back')}
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{pick(l.titleI18n, locale)}</h1>
        <StatusBadge status={l.status} />
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 sm:flex-row sm:items-center">
        <div className="flex-1 text-sm">
          <p className="text-muted">{info}</p>
          {l.status === 'draft' && <p className="mt-1 text-xs text-muted">{t('submitHint')}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {l.status === 'published' && (
            <Link href={`/listings/${l.slugI18n[locale]}`} className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:border-brand">
              {t('viewPublic')}
            </Link>
          )}
          {l.status === 'draft' && (
            <form action={submitListing}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="id" value={l.id} />
              <button type="submit" className="rounded-xl bg-ink px-4 py-2 text-sm font-medium text-white hover:opacity-90">
                {t('submit')}
              </button>
            </form>
          )}
          {!archived && (
            <form action={archiveListing}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="id" value={l.id} />
              <button type="submit" className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:border-red-400 hover:text-red-600">
                {t('archive')}
              </button>
            </form>
          )}
        </div>
      </div>

      {l.status === 'draft' && l.review.note && (
        <div role="note" className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-5">
          <p className="text-sm font-semibold text-red-700">{t('reviewNote')}</p>
          {/* The moderator may have written in either language — let the browser detect direction. */}
          <p dir="auto" className="mt-1 text-red-800">
            {l.review.note}
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-6">
        <PhotoManager listingId={l.id} media={l.media} readOnly={archived} />
        <ListingForm listing={l} lookups={lookups.data} readOnly={archived} />
      </div>
    </div>
  );
}
