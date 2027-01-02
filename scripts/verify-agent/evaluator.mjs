import { getCityAliases, normalizeText } from './tools.mjs';

const VALID_STATUSES = new Set(['verified', 'needs_review', 'flagged', 'unverifiable']);
const VALID_RELATIONS = new Set([
  'shot_on_location',
  'real_life_inspiration',
  'set_here_filmed_elsewhere',
  'unknown',
]);

function hasInspirationEvidence(pin, metaCheck) {
  const combined = normalizeText(
    `${pin.sceneNote ?? ''} ${pin.movieSetting ?? ''} ${metaCheck.wikipediaMatch?.extract ?? ''} ${
      metaCheck.tmdbMatch?.overview ?? ''
    }`
  );
  return (
    pin.shotDiffersFromSet === true ||
    /\b(inspir|model|base|pilgrimage|seichi|homage|mirror|opening|credits|depict|landmark|tribute|replica|counterpart|stair|crossing|bathhouse)\b/.test(
      combined
    )
  );
}

function clampConfidenceForStatus(status, confidence) {
  const raw = Number(confidence);
  if (!Number.isFinite(raw)) return 0.55;
  const clamped = Math.max(0, Math.min(1, raw));

  if (status === 'verified') {
    return Number(Math.max(0.85, clamped).toFixed(3));
  }
  if (status === 'flagged') {
    // Low confidence = broken pin, so "Lowest Confidence" sort puts broken pins first
    const normalized = clamped > 0.5 ? Math.max(0.08, 1 - clamped) : clamped;
    return Number(Math.min(0.45, normalized).toFixed(3));
  }
  // needs_review or unverifiable: strictly 0.50 - 0.84
  return Number(Math.max(0.5, Math.min(0.84, clamped)).toFixed(3));
}

/**
 * Deterministic rule-based scorer fallback if LLM hits 429, errors, or is unconfigured.
 * Confidence consistently measures validity of the pin:
 *   verified >= 0.85 | needs_review / unverifiable 0.50 - 0.84 | flagged < 0.50
 */
