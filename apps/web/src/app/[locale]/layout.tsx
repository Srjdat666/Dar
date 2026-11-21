import type { Metadata } from 'next';
import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { CSSProperties, ReactNode } from 'react';
import { dir } from '@realestate/i18n';
import { routing } from '@/i18n/routing';
import { SiteHeader } from '@/components/SiteHeader';
import '../globals.css';

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex-arabic',
  display: 'swap',
});
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as 'ar' | 'en', namespace: 'meta' });
  return {
    title: t('title'),
    description: t('description'),
    alternates: { languages: { ar: '/ar', en: '/en' } },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  // Arabic font first in Arabic, Latin font first in English — each covers the other script as fallback.
  const fontOrder = {
    '--font-primary': locale === 'ar' ? 'var(--font-plex-arabic)' : 'var(--font-inter)',
    '--font-secondary': locale === 'ar' ? 'var(--font-inter)' : 'var(--font-plex-arabic)',
  } as CSSProperties;

  return (
    <html lang={locale} dir={dir(locale)} className={`${plexArabic.variable} ${inter.variable}`} style={fontOrder}>
      <body className="min-h-dvh font-sans">
        <NextIntlClientProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">{children}</main>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
