import { useLocale, useTranslations } from 'next-intl';
import { formatNumber, formatPrice } from '@realestate/i18n';
import { Link } from '@/i18n/navigation';
import type { ListingCard as Listing } from '@/lib/api';

export function ListingCard({ listing }: { listing: Listing }) {
  const t = useTranslations('listing');
  const locale = useLocale();

  return (
    <Link
      href={`/listings/${listing.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-card transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] bg-gradient-to-br from-brand/15 via-surface to-accent/20">
        {listing.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={listing.cover} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition group-hover:scale-[1.02]" />
        )}
        <span className="absolute start-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-medium text-white">
          {listing.listingType === 'sale' ? t('forSale') : t('forRent')}
        </span>
        {listing.machineTranslated && (
          <span className="absolute end-3 top-3 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-ink">
            {t('machineTranslated')}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="text-lg font-bold text-brand-ink">
          {/* <bdi> isolates the price so digit runs never reorder inside RTL text */}
          <bdi>{formatPrice(listing.price.amount, listing.price.currency, locale)}</bdi>
        </p>
        <h3 className="line-clamp-2 font-semibold group-hover:text-brand">{listing.title}</h3>
        <p className="text-sm text-muted">{listing.city}</p>
        <ul className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2 text-sm text-muted">
          {!!listing.bedrooms && <li>{t('beds', { count: listing.bedrooms })}</li>}
          {!!listing.bathrooms && <li>{t('baths', { count: listing.bathrooms })}</li>}
          {listing.areaSqm && <li>{t('area', { value: formatNumber(listing.areaSqm, locale) })}</li>}
        </ul>
      </div>
    </Link>
  );
}
