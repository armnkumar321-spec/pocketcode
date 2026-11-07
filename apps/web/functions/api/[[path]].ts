// Cloudflare Pages Function: every /api/* request goes to the API VM (ADR 0003, edge/proxy.ts).
import { proxyToApi, type EdgeEnv } from '../../edge/proxy';

export const onRequest = ({ request, env }: { request: Request; env: EdgeEnv }) =>
  proxyToApi(request, env);
