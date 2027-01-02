import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');
export const SEED_DATA_PATH = path.join(REPO_ROOT, 'src', 'data', 'filmingLocations.json');

function loadLocalEnv() {
  const result = {};
  for (const filename of ['.env', '.env.local']) {
    const filePath = path.join(REPO_ROOT, filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (val) result[key] = val;
    }
  }
  return result;
}

export function parseCliArgs(argv) {
  let batchSize = 15;
  let dryRun = false;
  let force = false;
  let locationId = null;
  let calibration = false;
  let noNominatim = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--calibration') {
      calibration = true;
      dryRun = true;
    } else if (arg === '--no-nominatim') {
      noNominatim = true;
    } else if (arg === '--batch-size' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 100) {
        batchSize = parsed;
      }
      i += 1;
    } else if (arg.startsWith('--batch-size=')) {
      const parsed = Number(arg.split('=')[1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 100) {
        batchSize = parsed;
      }
    } else if (arg === '--location-id' && argv[i + 1]) {
      locationId = argv[i + 1].trim() || null;
      i += 1;
    } else if (arg.startsWith('--location-id=')) {
      locationId = arg.slice('--location-id='.length).trim() || null;
    }
  }

  return { batchSize, dryRun, force, locationId, calibration, noNominatim };
}

export function classifySupabaseConfig(rawUrl, rawKey) {
  const rawUrlStr = String(rawUrl ?? '');
  const trimmedUrl = rawUrlStr.trim();
  const strippedUrl = trimmedUrl.replace(/^["']|["']$/g, '').trim();
  const urlHasWhitespaceOrQuotes =
    rawUrlStr !== trimmedUrl || /^["']|["']$/.test(trimmedUrl);
  const urlHasTrailingSlash = /\/+$/.test(strippedUrl);
  const cleanUrl = strippedUrl.replace(/\/+$/, '');

  let supabaseUrlHost = 'empty';
  if (cleanUrl) {
    try {
      supabaseUrlHost = new URL(cleanUrl).hostname || 'invalid_url';
    } catch {
      supabaseUrlHost = 'invalid_url';
    }
  }

  const rawKeyStr = String(rawKey ?? '');
  const trimmedKey = rawKeyStr.trim();
  const keyHasLeadingOrTrailingWhitespace = rawKeyStr !== trimmedKey;
  const keyHasSurroundingQuotes = /^["'].*["']$/.test(trimmedKey);
  const cleanKey = trimmedKey.replace(/^["']|["']$/g, '').trim();

  let keyKind = 'other';
  if (!cleanKey) {
    keyKind = 'empty';
  } else if (cleanKey.startsWith('eyJ') && cleanKey.split('.').length === 3) {
    keyKind = 'jwt';
  } else if (cleanKey.startsWith('sb_secret_')) {
    keyKind = 'sb_secret';
  } else if (cleanKey.startsWith('sb_publishable_')) {
    keyKind = 'sb_publishable';
  }

  let jwtRole = null;
  let jwtRef = null;
  let jwtIss = null;
  let refMatchesUrlHost = false;

  if (keyKind === 'jwt') {
    try {
      const payloadSegment = cleanKey.split('.')[1];
      const base64 = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const decoded = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
      jwtRole = typeof decoded?.role === 'string' ? decoded.role : null;
      jwtRef = typeof decoded?.ref === 'string' ? decoded.ref : null;
      jwtIss = typeof decoded?.iss === 'string' ? decoded.iss : null;
      refMatchesUrlHost = Boolean(
        jwtRef &&
          supabaseUrlHost &&
          supabaseUrlHost !== 'empty' &&
          supabaseUrlHost !== 'invalid_url' &&
          (supabaseUrlHost === `${jwtRef}.supabase.co` ||
            supabaseUrlHost.startsWith(`${jwtRef}.`) ||
            supabaseUrlHost.includes(jwtRef))
      );
    } catch {
      // Malformed JWT middle segment — leave JWT metadata null
    }
  }

  const headerMode = keyKind === 'sb_secret' ? 'apikey_only' : 'apikey_plus_bearer';

  return {
    cleanUrl,
    cleanKey,
    diag: {
      supabaseUrlHost,
      urlHasTrailingSlash,
      urlHasWhitespaceOrQuotes,
      keyKind,
      keyLength: cleanKey.length,
      keyHasLeadingOrTrailingWhitespace,
      keyHasSurroundingQuotes,
      ...(keyKind === 'jwt' ? { jwtRole, jwtRef, jwtIss, refMatchesUrlHost } : {}),
      headerMode,
    },
  };
}

export function loadAgentConfig() {
  const fileEnv = loadLocalEnv();
  const readRawEnv = (key) => process.env[key] ?? fileEnv[key] ?? '';
  const readEnv = (key) => String(readRawEnv(key)).trim().replace(/^["']|["']$/g, '').trim();

  const rawSupabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? fileEnv.SUPABASE_URL ?? fileEnv.VITE_SUPABASE_URL ?? '';
  const rawSupabaseServiceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? fileEnv.SUPABASE_SERVICE_ROLE_KEY ?? '';

  const supaMeta = classifySupabaseConfig(rawSupabaseUrl, rawSupabaseServiceRoleKey);

  const geoapifyApiKey = readEnv('GEOAPIFY_API_KEY');
  const tmdbApiKey = readEnv('TMDB_API_KEY') || readEnv('VITE_TMDB_API_KEY');
  const geminiApiKey = readEnv('GEMINI_API_KEY');
  const groqApiKey = readEnv('GROQ_API_KEY');

  const rawProvider = readEnv('LLM_PROVIDER').toLowerCase();
  let llmProvider = 'none';
  if (rawProvider === 'gemini' && geminiApiKey) llmProvider = 'gemini';
  else if (rawProvider === 'groq' && groqApiKey) llmProvider = 'groq';
  else if (geminiApiKey) llmProvider = 'gemini';
  else if (groqApiKey) llmProvider = 'groq';

  const contactEmail = readEnv('VERIFIER_CONTACT_EMAIL') || 'farazzcodes@gmail.com';
  const userAgent = `CinephileAtlasVerifier/1.0 (https://cinephileatlas.com; ${contactEmail})`;
  const supabaseUserAgent = 'CinephileAtlasVerifier/1.0';

  return {
    supabaseUrl: supaMeta.cleanUrl,
    supabaseServiceRoleKey: supaMeta.cleanKey,
    supabaseDiag: {
      ...supaMeta.diag,
      userAgent: supabaseUserAgent,
    },
    supabaseUserAgent,
    geoapifyApiKey,
    tmdbApiKey,
    llmProvider,
    geminiApiKey,
    groqApiKey,
    contactEmail,
    userAgent,
  };
}
