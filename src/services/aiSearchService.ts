export interface AiMatchResult {
  location_id: string;
  title: string;
  media_type: string;
  similarity: number;
}

export interface AiSearchResponse {
  results: AiMatchResult[];
  latency_ms?: number;
  configured?: boolean;
  error?: string;
}

export interface AiVerifyResponse {
  score: number;
  percent: number;
  verified: boolean;
  threshold: number;
  latency_ms?: number;
  configured?: boolean;
  error?: string;
}

const MAX_AI_IMAGE_DIM = 768;
const AI_JPEG_QUALITY = 0.82;

export async function compressAiImageToBase64(
  source: File | Blob
): Promise<{ base64: string; mimeType: string }> {
  const objectUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Selected file is not a valid image.'));
      image.src = objectUrl;
    });

    let { width, height } = img;
    const longest = Math.max(width, height);
    if (longest > MAX_AI_IMAGE_DIM) {
      const scale = MAX_AI_IMAGE_DIM / longest;
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas context is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', AI_JPEG_QUALITY);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    return { base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function normalizeErrorPayload(
  status: number,
  data: Record<string, unknown>,
  fallbackMsg: string
): { configured: boolean; error: string } {
  if (status === 503 || data.configured === false) {
    return {
      configured: false,
      error:
        typeof data.error === 'string' && data.error
          ? data.error
          : 'AI engine is not configured on this deployment yet.',
    };
  }
  if (status === 504) {
    return {
      configured: true,
      error: 'AI engine is waking up (free tier cold start ~30–60s). Please retry in a moment.',
    };
  }
  const msg =
    (typeof data.error === 'string' && data.error) ||
    (typeof data.detail === 'string' && data.detail) ||
    fallbackMsg;
  return { configured: true, error: msg };
}

export async function aiVibeSearch(
  params: { query: string; mediaType?: string; limit?: number },
  signal?: AbortSignal
): Promise<AiSearchResponse> {
  const trimmed = params.query.trim();
  if (trimmed.length < 2) {
    return { results: [], error: 'Enter at least 2 characters to search vibes.' };
  }

  try {
    const res = await fetch('/api/ai-vibe-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: trimmed,
        mediaType: params.mediaType,
        limit: params.limit ?? 8,
      }),
      signal,
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        results: [],
        configured: false,
        error: 'AI vibe search requires the deployed /api/ai-vibe-search proxy.',
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const errInfo = normalizeErrorPayload(res.status, data, 'AI vibe search failed.');
      return { results: [], ...errInfo };
    }

    return {
      results: Array.isArray(data.results) ? (data.results as AiMatchResult[]) : [],
      latency_ms: typeof data.latency_ms === 'number' ? data.latency_ms : undefined,
      configured: true,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      results: [],
      error: 'Could not reach AI engine. Free-tier containers can take ~30–60s to wake up.',
    };
  }
}

export async function aiMatchScreenshot(
  file: File | Blob,
  signal?: AbortSignal
): Promise<AiSearchResponse> {
  try {
    const { base64, mimeType } = await compressAiImageToBase64(file);
    const res = await fetch('/api/ai-match-screenshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: base64,
        mimeType,
        filename: file instanceof File ? file.name : 'screenshot.jpg',
      }),
      signal,
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        results: [],
        configured: false,
        error: 'AI screenshot match requires the deployed /api/ai-match-screenshot proxy.',
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const errInfo = normalizeErrorPayload(res.status, data, 'Screenshot matching failed.');
      return { results: [], ...errInfo };
    }

    return {
      results: Array.isArray(data.results) ? (data.results as AiMatchResult[]) : [],
      latency_ms: typeof data.latency_ms === 'number' ? data.latency_ms : undefined,
      configured: true,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      results: [],
      error:
        err instanceof Error
          ? err.message
          : 'Could not match screenshot. Free-tier AI containers take ~30–60s to wake up.',
    };
  }
}

export async function aiVerifyRecreation(params: {
  file: File | Blob;
  referenceUrl: string;
  locationId?: string;
  updateDb?: boolean;
  accessToken?: string;
}): Promise<AiVerifyResponse> {
  try {
    const { base64, mimeType } = await compressAiImageToBase64(params.file);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (params.accessToken) {
      headers.Authorization = `Bearer ${params.accessToken}`;
    }

    const res = await fetch('/api/ai-verify-recreation', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        imageBase64: base64,
        mimeType,
        filename: params.file instanceof File ? params.file.name : 'recreation.jpg',
        referenceUrl: params.referenceUrl,
        locationId: params.locationId,
        updateDb: Boolean(params.updateDb),
      }),
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        score: 0,
        percent: 0,
        verified: false,
        threshold: 0.72,
        configured: false,
        error: 'AI verification endpoint is unavailable here.',
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const errInfo = normalizeErrorPayload(res.status, data, 'AI scene verification failed.');
      return {
        score: 0,
        percent: 0,
        verified: false,
        threshold: 0.72,
        ...errInfo,
      };
    }

    return {
      score: typeof data.score === 'number' ? data.score : 0,
      percent: typeof data.percent === 'number' ? data.percent : 0,
      verified: Boolean(data.verified),
      threshold: typeof data.threshold === 'number' ? data.threshold : 0.72,
      latency_ms: typeof data.latency_ms === 'number' ? data.latency_ms : undefined,
      configured: true,
    };
  } catch (err) {
    return {
      score: 0,
      percent: 0,
      verified: false,
      threshold: 0.72,
      error:
        err instanceof Error
          ? err.message
          : 'Could not reach AI verification engine.',
    };
  }
}
