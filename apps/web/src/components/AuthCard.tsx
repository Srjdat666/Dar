import type { ReactNode } from 'react';

export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="mx-auto mt-12 w-full max-w-md rounded-3xl border border-line bg-card p-6 shadow-sm sm:p-8">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-1.5 mb-6 text-muted">{subtitle}</p>
      {children}
    </section>
  );
}
