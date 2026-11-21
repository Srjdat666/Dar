import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getCurrentUser } from '@/lib/session';
import { LocaleSwitcher } from './LocaleSwitcher';

export async function SiteHeader() {
  const [t, user] = await Promise.all([getTranslations('nav'), getCurrentUser()]);

  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold text-brand-ink">
          <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand text-sm text-white">
            ⌂
          </span>
          {t('brand')}
        </Link>
        <nav className="hidden items-center gap-5 text-sm text-muted sm:flex">
          <Link href="/" className="hover:text-ink">
            {t('listings')}
          </Link>
          {(user?.role === 'agent' || user?.role === 'admin') && (
            <Link href="/dashboard" className="hover:text-ink">
              {t('dashboard')}
            </Link>
          )}
          {user?.role === 'admin' && (
            <Link href="/admin/review" className="hover:text-ink">
              {t('review')}
            </Link>
          )}
        </nav>
        <div className="ms-auto flex items-center gap-3">
          <LocaleSwitcher label={t('switchLanguage')} />
          {user ? (
            <Link
              href="/account"
              className="flex max-w-40 items-center gap-2 rounded-full bg-ink py-1.5 ps-1.5 pe-4 text-sm text-white hover:opacity-90"
            >
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-white/20 text-xs font-bold">
                {user.fullName.trim().charAt(0)}
              </span>
              <span className="truncate">{user.fullName}</span>
            </Link>
          ) : (
            <Link href="/sign-in" className="rounded-full bg-ink px-4 py-1.5 text-sm text-white hover:opacity-90">
              {t('signIn')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
