import { Global, Injectable, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { AwsClient } from 'aws4fetch';

/**
 * Thin S3 client (SigV4 via aws4fetch) — works with SeaweedFS locally and AWS S3 / R2 in production.
 * Uploads go straight from the client to S3 with a short-lived presigned PUT; the API never proxies bytes.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly endpoint = (process.env.S3_ENDPOINT ?? 'http://localhost:9000').replace(/\/$/, '');
  private readonly bucket = process.env.S3_BUCKET ?? 'media';
  private readonly publicBase = (process.env.S3_PUBLIC_URL ?? this.endpoint).replace(/\/$/, '');
  private readonly aws = new AwsClient({
    accessKeyId: process.env.S3_ACCESS_KEY ?? 'minio',
    secretAccessKey: process.env.S3_SECRET_KEY ?? 'minio_dev_pw',
    service: 's3',
    region: process.env.S3_REGION ?? 'us-east-1',
  });

  private objectUrl(key: string) {
    return `${this.endpoint}/${this.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async onModuleInit() {
    try {
      const head = await this.aws.fetch(`${this.endpoint}/${this.bucket}`, { method: 'HEAD' });
      if (head.status === 404) {
        const res = await this.aws.fetch(`${this.endpoint}/${this.bucket}`, { method: 'PUT' });
        this.logger.log(`Created bucket "${this.bucket}" (${res.status})`);
      }
    } catch (err) {
      this.logger.warn(`S3 not reachable at ${this.endpoint} — media uploads will fail until it is (${(err as Error).message})`);
    }
  }

  /** Public URL browsers load the image from (bucket is public-read). */
  publicUrl(key: string) {
    return `${this.publicBase}/${this.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async presignPut(key: string, expiresIn = 600): Promise<string> {
    const url = new URL(this.objectUrl(key));
    url.searchParams.set('X-Amz-Expires', String(expiresIn));
    const signed = await this.aws.sign(url.toString(), { method: 'PUT', aws: { signQuery: true } });
    return signed.url;
  }

  async head(key: string): Promise<{ size: number; contentType: string } | null> {
    const res = await this.aws.fetch(this.objectUrl(key), { method: 'HEAD' });
    if (!res.ok) return null;
    return { size: Number(res.headers.get('content-length') ?? 0), contentType: res.headers.get('content-type') ?? '' };
  }

  /** First bytes of the object — used to verify it really is an image (magic numbers), not just labelled as one. */
  async firstBytes(key: string, n = 16): Promise<Uint8Array> {
    const res = await this.aws.fetch(this.objectUrl(key), { headers: { Range: `bytes=0-${n - 1}` } });
    return new Uint8Array(await res.arrayBuffer());
  }

  async delete(key: string) {
    await this.aws.fetch(this.objectUrl(key), { method: 'DELETE' }).catch(() => undefined);
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
