import assert from 'node:assert/strict';
import { computePrayerSchedule } from '../src/services/prayers.ts';
import { classifySharedVideo } from '../src/services/gemini.ts';
import { extractFirstUrl, sanitizeHttpUrl } from '../src/utils/safety.ts';
import { createInitialState } from '../src/store/initialState.ts';

async function runChecks() {
  // 1. Prayer time per-prayer minute offset accuracy (Erbil)
  const baseSettings = createInitialState().prayerSettings;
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
  assert.equal(oMaghrib.adjustedTime.getTime() - zMaghrib.adjustedTime.getTime(), -3 * 60_000, 'Maghrib -3m offset failed');
  assert.ok(
    zeroSchedule.qiblaDegrees > 185 && zeroSchedule.qiblaDegrees < 205,
    `Expected Erbil Qibla ~194 deg SSW, got ${zeroSchedule.qiblaDegrees}`
  );

  // 2. Smart Video Link Router offline classification
  const recipeRes = await classifySharedVideo(
    'https://www.instagram.com/reel/abc123/',
    'High protein smoked chicken pasta recipe marinade 55g protein',
    '',
    'gemini-2.5-flash'
  );
  assert.equal(recipeRes.destination, 'kitchen', 'Recipe Reel should route to Kitchen');

  const aiRes = await classifySharedVideo(
    'https://www.instagram.com/reel/xyz999/',
    'Insane Claude and Gemini MCP connector skill prompt for AI Studio workflow',
    '',
    'gemini-2.5-flash'
  );
  assert.equal(aiRes.destination, 'datacenter', 'AI Skill Reel should route to Data Center');

  // 3. Trust-boundary URL sanitization
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '', 'javascript: URL must be rejected');
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), '', 'data: URL must be rejected');
  assert.equal(
    sanitizeHttpUrl('https://instagram.com/reel/test123'),
    'https://instagram.com/reel/test123',
    'Valid https URL should pass'
  );
  assert.equal(
    extractFirstUrl('Check this out https://youtube.com/shorts/abc123 crazy recipe'),
    'https://youtube.com/shorts/abc123',
    'extractFirstUrl should extract URL from share text'
  );

  // 4. Initial state contains all 10 user-selected skills (2 restaurant + 8 personal)
  const init = createInitialState();
  assert.equal(init.skills.length, 10, 'Expected 10 selected skills');
  assert.equal(init.skills.filter((s) => s.track === 'restaurant').length, 2, 'Expected 2 restaurant skills');
  assert.equal(init.skills.filter((s) => s.track === 'personal').length, 8, 'Expected 8 personal skills');

  console.log('All Project Phoenix core verification checks passed (4/4).');
}

runChecks().catch((err) => {
  console.error(err);
  process.exit(1);
});
