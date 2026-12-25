import assert from 'node:assert/strict';
import {
  computePrayerSchedule,
  DEFAULT_PRAYER_TIMEZONE,
  formatTime12h,
} from '../src/services/prayers.ts';
import {
  classifyLinkHeuristic,
  classifySharedVideo,
  sanitizeGeminiChatHistory,
} from '../src/services/gemini.ts';
import {
  extractFirstUrl,
  extractFirstUrlMatch,
  sanitizeHttpUrl,
} from '../src/utils/safety.ts';
import {
  computePhoenixMetrics,
  createInitialState,
  getTodayKey,
  parseAndMergeBackup,
} from '../src/store/initialState.ts';
import {
  applyHealthSyncPayload,
  buildGymMcpPayload,
  parseHealthSyncFromUrl,
} from '../src/services/healthSync.ts';
import {
  computeStrengthBalance,
  estimate1RM,
  inferMusclesForExercise,
} from '../src/data/muscleAnatomy.ts';
import {
  calculatePortionMacros,
  searchLocalWholeFoods,
  sumMealMacros,
} from '../src/services/foodLookup.ts';
import {
  ARABIC_TAFSIR_BOOKS,
  AZKAR_CATEGORIES,
  HADITH_COLLECTIONS,
  JUZ_LIST,
  LUHAIDAN_FEATURED_SURAHS,
  SURAH_LIST,
  computeQuranStreak,
  getAyahAudioUrl,
  getSurahAudioUrl,
  isChainOnlyCrossRefHadith,
  mapHadithGradeAr,
  matchSpokenWordsProgress,
  parseQuranComTajweedHtml,
  parseQuranReference,
  searchSurahs,
  splitHadithIsnadAndMatn,
} from '../src/services/masjidApi.ts';
import {
  AI_SECOPS_PORTFOLIO_PROJECTS,
  AI_SECOPS_ROADMAP,
  UKH_ACADEMIC_CALENDAR_2026_2027,
  UKH_CS_AI_CURRICULUM,
  UKH_UG1_G2_DEFAULT_TIMETABLE,
  UKH_YEAR_WEIGHTS,
  UNI_SUBJECT_BOOSTERS,
  getModulesForTerm,
  getUkhGradeBand,
} from '../src/data/universityData.ts';
import {
  applyIouPayment,
  computeVaultTotals,
  convertCurrency,
  formatMoney,
  getIouPaidAmount,
  getIouRemainingAmount,
  getSavingsProgress,
  toggleIouPaid,
} from '../src/utils/vaultHelpers.ts';