export function evaluateDeterministically(pin, coordCheck, dupCheck, metaCheck) {
  if (coordCheck.isNullIsland || !coordCheck.validGeometry || coordCheck.isOceanOrUnresolved) {
    return {
      status: 'flagged',
      location_relation: 'unknown',
      confidence: 0.08,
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
      confidence: 0.18,
      reasoning:
        coordCheck.conflictReason ||
        `Reverse geocode country (${coordCheck.resolvedCountry ?? coordCheck.resolvedCountryCode}) conflicts with pin country (${pin.realCountry}).`,
      suggested_fixes: coordCheck.resolvedCountry
        ? {
            realCountry: coordCheck.resolvedCountry,
            ...(coordCheck.resolvedCity ? { realCity: coordCheck.resolvedCity } : {}),
          }
        : {},
      usedLlm: false,
    };
  }

  const cityAliases = getCityAliases(pin.realCity);
  const resolvedTokens = [
    ...cityAliases,
    normalizeText(coordCheck.resolvedCity),
    normalizeText(coordCheck.resolvedState),
    normalizeText(pin.realCountry),
  ].filter(Boolean);

  const p915List = metaCheck.wikidataMatch?.filmingLocationNames ?? [];
  const p840List = metaCheck.wikidataMatch?.narrativeLocationNames ?? [];

  const wikidataFilmingConfirmed = p915List.some((locName) => {
    const nLoc = normalizeText(locName);
    return nLoc && resolvedTokens.some((tok) => tok && (nLoc.includes(tok) || tok.includes(nLoc)));
  });

  const wikidataNarrativeOnlyMatches =
    p915List.length > 0 &&
    !wikidataFilmingConfirmed &&
    p840List.some((locName) => {
      const nLoc = normalizeText(locName);
      return nLoc && resolvedTokens.some((tok) => tok && (nLoc.includes(tok) || tok.includes(nLoc)));
    });

  let relation = 'shot_on_location';
  if (pin.mediaType === 'game' || pin.mediaType === 'anime') {
    relation = hasInspirationEvidence(pin, metaCheck)
      ? 'real_life_inspiration'
      : 'real_life_inspiration';
  } else if (wikidataFilmingConfirmed) {
    relation = 'shot_on_location';
  } else if (wikidataNarrativeOnlyMatches) {
    relation = 'set_here_filmed_elsewhere';
  } else {
    // By default in CinephileAtlas, realCity pins mark the real filming site even when shotDiffersFromSet=true
    relation = 'shot_on_location';
  }

  if (dupCheck.hasSameTitleDuplicate) {
    return {
      status: 'needs_review',
      location_relation: relation,
      confidence: 0.62,
      reasoning: dupCheck.note,
      suggested_fixes: { duplicate_of: dupCheck.duplicateIds[0] },
      usedLlm: false,
    };
  }

  const cityAndCountryOk =
    coordCheck.countryMatchesClaimed === true && coordCheck.cityMatchesClaimed === true;

  if (metaCheck.titleConfirmed && coordCheck.countryMatchesClaimed === true) {
    const conf = wikidataFilmingConfirmed && cityAndCountryOk
      ? 0.95
      : cityAndCountryOk
        ? 0.9
        : 0.86;
    const sources = metaCheck.sourcesChecked.join('/');
    const cityLabel =
      coordCheck.cityMatchType === 'metro' && coordCheck.resolvedCity
        ? `${pin.realCity} metro area (${coordCheck.resolvedCity})`
        : coordCheck.resolvedCity ?? coordCheck.resolvedCountry;
    return {
      status: 'verified',
      location_relation: relation,
      confidence: conf,
      reasoning: `Coordinates resolve to ${cityLabel}, matching claimed location; title verified via ${sources}${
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
      confidence: 0.58,
      reasoning: `Coordinates match ${coordCheck.resolvedCity ?? coordCheck.resolvedCountry}, but sparse English metadata was found for "${pin.title}" across TMDB/Wikidata/Wikipedia.`,
      suggested_fixes: {},
      usedLlm: false,
    };
  }

  return {
    status: 'needs_review',
    location_relation: 'unknown',
    confidence: 0.52,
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
    '1. confidence MUST measure validity of the pin (0.0 = completely invalid, 1.0 = completely valid): verified >= 0.85, needs_review or unverifiable = 0.50-0.84, flagged < 0.50.\n' +
    '2. If coordinates are Null Island (0,0), in the ocean, or reverse-geocode country conflicts with claimed realCountry, set status="flagged" with confidence < 0.50.\n' +
    '3. If same-title same-media duplicate exists within 25m, set status="needs_review" with confidence between 0.50 and 0.84.\n' +
    '4. Use "real_life_inspiration" for anime/games inspired by real places (e.g., Your Name, Slam Dunk, Spirited Away, GTA). Use "shot_on_location" when live-action filmed at that spot (even if shotDiffersFromSet is true for stand-in shoots like Stranger Things in Atlanta metro or Game of Thrones in Dubrovnik). Use "set_here_filmed_elsewhere" ONLY if coordinates point to the story city while Wikidata confirms filming happened elsewhere.\n' +
    '5. Treat valid regional, Bollywood, non-English, or indie titles with valid coordinates and sparse English Wikipedia coverage as "unverifiable" (or "verified" if TMDB/Wikidata confirms the title and coordinates match)—NEVER mark regional/indie spots as "flagged" solely because Wikidata P915 is absent.';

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
    let location_relation = VALID_RELATIONS.has(String(parsed.location_relation))
      ? String(parsed.location_relation)
      : deterministic.location_relation;

    // Never let stand-in live-action filming shoots confirmed by Wikidata P915 be mislabeled set_here_filmed_elsewhere
    if (
      deterministic.location_relation === 'shot_on_location' &&
      location_relation === 'set_here_filmed_elsewhere'
    ) {
      location_relation = 'shot_on_location';
    }

    const rawConf = Number(parsed.confidence);
    const confidence = clampConfidenceForStatus(
      status,
      Number.isFinite(rawConf) ? rawConf : deterministic.confidence
    );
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
