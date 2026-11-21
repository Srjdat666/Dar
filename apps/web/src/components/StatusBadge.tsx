import { useTranslations } from 'next-intl';
import type { ListingStatus } from '@/lib/api';

const STYLE: Record<ListingStatus, string> = {
  draft: 'bg-line text-muted',
  pending_review: 'bg-accent/30 text-ink',
  published: 'bg-brand/10 text-brand-ink',
  archived: 'bg-line text-muted line-through',
};

export function StatusBadge({ status }: { status: ListingStatus }) {
  const t = useTranslations('account.statuses');
  return <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STYLE[status]}`}>{t(status)}</span>;
}
