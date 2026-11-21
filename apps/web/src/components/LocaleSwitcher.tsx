'use client';

import { useLocale } from 'next-intl';
import { useTransition } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';

/**
 * Keeps the user on the same page when switching language. Localized slugs are
 * resolved server-side: the listing page redirects to the target locale's canonical slug.
 */
export function LocaleSwitcher({ label }: { label: string }) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname(); // path WITHOUT the locale prefix
  const [pending, startTransition] = useTransition();
  const next = locale === 'ar' ? 'en' : 'ar';

  return (
    <button
      type="button"
      lang={next}
      disabled={pending}
      onClick={() => startTransition(() => router.replace(pathname, { locale: next }))}
      className="rounded-full border border-line px-3 py-1.5 text-sm font-medium hover:border-brand hover:text-brand disabled:opacity-50"
    >
      {label}
    </button>
  );
}
