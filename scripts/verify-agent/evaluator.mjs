import { normalizeText } from './tools.mjs';

const VALID_STATUSES = new Set(['verified', 'needs_review', 'flagged', 'unverifiable']);
const VALID_RELATIONS = new Set([
  'shot_on_location',
  'real_life_inspiration',
  'set_here_filmed_elsewhere',
  'unknown',
]);

/**
 * Deterministic rule-based scorer fallback if LLM hits 429, errors, or is unconfigured.
 */
export function evaluateDeterministically(pin, coordCheck, dupCheck, metaCheck) {
  if (coordCheck.isNullIsland || !coordCheck.validGeometry || coordCheck.isOceanOrUnresolved) {
    return {
      status: 'flagged',
      location_relation: 'unknown',
      confidence: 0.94,
      reasoning:
        coordCheck.conflictReason ||
        'Coordinates sit on (0,0) Null Island or unresolved ocean rather than a valid filming spot.',
      suggested_fixes: {},
      usedLlm: false,
    };
  }

  if (coordCheck.countryMatchesClaimed === false) {
    return {
      status: 'flagged',
      location_relation: 'unknown',
      confidence: 0.89,
      reasoning:
        coordCheck.conflictReason ||
        `Reverse geocode country (${coordCheck.resolvedCountry}) conflicts with pin country (${pin.realCountry}).`,
      suggested_fixes: coordCheck.resolvedCountry
        ? {
            realCountry: coordCheck.resolvedCountry,
            ...(coordCheck.resolvedCity ? { realCity: coordCheck.resolvedCity } : {}),
          }
        : {},
      usedLlm: false,
    };
  }

  if (dupCheck.hasSameTitleDuplicate) {
    return {
      status: 'needs_review',
      location_relation:
        pin.mediaType === 'game' || pin.mediaType === 'anime'
          ? 'real_life_inspiration'
          : 'shot_on_location',
      confidence: 0.84,
      reasoning: dupCheck.note,
      suggested_fixes: { duplicate_of: dupCheck.duplicateIds[0] },
      usedLlm: false,
    };
  }

  const relation =
    pin.mediaType === 'game' || pin.mediaType === 'anime'
      ? 'real_life_inspiration'
      : pin.shotDiffersFromSet
        ? 'set_here_filmed_elsewhere'
        : 'shot_on_location';

  const cityAndCountryOk =
    coordCheck.countryMatchesClaimed === true && coordCheck.cityMatchesClaimed === true;

  const wikidataFilmingConfirmed = Boolean(
    metaCheck.wikidataMatch?.filmingLocationNames.some((locName) => {
      const nLoc = normalizeText(locName);
      const nCity = normalizeText(pin.realCity);
      const nCountry = normalizeText(pin.realCountry);
      return (nCity && nLoc.includes(nCity)) || (nCountry && nLoc.includes(nCountry));
    })
  );

  if (metaCheck.titleConfirmed && coordCheck.countryMatchesClaimed === true) {
    const conf = wikidataFilmingConfirmed
      ? 0.94
      : cityAndCountryOk
        ? 0.86
        : 0.78;
    const sources = metaCheck.sourcesChecked.join('/');
    return {
      status: 'verified',
      location_relation: relation,
      confidence: conf,
      reasoning: `Coordinates resolve to ${coordCheck.resolvedCity ?? coordCheck.resolvedCountry}, matching claimed location; title verified via ${sources}${
        wikidataFilmingConfirmed ? ' with matching Wikidata filming location' : ''
      }.`,
      suggested_fixes: {},
      usedLlm: false,
    };
  }

  if (coordCheck.countryMatchesClaimed === true && !metaCheck.titleConfirmed) {
    return {
      status: 'unverifiable',
      location_relation: relation,
      confidence: 0.55,
      reasoning: `Coordinates match ${coordCheck.resolvedCity ?? coordCheck.resolvedCountry}, but sparse English metadata was found for "${pin.title}" across TMDB/Wikidata/Wikipedia.`,
      suggested_fixes: {},
      usedLlm: false,
    };
  }

  return {
    status: 'needs_review',
    location_relation: 'unknown',
    confidence: 0.45,
    reasoning: 'Insufficient reverse-geocode or title metadata evidence to confirm automatically.',
    suggested_fixes: {},
    usedLlm: false,
  };
}

/**
 * Tool D: Structured audit evaluation with free-tier Gemini / Groq and automatic 429 rule fallback.
 */
