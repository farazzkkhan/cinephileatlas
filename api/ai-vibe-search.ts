interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  on?: (event: string, cb: (chunk?: unknown) => void) => void;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): ApiResponse;
  json(body: unknown): void;
}

function getEnv(): Record<string, string | undefined> {
  return (
    (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  if (typeof req.on === 'function') {
    const raw = await new Promise<string>((resolve, reject) => {
      const chunks: string[] = [];
      req.on?.('data', (chunk) => chunks.push(String(chunk ?? '')));
      req.on?.('end', () => resolve(chunks.join('')));
      req.on?.('error', (err) => reject(err));
    });
    if (raw.trim()) {
      return JSON.parse(raw) as Record<string, unknown>;
    }
  }
  return {};
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const env = getEnv();
  const aiServiceUrl = (env.AI_SERVICE_URL ?? '').trim().replace(/\/+$/, '');
  const aiServiceSecret = (env.AI_SERVICE_SECRET ?? '').trim();

  if (!aiServiceUrl) {
    res.status(503).json({
      configured: false,
      error: 'AI search service is not configured yet.',
      results: [],
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 65000);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (aiServiceSecret) {
      headers['X-AI-Secret'] = aiServiceSecret;
    }

    const upstream = await fetch(`${aiServiceUrl}/ai/vibe-search`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: typeof body.query === 'string' ? body.query : '',
        mediaType: typeof body.mediaType === 'string' ? body.mediaType : undefined,
        limit: typeof body.limit === 'number' ? body.limit : 8,
      }),
      signal: controller.signal,
    });

    const data = await upstream.json().catch(() => ({}));
    res.setHeader('Cache-Control', 'no-store');
    res.status(upstream.status).json(data);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    res.status(isAbort ? 504 : 502).json({
      error: isAbort
        ? 'AI engine timed out while waking up. Please try again in a few seconds.'
        : 'Could not reach AI search service.',
      results: [],
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
