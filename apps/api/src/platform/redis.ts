import { Redis } from 'ioredis';

export function createRedis(url: string): Redis {
  // BullMQ requires maxRetriesPerRequest: null on connections it uses for blocking commands.
  return new Redis(url, { maxRetriesPerRequest: null, lazyConnect: false });
}

export type { Redis };
