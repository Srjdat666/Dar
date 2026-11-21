import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { formatNumber, formatPrice, type Locale } from '@realestate/i18n';
import { Link, redirect } from '@/i18n/navigation';
import { api, type ListingDetail } from '@/lib/api';

type Props = { params: Promise<{ locale: Locale; slug: string }> };

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export default async function ListingPage({ params }: Props) {
  const { locale, slug: raw } = await params;
  setRequestLocale(locale);
  const slug = safeDecode(raw);

  const result = await api<ListingDetail>(`/v1/listings/${encodeURIComponent(slug)}`, locale);
  if (!result.ok) {
    if (result.status === 404) notFound();
    throw new Error(result.message);
  }
  const l = result.data;

  // Arrived with the other language's slug (e.g. after switching language) → canonical URL.
  // Percent-encode: an Arabic slug in a raw Location header is an invalid HTTP header (500).
  if (l.slug !== slug) redirect({ href: `/listings/${encodeURIComponent(l.slug)}`, locale });

  const t = await getTranslations('listing');

  return (
    <article className="py-10">
      <Link href="/" className="text-sm text-brand hover:underline">
        <span className="inline-block rtl:rotate-180" aria-hidden>
          ←
        </span>{' '}
        {t('back')}
      </Link>

      {l.images.length === 0 ? (
        <div className="mt-6 aspect-[21/9] rounded-3xl bg-gradient-to-br from-brand/20 via-surface to-accent/25" />
      ) : (
        <div className="mt-6 grid gap-2 overflow-hidden rounded-3xl sm:grid-cols-4 sm:grid-rows-2">
          {l.images.slice(0, 5).map((img, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={img.url}
              src={img.url}
              alt={img.alt}
              loading={i === 0 ? 'eager' : 'lazy'}
              className={`size-full object-cover ${i === 0 ? 'aspect-[4/3] sm:col-span-2 sm:row-span-2 sm:aspect-auto' : 'hidden aspect-[4/3] sm:block'}`}
            />
          ))}
        </div>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_320px]">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-ink px-2.5 py-1 text-white">
              {l.listingType === 'sale' ? t('forSale') : t('forRent')}
            </span>
            {l.machineTranslated && (
              <span className="rounded-full bg-accent px-2.5 py-1 text-ink">{t('machineTranslated')}</span>
            )}
          </div>
          <h1 className="mt-4 text-3xl font-bold leading-snug">{l.title}</h1>
          <p className="mt-2 text-muted">{l.address ?? l.city}</p>
          <p className="mt-6 max-w-prose text-lg">{l.description}</p>

          {l.amenities.length > 0 && (
            <>
              <h2 className="mt-10 text-lg font-bold">{t('amenities')}</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {l.amenities.map((a) => (
                  <li key={a.code} className="rounded-full border border-line bg-card px-3 py-1 text-sm">
                    {a.name}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <aside className="h-fit rounded-2xl border border-line bg-card p-6">
          <p className="text-2xl font-bold text-brand-ink">
            <bdi>{formatPrice(l.price.amount, l.price.currency, locale)}</bdi>
          </p>
          <ul className="mt-4 space-y-1 text-muted">
            {!!l.bedrooms && <li>{t('beds', { count: l.bedrooms })}</li>}
            {!!l.bathrooms && <li>{t('baths', { count: l.bathrooms })}</li>}
            {l.areaSqm && <li>{t('area', { value: formatNumber(l.areaSqm, locale) })}</li>}
          </ul>
          <p className="mt-4 text-sm text-muted">
            {t('location')}: <bdi dir="ltr">{l.location.lat.toFixed(4)}, {l.location.lng.toFixed(4)}</bdi>
          </p>
        </aside>
      </div>
    </article>
  );
}
