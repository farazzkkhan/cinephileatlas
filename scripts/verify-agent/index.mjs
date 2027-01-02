import { loadAgentConfig, parseCliArgs } from './config.mjs';
import { evaluateWithLlm } from './evaluator.mjs';
import {
  createAgentRun,
  fetchCommunityPins,
  fetchExistingVerifications,
  finishAgentRun,
  isSupabaseAgentReady,
  loadSeedPins,
  probeSupabaseRest,
  selectVerificationQueue,
  upsertVerificationResult,
} from './supabaseClient.mjs';
import {
  checkCoordinates,
  checkDuplicates,
  lookupTitleMetadata,
} from './tools.mjs';

function buildCalibrationSamplePins(seedPins) {
  const byId = new Map(seedPins.map((p) => [p.locationId, p]));
  const desiredSeedIds = [
    'inception-bir-hakeim',
    'spider-man-bnd-senate-house',
    'joker-bronx-stairs',
    'your-name-suga-shrine-stairs',
    'slam-dunk-kamakura-crossing',
    'got-dubrovnik-jesuit-stairs',
    'breaking-bad-white-house',
    'game-gta6-clevelander',
  ];

  const sample = [];
  for (const id of desiredSeedIds) {
    const found = byId.get(id);
    if (found) sample.push(found);
  }

  // Add GTA Vice City Colony Hotel (real_life_inspiration calibration)
  sample.push({
    locationId: 'calib-gta-vc-colony-hotel',
    sourceType: 'seed',
    title: 'Grand Theft Auto: Vice City',
    releaseYear: 2002,
    mediaType: 'game',
    realSpot: 'Colony Hotel, Ocean Drive',
    realCity: 'Miami Beach',
    realCountry: 'United States',
    continent: 'North America',
    movieSetting: 'Ocean View Hotel, Vice City',
    shotDiffersFromSet: true,
    lat: 25.7773,
    lng: -80.131,
    sceneNote: 'Art Deco facade on Ocean Drive directly inspiring Ocean View Hotel.',
    imdbId: null,
    wikidataQid: null,
    isHidden: false,
  });

  // Add 2 Bollywood / regional pins to calibrate sparse English Wiki/Wikidata handling
  sample.push({
    locationId: 'calib-bollywood-3-idiots-ladakh',
    sourceType: 'seed',
    title: '3 Idiots',
    releaseYear: 2009,
    mediaType: 'movie',
    realSpot: 'Pangong Tso Lake',
    realCity: 'Leh',
    realCountry: 'India',
    continent: 'Asia',
    movieSetting: 'Pangong Lake, Ladakh',
    shotDiffersFromSet: false,
    lat: 33.7595,
    lng: 78.6674,
    sceneNote: 'Final lakeside reunion scene filmed at high altitude in Ladakh.',
    imdbId: 'tt1187043',
    wikidataQid: null,
    isHidden: false,
  });

  sample.push({
    locationId: 'calib-bollywood-dil-chahta-hai-chapora',
    sourceType: 'seed',
    title: 'Dil Chahta Hai',
    releaseYear: 2001,
    mediaType: 'movie',
    realSpot: 'Chapora Fort',
    realCity: 'Goa',
    realCountry: 'India',
    continent: 'Asia',
    movieSetting: 'Goa Fort Overlook',
    shotDiffersFromSet: false,
    lat: 15.6056,
    lng: 73.7367,
    sceneNote: 'Iconic friend trio fort wall scene overlooking the Arabian Sea.',
    imdbId: 'tt0292490',
    wikidataQid: null,
    isHidden: false,
  });

  // Add 1 deliberately wrong coordinate (Null Island / Atlantic Ocean mismatch for Tokyo)
  sample.push({
    locationId: 'calib-bad-coords-test',
    sourceType: 'community',
    title: 'Lost in Translation',
    releaseYear: 2003,
    mediaType: 'movie',
    realSpot: 'Park Hyatt Tokyo',
    realCity: 'Tokyo',
    realCountry: 'Japan',
    continent: 'Asia',
    movieSetting: 'Tokyo',
    shotDiffersFromSet: false,
    lat: 0.001,
    lng: 0.002,
    sceneNote: 'Deliberately wrong Null Island coordinates for agent calibration.',
    imdbId: null,
    wikidataQid: null,
    isHidden: false,
  });

  return sample;
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  const config = loadAgentConfig();

  console.log(
    `[verify-agent] Starting (batchSize=${options.batchSize}, dryRun=${options.dryRun}, force=${options.force}, llm=${config.llmProvider}, geoapify=${Boolean(config.geoapifyApiKey)}, tmdb=${Boolean(config.tmdbApiKey)})`
  );
  console.log('[diag]', JSON.stringify(config.supabaseDiag));

  const supabaseReady = isSupabaseAgentReady(config);

  if (
    !options.dryRun &&
    (config.supabaseDiag.keyKind === 'sb_publishable' ||
      config.supabaseDiag.jwtRole === 'anon')
  ) {
    console.error(
      'Wrong key in GitHub Secret SUPABASE_SERVICE_ROLE_KEY: detected a public anon/publishable key instead of service_role/sb_secret.'
    );
    process.exit(1);
  }

  if (!options.dryRun && !supabaseReady) {
    const missing = [];
    if (!config.supabaseUrl) missing.push('SUPABASE_URL');
    if (!config.supabaseServiceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    console.error(
      `[verify-agent] ERROR: Missing required environment variable(s) for non-dry-run mode: ${missing.join(
        ', '
      )}. Set them or pass --dry-run to audit local seed pins without writing to Supabase.`
    );
    process.exit(1);
  }

  if (supabaseReady) {
    const probe = await probeSupabaseRest(config);
    if (probe) {
      console.log(
        `[diag] probe GET /rest/v1/pin_verifications?select=location_id&limit=1 -> HTTP ${probe.status}${
          probe.ok ? ' OK' : ` ERROR: ${probe.message}`
        }`
      );
    }
  }

  const seedPins = await loadSeedPins();
  let communityPins = [];
  let existingMap = new Map();

  if (supabaseReady) {
    [communityPins, existingMap] = await Promise.all([
      fetchCommunityPins(config),
      fetchExistingVerifications(config),
    ]);
    console.log(
      `[verify-agent] Loaded ${communityPins.length} community pins, ${seedPins.length} seed pins, ${existingMap.size} existing audits.`
    );
  } else {
    console.log(
      `[verify-agent] Supabase credentials not set — running dry-run against ${seedPins.length} local seed pins.`
    );
  }

  const allPins = [...communityPins, ...seedPins];
  const queue = options.calibration
    ? buildCalibrationSamplePins(seedPins)
    : selectVerificationQueue(communityPins, seedPins, existingMap, {
        batchSize: options.batchSize,
        locationId: options.locationId,
        force: options.force,
      });

  if (queue.length === 0) {
    console.log('[verify-agent] Queue is empty — nothing to audit.');
    return;
  }

  const summaryCounts = {
    processed: 0,
    verified: 0,
    needs_review: 0,
    flagged: 0,
    unverifiable: 0,
    errors: 0,
  };
  let upsertFailures = 0;

  const runId =
    !options.dryRun && supabaseReady
      ? await createAgentRun(config, {
          triggerSource: process.env.GITHUB_ACTIONS ? 'github_actions' : 'manual_cli',
          llmProvider: config.llmProvider,
          batchSize: queue.length,
        })
      : null;

  try {
    for (let i = 0; i < queue.length; i += 1) {
      const pin = queue[i];
      try {
        const prev = existingMap.get(pin.locationId);
        const cachedCoord = prev?.checks_json?.coordinates ?? null;

        const coordCheck = await checkCoordinates(pin, config, {
          cachedCoord,
          force: options.force,
          noNominatim: options.noNominatim,
        });
        const dupCheck = checkDuplicates(pin, allPins);
        const metaCheck = await lookupTitleMetadata(pin, config);
        const evaluation = await evaluateWithLlm(
          pin,
          coordCheck,
          dupCheck,
          metaCheck,
          config
        );

        summaryCounts.processed += 1;
        summaryCounts[evaluation.status] = (summaryCounts[evaluation.status] ?? 0) + 1;

        const checksJson = {
          coordinates: coordCheck,
          duplicates: dupCheck,
          metadata: {
            titleConfirmed: metaCheck.titleConfirmed,
            sourcesChecked: metaCheck.sourcesChecked,
            tmdbId: metaCheck.tmdbMatch?.id ?? null,
            wikidataQid: metaCheck.wikidataMatch?.qid ?? null,
            wikipediaTitle: metaCheck.wikipediaMatch?.title ?? null,
          },
          evaluatedBy: evaluation.usedLlm ? config.llmProvider : 'deterministic_rules',
        };

        console.log(
          `[${i + 1}/${queue.length}] ${pin.locationId} | "${pin.title}" (${pin.realCity}, ${pin.realCountry}) -> ${evaluation.status.toUpperCase()} (${evaluation.location_relation}, conf=${evaluation.confidence.toFixed(2)}, coord=${coordCheck.provider}) :: ${evaluation.reasoning}`
        );

        if (!options.dryRun && supabaseReady) {
          try {
            await upsertVerificationResult(config, {
              location_id: pin.locationId,
              source_type: pin.sourceType,
              status: evaluation.status,
              location_relation: evaluation.location_relation,
              confidence: evaluation.confidence,
              reasoning: evaluation.reasoning,
              suggested_fixes: evaluation.suggested_fixes,
              checks_json: checksJson,
              evidence_urls: metaCheck.evidenceUrls,
              ...(options.force ? { reviewed_by_admin: false } : {}),
            });
          } catch (upsertErr) {
            upsertFailures += 1;
            summaryCounts.errors += 1;
            console.error(
              `[${i + 1}/${queue.length}] Supabase pin_verifications upsert failed for ${pin.locationId}:`,
              upsertErr instanceof Error ? upsertErr.message : upsertErr
            );
          }
        }
      } catch (pinErr) {
        summaryCounts.errors += 1;
        console.error(
          `[${i + 1}/${queue.length}] Error auditing ${pin.locationId}:`,
          pinErr instanceof Error ? pinErr.message : pinErr
        );
      }
    }

    await finishAgentRun(config, runId, {
      ...summaryCounts,
      status: upsertFailures > 0 || summaryCounts.errors > 0 ? 'failed' : 'completed',
      notes: `Batch completed (${summaryCounts.processed} processed, ${summaryCounts.errors} errors, ${upsertFailures} upsert failures)`,
    });

    if (!options.dryRun && (upsertFailures > 0 || summaryCounts.errors > 0)) {
      console.error(
        `[verify-agent] ERROR: ${summaryCounts.errors} error(s) (${upsertFailures} pin_verifications upsert failure(s)) during non-dry-run execution.`
      );
      process.exitCode = 1;
    }
  } catch (fatalErr) {
    await finishAgentRun(config, runId, {
      ...summaryCounts,
      status: 'failed',
      notes: fatalErr instanceof Error ? fatalErr.message : 'Batch failed',
    });
    throw fatalErr;
  }

  console.log('[verify-agent] Run complete:', summaryCounts);
}

main().catch((err) => {
  console.error('[verify-agent] Fatal error:', err);
  process.exitCode = 1;
});
