import { compressProofImage } from '../utils/imageCompression';

export interface SceneVerificationResult {
  approved: boolean;
  confidence: number;
  reason?: string;
}

/**
 * Calls an external vision verification endpoint (e.g. FastAPI + LangChain)
 * when VITE_AI_VERIFY_URL is configured. Safely returns approved: false
 * otherwise so unverified uploads never unlock the comparison slider.
 */
export async function verifyScenePhotoWithAI(
  file: File,
  metadata: { title: string; locationName: string; mediaType: string }
): Promise<SceneVerificationResult> {
  const endpoint = import.meta.env.VITE_AI_VERIFY_URL?.trim() ?? '';
  if (!endpoint) {
    return {
      approved: false,
      confidence: 0,
      reason: 'Pending AI scene verification',
    };
  }

  try {
    const compressedBlob = await compressProofImage(file);
    const formData = new FormData();
    formData.append('image', compressedBlob, 'scene.jpg');
    formData.append('title', metadata.title);
    formData.append('locationName', metadata.locationName);
    formData.append('mediaType', metadata.mediaType);

    const response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      return {
        approved: false,
        confidence: 0,
        reason: `Verification service returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as {
      approved?: boolean;
      confidence?: number;
      reason?: string;
    };

    return {
      approved: Boolean(data.approved),
      confidence: typeof data.confidence === 'number' ? data.confidence : 0,
      reason: typeof data.reason === 'string' ? data.reason : undefined,
    };
  } catch (err) {
    return {
      approved: false,
      confidence: 0,
      reason: err instanceof Error ? err.message : 'AI scene verification unavailable',
    };
  }
}