async function runChecks() {
  const TOTAL_GROUPS = 10;
  let passedGroups = 0;

  // 1. Erbil prayer schedule offsets + Qibla + Asia/Baghdad timezone formatting + all 4 solar phases
  {
    const baseSettings = createInitialState().prayerSettings;
    assert.equal(baseSettings.timeZone, DEFAULT_PRAYER_TIMEZONE, 'Default Erbil timezone must be Asia/Baghdad');

    const fixedDate = new Date('2026-11-28T10:00:00Z');
    const zeroSchedule = computePrayerSchedule(baseSettings, fixedDate);
    const offsetSchedule = computePrayerSchedule(
      {
        ...baseSettings,
        offsets: { ...baseSettings.offsets, fajr: 4, maghrib: -3, isha: 7 },
      },
      fixedDate
    );

    const zFajr = zeroSchedule.prayers.find((p) => p.key === 'fajr')!;
    const oFajr = offsetSchedule.prayers.find((p) => p.key === 'fajr')!;
    assert.equal(oFajr.adjustedTime.getTime() - zFajr.adjustedTime.getTime(), 4 * 60_000, 'Fajr +4m offset failed');

    const zMaghrib = zeroSchedule.prayers.find((p) => p.key === 'maghrib')!;
    const oMaghrib = offsetSchedule.prayers.find((p) => p.key === 'maghrib')!;
    assert.equal(
      oMaghrib.adjustedTime.getTime() - zMaghrib.adjustedTime.getTime(),
      -3 * 60_000,
      'Maghrib -3m offset failed'
    );
    assert.ok(
      zeroSchedule.qiblaDegrees > 185 && zeroSchedule.qiblaDegrees < 205,
      `Expected Erbil Qibla ~194 deg SSW, got ${zeroSchedule.qiblaDegrees}`
    );

    const zDhuhr = zeroSchedule.prayers.find((p) => p.key === 'dhuhr')!;
    const dhuhrDisplay = formatTime12h(zDhuhr.adjustedTime, baseSettings.timeZone);
    assert.equal(zDhuhr.adjustedTimeFormatted, dhuhrDisplay, 'Computed adjustedTimeFormatted mismatch');
    assert.match(
      dhuhrDisplay,
      /^(11:\d{2}\s?AM|12:\d{2}\s?PM|1:\d{2}\s?PM)$/i,
      `Expected Erbil Dhuhr in midday Asia/Baghdad time, got "${dhuhrDisplay}"`
    );

    const fallbackDisplay = formatTime12h(zDhuhr.adjustedTime, 'Invalid/Not_A_Zone');
    assert.equal(fallbackDisplay, dhuhrDisplay, 'Invalid timezone should safely fall back to Asia/Baghdad');

    const utcDisplay = formatTime12h(zDhuhr.adjustedTime, 'UTC');
    assert.notEqual(utcDisplay, dhuhrDisplay, 'Explicit UTC timezone should differ from Asia/Baghdad (+3)');

    const zSunrise = zeroSchedule.prayers.find((p) => p.key === 'sunrise')!;
    const zIsha = zeroSchedule.prayers.find((p) => p.key === 'isha')!;

    const dawnProbe = new Date(zFajr.adjustedTime.getTime() + 15 * 60_000);
    const lateDawnProbe = new Date(zSunrise.adjustedTime.getTime() + 15 * 60_000);
    const dayProbe = new Date(zSunrise.adjustedTime.getTime() + 50 * 60_000);
    const duskProbe = new Date(zMaghrib.adjustedTime.getTime() + 10 * 60_000);
    const nightProbe = new Date(zIsha.adjustedTime.getTime() + 30 * 60_000);

    assert.equal(computePrayerSchedule(baseSettings, dawnProbe).solarPhase, 'dawn', 'Dawn solar phase unreachable');
    assert.equal(
      computePrayerSchedule(baseSettings, lateDawnProbe).solarPhase,
      'dawn',
      'Post-sunrise (<+40m) should remain dawn'
    );
    assert.equal(computePrayerSchedule(baseSettings, dayProbe).solarPhase, 'day', 'Day solar phase unreachable');
    assert.equal(computePrayerSchedule(baseSettings, duskProbe).solarPhase, 'dusk', 'Dusk solar phase unreachable');
    assert.equal(computePrayerSchedule(baseSettings, nightProbe).solarPhase, 'night', 'Night solar phase unreachable');

    const afterIsha = computePrayerSchedule(baseSettings, nightProbe);
    assert.equal(afterIsha.nextPrayer?.label, 'Fajr (Tomorrow)', 'Post-Isha should roll over to tomorrow Fajr');
    assert.ok(afterIsha.minutesToNext > 0, 'Minutes to tomorrow Fajr should be positive');

    passedGroups += 1;
  }

  // 2. Word-boundary heuristic video classifier + Gemini history sanitization
  {
    const recipeRes = await classifySharedVideo(
      'https://www.instagram.com/reel/abc123/',
      'High protein smoked chicken pasta recipe marinade 55g protein',
      '',
      'gemini-3.5-flash-lite'
    );
    assert.equal(recipeRes.destination, 'gym', 'Recipe Reel should route to Gym Nutrition');

    const aiRes = classifyLinkHeuristic(
      'https://www.instagram.com/reel/xyz999/',
      'Insane Claude and Gemini MCP connector skill prompt for AI Studio workflow'
    );
    assert.equal(aiRes.destination, 'townhall', 'Skill/AI Reel should route to Town Hall');

    const esfRes = classifyLinkHeuristic(
      'https://www.instagram.com/reel/esf777/',
      'Erbil smokehouse marketing hook & catering sales outreach'
    );
    assert.equal(esfRes.destination, 'restaurant', 'Restaurant marketing/sales Reel should route to ESF BBQ');

    const falsePositiveFoodCases = [
      'Thai marinade',
      'Braised meat',
      'Apple oatmeal',
      'Tilapia tacos',
      'Dairy free meal',
    ];
    for (const caption of falsePositiveFoodCases) {
      const res = classifyLinkHeuristic('https://www.instagram.com/reel/foodtest/', caption);
      assert.equal(
        res.destination,
        'gym',
        `Food reel "${caption}" should route to gym, got ${res.destination}`
      );
    }

    const sanitized = sanitizeGeminiChatHistory(
      [
        { id: 'msg-welcome', role: 'assistant', content: 'Welcome back', timestamp: '2026-11-28T00:00:00Z' },
        { id: 'm0', role: 'assistant', content: 'Orphan model reply before user', timestamp: '2026-11-28T00:01:00Z' },
        { id: 'm1', role: 'user', content: 'First question', timestamp: '2026-11-28T00:02:00Z' },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Error talking to Gemini: 401 Unauthorized. Check your API key in Settings.',
          timestamp: '2026-11-28T00:03:00Z',
        },
        { id: 'm3', role: 'user', content: 'Second question', timestamp: '2026-11-28T00:04:00Z' },
        { id: 'm4', role: 'assistant', content: 'Grounded coaching reply', timestamp: '2026-11-28T00:05:00Z' },
      ],
      'Third prompt'
    );
    assert.ok(sanitized.length >= 3, 'Expected sanitized turns');
    assert.equal(sanitized[0].role, 'user', 'Gemini contents must start with user role');
    assert.equal(sanitized[sanitized.length - 1].role, 'user', 'Gemini contents must end with user role');
    for (let i = 1; i < sanitized.length; i += 1) {
      assert.notEqual(
        sanitized[i].role,
        sanitized[i - 1].role,
        `Gemini contents must strictly alternate roles (index ${i})`
      );
    }
    assert.ok(
      sanitized.every((t) => !t.parts[0].text.includes('Error talking to Gemini')),
      'Error bubbles must not be fed back to Gemini'
    );

    passedGroups += 1;
  }

  // 3. Trust-boundary URL sanitization + raw URL match extraction
  {
    const badUrls = [
      'javascript:alert(1)',
      'javascript:80/foo',
      'tel:12345',
      'mailto:test@example.com',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'hello',
      '//evil.example/path',
    ];
    for (const bad of badUrls) {
      assert.equal(sanitizeHttpUrl(bad), '', `Unsafe/invalid URL must be rejected: "${bad}"`);
    }

    assert.equal(
      sanitizeHttpUrl('https://instagram.com/reel/test123'),
      'https://instagram.com/reel/test123',
      'Valid https URL should pass'
    );
    assert.equal(
      sanitizeHttpUrl('instagram.com/reel/test456'),
      'https://instagram.com/reel/test456',
      'Domain without scheme should normalize to https'
    );
    assert.equal(
      sanitizeHttpUrl('http://localhost:5173/test'),
      'http://localhost:5173/test',
      'Localhost http URL should pass'
    );

    assert.equal(
      extractFirstUrl('Check this out https://youtube.com/shorts/abc123 crazy recipe'),
      'https://youtube.com/shorts/abc123',
      'extractFirstUrl should extract URL from share text'
    );

    const shareText = 'Check https://example.com cool';
    const match = extractFirstUrlMatch(shareText);
    assert.ok(match, 'extractFirstUrlMatch should match embedded URL');
    assert.equal(match.url, 'https://example.com/', 'Normalized URL should include trailing slash');
    assert.equal(match.raw, 'https://example.com', 'Raw URL should preserve exact original substring');
    assert.equal(
      shareText.replace(match.raw, '').replace(/\s+/g, ' ').trim(),
      'Check cool',
      'Replacing match.raw should cleanly strip the URL from share note'
    );

    passedGroups += 1;
  }

  // 4. Clean-Slate Initial State Integrity (ZERO dummy pre-filled records across all 8 buildings)
  {
    const today = getTodayKey();
    const init = createInitialState();
    const validBuildings = new Set(['townhall', 'masjid', 'gym', 'restaurant', 'dojo', 'university', 'cinema', 'vault']);
    assert.equal(init.promises.length, 0, 'Clean-slate state must have 0 dummy promises');
    assert.equal(init.habits.length, 0, 'Clean-slate state must have 0 dummy habits');
    // Skills are structural (the 10-skill curriculum), seeded with zero logged progress.
    assert.equal(init.skills.length, 10, 'Initial state must seed the 10-skill curriculum');
    assert.ok(init.skills.some((s) => s.id === 'sk-voice'), 'Seeded skills must include sk-voice (ESF voice log target)');
    assert.ok(init.skills.every((s) => validBuildings.has(s.building)), 'All seeded skills must map to one of the 8 active buildings');
    assert.ok(init.skills.every((s) => s.loggedMinutes === 0), 'Seeded skills must start with 0 logged minutes');
    assert.equal(init.workouts.length, 0, 'Clean-slate state must have 0 dummy workouts');
    assert.equal(init.gymPlans.length, 0, 'Clean-slate state must have 0 dummy gym plans');
    assert.equal(init.cardioEntries.length, 0, 'Clean-slate state must have 0 dummy cardio entries');
    assert.equal(init.measurements.length, 0, 'Clean-slate state must have 0 dummy body measurements');
    assert.equal(init.gymGoals.length, 0, 'Clean-slate state must have 0 dummy gym goals');
    assert.equal(init.foodEntries.length, 0, 'Clean-slate state must have 0 dummy food entries');
    assert.equal(init.customStaples.length, 0, 'Clean-slate state must have 0 dummy food staples');
    assert.equal(init.recipes.length, 0, 'Clean-slate state must have 0 dummy recipes');
    assert.equal(init.restaurantTasks.length, 0, 'Clean-slate state must have 0 dummy restaurant tasks');
    assert.equal(init.outreachContacts.length, 0, 'Clean-slate state must have 0 dummy outreach contacts');
    assert.equal(init.dojoSessions.length, 0, 'Clean-slate state must have 0 dummy dojo sessions');
    assert.ok(init.kickUpMilestones.length > 0 && init.kickUpMilestones.every((m) => !m.done), 'Kick-up milestones must be seeded as targets, none completed');
    assert.equal(init.dailySteps[today] ?? 0, 0, 'Clean-slate state must start with 0 steps');
    assert.equal(init.dailyWater[today] ?? 0, 0, 'Clean-slate state must start with 0L water');
    assert.equal(init.university.currentYear, 'UG-1', 'University must start at UG-1');
    assert.equal(init.university.currentSemester, 1, 'University must start at Semester 1');
    assert.equal(
      init.university.timetable.length,
      8,
      'Default university state must pre-load all 8 UKH UG-1 G2 timetable slots'
    );
    assert.equal(
      init.university.timetable.filter((s) => s.day === 'Sat').length,
      2,
      'UKH UG-1 G2 timetable must have 2 Saturday classes'
    );
    assert.equal(init.university.deadlines.length, 0, 'Clean-slate university deadlines must be empty');
    assert.equal(Object.keys(init.university.moduleRecords).length, 0, 'Clean-slate university moduleRecords must be empty');
    assert.equal(init.university.completedResourceIds.length, 0, 'Clean-slate university completedResourceIds must be empty');
    assert.equal(Object.keys(init.university.projectStatuses).length, 0, 'Clean-slate university projectStatuses must be empty');
    assert.equal(init.vault.transactions.length, 0, 'Clean-slate vault transactions must be empty');
    assert.equal(init.vault.savingsGoals.length, 0, 'Clean-slate vault savingsGoals must be empty');
    assert.equal(init.vault.ious.length, 0, 'Clean-slate vault IOUs must be empty');
    assert.equal(init.vault.usdToIqdRate, 1500, 'Default vault usdToIqdRate must be 1500');
    assert.equal(init.vault.defaultCurrency, 'IQD', 'Default vault currency must be IQD');

    passedGroups += 1;
  }

  // 5. Store backup merge safety (API key preservation + nutritionTargets merge) & vitality fairness
  {
    const today = getTodayKey();
    const base = createInitialState();

    const baseMetrics = computePhoenixMetrics(base, today);
    assert.equal(baseMetrics.phoenixScore, 0, 'Fresh clean-slate phoenixScore should start at 0');

    const exportedJson = JSON.stringify({
      skills: [],
      salesRepsLogged: 3,
      nutritionTargets: { protein: 190 },
      settings: { ...base.settings, geminiApiKey: '' },
      workouts: 'corrupted-not-an-array',
    });
    const mergedRes = parseAndMergeBackup(exportedJson, 'live-secret-api-key');
    assert.equal(mergedRes.ok, true, 'Valid backup JSON should import cleanly');
    if (mergedRes.ok) {
      assert.equal(
        mergedRes.state.settings.geminiApiKey,
        'live-secret-api-key',
        'Live geminiApiKey must be preserved when backup has empty key'
      );
      assert.equal(mergedRes.state.nutritionTargets.protein, 190, 'Imported protein target should apply');
      assert.equal(
        mergedRes.state.nutritionTargets.calories,
        base.nutritionTargets.calories,
        'Missing nutritionTargets fields must safely fall back to defaults'
      );
      assert.ok(Array.isArray(mergedRes.state.workouts), 'Non-array corrupted field must fall back to valid array');
      assert.equal(
        mergedRes.state.settings.geminiModel,
        'gemini-3.5-flash-lite',
        'Deprecated gemini-2.5-flash saved in backup must auto-migrate to gemini-3.5-flash-lite'
      );
      assert.equal(mergedRes.state.university.currentYear, 'UG-1', 'Backup without university must safely hydrate defaults');
      assert.equal(mergedRes.state.university.timetable.length, 8, 'Backup without timetable at UG-1 S1 must hydrate 8 G2 slots');
      assert.equal(mergedRes.state.vault.transactions.length, 0, 'Backup without vault must hydrate empty transactions');
      assert.equal(mergedRes.state.vault.usdToIqdRate, 1500, 'Backup without vault must hydrate default usdToIqdRate');
      assert.equal(mergedRes.state.vault.defaultCurrency, 'IQD', 'Backup without vault must hydrate default IQD currency');
    }

    const legacyVaultBackup = parseAndMergeBackup(
      JSON.stringify({
        workouts: [],
        neural: { currentStepIndex: 4, epochsTrained: 200 },
        promises: [{ id: 'p-leg', date: today, text: 'Legacy task', status: 'pending', category: 'neural' }],
        vault: {
          usdToIqdRate: 999_999,
          defaultCurrency: 'USD',
          unexpectedField: 'should-be-stripped',
        },
        unexpectedTopLevel: true,
      })
    );
    assert.equal(legacyVaultBackup.ok, true, 'Backup with legacy fields must merge cleanly');
    if (legacyVaultBackup.ok) {
      assert.equal('neural' in legacyVaultBackup.state, false, 'Legacy neural slice must be silently ignored');
      assert.equal(
        legacyVaultBackup.state.promises[0]?.category,
        'townhall',
        'Legacy neural building ID must normalize to townhall'
      );
      assert.equal(legacyVaultBackup.state.vault.usdToIqdRate, 100_000, 'High usdToIqdRate must be clamped to 100000');
      assert.equal(legacyVaultBackup.state.vault.defaultCurrency, 'USD', 'Valid USD defaultCurrency must persist');
      assert.equal('unexpectedField' in legacyVaultBackup.state.vault, false, 'Unexpected vault fields must be stripped');
      assert.equal('unexpectedTopLevel' in legacyVaultBackup.state, false, 'Unexpected top-level fields must be stripped');
    }

    const lowRateBackup = parseAndMergeBackup(JSON.stringify({ workouts: [], vault: { usdToIqdRate: 5 } }));
    assert.equal(lowRateBackup.ok, true);
    if (lowRateBackup.ok) {
      assert.equal(lowRateBackup.state.vault.usdToIqdRate, 100, 'Low usdToIqdRate must be clamped to 100');
    }

    const emptyUg1S1Backup = parseAndMergeBackup(
      JSON.stringify({
        workouts: [],
        university: { currentYear: 'UG-1', currentSemester: 1, timetable: [] },
      })
    );
    assert.equal(emptyUg1S1Backup.ok, true);
    if (emptyUg1S1Backup.ok) {
      assert.equal(emptyUg1S1Backup.state.university.timetable.length, 8, 'Empty UG-1 S1 timetable must auto-hydrate 8 G2 slots');
    }

    const emptyUg2Backup = parseAndMergeBackup(
      JSON.stringify({
        workouts: [],
        university: { currentYear: 'UG-2', currentSemester: 1, timetable: [] },
      })
    );
    assert.equal(emptyUg2Backup.ok, true);
    if (emptyUg2Backup.ok) {
      assert.equal(emptyUg2Backup.state.university.timetable.length, 0, 'Empty non-UG-1-S1 timetable must stay empty');
    }

    assert.deepEqual(
      Object.keys(baseMetrics.buildingVitality).sort(),
      ['cinema', 'dojo', 'gym', 'masjid', 'restaurant', 'townhall', 'university', 'vault'],
      'buildingVitality must contain exactly the 8 active buildings'
    );

    const thActiveState = {
      ...base,
      promises: [
        {
          id: 'prm-1',
          date: today,
          text: 'Ship daily focus block',
          status: 'kept' as const,
          category: 'townhall' as const,
        },
      ],
    };
    const thMetrics = computePhoenixMetrics(thActiveState, today);
    assert.ok(thMetrics.buildingVitality.townhall > 0.5, 'Kept Town Hall promise should raise townhall vitality');
    assert.ok(thMetrics.phoenixScore > baseMetrics.phoenixScore, 'Town Hall activity should raise phoenixScore');

    const legacyBackup = parseAndMergeBackup(
      JSON.stringify({
        skills: [{ id: 'sk-git', name: 'Git', track: 'personal', building: 'datacenter', summary: '', dailyCapMinutes: 60, targetHours: 10, loggedMinutes: 30, subtopics: [] }],
        workouts: [],
        dataCenterItems: [{ id: 'dc-1', title: 'Legacy item' }],
        settings: { geminiModel: 'gemini-2.5-flash' },
      })
    );
    assert.equal(legacyBackup.ok, true, 'Legacy backup with datacenter data must still merge cleanly');
    if (legacyBackup.ok) {
      assert.equal(legacyBackup.state.skills[0]?.building, 'townhall', 'Legacy datacenter skill building must migrate to townhall');
      assert.equal(legacyBackup.state.dataCenterItems?.length, 1, 'Legacy dataCenterItems should be safely preserved if present');
      assert.equal(
        legacyBackup.state.settings.geminiModel,
        'gemini-3.5-flash-lite',
        'Legacy gemini-2.5-flash must auto-migrate to gemini-3.5-flash-lite'
      );
    }

    const restActiveState = {
      ...base,
      salesRepsLogged: 5,
      outreachContacts: [
        {
          id: 'oc-1',
          name: 'Local Reviewer',
          handle: '@erbilfood',
          role: 'reviewer' as const,
          status: 'pitched' as const,
          notes: '',
        },
      ],
    };
    const restMetrics = computePhoenixMetrics(restActiveState, today);
    assert.ok(
      restMetrics.buildingVitality.restaurant > 0.35,
      'Sales reps & outreach should raise restaurant vitality'
    );
    assert.ok(restMetrics.phoenixScore > baseMetrics.phoenixScore, 'Restaurant activity should raise phoenixScore');

    passedGroups += 1;
  }

  // 6. Apple Health (Eufy + Casio GBD-H2000) Auto-Sync + Metric 1RM & Anatomical Muscle Inference
  {
    const base = createInitialState();
    const parsed = parseHealthSyncFromUrl(
      '?health_sync=1&weight=76.2&bf=24.5&steps=8420&walk_min=32&walk_km=2.5&date=2026-11-29'
    );
    assert.ok(parsed, 'Apple Health URL query params must parse cleanly');
    assert.equal(parsed.weightKg, 76.2);
    assert.equal(parsed.bodyFatPct, 24.5);
    assert.equal(parsed.steps, 8420);
    assert.equal(parsed.cardioMinutes, 32);
    assert.equal(parsed.cardioDistanceKm, 2.5);

    const { next, summary } = applyHealthSyncPayload(base, parsed);
    assert.equal(next.measurements.length, 1, 'Synced Eufy body stats should add 1 measurement');
    assert.equal(next.measurements[0].weightKg, 76.2);
    assert.equal(next.measurements[0].bodyFatPct, 24.5);
    assert.equal(next.measurements[0].source, 'eufy-apple-health');
    assert.equal(next.dailySteps['2026-11-29'], 8420);
    assert.equal(next.cardioEntries.length, 1);
    assert.equal(next.cardioEntries[0].durationSeconds, 1920);
    assert.ok(summary.includes('76.2 kg') && summary.includes('8,420 steps'), `Unexpected sync summary: ${summary}`);

    // Re-syncing same day updates in place rather than duplicating rows
    const { next: resynced } = applyHealthSyncPayload(next, { ...parsed, weightKg: 75.9, steps: 9100 });
    assert.equal(resynced.measurements.length, 1, 'Re-syncing same day should update measurement in place');
    assert.equal(resynced.measurements[0].weightKg, 75.9);
    assert.equal(resynced.dailySteps['2026-11-29'], 9100);
    assert.equal(resynced.cardioEntries.length, 1, 'Re-syncing same day walking should deduplicate');

    // MCP JSON bridge includes strictly metric biometrics
    const mcpJson = JSON.parse(buildGymMcpPayload(resynced, '2026-11-29')) as {
      units: string;
      syncedBiometrics: { stepsToday: number; latestWeightKg: number };
    };
    assert.ok(mcpJson.units.includes('kg'), 'MCP export must declare metric kg units');
    assert.equal(mcpJson.syncedBiometrics.stepsToday, 9100);
    assert.equal(mcpJson.syncedBiometrics.latestWeightKg, 75.9);

    // Muscle inference, Epley 1RM, and Strength Balance
    const benchInf = inferMusclesForExercise('Incline Dumbbell Press');
    assert.ok(benchInf.primary.includes('upper-chest'), 'Incline Dumbbell Press should infer upper-chest');
    const rowInf = inferMusclesForExercise('Seated Cable Row');
    assert.ok(rowInf.primary.includes('lats'), 'Seated Cable Row should infer lats');
    assert.equal(estimate1RM(100, 1), 100);
    assert.equal(estimate1RM(100, 6), 120);

    const emptyBal = computeStrengthBalance([]);
    assert.equal(emptyBal.score, null, 'Empty workout history should have null strength balance score');

    const balancedWorkouts = [
      {
        id: 'w1',
        date: '2026-11-29',
        title: 'Full Body',
        source: 'manual' as const,
        durationMinutes: 50,
        notes: '',
        exercises: [
          { id: 'e1', name: 'Bench Press', primaryMuscles: ['mid-chest' as const], sets: [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 8 }, { weightKg: 80, reps: 8 }] },
          { id: 'e2', name: 'Seated Row', primaryMuscles: ['lats' as const], sets: [{ weightKg: 70, reps: 10 }, { weightKg: 70, reps: 10 }, { weightKg: 70, reps: 10 }] },
          { id: 'e3', name: 'Back Squat', primaryMuscles: ['quads' as const], sets: [{ weightKg: 100, reps: 6 }, { weightKg: 100, reps: 6 }, { weightKg: 100, reps: 6 }] },
        ],
      },
    ];
    const activeBal = computeStrengthBalance(balancedWorkouts);
    assert.ok(activeBal.score !== null && activeBal.score >= 85, `Balanced workout should score >=85, got ${activeBal.score}`);

    passedGroups += 1;
  }

  // 7. Zero-Manual-Math Nutrition: Whole-Food Search + Portion Calculator + Meal Builder (eggs + rice + oil)
  {
    const eggMatches = searchLocalWholeFoods('egg');
    assert.ok(eggMatches.length > 0, 'Searching "egg" should return Whole Egg');
    const wholeEgg = eggMatches.find((f) => f.name === 'Whole Egg')!;
    assert.ok(wholeEgg, 'Whole Egg must exist in local catalog');

    const riceMatches = searchLocalWholeFoods('white rice');
    const whiteRice = riceMatches.find((f) => f.name.includes('White Rice (Cooked)'))!;
    assert.ok(whiteRice, 'Cooked White Rice must exist in local catalog');

    const oilMatches = searchLocalWholeFoods('olive oil');
    const oliveOil = oilMatches.find((f) => f.name.includes('Olive Oil'))!;
    assert.ok(oliveOil, 'Extra Virgin Olive Oil must exist in local catalog');

    // 3 large eggs (150g) + 200g cooked white rice + 1 tbsp olive oil (13.5g)
    const eggUnit = wholeEgg.units.find((u) => u.label.includes('egg'))!;
    const riceUnit = whiteRice.units.find((u) => u.label === 'g')!;
    const oilUnit = oliveOil.units.find((u) => u.label === 'tbsp')!;

    const eggMacros = calculatePortionMacros(wholeEgg, 3, eggUnit);
    const riceMacros = calculatePortionMacros(whiteRice, 200, riceUnit);
    const oilMacros = calculatePortionMacros(oliveOil, 1, oilUnit);

    assert.equal(eggMacros.grams, 150, '3 large eggs should equal 150g');
    assert.ok(eggMacros.calories >= 225 && eggMacros.calories <= 240, `Expected ~233 kcal for 3 eggs, got ${eggMacros.calories}`);
    assert.ok(riceMacros.calories >= 255 && riceMacros.calories <= 265, `Expected ~260 kcal for 200g cooked white rice, got ${riceMacros.calories}`);
    assert.ok(oilMacros.calories >= 115 && oilMacros.calories <= 125, `Expected ~119 kcal for 1 tbsp olive oil, got ${oilMacros.calories}`);

    const total = sumMealMacros([
      { id: '1', item: wholeEgg, qty: 3, unit: eggUnit, macros: eggMacros },
      { id: '2', item: whiteRice, qty: 200, unit: riceUnit, macros: riceMacros },
      { id: '3', item: oliveOil, qty: 1, unit: oilUnit, macros: oilMacros },
    ]);
    assert.ok(total.calories >= 605 && total.calories <= 625, `Expected ~612 kcal for eggs+rice+oil meal, got ${total.calories}`);
    assert.ok(total.protein >= 23 && total.protein <= 26, `Expected ~24g protein, got ${total.protein}`);
    assert.ok(total.carbs >= 56 && total.carbs <= 60, `Expected ~58g carbs, got ${total.carbs}`);
    assert.ok(total.fat >= 28 && total.fat <= 31, `Expected ~30g fat, got ${total.fat}`);

    passedGroups += 1;
  }

  // 8. Masjid: 114-Surah / 30-Juz Catalog, Quran.com v4 Tajweed Parser, Word-by-Word Recitation Matcher, Streak & Arabic Hadith
  {
    assert.equal(SURAH_LIST.length, 114, 'Quran catalog must include all 114 Surahs');
    assert.equal(JUZ_LIST.length, 30, 'Quran catalog must include all 30 Juz');
    assert.equal(SURAH_LIST[0].startPage, 1, 'Al-Fatihah must start on page 1');
    assert.equal(SURAH_LIST[113].startPage, 604, 'An-Nas must end on page 604');
    assert.equal(HADITH_COLLECTIONS.length, 6, 'Kutub al-Sittah must include all 6 authentic Arabic collections');
    assert.ok(AZKAR_CATEGORIES.length >= 4, 'Azkar must include Morning, Evening, After-Prayer, and Sleep');
    assert.ok(ARABIC_TAFSIR_BOOKS.length >= 9, 'Arabic Tafsir library must include all 9 classical editions');
    assert.equal(
      getAyahAudioUrl(1, 1, 'Alafasy'),
      'https://verses.quran.foundation/Alafasy/mp3/001001.mp3',
      'Qari MP3 audio URL must point to official Quran Foundation CDN'
    );
    assert.equal(
      getSurahAudioUrl(76, 'AlLuhaidan'),
      'https://cdn.mp3quran.net/audio/muhammad-luhaidan/r1/076.mp3',
      'Sheikh Muhammad Al-Luhaidan Surah Al-Insan must point to MP3Quran CDN 076.mp3'
    );
    assert.equal(
      getAyahAudioUrl(76, 1, 'AlLuhaidan'),
      'https://cdn.mp3quran.net/audio/muhammad-luhaidan/r1/076.mp3',
      'Surah-mode reciter ayah audio helper must resolve to full Surah MP3'
    );
    assert.equal(
      getSurahAudioUrl(76, 'Dibirov'),
      'https://cdn.mp3quran.net/audio/muhammad-dibirov/r1/076.mp3',
      'Sheikh Muhammad Dibirov Surah Al-Insan must point to MP3Quran CDN 076.mp3'
    );
    assert.equal(
      getSurahAudioUrl(50, 'Dibirov'),
      'https://media.way2quran.com/muhammad-dybyrwf/hafs-an-asim/050.mp3',
      'Sheikh Muhammad Dibirov Surah Qaf must resolve via Way2Quran CDN'
    );
    assert.equal(
      getSurahAudioUrl(1, 'Dibirov'),
      'https://archive.org/download/01.-suratul-fatiha/01.%20Suratul%20Fatiha.mp3',
      'Sheikh Muhammad Dibirov Surah Al-Fatihah must resolve via Archive.org'
    );
    assert.equal(
      LUHAIDAN_FEATURED_SURAHS[0],
      76,
      'Surah Al-Insan (76) must lead Al-Luhaidan featured recitations'
    );

    // Smart Quran search: verse numbers ("67:18", "45 12", Arabic digits), Surah names (EN/AR), and pages
    const refColon = parseQuranReference('67:18');
    assert.equal(refColon?.kind, 'verse', '67:18 must parse as verse reference');
    assert.equal(refColon?.verseKey, '67:18', '67:18 verseKey mismatch');
    assert.equal(refColon?.surah?.nameEn, 'Al-Mulk', 'Surah 67 must resolve to Al-Mulk');

    const refSpace = parseQuranReference('45 12');
    assert.equal(refSpace?.kind, 'verse', '45 12 must parse as verse reference');
    assert.equal(refSpace?.verseKey, '45:12', '45 12 verseKey mismatch');
    assert.equal(refSpace?.surah?.nameEn, 'Al-Jathiyah', 'Surah 45 must resolve to Al-Jathiyah');

    const refArDigits = parseQuranReference('٦٧:١٨');
    assert.equal(refArDigits?.verseKey, '67:18', 'Arabic-Indic ٦٧:١٨ must normalize to 67:18');

    const refNameNum = parseQuranReference('Mulk 18');
    assert.equal(refNameNum?.verseKey, '67:18', 'Mulk 18 must resolve to 67:18');

    const refArNameNum = parseQuranReference('سورة الملك ١٨');
    assert.equal(refArNameNum?.verseKey, '67:18', 'Arabic surah name + ayah must resolve to 67:18');

    const refInvalidAyah = parseQuranReference('67:99');
    assert.equal(refInvalidAyah?.kind, 'surah', 'Out-of-range ayah should fall back to surah with hint');
    assert.ok(refInvalidAyah?.invalidAyahHint?.includes('30'), 'Hint must mention Al-Mulk has 30 verses');

    const refPage = parseQuranReference('p 562');
    assert.equal(refPage?.kind, 'page', 'p 562 must parse as page reference');
    assert.equal(refPage?.page, 562, 'Page number must be 562');

    assert.equal(searchSurahs('mulk')[0]?.number, 67, 'English surah search "mulk" must find Al-Mulk');
    assert.equal(searchSurahs('baqara')[0]?.number, 2, 'Spelling-tolerant "baqara" must find Al-Baqarah');
    assert.equal(searchSurahs('yaseen')[0]?.number, 36, 'Spelling-tolerant "yaseen" must find Ya-Sin');
    assert.equal(searchSurahs('الانعام')[0]?.number, 6, 'Hamza-insensitive Arabic "الانعام" must find الأنعام');
    assert.equal(searchSurahs('ق')[0]?.number, 50, 'Single-letter Arabic surah "ق" must find Qaf');

    const officialTajweedHtml =
      'بِسْمِ <tajweed class=ham_wasl>ٱ</tajweed>للَّهِ <tajweed class=ham_wasl>ٱ</tajweed><tajweed class=laam_shamsiyah>ل</tajweed>رَّحْمَ<tajweed class=madda_normal>ـٰ</tajweed>نِ <tajweed class=ham_wasl>ٱ</tajweed><tajweed class=laam_shamsiyah>ل</tajweed>رَّح<tajweed class=madda_permissible>ِي</tajweed>مِ <span class=end>١</span>';
    const segs = parseQuranComTajweedHtml(officialTajweedHtml);
    assert.ok(segs.some((s) => s.rule === 'madd-normal'), 'Official Tajweed parser must detect madda_normal');
    assert.ok(segs.some((s) => s.rule === 'madd-permissible'), 'Official Tajweed parser must detect madda_permissible');
    assert.ok(segs.some((s) => s.rule === 'silent'), 'Official Tajweed parser must detect ham_wasl / laam_shamsiyah');
    const reconstructed = segs.map((s) => s.text).join('');
    assert.ok(!reconstructed.includes('<') && reconstructed.includes('بِسْمِ'), 'Parsed Tajweed must strip HTML tags cleanly while preserving every letter');

    const sampleAyah = {
      number: 1,
      verseKey: '1:1',
      numberInSurah: 1,
      surahNumber: 1,
      surahNameAr: 'الفاتحة',
      surahNameEn: 'Al-Fatihah',
      juz: 1,
      hizb: 1,
      page: 1,
      plainArabic: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
      segments: segs,
      words: [
        { position: 1, textUthmani: 'بِسْمِ', codeV2: 'ﱁ', lineNumber: 2, isEnd: false },
        { position: 2, textUthmani: 'ٱللَّهِ', codeV2: 'ﱂ', lineNumber: 2, isEnd: false },
        { position: 3, textUthmani: 'ٱلرَّحْمَـٰنِ', codeV2: 'ﱃ', lineNumber: 2, isEnd: false },
        { position: 4, textUthmani: 'ٱلرَّحِيمِ', codeV2: 'ﱄ', lineNumber: 2, isEnd: false },
      ],
    };

    const partial = matchSpokenWordsProgress('بسم الله', [sampleAyah], 0, 0);
    assert.equal(partial.ayahIdx, 0, 'Partial ayah should stay on ayah 0');
    assert.equal(partial.wordIdx, 2, 'Partial ayah should advance 2 words');

    const complete = matchSpokenWordsProgress('الرحمن الرحيم', [sampleAyah], partial.ayahIdx, partial.wordIdx);
    assert.equal(complete.ayahIdx, 1, 'Completing verse words should advance cursor to next ayah');
    assert.equal(complete.completedAyahs.length, 1, 'Completed ayah must be recorded');

    const streak = computeQuranStreak(['2026-11-27', '2026-11-28', '2026-11-30'], '2026-11-30');
    assert.equal(streak.current, 1, 'Current streak should be 1 day after 1-day gap');
    assert.equal(streak.longest, 2, 'Longest streak should track 2 consecutive days');

    const bukhari1 =
      'حَدَّثَنَا الْحُمَيْدِيُّ عَبْدُ اللَّهِ بْنُ الزُّبَيْرِ، قَالَ حَدَّثَنَا سُفْيَانُ، قَالَ حَدَّثَنَا يَحْيَى بْنُ سَعِيدٍ الأَنْصَارِيُّ، قَالَ سَمِعْتُ عُمَرَ بْنَ الْخَطَّابِ قَالَ سَمِعْتُ رَسُولَ اللَّهِ صلى الله عليه وسلم يَقُولُ " إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ "';
    const split1 = splitHadithIsnadAndMatn(bukhari1);
    assert.ok(split1.isnad && split1.isnad.includes('الْحُمَيْدِيُّ'), 'Bukhari #1 Isnad must be separated cleanly');
    assert.ok(
      split1.matn.startsWith('سَمِعْتُ رَسُولَ اللَّهِ') && split1.matn.includes('بِالنِّيَّاتِ'),
      'Bukhari #1 Matn must start directly at the Prophetic narration with zero narrator fluff'
    );
    assert.equal(
      `${split1.isnad} ${split1.matn}`.replace(/\s+/g, ' '),
      bukhari1.replace(/\s+/g, ' '),
      'Isnad/Matn split must be 100% verbatim lossless'
    );

    // Multi-shaykh (>95 char gap) + directional mark ‏"‏ lossless split
    const abudawud827 =
      'حَدَّثَنَا مُسَدَّدٌ، وَأَحْمَدُ بْنُ مُحَمَّدٍ الْمَرْوَزِيُّ، وَمُحَمَّدُ بْنُ أَحْمَدَ بْنِ أَبِي خَلَفٍ، وَعَبْدُ اللَّهِ بْنُ مُحَمَّدٍ الزُّهْرِيُّ، وَابْنُ السَّرْحِ، قَالُوا حَدَّثَنَا سُفْيَانُ، عَنِ الزُّهْرِيِّ، سَمِعْتُ ابْنَ أُكَيْمَةَ، يُحَدِّثُ سَعِيدَ بْنَ الْمُسَيَّبِ قَالَ سَمِعْتُ أَبَا هُرَيْرَةَ، يَقُولُ صَلَّى بِنَا رَسُولُ اللَّهِ صلى الله عليه وسلم صَلاَةً نَظُنُّ أَنَّهَا الْعَصْرُ ‏"‏ إِنْ كُنْتُمْ صَلَّيْتُمْ ‏"‏ ‏.‏';
    const split827 = splitHadithIsnadAndMatn(abudawud827);
    assert.ok(split827.isnad && split827.isnad.includes('أَبَا هُرَيْرَةَ'), 'Multi-shaykh Isnad must include the full chain up to Abu Hurayrah');
    assert.ok(split827.matn.startsWith('صَلَّى بِنَا رَسُولُ اللَّهِ'), 'Matn must start cleanly after the full chain of narrators');
    assert.equal(
      `${split827.isnad} ${split827.matn}`.replace(/\s+/g, ' ').trim(),
      abudawud827.replace(/\s+/g, ' ').trim(),
      'Multi-shaykh split must be 100% verbatim lossless'
    );

    const rtlQuoteHadith =
      'حَدَّثَنَا أَبُو بَكْرِ بْنُ أَبِي شَيْبَةَ، حَدَّثَنَا إِسْمَاعِيلُ ابْنُ عُلَيَّةَ، عَنْ حُمَيْدٍ، عَنْ بَكْرِ بْنِ عَبْدِ اللَّهِ، عَنْ أَبِي رَافِعٍ، عَنْ أَبِي هُرَيْرَةَ، أَنَّهُ لَقِيَهُ النَّبِيُّ ـ صلى الله عليه وسلم ـ فِي طَرِيقٍ مِنْ طُرُقِ الْمَدِينَةِ وَهُوَ جُنُبٌ فَانْسَلَّ فَفَقَدَهُ النَّبِيُّ ـ صلى الله عليه وسلم ـ فَلَمَّا جَاءَ قَالَ \u200F"\u200F أَيْنَ كُنْتَ يَا أَبَا هُرَيْرَةَ \u200F"\u200F ‏.‏';
    const splitRtl = splitHadithIsnadAndMatn(rtlQuoteHadith);
    assert.ok(splitRtl.isnad !== null, 'RTL-quote hadith must split cleanly');
    assert.equal(
      `${splitRtl.isnad} ${splitRtl.matn}`.replace(/\s+/g, ' ').trim(),
      rtlQuoteHadith.replace(/\s+/g, ' ').trim(),
      'RTL mark before quote must not break 100% lossless reconstruction'
    );

    // Chain-only cross-reference stub vs complete hadith with trailing mutaba'ah
    assert.equal(
      isChainOnlyCrossRefHadith(
        'وَحَدَّثَنِي مُحَمَّدُ بْنُ حَاتِمٍ، حَدَّثَنَا بَهْزٌ، عَنْ أَبِي أَيُّوبَ، عَنِ النَّبِيِّ صلى الله عليه وسلم بِمِثْلِ هَذَا الْحَدِيثِ ‏.‏'
      ),
      true,
      'Chain-only cross-reference stub must be detected'
    );
    assert.equal(
      isChainOnlyCrossRefHadith(
        'حَدَّثَنَا مُحَمَّدُ بْنُ بَشَّارٍ، حَدَّثَنَا مُحَمَّدُ بْنُ جَعْفَرٍ، حَدَّثَنَا شُعْبَةُ، بِهَذَا الإِسْنَادِ مِثْلَهُ ‏.‏'
      ),
      true,
      'Isnad-only بهذا الإسناد مثله stub must be detected'
    );
    assert.equal(
      isChainOnlyCrossRefHadith(
        'حَدَّثَنَا أَبُو الْوَلِيدِ، قَالَ حَدَّثَنَا شُعْبَةُ، عَنْ عُرْوَةَ، عَنْ عَائِشَةَ، قَالَتْ كُنْتُ أَغْتَسِلُ أَنَا وَالنَّبِيُّ، صلى الله عليه وسلم مِنْ إِنَاءٍ وَاحِدٍ مِنْ جَنَابَةٍ‏.‏ وَعَنْ عَبْدِ الرَّحْمَنِ بْنِ الْقَاسِمِ عَنْ أَبِيهِ عَنْ عَائِشَةَ مِثْلَهُ‏.‏'
      ),
      false,
      'Complete hadith with trailing mutabaah must NOT be filtered as a stub'
    );
    assert.equal(
      mapHadithGradeAr('ara-abudawud', [{ name: 'Al-Albani', grade: 'Daif' }]).gradeTone,
      'daif',
      'Daif Sunan narration must classify as daif'
    );
    assert.equal(
      mapHadithGradeAr('ara-tirmidhi', [{ name: 'Al-Albani', grade: 'Hasan Sahih' }]).gradeTone,
      'sahih',
      'Hasan Sahih must classify as sahih'
    );

    passedGroups += 1;
  }

  // 9. UKH University: BSc CS & AI Curriculum, 2026-2027 Calendar, Grade Bands, Boosters, AI SecOps Roadmap & Vitality
  {
    assert.equal(UKH_CS_AI_CURRICULUM.length, 33, 'Curriculum must contain all 33 official UKH CS & AI modules');
    assert.equal(getModulesForTerm('UG-1', 1).length, 4, 'UG-1 Sem 1 must have 4 modules');
    assert.deepEqual(
      getModulesForTerm('UG-1', 1).map((m) => m.title),
      [
        'CSE102 · Problem Solving Techniques',
        'CSE109 · Computer Fundamentals & Digital Logic',
        'MAT119 · Mathematics for AI',
        'ENG103 · Public Speaking',
      ],
      'UG-1 Sem 1 must have the exact 4 UKH CS-AI modules'
    );
    assert.equal(UKH_UG1_G2_DEFAULT_TIMETABLE.length, 8, 'UG-1 G2 default timetable must have 8 sessions');
    const ug1Titles = new Set(getModulesForTerm('UG-1', 1).map((m) => m.title));
    for (const expectedTitle of [
      'CSE109 · Computer Fundamentals & Digital Logic',
      'MAT119 · Mathematics for AI',
      'CSE102 · Problem Solving Techniques',
    ]) {
      assert.ok(
        UNI_SUBJECT_BOOSTERS.some((b) => b.matchedTopics.includes(expectedTitle) && ug1Titles.has(expectedTitle)),
        `Subject boosters must match ${expectedTitle}`
      );
    }
    assert.equal(getModulesForTerm('UG-3', 1).length, 5, 'UG-3 Sem 1 must have 5 modules');
    assert.equal(
      UKH_YEAR_WEIGHTS['UG-1'] + UKH_YEAR_WEIGHTS['UG-2'] + UKH_YEAR_WEIGHTS['UG-3'] + UKH_YEAR_WEIGHTS['UG-4'],
      1,
      'UKH year weights must sum to 1.0'
    );

    assert.equal(UKH_ACADEMIC_CALENDAR_2026_2027.length, 20, '2026-2027 calendar must include all 20 official entries');
    assert.equal(UKH_ACADEMIC_CALENDAR_2026_2027[0]?.date, '2026-09-27', 'Calendar must start with Sem 1 Begins');
    assert.equal(
      UKH_ACADEMIC_CALENDAR_2026_2027[UKH_ACADEMIC_CALENDAR_2026_2027.length - 1]?.date,
      '2027-07-07',
      'Calendar must end with Sem 2 Results Release'
    );

    assert.deepEqual(getUkhGradeBand(94), { label: 'Excellent', color: '#34d399', passing: true });
    assert.equal(getUkhGradeBand(85).label, 'Very Good');
    assert.equal(getUkhGradeBand(75).label, 'Good');
    assert.equal(getUkhGradeBand(60).label, 'Medium');
    assert.equal(getUkhGradeBand(60).passing, true);
    assert.equal(getUkhGradeBand(59).label, 'Fail');
    assert.equal(getUkhGradeBand(59).passing, false);

    assert.ok(UNI_SUBJECT_BOOSTERS.length >= 13, 'Subject boosters must include all 13 curated off-campus resources');
    assert.equal(AI_SECOPS_ROADMAP.length, 4, 'AI SecOps roadmap must contain all 4 stages');
    assert.equal(AI_SECOPS_PORTFOLIO_PROJECTS.length, 5, 'AI SecOps portfolio must contain all 5 progressive projects');

    const base = createInitialState();
    const today = getTodayKey();
    const uniActive = {
      ...base,
      university: {
        ...base.university,
        deadlines: [
          {
            id: 'dl-1',
            title: 'Discrete Math Sheet 1',
            date: today,
            kind: 'worksheet' as const,
            completed: true,
          },
        ],
        moduleRecords: {
          'CSE102 · Problem Solving Techniques': {
            items: [{ id: 'g-1', label: 'Midterm', weight: 30, score: 88 }],
            attended: 6,
            missed: 0,
          },
        },
        completedResourceIds: ['booster-cs50x', 'sec-otw-bandit'],
        projectStatuses: { 'proj-logsentinel-py': 'building' as const },
      },
    };
    const uniMetrics = computePhoenixMetrics(uniActive, today);
    assert.ok(uniMetrics.buildingVitality.university > 0.4, 'Active university progress must raise university vitality');
    assert.ok(uniMetrics.phoenixScore > 0, 'Active university progress must raise phoenixScore');

    passedGroups += 1;
  }

  // 10. The Vault & The Cinema Core: IQD/USD math, IOUs, savings progress, and vitality
  {
    assert.equal(formatMoney(150000, 'IQD'), '150,000 IQD', 'IQD formatting must omit decimals with commas');
    assert.equal(formatMoney(-2500.6, 'IQD'), '-2,501 IQD', 'Negative IQD must round to nearest integer');
    assert.equal(formatMoney(42.5, 'USD'), '$42.50', 'USD formatting must show 2 decimal places');
    assert.equal(formatMoney(-12.346, 'USD'), '-$12.35', 'Negative USD must round to 2 decimal places');

    assert.equal(convertCurrency(100, 'USD', 'IQD', 1500), 150000, 'USD -> IQD conversion at 1500');
    assert.equal(convertCurrency(150000, 'IQD', 'USD', 1500), 100, 'IQD -> USD conversion at 1500');
    assert.equal(convertCurrency(50, 'USD', 'USD', 1500), 50, 'Same-currency conversion should return rounded amount');

    const today = getTodayKey();
    const nowIso = '2026-12-17T08:00:00.000Z';
    const baseIou = {
      id: 'iou-1',
      direction: 'owed_to_me' as const,
      personName: 'Zaid',
      amount: 100,
      currency: 'USD' as const,
      date: today,
      note: 'Dinner split',
      payments: [],
      paid: false,
      createdAt: nowIso,
    };

    const afterPartial = applyIouPayment(baseIou, { id: 'pay-1', amount: 40, date: today, note: 'Cash' }, nowIso);
    assert.equal(afterPartial.paid, false, 'Partial payment must not mark IOU paid');
    assert.equal(getIouPaidAmount(afterPartial), 40, 'Paid amount should be 40');
    assert.equal(getIouRemainingAmount(afterPartial), 60, 'Remaining amount should be 60');

    const afterFull = applyIouPayment(afterPartial, { id: 'pay-2', amount: 60, date: today }, nowIso);
    assert.equal(afterFull.paid, true, 'Full payment must auto-mark IOU paid');
    assert.equal(afterFull.paidAt, nowIso, 'Auto-paid IOU must set paidAt');
    assert.equal(getIouRemainingAmount(afterFull), 0, 'Paid IOU remaining amount must be 0');

    const reopened = toggleIouPaid(afterFull, nowIso);
    assert.equal(reopened.paid, false, 'toggleIouPaid must unmark a paid IOU');
    assert.equal('paidAt' in reopened, false, 'Reopened IOU must clear paidAt');
    const markedPaid = toggleIouPaid(baseIou, nowIso);
    assert.equal(markedPaid.paid, true, 'toggleIouPaid must mark an open IOU paid');
    assert.equal(markedPaid.paidAt, nowIso, 'Marked-paid IOU must store paidAt');

    const goal = {
      id: 'g-1',
      title: 'Emergency Fund',
      targetAmount: 1000,
      currentAmount: 250,
      currency: 'USD' as const,
      createdAt: nowIso,
    };
    const progress = getSavingsProgress(goal);
    assert.equal(progress.pct, 25, 'Savings progress percentage should be 25');
    assert.equal(progress.remaining, 750, 'Savings remaining should be 750');

    const cappedProgress = getSavingsProgress({ ...goal, currentAmount: 1500 });
    assert.equal(cappedProgress.pct, 100, 'Savings progress percentage must cap at 100');
    assert.equal(cappedProgress.remaining, 0, 'Overfunded savings goal remaining must be 0');

    const base = createInitialState();
    const activeVault = {
      ...base.vault,
      usdToIqdRate: 1500,
      transactions: [
        { id: 't-1', type: 'income' as const, amount: 300000, currency: 'IQD' as const, category: 'Salary', note: '', date: today, createdAt: nowIso },
        { id: 't-2', type: 'expense' as const, amount: 100000, currency: 'IQD' as const, category: 'Food & Dining', note: '', date: today, createdAt: nowIso },
        { id: 't-3', type: 'income' as const, amount: 200, currency: 'USD' as const, category: 'Freelance', note: '', date: today, createdAt: nowIso },
        { id: 't-4', type: 'expense' as const, amount: 50, currency: 'USD' as const, category: 'Shopping', note: '', date: today, createdAt: nowIso },
      ],
      savingsGoals: [goal],
      ious: [
        afterPartial,
        { ...baseIou, id: 'iou-2', direction: 'i_owe' as const, personName: 'Omar', amount: 50000, currency: 'IQD' as const },
        afterFull,
      ],
    };

    const totals = computeVaultTotals(activeVault);
    assert.equal(totals.iqd.net, 200000, 'IQD net should be 200000');
    assert.equal(totals.usd.net, 150, 'USD net should be 150');
    assert.equal(totals.combinedIqdNet, 425000, 'Combined IQD net should be 200000 + 150*1500');
    assert.equal(totals.owedToMe.count, 1, 'One open owed_to_me IOU');
    assert.equal(totals.owedToMe.usd, 60, 'Remaining owed_to_me USD should be 60');
    assert.equal(totals.iOwe.count, 1, 'One open i_owe IOU');
    assert.equal(totals.iOwe.iqd, 50000, 'Remaining i_owe IQD should be 50000');

    const metricsWithVaultAndCinema = computePhoenixMetrics(
      {
        ...base,
        vault: activeVault,
        promises: [
          {
            id: 'prm-cin',
            date: today,
            text: 'Review saved AI reels',
            status: 'kept' as const,
            category: 'cinema' as const,
          },
        ],
      },
      today
    );
    assert.ok(metricsWithVaultAndCinema.buildingVitality.vault > 0, 'Active vault data must raise vault vitality');
    assert.ok(metricsWithVaultAndCinema.buildingVitality.cinema > 0, 'Kept cinema promise must raise cinema vitality');
    assert.ok(metricsWithVaultAndCinema.phoenixScore > 0, 'Active vault & cinema progress must raise phoenixScore');

    passedGroups += 1;
  }

  assert.equal(passedGroups, TOTAL_GROUPS, 'Passed group count mismatch');
  console.log(`All Project Phoenix core verification checks passed (${passedGroups}/${TOTAL_GROUPS}).`);
}

runChecks().catch((err) => {
  console.error(err);
  process.exit(1);
});
