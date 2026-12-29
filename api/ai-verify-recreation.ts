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

async function verifySupabaseJwt(
  authHeader: string | undefined,
  env: Record<string, string | undefined>
): Promise<boolean> {
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return false;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return false;

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseKey = (
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseKey) {
    return false;
  }

  try {
    const resp = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
      },
    });
    return resp.ok;
  } catch {
    return false;
  }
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
      error: 'AI verification service is not configured yet.',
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
  const referenceUrl = typeof body.referenceUrl === 'string' ? body.referenceUrl.trim() : '';

  if (!rawBase64 || !referenceUrl) {
    res.status(400).json({ error: 'imageBase64 and referenceUrl are required.' });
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

  const rawAuth = req.headers?.authorization ?? req.headers?.Authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  const jwtValid = await verifySupabaseJwt(authHeader, env);
  const canUpdateDb = Boolean(body.updateDb) && jwtValid;

  const formData = new FormData();
  const filename =
    typeof body.filename === 'string' && body.filename.trim()
      ? body.filename.trim()
      : 'recreation.jpg';
  formData.append('user_file', blob, filename);
  formData.append('reference_url', referenceUrl);
  if (typeof body.locationId === 'string' && body.locationId.trim()) {
    formData.append('location_id', body.locationId.trim());
  }
  formData.append('update_db', canUpdateDb ? 'true' : 'false');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 65000);

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (aiServiceSecret) {
      headers['X-AI-Secret'] = aiServiceSecret;
    }

    const upstream = await fetch(`${aiServiceUrl}/ai/verify-recreation`, {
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
        : 'Could not reach AI verification service.',
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
