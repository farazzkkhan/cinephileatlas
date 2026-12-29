interface ApiRequest {
  method?: string;
  body?: unknown;
  on?: (event: string, cb: (chunk?: unknown) => void) => void;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): ApiResponse;
  json(body: unknown): void;
}

const MAX_DECODED_BYTES = 4 * 1024 * 1024;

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

function base64ToBlob(rawBase64: string, fallbackMime = 'image/jpeg'): Blob {
  let clean = rawBase64.trim();
  let mime = fallbackMime;
  const dataUriMatch = clean.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUriMatch) {
    mime = dataUriMatch[1];
    clean = dataUriMatch[2];
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_DECODED_BYTES) {
    throw new Error('Image payload must be between 1 byte and 4 MB.');
  }
  return new Blob([bytes], { type: mime });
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
      error: 'AI screenshot match service is not configured yet.',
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

  const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
  if (!rawBase64) {
    res.status(400).json({ error: 'imageBase64 is required.' });
    return;
  }

  let blob: Blob;
  try {
    const mime = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
    blob = base64ToBlob(rawBase64, mime);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid base64 image.',
    });
    return;
  }

  const formData = new FormData();
  const filename =
    typeof body.filename === 'string' && body.filename.trim()
      ? body.filename.trim()
      : 'screenshot.jpg';
  formData.append('file', blob, filename);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 65000);

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (aiServiceSecret) {
      headers['X-AI-Secret'] = aiServiceSecret;
    }

    const upstream = await fetch(`${aiServiceUrl}/ai/match-screenshot`, {
      method: 'POST',
      headers,
      body: formData,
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
        : 'Could not reach AI screenshot match service.',
      results: [],
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
