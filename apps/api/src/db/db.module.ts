import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDb, type Db } from '@realestate/db';

export const DB = Symbol('DB');
const DB_CLIENT = Symbol('DB_CLIENT');

const connection = createDb();

@Global()
@Module({
  providers: [
    { provide: DB, useValue: connection.db },
    { provide: DB_CLIENT, useValue: connection.client },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(DB_CLIENT) private readonly client: typeof connection.client) {}

  async onApplicationShutdown() {
    await this.client.end({ timeout: 5 });
  }
}

export type { Db };
