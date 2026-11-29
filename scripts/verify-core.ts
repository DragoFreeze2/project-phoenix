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
import { FOOD_LIBRARY } from '../src/data/foodLibrary.ts';

async function runChecks() {
  const TOTAL_GROUPS = 5;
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

    // Verify Erbil Dhuhr formats in midday Iraq time (11:xx AM – 1:xx PM), NEVER browser/UTC 8:xx AM
    const zDhuhr = zeroSchedule.prayers.find((p) => p.key === 'dhuhr')!;
    const dhuhrDisplay = formatTime12h(zDhuhr.adjustedTime, baseSettings.timeZone);
    assert.equal(zDhuhr.adjustedTimeFormatted, dhuhrDisplay, 'Computed adjustedTimeFormatted mismatch');
    assert.match(
      dhuhrDisplay,
      /^(11:\d{2}\s?AM|12:\d{2}\s?PM|1:\d{2}\s?PM)$/i,
      `Expected Erbil Dhuhr in midday Asia/Baghdad time, got "${dhuhrDisplay}"`
    );

    // Invalid IANA timezone string must fall back safely without throwing
    const fallbackDisplay = formatTime12h(zDhuhr.adjustedTime, 'Invalid/Not_A_Zone');
    assert.equal(fallbackDisplay, dhuhrDisplay, 'Invalid timezone should safely fall back to Asia/Baghdad');

    // Explicit valid non-Erbil timezone formatting should be respected
    const utcDisplay = formatTime12h(zDhuhr.adjustedTime, 'UTC');
    assert.notEqual(utcDisplay, dhuhrDisplay, 'Explicit UTC timezone should differ from Asia/Baghdad (+3)');

    // Verify all 4 solar phases (dawn, day, dusk, night) are mathematically reachable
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

    // Tomorrow Fajr rollover after Isha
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
      'gemini-2.5-flash'
    );
    assert.equal(recipeRes.destination, 'kitchen', 'Recipe Reel should route to Kitchen');

    const aiRes = classifyLinkHeuristic(
      'https://www.instagram.com/reel/xyz999/',
      'Insane Claude and Gemini MCP connector skill prompt for AI Studio workflow'
    );
    assert.equal(aiRes.destination, 'datacenter', 'AI Skill Reel should route to Data Center');

    // Verify all 5 former substring false-positive food reels route cleanly to Kitchen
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
        'kitchen',
        `Food reel "${caption}" should route to kitchen, got ${res.destination}`
      );
    }

    // Verify Gemini chat history sanitization: strips welcome & errors, starts with 'user', strictly alternates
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

    // Raw match allows stripping exact original substring even after trailing-slash normalization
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

  // 4. Initial state integrity (10 skills, clean Day-1 progress, curated food library)
  {
    const today = getTodayKey();
    const init = createInitialState();
    assert.equal(init.skills.length, 10, 'Expected 10 selected skills');
    assert.equal(init.skills.filter((s) => s.track === 'restaurant').length, 2, 'Expected 2 restaurant skills');
    assert.equal(init.skills.filter((s) => s.track === 'personal').length, 8, 'Expected 8 personal skills');
    assert.equal(init.workouts.length, 0, 'Day-1 state should not inject a fake completed workout');
    assert.equal(init.dailySteps[today] ?? 0, 0, 'Day-1 state should start with 0 steps');
    assert.equal(init.dailyWater[today] ?? 0, 0, 'Day-1 state should start with 0L water');
    assert.equal(init.customStaples.length, 5, 'Expected 5 starter food staples');
    assert.equal(init.habits.length, 5, 'Expected 5 starter habits');
    assert.equal(init.promises.length, 4, 'Expected 4 starter promises');
    assert.equal(init.kickUpMilestones.length, 5, 'Expected 5 kick-up milestones');

    assert.ok(FOOD_LIBRARY.length >= 25, 'Expected curated food library');
    for (const f of FOOD_LIBRARY) {
      assert.ok(f.calories > 0 && f.protein >= 0 && f.carbs >= 0 && f.fat >= 0, `Invalid food macro: ${f.name}`);
    }

    passedGroups += 1;
  }

  // 5. Store backup merge safety (API key preservation + nutritionTargets merge) & vitality fairness
  {
    const today = getTodayKey();
    const base = createInitialState();

    // Clean Day-1 metrics should start authentically at 0
    const baseMetrics = computePhoenixMetrics(base, today);
    assert.equal(baseMetrics.phoenixScore, 0, 'Fresh Day-1 phoenixScore should start cleanly at 0');

    // Backup import with empty geminiApiKey + missing nutritionTargets must preserve live key & defaults
    const exportedJson = JSON.stringify({
      skills: base.skills,
      salesRepsLogged: 3,
      nutritionTargets: { protein: 190 }, // partial targets (missing calories/carbs/fat/waterLiters)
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
    }

    // Data Center activity must contribute > 0 weight to both buildingVitality.datacenter and phoenixScore
    const dcActiveState = {
      ...base,
      dataCenterItems: base.dataCenterItems.map((item) => ({ ...item, status: 'sent' as const })),
      aiProjects: base.aiProjects.map((p, idx) => (idx === 0 ? { ...p, status: 'shipped' as const } : p)),
    };
    const dcMetrics = computePhoenixMetrics(dcActiveState, today);
    assert.ok(dcMetrics.buildingVitality.datacenter > 0.5, 'Data Center activity should raise datacenter vitality');
    assert.ok(dcMetrics.phoenixScore > baseMetrics.phoenixScore, 'Data Center must contribute > 0 weight to phoenixScore');

    // Restaurant sales reps, outreach & voice drills must raise buildingVitality.restaurant
    const restActiveState = {
      ...base,
      salesRepsLogged: 5,
      outreachContacts: base.outreachContacts.map((c) => ({ ...c, status: 'pitched' as const })),
      skills: base.skills.map((s) => (s.id === 'sk-voice' ? { ...s, loggedMinutes: 25, lastPracticed: today } : s)),
    };
    const restMetrics = computePhoenixMetrics(restActiveState, today);
    assert.ok(
      restMetrics.buildingVitality.restaurant > 0.5,
      'Sales reps, outreach & voice drills should raise restaurant vitality'
    );
    assert.ok(restMetrics.phoenixScore > baseMetrics.phoenixScore, 'Restaurant activity should raise phoenixScore');

    passedGroups += 1;
  }

  assert.equal(passedGroups, TOTAL_GROUPS, 'Passed group count mismatch');
  console.log(`All Project Phoenix core verification checks passed (${passedGroups}/${TOTAL_GROUPS}).`);
}

runChecks().catch((err) => {
  console.error(err);
  process.exit(1);
});
