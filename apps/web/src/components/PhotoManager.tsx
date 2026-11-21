'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { translateError, type Locale } from '@realestate/i18n';
import { confirmUpload, deleteMedia, reorderMedia, requestUpload } from '@/app/[locale]/listing-actions';
import type { EditableListing } from '@/lib/api';

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif';

/**
 * Browser → S3 directly via a presigned PUT (the app server never carries the bytes),
 * then the API verifies the object (size, real image type) before attaching it.
 */
export function PhotoManager({ listingId, media, readOnly }: { listingId: string; media: EditableListing['media']; readOnly?: boolean }) {
  const t = useTranslations('editor');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, startTransition] = useTransition();

  async function upload(files: File[]) {
    setErrors([]);
    setProgress({ done: 0, total: files.length });
    const failed: string[] = [];
    for (const [i, file] of files.entries()) {
      if (file.size > MAX_BYTES) {
        failed.push(`${file.name}: ${translateError(locale, 'MEDIA_TOO_LARGE', { maxMb: 10 })}`);
      } else {
        const slot = await requestUpload(locale, listingId, file.type);
        if (!slot.ok) failed.push(`${file.name}: ${slot.message}`);
        else {
          const put = await fetch(slot.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }).catch(() => null);
          const done = put?.ok ? await confirmUpload(locale, listingId, slot.storageKey) : { ok: false as const, message: translateError(locale, 'MEDIA_NOT_UPLOADED') };
          if (!done.ok) failed.push(`${file.name}: ${done.message}`);
        }
      }
      setProgress({ done: i + 1, total: files.length });
    }
    setErrors(failed);
    setProgress(null);
    router.refresh();
  }

  const act = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const r = await fn();
      if (!r.ok && r.message) setErrors([r.message]);
      router.refresh();
    });

  return (
    <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t('photos')}</h2>
          <p className="mt-1 text-sm text-muted">{t('photosHint')}</p>
        </div>
        {!readOnly && (
          <>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = '';
                if (files.length) void upload(files);
              }}
            />
            <button
              type="button"
              disabled={!!progress || busy}
              onClick={() => input.current?.click()}
              className="rounded-xl border border-brand px-4 py-2 text-sm font-medium text-brand hover:bg-brand/5 disabled:opacity-60"
            >
              {progress ? t('uploading', progress) : t('addPhotos')}
            </button>
          </>
        )}
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="mt-4 space-y-1 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {media.length > 0 && (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {media.map((m, i) => (
            <li key={m.id} className="group relative overflow-hidden rounded-xl border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.url} alt={m.altI18n?.[locale] ?? ''} loading="lazy" className="aspect-[4/3] w-full object-cover" />
              {i === 0 && (
                <span className="absolute start-2 top-2 rounded-full bg-ink/85 px-2 py-0.5 text-xs text-white">{t('cover')}</span>
              )}
              {!readOnly && (
                <div className="flex gap-1 border-t border-line bg-card p-1.5 text-xs">
                  {i > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(() => reorderMedia(locale, listingId, [m.id, ...media.filter((x) => x.id !== m.id).map((x) => x.id)]))}
                      className="flex-1 rounded-lg px-2 py-1 hover:bg-brand/10"
                    >
                      {t('makeCover')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(() => deleteMedia(locale, listingId, m.id))}
                    className="flex-1 rounded-lg px-2 py-1 text-red-600 hover:bg-red-50"
                  >
                    {t('remove')}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
