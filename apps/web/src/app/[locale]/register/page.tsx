import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@realestate/i18n';
import { AuthCard } from '@/components/AuthCard';
import { AuthForm } from '@/components/AuthForm';
import { redirect } from '@/i18n/navigation';
import { getCurrentUser } from '@/lib/session';

export default async function RegisterPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await getCurrentUser()) redirect({ href: '/account', locale });
  const t = await getTranslations('auth');

  return (
    <AuthCard title={t('registerTitle')} subtitle={t('registerSubtitle')}>
      <AuthForm mode="register" />
    </AuthCard>
  );
}