export async function evaluateWithLlm(pin, coordCheck, dupCheck, metaCheck, config) {
  const deterministic = evaluateDeterministically(pin, coordCheck, dupCheck, metaCheck);
  if (config.llmProvider === 'none') {
    return deterministic;
  }

  const systemPrompt =
    'You are the CinephileAtlas Pin Verification Auditor. Evaluate ONLY the structured evidence provided below and output valid JSON only (no markdown fences).\n' +
    'Schema:\n' +
    '{\n' +
    '  "status": "verified | needs_review | flagged | unverifiable",\n' +
    '  "location_relation": "shot_on_location | real_life_inspiration | set_here_filmed_elsewhere | unknown",\n' +
    '  "confidence": 0.0,\n' +
    '  "reasoning": "1-2 concise sentences citing which checks passed or conflicted",\n' +
    '  "suggested_fixes": {}\n' +
    '}\n' +
    'CRITICAL RULES:\n' +
    '1. If coordinates are Null Island (0,0), in the ocean, or reverse-geocode country conflicts with claimed realCountry, set status="flagged".\n' +
    '2. If same-title same-media duplicate exists within 25m, set status="needs_review".\n' +
    '3. Distinguish "real_life_inspiration" (games like GTA Vice City Colony Hotel / GTA 6 South Beach, anime like Your Name / Slam Dunk) from "shot_on_location" (live-action filming) and "set_here_filmed_elsewhere" (stand-in shoots where movieSetting != realCity).\n' +
    '4. Treat valid regional, Bollywood, non-English, or indie titles with valid coordinates and sparse English Wikipedia coverage as "unverifiable" (or "verified" if TMDB/Wikidata confirms the title and coordinates match)—NEVER mark regional/indie spots as "flagged" solely because Wikidata P915 is absent.';

  const evidencePayload = {
    pin: {
      id: pin.locationId,
      title: pin.title,
      releaseYear: pin.releaseYear,
      mediaType: pin.mediaType,
      realSpot: pin.realSpot,
      realCity: pin.realCity,
      realCountry: pin.realCountry,
      movieSetting: pin.movieSetting,
      shotDiffersFromSet: pin.shotDiffersFromSet,
      lat: pin.lat,
      lng: pin.lng,
    },
    coordinatesCheck: coordCheck,
    duplicateCheck: dupCheck,
    metadataCheck: {
      titleConfirmed: metaCheck.titleConfirmed,
      tmdbMatch: metaCheck.tmdbMatch,
      wikidataMatch: metaCheck.wikidataMatch,
      wikipediaMatch: metaCheck.wikipediaMatch
        ? {
            title: metaCheck.wikipediaMatch.title,
            mentionsSpotOrCity: metaCheck.wikipediaMatch.mentionsSpotOrCity,
            extract: metaCheck.wikipediaMatch.extract.slice(0, 260),
          }
        : null,
    },
  };

  try {
    let rawText = '';
    if (config.llmProvider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.groqApiKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.1,
          max_tokens: 280,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: JSON.stringify(evidencePayload) },
          ],
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (res.status === 429 || !res.ok) return deterministic;
      const data = await res.json();
      rawText = data?.choices?.[0]?.message?.content?.trim() ?? '';
    } else {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          config.geminiApiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: JSON.stringify(evidencePayload) }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 280,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(12_000),
        }
      );
      if (res.status === 429 || !res.ok) return deterministic;
      const gData = await res.json();
      rawText = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
    }

    if (!rawText) return deterministic;
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned);

    const status = VALID_STATUSES.has(String(parsed.status))
      ? String(parsed.status)
      : deterministic.status;
    const location_relation = VALID_RELATIONS.has(String(parsed.location_relation))
      ? String(parsed.location_relation)
      : deterministic.location_relation;
    const rawConf = Number(parsed.confidence);
    const confidence = Number.isFinite(rawConf)
      ? Math.max(0, Math.min(1, Number(rawConf.toFixed(3))))
      : deterministic.confidence;
    const reasoning =
      typeof parsed.reasoning === 'string' && parsed.reasoning.trim()
        ? parsed.reasoning.trim().slice(0, 360)
        : deterministic.reasoning;
    const suggested_fixes =
      parsed.suggested_fixes && typeof parsed.suggested_fixes === 'object' && !Array.isArray(parsed.suggested_fixes)
        ? parsed.suggested_fixes
        : {};

    if (deterministic.status === 'flagged' && status === 'verified') {
      return deterministic;
    }

    return {
      status,
      location_relation,
      confidence,
      reasoning,
      suggested_fixes,
      usedLlm: true,
    };
  } catch {
    return deterministic;
  }
}
