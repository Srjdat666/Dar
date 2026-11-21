import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@realestate/i18n';
import { ListingCard } from '@/components/ListingCard';
import { api, type ListingCard as Listing } from '@/lib/api';

type Props = { params: Promise<{ locale: Locale }> };

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const result = await api<{ items: Listing[] }>('/v1/listings', locale);

  return (
    <>
      <section className="py-14 sm:py-20">
        <p className="text-sm font-semibold tracking-wide text-brand">{t('eyebrow')}</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-bold leading-tight sm:text-5xl">{t('headline')}</h1>
        <p className="mt-4 max-w-xl text-lg text-muted">{t('subhead')}</p>
        <form className="mt-8 flex max-w-xl gap-2 rounded-2xl border border-line bg-card p-2 shadow-sm">
          <input
            name="q"
            type="search"
            placeholder={t('searchPlaceholder')}
            className="min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-muted"
          />
          <button type="submit" className="rounded-xl bg-brand px-5 py-2.5 font-medium text-white hover:bg-brand-ink">
            {t('searchCta')}
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-5 text-xl font-bold">{t('latest')}</h2>
        {!result.ok ? (
          <p className="rounded-xl border border-dashed border-line p-6 text-muted">{t('apiDown')}</p>
        ) : result.data.items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-6 text-muted">{t('empty')}</p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {result.data.items.map((l) => (
              <ListingCard key={l.id} listing={l} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
