import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@realestate/i18n';
import { ListingForm } from '@/components/ListingForm';
import { Link } from '@/i18n/navigation';
import { api, type Lookups } from '@/lib/api';
import { requireUser } from '@/lib/session';

export default async function NewListingPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireUser(locale, ['agent', 'admin']);
  const t = await getTranslations('editor');
  const lookups = await api<Lookups>('/v1/listings/lookups', locale);
  if (!lookups.ok) throw new Error(lookups.message);

  return (
    <div className="py-10">
      <Link href="/dashboard" className="text-sm text-brand hover:underline">
        <span className="inline-block rtl:rotate-180">←</span> {t('back')}
      </Link>
      <h1 className="mt-4 mb-6 text-3xl font-bold">{t('newTitle')}</h1>
      <div className="mb-6 rounded-2xl border border-dashed border-line p-5 text-sm text-muted">{t('saveFirst')}</div>
      <ListingForm lookups={lookups.data} />
    </div>
  );
}
