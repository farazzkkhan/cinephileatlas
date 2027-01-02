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

export function loadAgentConfig() {
  const fileEnv = loadLocalEnv();
  const readEnv = (key) => (process.env[key] || fileEnv[key] || '').trim();

  const supabaseUrl = (readEnv('SUPABASE_URL') || readEnv('VITE_SUPABASE_URL')).replace(/\/+$/, '');
  const supabaseServiceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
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

  return {
    supabaseUrl,
    supabaseServiceRoleKey,
    geoapifyApiKey,
    tmdbApiKey,
    llmProvider,
    geminiApiKey,
    groqApiKey,
    contactEmail,
    userAgent,
  };
}
