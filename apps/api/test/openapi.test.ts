import { describe, expect, it } from 'vitest';
import { setupApp } from './helpers';

const { app } = await setupApp();

describe('OpenAPI from Zod', () => {
  it('documents every public endpoint with the shared error schema', () => {
    const doc = app.swagger() as {
      paths: Record<string, Record<string, unknown>>;
      components: { schemas: Record<string, unknown> };
    };
    const paths = Object.keys(doc.paths);
    for (const p of [
      '/api/v1/auth/signup',
      '/api/v1/auth/login',
      '/api/v1/auth/logout',
      '/api/v1/auth/verify-email',
      '/api/v1/auth/password/forgot',
      '/api/v1/auth/password/reset',
      '/api/v1/me',
      '/api/v1/me/preferences',
      '/api/v1/projects',
      '/api/v1/projects/{id}',
      '/api/v1/projects/{id}/files',
      '/api/v1/files/{id}',
      '/api/v1/languages',
      '/api/v1/runs',
      '/api/v1/runs/{id}',
    ]) {
      expect(paths).toContain(p);
    }
    expect(paths).not.toContain('/health');
    expect(Object.keys(doc.components.schemas)).toEqual(
      expect.arrayContaining(['Error', 'Me', 'Project', 'File', 'Run']),
    );
  });
});
