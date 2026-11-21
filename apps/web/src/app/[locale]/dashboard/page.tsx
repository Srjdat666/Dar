import { getTranslations, setRequestLocale } from 'next-intl/server';
import { formatPrice, type Locale } from '@realestate/i18n';
import { StatusBadge } from '@/components/StatusBadge';
import { Link } from '@/i18n/navigation';
import { api, type AgentListing } from '@/lib/api';
import { requireUser } from '@/lib/session';

export default async function DashboardPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token } = await requireUser(locale, ['agent', 'admin']);
  const [t, ta] = await Promise.all([getTranslations('dashboard'), getTranslations('account')]);
  const r = await api<{ items: AgentListing[] }>('/v1/agent/listings', locale, { token });
  const items = r.ok ? r.data.items : [];

  return (
    <div className="py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">{t('title')}</h1>
        <Link href="/dashboard/listings/new" className="rounded-xl bg-brand px-5 py-2.5 font-medium text-white hover:bg-brand-ink">
          + {t('newListing')}
        </Link>
      </div>

      {items.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-line p-8 text-center text-muted">{t('empty')}</p>
      ) : (
        <ul className="mt-8 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
          {items.map((l) => (
            <li key={l.id}>
              <Link href={`/dashboard/listings/${l.id}`} className="flex items-center gap-4 p-4 hover:bg-surface">
                <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-brand/15 to-accent/20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {l.cover && <img src={l.cover} alt="" className="size-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{l.title}</p>
                  <p className="text-sm text-muted">
                    {l.city} · <bdi>{formatPrice(l.price.amount, l.price.currency, locale)}</bdi>
                  </p>
                  {l.status === 'draft' && l.reviewNote && <p className="mt-1 truncate text-sm text-red-600">↩ {l.reviewNote}</p>}
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <StatusBadge status={l.status} />
                  {l.needsReview.length > 0 && (
                    <span className="rounded-full bg-accent/30 px-2 py-0.5 text-xs">{ta('needsReview')}</span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
