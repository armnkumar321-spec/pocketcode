import { describe, expect, it } from 'vitest';
import { redisConnectionOptions } from './jobs';

describe('redisConnectionOptions', () => {
  it('parses host, port, credentials and TLS', () => {
    expect(redisConnectionOptions('redis://127.0.0.1:63790')).toEqual({
      host: '127.0.0.1',
      port: 63790,
      maxRetriesPerRequest: null,
    });
    expect(redisConnectionOptions('rediss://exec:p%40ss@cache.internal/0')).toEqual({
      host: 'cache.internal',
      port: 6379,
      username: 'exec',
      password: 'p@ss',
      tls: {},
      maxRetriesPerRequest: null,
    });
    expect(() => redisConnectionOptions('http://x')).toThrow();
  });
});
