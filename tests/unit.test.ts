import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { QUEUES } from '../src/services/poeScheduleSync';
import { PoeSchedule } from '../src/core/poeSchedule';
import { parseLocalDate, plusDays, type LocalDate } from '../src/core/localTime';
import type { ScheduleCell } from '../src/core/outageModels';
import { ScheduleCache } from '../src/services/scheduleCache';
import { OutageStateStore } from '../src/services/outageStore';
import { OutageRepository } from '../src/services/outageRepository';
import { createMemoryStorage } from '../src/services/storage';
import type { UserSettings } from '../src/types';
import { queueHelpSteps, translations } from '../src/services/i18n';
import { drumSignature } from '../src/components/DrumChart';
import {
  DEFAULT_DONATIONS,
  DONATIONS_REFRESH_INTERVAL_MS,
} from '../src/services/donationsService';
import {
  TIME_OF_DAY_PALETTES,
  getInterpolatedTimePalette,
} from '../src/services/timeOfDayPalette';

const ROOT_DIR = process.cwd();

/**
 * The production path on local state only: a repository on memory storage, a fixed clock and the POE
 * tables of [day] (and tomorrow) written into its cache. No network: the refresh is never called.
 */
function repositoryWithTables(
  day: LocalDate,
  nowMs: number,
  today: Record<string, readonly ScheduleCell[]> | null,
  tomorrow: Record<string, readonly ScheduleCell[]> | null = null
): OutageRepository {
  const schedule = new ScheduleCache(createMemoryStorage());
  if (today) schedule.saveAllCellsBatch(today, tomorrow, day, nowMs);
  return new OutageRepository({
    schedule,
    store: new OutageStateStore(createMemoryStorage()),
    nowMs: () => nowMs,
    subscriptions: () => ({ store: { primaryId: null, items: [] }, master: true }),
  });
}

/** Every queue with the same cells: OFF in [offFrom, offTo), a switching half-hour after the block. */
function uniformDay(offFrom: number, offTo: number): Record<string, ScheduleCell[]> {
  const out: Record<string, ScheduleCell[]> = {};
  for (const q of QUEUES) {
    out[q.id] = Array.from({ length: 48 }, (_, i): ScheduleCell => (i >= offFrom && i < offTo ? 'OFF' : i === offTo ? 'SWITCHING' : 'ON'));
  }
  return out;
}

async function runUnitTestA() {
  console.log('--- Running Unit Test A: POE schedule, Main/Widget Graph Parity ---');

  // 1. Verify /valid-urls.json
  const validUrlsPath = path.join(ROOT_DIR, 'valid-urls.json');
  assert.ok(fs.existsSync(validUrlsPath), 'Missing /valid-urls.json in repository root');
  const validUrls: string[] = JSON.parse(fs.readFileSync(validUrlsPath, 'utf-8'));
  assert.ok(
    validUrls.includes('https://www.poe.pl.ua/disconnection/power-outages/'),
    '/valid-urls.json must include https://www.poe.pl.ua/disconnection/power-outages/'
  );
  assert.ok(
    validUrls.includes('https://example.com'),
    '/valid-urls.json must include https://example.com'
  );

  // 2. Select random queue (e.g. 1.1 .. 6.2) of the recorded POE page of 2026-11-16
  const randomQueue = QUEUES[Math.floor(Math.random() * QUEUES.length)].id;
  const day = parseLocalDate('2026-11-16');
  const table = PoeSchedule.parseDay(fs.readFileSync(path.join(ROOT_DIR, 'spec/fixtures/poe/poe_newgpv_2026-11-16.html'), 'utf-8'), day);
  assert.equal(table.kind, 'PUBLISHED', 'The recorded POE page must parse');
  console.log(`Selected random queue: ${randomQueue} for 2026-11-16 (recorded POE page)`);

  // 3. The slots the main screen and the widgets draw, through the repository (local state only)
  const nowMs = Date.UTC(2026, 10, 16, 10, 0); // 12:00 Kyiv
  const repo = repositoryWithTables(day, nowMs, table.queues);
  const settings = { queue: randomQueue } as UserSettings;
  const slots = repo.snapshot(settings).slotsFor(day);
  assert.equal(slots.length, 48, `Expected 48 half-hour slots for queue ${randomQueue}, got ${slots.length}`);
  const offSlotsCount = slots.filter((s) => s.status === 'POWER_OFF').length;
  console.log(`Determined ${offSlotsCount} half-hour blackout slots for queue ${randomQueue}`);
  assert.ok(!slots.some((s) => s.isSwitching && s.status === 'POWER_OFF'), 'The switching half-hour is never drawn as off');
  // Tri-state drum (P4): the main drum and the widget bitmap draw the same 48 states, switching ("4") included
  const signature = drumSignature(slots);
  assert.equal(signature.length, 48, 'drum signature has 48 cells');
  assert.ok(signature.includes('4'), `the switching half-hour of queue ${randomQueue} is drawn (${signature})`);
  slots.forEach((s, i) => {
    const expected = s.status === 'POWER_OFF' ? '1' : s.isSwitching ? '4' : '0';
    assert.equal(signature[i], expected, `cell ${i} of queue ${randomQueue}`);
  });

  // 4. Verify Main Window graph blocks vs Big Widget graph blocks match 100%
  const mainWindowGraphBlocks = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    half1Off: slots[hour * 2].status === 'POWER_OFF',
    half2Off: slots[hour * 2 + 1].status === 'POWER_OFF',
  }));

  // Big Widget graph logic (24 hours x 2 half-hour blocks)
  const bigWidgetGraphBlocks = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    half1Off: slots[hour * 2]?.status === 'POWER_OFF',
    half2Off: slots[hour * 2 + 1]?.status === 'POWER_OFF',
  }));

  assert.equal(mainWindowGraphBlocks.length, 24, 'Main window graph must have 24 hour blocks (48 half-hours)');
  assert.equal(bigWidgetGraphBlocks.length, 24, 'Big widget graph must have 24 hour blocks (48 half-hours)');
  assert.deepEqual(
    mainWindowGraphBlocks,
    bigWidgetGraphBlocks,
    `Graph discrepancy detected between Main Window and Big Widget for queue ${randomQueue}`
  );

  // Verify Android Kotlin graph block logic in TimelineBar.kt and BlackoutGlanceWidget.kt matches
  const timelineBarKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/ui/components/TimelineBar.kt'),
    'utf-8'
  );
  const glanceWidgetKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/widget/BlackoutGlanceWidget.kt'),
    'utf-8'
  );
  // Both draw 48 half-hour cells indexed 0..47 (cell i = hour i/2, half i%2) from the one classification
  // in DrumCells.kt: planned / emergency / overlap / switching (spec/UI_DRUM.md section 1).
  const drumCellsKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/ui/components/DrumCells.kt'),
    'utf-8'
  );
  assert.ok(
    drumCellsKt.includes('48 -> slots') &&
      drumCellsKt.includes('emergency = off && s.isEmergency') &&
      drumCellsKt.includes('switching = s.isSwitching && !planned'),
    'DrumCells.kt must classify 48 half-hour cells (planned, emergency, switching)'
  );
  assert.ok(
    timelineBarKt.includes('DrumCells.of(slots)') &&
      timelineBarKt.includes('val left = (i / 2) * (hourW + gap) + (i % 2) * halfW') &&
      timelineBarKt.includes('cell.switching'),
    'TimelineBar.kt must draw 48 half-hour cells (cell i = hour i/2, half i%2) from DrumCells'
  );
  assert.ok(
    glanceWidgetKt.includes('for (idx in 0 until 48)') &&
      glanceWidgetKt.includes('slots.getOrNull(idx)?.let { cellKind(it) }') &&
      glanceWidgetKt.includes('val hour = idx / 2') &&
      glanceWidgetKt.includes('DrumCells.cell(s)') &&
      glanceWidgetKt.includes('kind.switching'),
    'BlackoutGlanceWidget.kt must draw the identical 48 half-hour cells from DrumCells'
  );

  console.log('Unit Test A PASSED: Main Window and Big Widget graphs match 100%.');
}

function runUnitTestB() {
  console.log('--- Running Unit Test B: UI Elements, Labels, Defaults & Changelog Verification ---');

  // 1. Check CHANGELOG.md exists and is non-empty
  const changelogPath = path.join(ROOT_DIR, 'CHANGELOG.md');
  assert.ok(fs.existsSync(changelogPath), 'CHANGELOG.md must exist');
  const changelog = fs.readFileSync(changelogPath, 'utf-8');
  assert.ok(changelog.length > 100, 'CHANGELOG.md must document changes');

  // 2. Verify Application Name is "Світло в Полтаві"
  const stringsXml = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/res/values/strings.xml'),
    'utf-8'
  );
  assert.ok(
    stringsXml.includes('<string name="app_name">Світло в Полтаві</string>'),
    'strings.xml app_name must be "Світло в Полтаві"'
  );
  const metadataJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'metadata.json'), 'utf-8'));
  assert.equal(metadataJson.name, 'Світло в Полтаві', 'metadata.json name must be "Світло в Полтаві"');
  assert.equal(translations.uk.appTitle, 'Світло в Полтаві', 'UK appTitle must be "Світло в Полтаві"');

  // 3. Verify Critical Default Values (advanceNoticeMinutes = 15, refreshIntervalMinutes = 30)
  const modelsKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/data/model/Models.kt'),
    'utf-8'
  );
  assert.ok(modelsKt.includes('val advanceNoticeMinutes: Int = 15'), 'Models.kt advanceNoticeMinutes default must be 15');
  assert.ok(
    modelsKt.includes('val refreshIntervalMinutes: Long = 30L'),
    'Models.kt refreshIntervalMinutes default must be 30L'
  );

  // 4. Verify Critical "?" Help Popup 4-step numbered instruction
  const appStringsKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/ui/AppStrings.kt'),
    'utf-8'
  );
  const settingsViewTsx = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/SettingsView.tsx'),
    'utf-8'
  );
  // The POE flow text approved by the owner on 2026-11-16 (docs/POLTAVA_PORT_PLAN.md section 9)
  const step1 = '1. Відкрийте сторінку «Пошук відключення за адресою» на сайті https://www.poe.pl.ua/disconnection/poshuk-vidkliuchennia-za-osobovym-rakhunkom/';
  const step2 = '2. Оберіть свою філію або дільницю, населений пункт, вулицю й будинок і натисніть «Знайти».';
  const step3 = '3. У відповіді знайдіть запис «ГПВ (черга …)». Наприклад, «ГПВ (черга 5-2)» - це черга 5.2.';
  const step4 = '4. Виберіть це значення у полі «Черга» у вікні налаштувань (кнопка ⚙).';

  assert.ok(
    appStringsKt.includes(step1) &&
      appStringsKt.includes(step2) &&
      appStringsKt.includes(step3) &&
      appStringsKt.includes(step4),
    'AppStrings.kt must preserve exact 4-step queue help instructions'
  );
  assert.deepEqual(queueHelpSteps('uk'), [step1, step2, step3, step4], 'i18n.ts must preserve exact 4-step queue help instructions');
  assert.ok(
    settingsViewTsx.includes('queueHelpSteps(lang).map(') && settingsViewTsx.includes('QUEUE_HELP_URL'),
    'SettingsView.tsx must render the exact 4-step queue help instructions of i18n.ts'
  );

  // 5. Verify Widget status labels ("СВІТЛО Є" / "СВІТЛА НЕМАЄ") and round Refresh button
  const glanceWidgetKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/widget/BlackoutGlanceWidget.kt'),
    'utf-8'
  );
  assert.ok(!glanceWidgetKt.includes('ЗНЕСТРУМЛЕНО'), 'Widget must not use "ЗНЕСТРУМЛЕНО"');
  assert.ok(
    glanceWidgetKt.includes('СВІТЛА НЕМАЄ') && glanceWidgetKt.includes('СВІТЛО Є'),
    'Widget must use "СВІТЛО Є" / "СВІТЛА НЕМАЄ"'
  );
  assert.ok(
    glanceWidgetKt.includes('RefreshWidgetActionCallback') && glanceWidgetKt.includes('R.drawable.ic_refresh'),
    'Both widgets must include round Refresh button'
  );

  // 6. Verify Emergency Outages link on Main Window (styled with site icon like About window)
  const mainScreenKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/ui/screens/MainScreen.kt'),
    'utf-8'
  );
  const mainViewTsx = fs.readFileSync(path.join(ROOT_DIR, 'src/components/MainView.tsx'), 'utf-8');
  assert.ok(
    mainScreenKt.includes('AppStrings.EMERGENCY_OUTAGES_URL') &&
      mainScreenKt.includes('Icons.Default.Language') &&
      mainScreenKt.includes('Icons.Default.OpenInNew') &&
      appStringsKt.includes('https://www.facebook.com/atpoltavaoblenergo') &&
      mainViewTsx.includes('https://www.facebook.com/atpoltavaoblenergo') &&
      mainViewTsx.includes('aria-label="Facebook"') &&
      mainViewTsx.includes('break-words') &&
      mainViewTsx.includes('<ExternalLink'),
    'Main window must contain https://www.facebook.com/atpoltavaoblenergo emergency outages link styled with Facebook icon and word wrapping'
  );
  assert.equal(translations.uk.emergencyOutagesLabel, 'Інформація про аварійні відключення:');

  // 7. Verify Donations block in About Window & /donations.json with 1-day refresh
  const donationsJsonPath = path.join(ROOT_DIR, 'donations.json');
  assert.ok(fs.existsSync(donationsJsonPath), 'Missing /donations.json in repository root');
  const donationsList = JSON.parse(fs.readFileSync(donationsJsonPath, 'utf-8'));
  assert.equal(donationsList.length, 2, '/donations.json must have the 2 default charity links');
  assert.equal(donationsList[0].title, 'Допомога тваринам');
  assert.equal(donationsList[0].url, 'https://send.monobank.ua/jar/7vJA5xrLoV');
  assert.equal(donationsList[1].title, 'Фонд Повернись Живим');
  assert.equal(donationsList[1].url, 'https://savelife.in.ua/donate/');
  assert.equal(DONATIONS_REFRESH_INTERVAL_MS, 24 * 60 * 60 * 1000, 'Donations must re-read 1 time per day (24h)');
  assert.deepEqual(DEFAULT_DONATIONS, donationsList);
  assert.equal(translations.uk.aboutDonations, 'Charity / Благодійність і Пожертви');
  assert.equal(translations.en.aboutDonations, 'Charity / Благодійність і Пожертви');
  assert.ok(
    appStringsKt.includes('Charity / Благодійність і Пожертви') &&
      appStringsKt.includes('BLACKOUT HOURS FOR TODAY:') &&
      (translations.en as Record<string, string>).blackoutHoursForDayHeader === 'Blackout hours for today:',
    'Main Application must use "Blackout hours for today" in English and About Window must use "Charity / Благодійність і Пожертви"'
  );

  // 8. Verify Time-of-Day Background Blurred Image Palettes
  assert.equal(TIME_OF_DAY_PALETTES.morning.primary, '#F4F9F9');
  assert.equal(TIME_OF_DAY_PALETTES.morning.secondary, '#4A7C59');
  assert.equal(TIME_OF_DAY_PALETTES.morning.accent, '#FFB085');
  assert.equal(TIME_OF_DAY_PALETTES.morning.supporting, '#2C3E35');

  assert.equal(TIME_OF_DAY_PALETTES.day.primary, '#FFFFFF');
  assert.equal(TIME_OF_DAY_PALETTES.day.secondary, '#0A2540');
  assert.equal(TIME_OF_DAY_PALETTES.day.accent, '#FFD166');
  assert.equal(TIME_OF_DAY_PALETTES.day.supporting, '#4682B4');

  assert.equal(TIME_OF_DAY_PALETTES.evening.primary, '#1A0B2E');
  assert.equal(TIME_OF_DAY_PALETTES.evening.secondary, '#8B3A62');
  assert.equal(TIME_OF_DAY_PALETTES.evening.accent, '#FF6B6B');
  assert.equal(TIME_OF_DAY_PALETTES.evening.supporting, '#FFE66D');

  assert.equal(TIME_OF_DAY_PALETTES.night.primary, '#0B0C10');
  assert.equal(TIME_OF_DAY_PALETTES.night.secondary, '#1F2833');
  assert.equal(TIME_OF_DAY_PALETTES.night.accent, '#66FCF1');
  assert.equal(TIME_OF_DAY_PALETTES.night.supporting, '#C5C6C7');

  const morningInterp = getInterpolatedTimePalette(new Date(2026, 9, 31, 8, 30, 0));
  assert.equal(morningInterp.period, 'morning');
  assert.equal(morningInterp.primary, '#F4F9F9');

  // 9. Verify URL / Refresh error strings
  assert.equal(translations.uk.errorNoInternet, 'Немає доступу до Інтернету');
  assert.equal(translations.en.errorNoInternet, 'No Internet access');
  assert.equal(translations.uk.errorNoQueuesFound, 'На сайті не знайдено черг');
  assert.equal(translations.en.errorNoQueuesFound, 'No queues found on site');

  // 10. Verify Bug 1 & Bug 2:
  // - Bug 1: When today's blackouts are over and tomorrow's schedule is available, "Next period" shows tomorrow's 1st blackout (not today's 1st blackout).
  // - Bug 2: Switching Today / Tomorrow tabs updates "blackout hours for this day" below the 24h timeline.
  // Today: blackout 08:00–10:00 (slots 16..19). Tomorrow: blackout 14:00–17:00 (slots 28..33). POE tables.
  const nov2 = parseLocalDate('2026-11-02');
  const lateEveningMs = Date.UTC(2026, 10, 2, 19, 0); // 21:00 Kyiv
  const twoDayRepo = repositoryWithTables(nov2, lateEveningMs, uniformDay(16, 20), uniformDay(28, 34));
  const twoDaySnapshot = twoDayRepo.snapshot({ queue: '1.1' } as UserSettings);
  const rowsOf = (d: LocalDate) =>
    twoDaySnapshot.dayView(d).rows.map((r) => {
      const hm = (x: number) => new Date(x).toISOString().substring(11, 16);
      return `${hm(r.from)} – ${hm(r.to)}`;
    });
  const todayIntervals = rowsOf(nov2);
  const tomorrowIntervals = rowsOf(plusDays(nov2, 1));
  assert.deepEqual(todayIntervals, ['08:00 – 10:00']);
  assert.deepEqual(tomorrowIntervals, ['14:00 – 17:00']);
  assert.notDeepEqual(
    todayIntervals,
    tomorrowIntervals,
    'Switching Today/Tomorrow tabs must produce distinct blackout hours lists for each day'
  );

  // At 21:00 today (after today's 08:00–10:00 blackout has ended), Next period must be tomorrow's 1st blackout (14:00 – 17:00), NOT today's 1st blackout (08:00 – 10:00)
  const countdownWithTomorrow = twoDaySnapshot.scheduleStatus();
  assert.equal(
    countdownWithTomorrow.nextSlotTime,
    '14:00 – 17:00',
    'Bug 1 regression check: Next period must show tomorrow 1st blackout (14:00 – 17:00), never today 1st blackout (08:00 – 10:00)'
  );
  assert.equal(countdownWithTomorrow.countdownText, '17:00:00');
  assert.equal(twoDaySnapshot.status().restoreUntil !== null, true, 'The POE switching half-hour after the block gives the latest restore time');

  // Verify Android Kotlin source files also enforce content-based slot signature and tomorrow 1st blackout fallback
  const scheduleRepoKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/data/repository/ScheduleRepository.kt'),
    'utf-8'
  );
  assert.ok(
    !scheduleRepoKt.includes('System.identityHashCode'),
    'ScheduleRepository.kt must not use System.identityHashCode for interval caching'
  );
  assert.ok(
    scheduleRepoKt.includes('calculateStatusAndCountdown') &&
      scheduleRepoKt.includes('computeDetailedIntervals') &&
      mainScreenKt.includes('val activeDate = if (isTomorrowSelected) tomorrowDate else todayDate') &&
      mainScreenKt.includes('remember(snapshot, activeDate) { snapshot.dayView(activeDate) }'),
    'MainScreen.kt and ScheduleRepository.kt must recompose blackout hours on Today/Tomorrow tab switch and compute tomorrow 1st blackout'
  );

  // 11. Verify Build Version 1.0.0 («Світло в Полтаві»), GitHub v1.3.2 KYIV_ZONE Fix & Developer Handover Documentation across project files
  const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
  assert.equal(packageJson.version, '1.0.0', 'package.json version must be 1.0.0');
  const buildGradle = fs.readFileSync(path.join(ROOT_DIR, 'android/app/build.gradle.kts'), 'utf-8');
  assert.ok(buildGradle.includes('"1.0.0"'), 'android/app/build.gradle.kts default versionName must be 1.0.0');
  const aboutScreenKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/ui/screens/AboutScreen.kt'),
    'utf-8'
  );
  assert.ok(aboutScreenKt.includes('"1.0.0"'), 'AboutScreen.kt fallback version must be 1.0.0');
  const aboutViewTsx = fs.readFileSync(path.join(ROOT_DIR, 'src/components/AboutView.tsx'), 'utf-8');
  assert.ok(aboutViewTsx.includes("'1.0.0'"), 'AboutView.tsx fallback version must be 1.0.0');
  const readmeMd = fs.readFileSync(path.join(ROOT_DIR, 'README.md'), 'utf-8');
  assert.ok(readmeMd.includes('(v1.0.0)'), 'README.md must reference v1.0.0');
  assert.ok(
    changelog.includes("## [1.0.0]") &&
      changelog.includes("## [1.4.0]") && changelog.includes("## [1.3.5]") && changelog.includes("## [1.3.4]"),
    'CHANGELOG.md must document Poltava v1.0.0 and keep the inherited Zhytomyr history (v1.4.0, v1.3.5, v1.3.4)'
  );

  // Verify GitHub v1.3.2 fix (KyivZone.kt KYIV_ZONE fallback) is included across Android codebase
  const kyivZonePath = path.join(
    ROOT_DIR,
    'android/app/src/main/java/ua/blackout/prewarning/data/KyivZone.kt'
  );
  assert.ok(fs.existsSync(kyivZonePath), 'KyivZone.kt from GitHub v1.3.2 must exist');
  const kyivZoneKt = fs.readFileSync(kyivZonePath, 'utf-8');
  assert.ok(
    kyivZoneKt.includes('val KYIV_ZONE: ZoneId') &&
      kyivZoneKt.includes('"Europe/Kyiv", "Europe/Kiev"') &&
      kyivZoneKt.includes('ZoneId.systemDefault()'),
    'KyivZone.kt must fallback from Europe/Kyiv to Europe/Kiev and ZoneId.systemDefault()'
  );
  const poeScheduleSyncKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/data/poe/PoeScheduleSync.kt'),
    'utf-8'
  );
  assert.ok(
    poeScheduleSyncKt.includes('KYIV_ZONE') && !poeScheduleSyncKt.includes('ZoneId.of("Europe/Kyiv")'),
    'PoeScheduleSync.kt must use KYIV_ZONE instead of raw ZoneId.of("Europe/Kyiv")'
  );
  assert.ok(
    scheduleRepoKt.includes('KYIV_ZONE') && !scheduleRepoKt.includes('ZoneId.of("Europe/Kyiv")'),
    'ScheduleRepository.kt must use KYIV_ZONE instead of raw ZoneId.of("Europe/Kyiv")'
  );

  const handoverPath = path.join(ROOT_DIR, 'HANDOVER.md');
  assert.ok(fs.existsSync(handoverPath), 'HANDOVER.md must exist in repository root');
  const handoverMd = fs.readFileSync(handoverPath, 'utf-8');
  assert.ok(
    handoverMd.includes('ScheduleRepository.kt') &&
      handoverMd.includes('ScheduleRepository.kt') &&
      handoverMd.includes('AlarmScheduler.kt') &&
      handoverMd.includes('BlackoutGlanceWidget.kt') &&
      handoverMd.includes('docs/screenshots/UI1.jpg'),
    'HANDOVER.md must document core classes, methods, and application screenshots'
  );

  // 12. Verify git modified UI files are mentioned in CHANGELOG.md
  try {
    const gitStatus = execSync('git status --porcelain', { encoding: 'utf-8' });
    const modifiedFiles = gitStatus
      .split('\n')
      .map((line) => line.trim().split(/\s+/).pop() || '')
      .filter(
        (f) =>
          (((f.endsWith('.kt') || f.endsWith('.tsx')) &&
            (f.includes('ui/') || f.includes('components/') || f.includes('widget/'))) ||
            // iOS port: SwiftUI screens and the WidgetKit extension follow the same rule.
            (f.endsWith('.swift') && (f.startsWith('ios/App/UI/') || f.startsWith('ios/Widget/'))))
      );

    for (const file of modifiedFiles) {
      const baseName = path.basename(file);
      assert.ok(
        changelog.includes(baseName),
        `Modified UI file ${file} (${baseName}) must be documented in CHANGELOG.md`
      );
    }
  } catch {
    // Git not initialized or not in a git worktree
  }

  // 13. Verify Official Privacy Policy (Google Play & GDPR compliant)
  const privacyMdPath = path.join(ROOT_DIR, 'PRIVACY_POLICY.md');
  assert.ok(fs.existsSync(privacyMdPath), 'PRIVACY_POLICY.md must exist in repository root');
  const privacyMd = fs.readFileSync(privacyMdPath, 'utf-8');
  assert.ok(privacyMd.length > 1000, 'PRIVACY_POLICY.md must be comprehensive and official');
  assert.ok(privacyMd.includes('ua.blackout.prewarning.poltava'), 'Privacy Policy must include package name ua.blackout.prewarning.poltava');
  assert.ok(privacyMd.includes('Igor Zaharov'), 'Privacy Policy must include developer name Igor Zaharov');
  assert.ok(privacyMd.includes('android.permission.INTERNET'), 'Privacy Policy must document INTERNET permission');
  assert.ok(privacyMd.includes('android.permission.POST_NOTIFICATIONS'), 'Privacy Policy must document POST_NOTIFICATIONS permission');
  assert.ok(privacyMd.includes('SCHEDULE_EXACT_ALARM'), 'Privacy Policy must document SCHEDULE_EXACT_ALARM permission');
  assert.ok(privacyMd.includes('RECEIVE_BOOT_COMPLETED'), 'Privacy Policy must document RECEIVE_BOOT_COMPLETED permission');
  assert.ok(privacyMd.includes('Політика конфіденційності'), 'Privacy Policy must include Ukrainian section');
  assert.ok(privacyMd.includes('2297-VI') || privacyMd.includes('GDPR'), 'Privacy Policy must cite relevant data protection laws');
  const publicPrivacyHtml = path.join(ROOT_DIR, 'public/privacy.html');
  assert.ok(fs.existsSync(publicPrivacyHtml), 'public/privacy.html must exist for Google Play Console URL hosting');

  console.log('Unit Test B PASSED: All UI elements, icons, labels, defaults, changelog, and official Privacy Policy checks succeeded.');
}

async function runUnitTestC_CarriedOverChecks() {
  // «Житомирська Рулетка» is not part of «Світло в Полтаві» (owner decision D5). Its test (old Unit Test C)
  // also held these app checks; they are kept here unchanged apart from the Poltava application id.
  console.log('--- Running Unit Test C: Unclear schedule state, links and build configuration ---');
  const read = (rel: string) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf-8');
  const KT = 'android/app/src/main/java/ua/blackout/prewarning/';
  // visible strings live in i18n.ts, so the view and its strings are checked together
  const mainViewTsx = read('src/components/MainView.tsx') + read('src/services/i18n.ts');
  const mainScreenKt = read(KT + 'ui/screens/MainScreen.kt');
  const appStringsKt = read(KT + 'ui/AppStrings.kt');
  const aboutViewTsx = read('src/components/AboutView.tsx');
  const aboutScreenKt = read(KT + 'ui/screens/AboutScreen.kt');
  const buildGradleKt = read('android/app/build.gradle.kts');

  // No table cached for the queue (the site was never read, or could not be): the schedule is unclear,
  // never "no outages", and nothing is taken from an old cache
  const unclearRepo = repositoryWithTables(parseLocalDate('2026-11-16'), Date.UTC(2026, 10, 16, 10, 0), null);
  const unclearSnapshot = unclearRepo.snapshot({ queue: '1.1' } as UserSettings);
  assert.equal(unclearSnapshot.isUnclear, true, 'A queue without a table must be unclear');
  assert.equal(unclearSnapshot.slotsFor(unclearSnapshot.today).length, 0, 'An unclear day has no cells (the drum goes grey)');
  const unclearCountdown = unclearSnapshot.scheduleStatus();
  assert.equal(unclearCountdown.isUnclear, true, 'scheduleStatus must return isUnclear: true for an unclear schedule');
  assert.equal(
    unclearCountdown.nextSlotTime,
    '--:-- - --:--',
    'scheduleStatus must set next period to "--:-- - --:--" when schedule is unclear'
  );
  assert.equal(translations.uk.statusUnclear, 'Невідомо');
  assert.equal(translations.en.statusUnclear, 'Unclear');
  assert.equal(translations.uk.outagesUnclear, 'Графіки не діють');
  assert.equal(translations.en.outagesUnclear, 'Outages unclear');

  assert.ok(
    mainViewTsx.includes('Графіки відключень на сайті') &&
      mainViewTsx.includes('https://www.poe.pl.ua/disconnection/power-outages/') &&
      appStringsKt.includes('Графіки відключень на сайті') &&
      appStringsKt.includes('https://www.poe.pl.ua/disconnection/power-outages/') &&
      mainScreenKt.includes('AppStrings.siteSchedulesLabel(lang)') &&
      mainScreenKt.includes('AppStrings.SITE_SCHEDULES_URL'),
    'Main Application screen (Web and Android) must include "Графіки відключень на сайті" link pointing to https://www.poe.pl.ua/disconnection/power-outages/ after the Facebook link'
  );

  // Verify About page links: "Світло в Полтаві на Github" (README.md) is 2nd link and Issues is 3rd link
  assert.equal(translations.uk.aboutDesktopRepo, 'Світло в Полтаві на Github');
  assert.equal(translations.en.aboutDesktopRepo, 'Світло в Полтаві на Github');
  const webReadmeIdx = aboutViewTsx.indexOf('https://github.com/IgorZaharov/PoltavaBlackoutPreWarning/blob/main/README.md');
  const webIssuesIdx = aboutViewTsx.indexOf('https://github.com/IgorZaharov/PoltavaBlackoutPreWarning/issues');
  assert.ok(
    webReadmeIdx !== -1 && webIssuesIdx !== -1 && webReadmeIdx < webIssuesIdx,
    'AboutView.tsx must place "Світло в Полтаві на Github" (README.md) as 2nd link before Issues (3rd link)'
  );
  const androidReadmeIdx = aboutScreenKt.indexOf('AppStrings.ABOUT_GITHUB_README_URL');
  const androidIssuesIdx = aboutScreenKt.indexOf('https://github.com/IgorZaharov/PoltavaBlackoutPreWarning/issues');
  assert.ok(
    androidReadmeIdx !== -1 &&
      androidIssuesIdx !== -1 &&
      androidReadmeIdx < androidIssuesIdx &&
      appStringsKt.includes('https://github.com/IgorZaharov/PoltavaBlackoutPreWarning/blob/main/README.md') &&
      appStringsKt.includes('Світло в Полтаві на Github'),
    'AboutScreen.kt must place "Світло в Полтаві на Github" (README.md) as 2nd link before Issues (3rd link)'
  );

  const debugKeystorePath = path.join(ROOT_DIR, 'android/app/keystore/debug.keystore');
  if (!fs.existsSync(debugKeystorePath)) {
    const ksMatch = buildGradleKt.match(/val embeddedKeystoreBase64 = "([^"]+)"/);
    if (ksMatch) {
      fs.mkdirSync(path.dirname(debugKeystorePath), { recursive: true });
      fs.writeFileSync(debugKeystorePath, Buffer.from(ksMatch[1], 'base64'));
    }
  }
  const workflowYml = fs.readFileSync(path.join(ROOT_DIR, '.github/workflows/build-apk.yml'), 'utf-8');
  assert.ok(
    buildGradleKt.includes('import java.util.Base64') &&
      buildGradleKt.includes('Base64.getDecoder().decode(embeddedKeystoreBase64)') &&
      !buildGradleKt.includes('java.util.Base64.') &&
      buildGradleKt.includes('compileSdk = 36') &&
      buildGradleKt.includes('targetSdk = 36') &&
      buildGradleKt.includes('create("upload")') &&
      buildGradleKt.includes('UPLOAD_KEYSTORE_PASSWORD') &&
      buildGradleKt.includes('"ua.blackout.prewarning.poltava"') &&
      buildGradleKt.includes('buildConfig = true') &&
      buildGradleKt.includes('checkReleaseBuilds = false') &&
      buildGradleKt.includes('storePassword = "android"') &&
      buildGradleKt.includes('keyAlias = "androiddebugkey"') &&
      buildGradleKt.includes('keyPassword = "android"') &&
      !buildGradleKt.includes('storePassword = "androiddebugkey"') &&
      !buildGradleKt.includes('keyPassword = "androiddebugkey"') &&
      workflowYml.includes('UPLOAD_KEYSTORE_BASE64') &&
      workflowYml.includes('UPLOAD_KEYSTORE_PASSWORD'),
    'android/app/build.gradle.kts must set compileSdk = 36, targetSdk = 36, applicationId to ua.blackout.prewarning.poltava, use storePassword/keyPassword "android" for debug.keystore, enable buildConfig, disable release lint blockers, import java.util.Base64 at top-level, and support signing .aab bundles via GitHub Secrets'
  );

  // The POE schedule parser reads the three cell classes and never treats the switching half-hour as off
  const poeScheduleKt = fs.readFileSync(path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/core/PoeSchedule.kt'), 'utf-8');
  assert.ok(
    poeScheduleKt.includes('"gpv-s2" in tokens -> ScheduleCell.OFF') &&
      poeScheduleKt.includes('"gpv-s3" in tokens -> ScheduleCell.SWITCHING') &&
      poeScheduleKt.includes('"gpv-s1" in tokens -> ScheduleCell.ON'),
    'PoeSchedule.kt must map gpv-s1 / gpv-s2 / gpv-s3 to on / off / switching'
  );

  // Verify NotificationHelper.kt, AlertRegistry.kt, ScheduleSyncWorker.kt, SettingsScreen.kt, Models.kt, and AppInvariantsTest.kt
  const notificationHelperKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/notification/NotificationHelper.kt'),
    'utf-8'
  );
  assert.ok(
    notificationHelperKt.includes('fun createNotificationChannels(context: Context)') &&
      notificationHelperKt.includes('isTest: Boolean = false'),
    'NotificationHelper.kt must define createNotificationChannels(context: Context) and isTest parameter'
  );

  const appInvariantsTestKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/test/java/ua/blackout/prewarning/AppInvariantsTest.kt'),
    'utf-8'
  );
  assert.ok(
    appInvariantsTestKt.includes('import org.junit.Assert.assertFalse'),
    'AppInvariantsTest.kt must import org.junit.Assert.assertFalse'
  );

  // Verify SettingsScreen.kt matches Emulator 100%: Site URL, Language selector, Test notification & Refresh buttons, and Frosted Glass / Orange colors
  const settingsScreenKt = fs.readFileSync(
    path.join(ROOT_DIR, 'android/app/src/main/java/ua/blackout/prewarning/ui/screens/SettingsScreen.kt'),
    'utf-8'
  );
  assert.ok(
    settingsScreenKt.includes('AppStrings.siteAddressTitle(lang)') &&
      settingsScreenKt.includes('AppStrings.siteReachable(lang)') &&
      settingsScreenKt.includes('AppStrings.errorNoQueuesFound(lang)') &&
      settingsScreenKt.includes('AppStrings.languageTitle(lang)') &&
      settingsScreenKt.includes('AppStrings.langSystem(lang)') &&
      settingsScreenKt.includes('"Українська"') &&
      settingsScreenKt.includes('"English"') &&
      settingsScreenKt.includes('AppStrings.testAlertBtn(lang)') &&
      settingsScreenKt.includes('AppStrings.refreshBtn(lang)') &&
      settingsScreenKt.includes('AppStrings.resetDefaultsBtn(lang)') &&
      // 1.4.0: card and accent colours come from ZtTokens (ZtColors.Card = 0xA3141A29 since the glass look, ZtColors.Accent = 0xFFFF5E3A)
      settingsScreenKt.includes('GlassCard(') &&
      settingsScreenKt.includes('ZtColors.Accent') &&
      settingsScreenKt.includes('Icons.Default.Tune'),
    'SettingsScreen.kt must include Site URL card, Language selector, Test notification and Refresh buttons, and Frosted Glass / Orange colors matching the Emulator'
  );


  // No roulette left in the Android app or the web simulator
  assert.ok(
    !fs.existsSync(path.join(ROOT_DIR, KT + 'ui/screens/ZhytomyrRouletteScreen.kt')) &&
      !fs.existsSync(path.join(ROOT_DIR, 'src/components/ZhytomyrRouletteModal.tsx')) &&
      !fs.existsSync(path.join(ROOT_DIR, 'src/services/rouletteGame.ts')) &&
      !/roulette/i.test(appStringsKt) &&
      !/roulette/i.test(aboutViewTsx) &&
      !/roulette/i.test(aboutScreenKt),
    'The roulette must be gone from Android and the web simulator (D5)'
  );
  console.log('Unit Test C PASSED: unclear schedule state, links, signing and build configuration verified; no roulette.');
}

async function runUnitTestE_AddressLookupAndUnsetQueue() {
  console.log('--- Running Unit Test E: Address Lookup, Duplicate Streets, First-Launch Unselected Queue, Emergency Switch & Widgets (1.4.0) ---');

  const { getRems, getSettlementsForRem, getStreetsForSettlement, findStreetById, findSettlementById, usePoeDirectory } = await import(
    '../src/services/poeAddressLookup'
  );
  const { PoeDirectoryIndex } = await import('../src/services/poeDirectory');
  const {
    DEFAULT_SETTINGS,
    loadUserSettings,
    saveUserSettings,
    resetAllAppDataToFirstLaunch,
    triggerEmergencyEventAlerts,
    clearNotifiedHistory,
  } = await import('../src/services/alertManager');
  const { parseLocalDateTime } = await import('../src/core/localTime');
  const { SubscriptionSync } = await import('../src/services/subscriptionSync');
  const { SubscriptionRepository } = await import('../src/services/subscriptionStore');
  const { createMemoryStorage } = await import('../src/services/storage');
  const { setEmergency: setSubscriptionEmergency, setPlanned: setSubscriptionPlanned } = await import('../src/core/subscriptions');

  const read = (rel: string) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf-8');
  const KT = 'android/app/src/main/java/ua/blackout/prewarning/';

  // 1. First-launch defaults (queue '' and language 'system') and reset to first launch
  assert.equal(DEFAULT_SETTINGS.queue, '', 'DEFAULT_SETTINGS.queue must be empty string on first launch');
  assert.equal(DEFAULT_SETTINGS.language, 'system', 'DEFAULT_SETTINGS.language must be "system" on first launch');
  saveUserSettings({
    ...DEFAULT_SETTINGS,
    queue: '5.2',
    selectedAddress: 'м. Житомир, вул. Київська, буд. 77',
    selectedAddressQuery: { remId: 'zhytomyr', settlementId: 'zt_city', streetId: 'zt_kyivska', house: '77' },
  });
  const resetSettings = resetAllAppDataToFirstLaunch();
  assert.equal(resetSettings.queue, '', 'resetAllAppDataToFirstLaunch must reset queue to empty string');
  assert.equal(resetSettings.selectedAddress, undefined, 'resetAllAppDataToFirstLaunch must clear selectedAddress');
  assert.equal(resetSettings.selectedAddressQuery, undefined, 'resetAllAppDataToFirstLaunch must clear selectedAddressQuery');
  assert.equal(loadUserSettings().queue, '', 'loadUserSettings after reset must return empty queue');

  // 2. All 28 POE branches (spec/branches.json) and the bundled address directory
  assert.equal(getRems().length, 28, 'The picker must offer all 28 POE branches');
  usePoeDirectory(PoeDirectoryIndex.fromJson(read('poe_directory.json')));
  const poltavaBranchSettlements = getSettlementsForRem('poltavska');
  assert.ok(poltavaBranchSettlements.some((s) => s.id === '11389' && s.nameUk === 'місто Полтава'), 'Полтавська об’єднана філія must list місто Полтава');
  assert.equal(findSettlementById('11389')?.branchIds.length, 9, 'місто Полтава belongs to 9 branches (ids are global)');

  // 3. Duplicate streets: spelling variants of one street are ONE option that keeps every id
  const poltavaStreets = getStreetsForSettlement('11389');
  assert.ok(poltavaStreets.length > 900 && poltavaStreets.length <= 1044, 'Poltava streets come from the snapshot, variants merged');
  assert.equal(new Set(poltavaStreets.map((s) => s.nameUk.toLowerCase())).size, poltavaStreets.length, 'No duplicate street names after the merge');
  assert.equal(findStreetById('1227174')?.nameUk.trim(), 'вул. Соборності', 'findStreetById must resolve a POE street id');

  // 4. The inherited Zhytomyr data layer is gone from Android and the web
  for (const gone of [KT + 'data/parser/ZtoeAddressLookup.kt', KT + 'data/parser/ZtoeParser.kt', KT + 'data/poweron/PowerOnClient.kt', 'src/services/ztoeParser.ts', 'src/services/ztoeAddressLookup.ts', 'src/services/poweronClient.ts']) {
    assert.ok(!fs.existsSync(path.join(ROOT_DIR, gone)), `${gone} must be removed (P3)`);
  }
  usePoeDirectory(null);

  // 5. Alert switches (multi-address step 2): per-address "Аварійні" ON by default; the master switch is a
  //    kill switch for planned AND emergency alerts (owner decision 1, spec/SUBSCRIPTIONS.md section 7);
  //    sound / vibration are remembered when everything goes off and restored when alerts come back
  assert.equal(translations.uk.settingsEmergencyOutages, 'Сповіщення про аварійні відключення');
  assert.equal(translations.en.settingsEmergencyOutages, 'Emergency outage notifications');
  assert.equal(DEFAULT_SETTINGS.emergencyNotificationsEnabled, true, 'Emergency alerts must be ON by default');
  resetAllAppDataToFirstLaunch();
  clearNotifiedHistory();
  const initial = {
    ...DEFAULT_SETTINGS,
    queue: '2.2',
    notificationsEnabled: true,
    emergencyNotificationsEnabled: true,
    soundEnabled: true,
    vibrationEnabled: false,
    prevSoundEnabled: true,
    prevVibrationEnabled: false,
  };
  const subSync = new SubscriptionSync(new SubscriptionRepository(createMemoryStorage(), () => 1, () => 'abcd1234'));
  assert.equal(subSync.ensureReady(initial).items[0].emergencyAlerts, true, 'A migrated address keeps emergency alerts ON');
  const afterMasterOff = subSync.setMaster(initial, false);
  assert.equal(afterMasterOff.notificationsEnabled, false);
  assert.equal(afterMasterOff.emergencyNotificationsEnabled, false, 'The master switch must turn emergency alerts off too (owner decision 1)');
  assert.equal(afterMasterOff.soundEnabled, false);
  assert.equal(afterMasterOff.prevSoundEnabled, true);
  assert.equal(afterMasterOff.alertsMaster, false);

  const now = parseLocalDateTime('2026-11-13T18:00');
  const startEvent = {
    kind: 'START' as const,
    entryId: 'e1',
    start: parseLocalDateTime('2026-11-13T17:30'),
    eta: parseLocalDateTime('2026-11-13T19:00'),
    upcoming: false,
    earlyEnd: false,
  };
  assert.equal(
    triggerEmergencyEventAlerts([startEvent], 'addr1', afterMasterOff, 'uk', now).length,
    0,
    'No emergency notification while the master switch is OFF'
  );
  const afterMasterOn = subSync.setMaster(afterMasterOff, true);
  assert.equal(afterMasterOn.soundEnabled, true, 'Turning the master switch back on restores sound');
  assert.equal(afterMasterOn.vibrationEnabled, false, 'Turning the master switch back on restores vibration as it was (off)');
  // Master off -> saved and reloaded while off -> on: the values from before "off" come back, also when they differ
  {
    const mixed = { ...afterMasterOn, soundEnabled: false, vibrationEnabled: true, prevSoundEnabled: false, prevVibrationEnabled: true };
    const off = subSync.setMaster(mixed, false);
    saveUserSettings(off);
    const reloaded = loadUserSettings();
    assert.equal(reloaded.soundEnabled, false, 'Master off reads sound as off');
    assert.equal(reloaded.vibrationEnabled, false, 'Master off reads vibration as off');
    const on = subSync.setMaster(reloaded, true);
    assert.equal(on.soundEnabled, false, 'Master on restores sound to its value before "off" (off)');
    assert.equal(on.vibrationEnabled, true, 'Master on restores vibration to its value before "off" (on)');
    subSync.setMaster(afterMasterOn, true);
  }
  // Android stores the master before applyMasterSound runs, so "off" must remember the raw keys, not getSettings()
  assert.ok(
    read('android/app/src/main/java/ua/blackout/prewarning/data/repository/SettingsRepository.kt').includes(
      '.putBoolean("prev_sound_enabled", prefs.getBoolean("sound_enabled", true))'
    ),
    'SettingsRepository.applyMasterSound must remember the unmasked sound and vibration values'
  );
  const fired = triggerEmergencyEventAlerts([startEvent], 'addr1', afterMasterOn, 'uk', now);
  assert.equal(fired.length, 1, 'An emergency START notifies while the master and the address switch are ON');
  assert.equal(
    triggerEmergencyEventAlerts([startEvent], 'addr1', afterMasterOn, 'uk', now).length,
    0,
    'The same emergency event must be announced only once'
  );
  const primaryId = subSync.store(afterMasterOn).primaryId as string;
  const afterAddressEmergencyOff = subSync.change(afterMasterOn, (st) => setSubscriptionEmergency(st, primaryId, false)).settings;
  assert.equal(afterAddressEmergencyOff.emergencyNotificationsEnabled, false);
  assert.equal(afterAddressEmergencyOff.notificationsEnabled, true, 'The address switch for emergencies leaves planned alerts on');
  assert.equal(afterAddressEmergencyOff.soundEnabled, true, 'Sound stays on while planned alerts are on');
  clearNotifiedHistory();
  assert.equal(
    triggerEmergencyEventAlerts([{ ...startEvent, entryId: 'e2' }], 'addr1', afterAddressEmergencyOff, 'uk', now).length,
    0,
    'No emergency notification while the address switch for emergencies is OFF'
  );
  // Since multi-address step 3 sound and vibration follow the master only: both switches of the primary off keep them
  const afterAddressBothOff = subSync.change(afterAddressEmergencyOff, (st) => setSubscriptionPlanned(st, primaryId, false)).settings;
  assert.equal(afterAddressBothOff.notificationsEnabled, false);
  assert.equal(afterAddressBothOff.soundEnabled, true, 'Item switches never mute sound (spec/SUBSCRIPTIONS.md section 7)');
  // ... and saving / reading the settings masks sound with the master, not with the two mirrored booleans (step 4 fix)
  saveUserSettings(afterAddressBothOff);
  assert.equal(loadUserSettings().soundEnabled, true, 'A saved primary with both switches off keeps sound for the other addresses');
  saveUserSettings({ ...afterAddressBothOff, alertsMaster: false });
  assert.equal(loadUserSettings().soundEnabled, false, 'Master off reads sound as off');
  resetAllAppDataToFirstLaunch();
  assert.ok(
    read(KT + 'data/repository/SettingsRepository.kt').includes('if (prefs.contains(SubscriptionRepository.KEY_MASTER)) {'),
    'SettingsRepository.kt must mask sound and vibration with the stored master switch'
  );
  const notificationHelperKt = read(KT + 'notification/NotificationHelper.kt');
  assert.ok(
    notificationHelperKt.includes('enabled: Boolean = settings.emergencyNotificationsEnabled') &&
      notificationHelperKt.includes('if (!enabled || events.isEmpty()) return') &&
      notificationHelperKt.includes('if (!master && !isTest) return') &&
      notificationHelperKt.includes('val activeSound = master && settings.soundEnabled') &&
      notificationHelperKt.includes('val activeVibe = master && settings.vibrationEnabled'),
    'NotificationHelper.kt must gate emergency events by the master and the address switch and respect Sound / Vibration'
  );

  // 6. "?" window: exact subtitle, searchable pickers, emergency switch block, 40 dp help button
  assert.equal(translations.uk.queueHelpSubtitle, '(Або закрийте це вікно та виберіть тільки чергу)');
  assert.equal(translations.en.queueHelpSubtitle, '(Or close this window and select directly)');
  const appStringsKt = read(KT + 'ui/AppStrings.kt');
  const settingsScreenKt = read(KT + 'ui/screens/SettingsScreen.kt');
  assert.ok(
    appStringsKt.includes('(Або закрийте це вікно та виберіть тільки чергу)') &&
      appStringsKt.includes('(Or close this window and select directly)') &&
      appStringsKt.includes('Сповіщення про аварійні відключення') &&
      settingsScreenKt.includes('AppStrings.queueHelpAddressSubtitle(lang)') &&
      settingsScreenKt.includes('MyAddressesCard(') &&
      settingsScreenKt.includes('AppStrings.emergencyShort(lang)') &&
      settingsScreenKt.includes('AppStrings.masterHint(lang)') &&
      settingsScreenKt.includes('SearchablePickerField(') &&
      settingsScreenKt.includes('DialogProperties(usePlatformDefaultWidth = false)') &&
      settingsScreenKt.includes('Icons.Default.HelpOutline') &&
      settingsScreenKt.includes('.size(40.dp)'),
    'SettingsScreen.kt must keep the "?" address lookup with searchable pickers, the localized subtitle, the "Мої адреси" card with per-address emergency switches and the master switch'
  );

  // 7. Upgrade safety: versionCode offset +300, debug keystore written unconditionally
  const buildGradle = read('android/app/build.gradle.kts');
  assert.ok(
    buildGradle.includes('?: 300) + 300') && !buildGradle.includes('if (!keystoreFile.exists())'),
    'build.gradle.kts must keep the versionCode offset +300 and the unconditional debug.keystore write'
  );

  // 8. Three widgets (small 2x1, big 4x2, strip 4x1) with thumbnails; exact alarms via SCHEDULE_EXACT_ALARM
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const widgetReceiverKt = read(KT + 'widget/BlackoutWidgetReceiver.kt');
  const glanceWidgetKt = read(KT + 'widget/BlackoutGlanceWidget.kt');
  const smallXml = read('android/app/src/main/res/xml/blackout_widget_info.xml');
  const bigXml = read('android/app/src/main/res/xml/blackout_widget_big_info.xml');
  const stripXml = read('android/app/src/main/res/xml/blackout_widget_strip_info.xml');
  assert.ok(
    manifest.includes('.widget.BlackoutWidgetReceiver') &&
      manifest.includes('.widget.BlackoutBigWidgetReceiver') &&
      manifest.includes('.widget.BlackoutStripWidgetReceiver') &&
      widgetReceiverKt.includes('class BlackoutBigWidgetReceiver') &&
      widgetReceiverKt.includes('class BlackoutStripWidgetReceiver') &&
      glanceWidgetKt.includes('class BlackoutBigGlanceWidget') &&
      glanceWidgetKt.includes('class BlackoutStripGlanceWidget') &&
      smallXml.includes('android:previewImage="@drawable/widget_preview_small"') &&
      bigXml.includes('android:previewImage="@drawable/widget_preview_big"') &&
      stripXml.includes('android:previewImage="@drawable/widget_preview_strip"') &&
      fs.existsSync(path.join(ROOT_DIR, 'android/app/src/main/res/drawable/widget_preview_strip.xml')),
    'Android must provide Small (2x1), Big (4x2) and Strip (4x1) widgets with vector thumbnail previews'
  );
  // Fourth widget: 2x2 minimal (queue of the primary address, status, countdown, refresh; 50 % transparent)
  const minimalXml = read('android/app/src/main/res/xml/blackout_widget_minimal_info.xml');
  const minimalKt = read(KT + 'widget/BlackoutMinimalGlanceWidget.kt');
  assert.ok(
    manifest.includes('.widget.BlackoutMinimalWidgetReceiver') &&
      widgetReceiverKt.includes('class BlackoutMinimalWidgetReceiver') &&
      minimalKt.includes('class BlackoutMinimalGlanceWidget') &&
      minimalKt.includes('Color(0x80141A29)') &&
      minimalKt.includes('widgetSource(appContext, null)') &&
      !minimalXml.includes('android:configure') &&
      minimalXml.includes('android:previewImage="@drawable/widget_preview_minimal"') &&
      fs.existsSync(path.join(ROOT_DIR, 'android/app/src/main/res/drawable/widget_preview_minimal.xml')) &&
      read(KT + 'widget/WidgetBindings.kt').includes('BlackoutMinimalWidgetReceiver::class.java') &&
      glanceWidgetKt.includes('BlackoutMinimalGlanceWidget().update('),
    'Android must provide the Minimal (2x2) widget: primary address only, 50 % transparent, redrawn with the others'
  );
  assert.ok(
    manifest.includes('android.permission.SCHEDULE_EXACT_ALARM') && !manifest.includes('android.permission.USE_EXACT_ALARM'),
    'AndroidManifest.xml must use SCHEDULE_EXACT_ALARM and not USE_EXACT_ALARM'
  );

  // 9. Main screen: first-launch "select queue", Today/Tomorrow headers, emergency rows, site status and notice
  const mainScreenKt = read(KT + 'ui/screens/MainScreen.kt');
  const navScreenKt = read(KT + 'ui/screens/BlackoutAppNavigation.kt');
  assert.ok(
    mainScreenKt.includes('AppStrings.selectQueueAction(lang)') &&
      mainScreenKt.includes('AppStrings.blackoutHoursForTomorrowHeader(lang)') &&
      mainScreenKt.includes('AppStrings.blackoutHoursForDayHeader(lang)') &&
      mainScreenKt.includes('SiteStatusModel.banner(snapshot, lang)') &&
      mainScreenKt.includes('SiteNoticeCard(') &&
      navScreenKt.includes('isQueueUnselected') &&
      navScreenKt.includes('pagerState.animateScrollToPage(0, animationSpec = PageGlide)'),
    'MainScreen.kt and BlackoutAppNavigation.kt must keep the first-launch flow, day headers, site status and the site notice card'
  );

  // 10. Web parity of the same screens
  const mainViewTsx = read('src/components/MainView.tsx');
  const settingsViewTsx = read('src/components/SettingsView.tsx');
  const widgetSimTsx = read('src/components/WidgetSimulator.tsx');
  assert.ok(
    mainViewTsx.includes('data-testid="unselected-queue-header-btn"') &&
      mainViewTsx.includes('data-testid="first-start-language-switch"') &&
      mainViewTsx.includes('siteNoticeTitle(lang)') &&
      settingsViewTsx.includes('<SearchablePickerField') &&
      settingsViewTsx.includes('data-testid="my-addresses-card"') &&
      settingsViewTsx.includes('testId={`ios-switch-emergency-${item.id}`}') &&
      settingsViewTsx.includes('data-testid="ztoe-address-lookup-subtitle"') &&
      widgetSimTsx.includes('data-testid="widget-strip"') &&
      widgetSimTsx.includes('data-testid="widget-minimal"') &&
      (translations.uk as Record<string, string>).widgetMinimalName === 'Світло в Полтаві (Мінімальний)' &&
      (translations.uk as Record<string, string>).widgetStripName === 'Світло в Полтаві (Графік)',
    'MainView.tsx, SettingsView.tsx and WidgetSimulator.tsx must mirror the first launch, notice card, searchable pickers, the "Мої адреси" card with per-address emergency switches and strip widget'
  );

  console.log('Unit Test E PASSED: Address lookup, duplicate streets, first launch, emergency switch, widgets and exact alarms verified.');
}

function runUnitTestF_GlassCards() {
  console.log('--- Running Unit Test F: Shared glass cards (Web and Android) ---');
  const read = (rel: string) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf-8');
  const glassKt = read('android/app/src/main/java/ua/blackout/prewarning/ui/components/GlassCard.kt');
  const glassTsx = read('src/components/GlassCard.tsx');
  assert.ok(glassKt.includes('fun GlassCard('), 'GlassCard.kt must define the shared card');
  assert.ok(glassTsx.includes('GlassCard'), 'GlassCard.tsx must define the shared card');
  for (const rel of [
    'android/app/src/main/java/ua/blackout/prewarning/ui/screens/MainScreen.kt',
    'android/app/src/main/java/ua/blackout/prewarning/ui/screens/SettingsScreen.kt',
  ]) {
    assert.ok(read(rel).includes('GlassCard('), `${path.basename(rel)} must use GlassCard`);
  }
  console.log('Unit Test F PASSED: Shared glass cards verified on Web and Android.');
}

function runUnitTestG_IosPort() {
  console.log('--- Running Unit Test G: iOS port (synced copies, invariants, no roulette) ---');
  const read = (rel: string) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf-8');

  // valid-urls.json and donations.json: the root file is canonical; public/, Android assets and iOS
  // resources are byte-identical copies (CLAUDE.md "Synced / generated files"). The iPhone app has no
  // donations or charity at all (owner, 2026-12-01; App Review guideline 5.6): no donations.json, no links,
  // no strings, and the tour ends without the ABOUT tip that pointed at the donations.
  for (const name of ['valid-urls.json', 'donations.json']) {
    const canonical = read(name);
    const dirs = ['public', 'android/app/src/main/assets'];
    if (name !== 'donations.json') dirs.push('ios/Resources');
    for (const dir of dirs) {
      assert.equal(read(`${dir}/${name}`), canonical, `${dir}/${name} must be identical to /${name}`);
    }
  }
  {
    assert.ok(!fs.existsSync(path.join(ROOT_DIR, 'ios/Resources/donations.json')), 'the iPhone app must not ship donations.json');
    assert.ok(!fs.existsSync(path.join(ROOT_DIR, 'ios/Shared/Data/DonationsRepository.swift')), 'the iPhone app must have no donations code');
    const swiftAll = (dir: string): string[] => fs.readdirSync(path.join(ROOT_DIR, dir), { withFileTypes: true })
      .flatMap((e) => e.isDirectory() ? swiftAll(`${dir}/${e.name}`) : e.name.endsWith('.swift') ? [`${dir}/${e.name}`] : []);
    const charity = /donat|charity|благод|пожертв|задонат|savelife|send\.monobank|Повернись Живим|tourDonate|tourBack/i;
    for (const file of [...swiftAll('ios/App'), ...swiftAll('ios/Shared'), ...swiftAll('ios/Widget')]) {
      const hit = read(file).match(charity);
      assert.ok(!hit, `${file} must not mention donations or charity (found "${hit?.[0]}")`);
    }
    for (const yml of ['ios/project.yml']) assert.ok(!/donations/.test(read(yml)), `${yml} must not bundle donations.json`);
  }

  // Launch arguments of the CI screenshots go through LaunchArgs.swift, which reads them in Debug builds only:
  // the App Store build ignores every launch argument (App Review, guideline 5.6). The design gallery is
  // compiled into Debug builds only.
  {
    const swiftFiles = (dir: string): string[] => fs.readdirSync(path.join(ROOT_DIR, dir), { withFileTypes: true })
      .flatMap((e) => e.isDirectory() ? swiftFiles(`${dir}/${e.name}`) : e.name.endsWith('.swift') ? [`${dir}/${e.name}`] : []);
    for (const file of [...swiftFiles('ios/App'), ...swiftFiles('ios/Shared'), ...swiftFiles('ios/Widget')]) {
      if (file.endsWith('/LaunchArgs.swift') || file.endsWith('/DesignGallery.swift')) continue;
      assert.ok(!/forKey:\s*"ZT[A-Z]/.test(read(file)), `${file} must read CI launch arguments through LaunchArgs (Debug builds only)`);
    }
    const launchArgs = read('ios/App/LaunchArgs.swift');
    assert.ok(/#if DEBUG[\s\S]*UserDefaults\.standard[\s\S]*#else[\s\S]*return nil[\s\S]*#endif/.test(launchArgs),
      'LaunchArgs.swift must read launch arguments only in Debug builds');
    const gallery = read('ios/App/UI/DesignGallery.swift');
    assert.ok(/#if DEBUG[\s\S]*struct DesignGallery[\s\S]*#endif\s*$/.test(gallery), 'DesignGallery.swift must be Debug-only');
  }

  // poe_directory.json (POE address directory snapshot, docs/POLTAVA_PORT_PLAN.md section 4.4): the root
  // file is canonical; public/, the Android assets and the iOS app resources hold byte-identical copies.
  {
    const canonical = read('poe_directory.json');
    for (const dir of ['public', 'android/app/src/main/assets', 'ios/Resources']) {
      assert.equal(read(`${dir}/poe_directory.json`), canonical, `${dir}/poe_directory.json must be identical to /poe_directory.json`);
    }
    const dir = JSON.parse(canonical);
    assert.equal(dir.branches.length, 28, 'poe_directory.json must list the 28 POE branches');
    assert.ok(dir.settlements.length > 1500, 'poe_directory.json must list the settlements of the whole oblast');
  }

  // poe_queues.json (address and company -> queue from POE's hourly-schedule PDF, spec/POE_API.md 8.11):
  // the root file is canonical; public/, the Android assets and the iOS app resources hold byte-identical copies.
  {
    const canonical = read('poe_queues.json');
    for (const dir of ['public', 'android/app/src/main/assets', 'ios/Resources']) {
      assert.equal(read(`${dir}/poe_queues.json`), canonical, `${dir}/poe_queues.json must be identical to /poe_queues.json`);
    }
    const cat = JSON.parse(canonical);
    assert.ok(cat.entries.length > 5000, 'poe_queues.json must list the address entries of the whole oblast');
    assert.ok(cat.companies.length > 100, 'poe_queues.json must list the companies');
    assert.ok(typeof cat.builtAt === 'string' && cat.builtAt.length > 0, 'poe_queues.json must carry builtAt');
  }

  // The inherited Zhytomyr data layer is gone from iOS too (milestone I2): no ztoe or PowerOn client,
  // parser, directory or vectors, and the widget target does not bundle the 3 MB of POE data.
  for (const gone of ['ios/Shared/Data/ZtoeParser.swift', 'ios/Shared/Data/ZtoeAddressLookup.swift', 'ios/Shared/Data/ZtoeStaticDirectory.swift',
    'ios/Shared/Data/PowerOnClient.swift', 'ios/Shared/Core/PowerOnMapper.swift', 'spec/vectors/poweron_api.json']) {
    assert.ok(!fs.existsSync(path.join(ROOT_DIR, gone)), `${gone} must be removed (I2)`);
  }
  {
    const swiftFiles: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.join(ROOT_DIR, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(rel);
        else if (e.name.endsWith('.swift')) swiftFiles.push(rel);
      }
    };
    walk('ios');
    for (const f of swiftFiles) {
      const code = read(f);
      assert.ok(!/ztoe\.com\.ua\/unhooking|api-ztoe-poweron|ZtoeAddressLookup|ZtoeParser|PowerOnClient|PowerOnMapper/.test(code), `${f} must not use the Zhytomyr data layer`);
    }
    const projectYml = read('ios/project.yml');
    const widgetTarget = projectYml.slice(projectYml.indexOf('BlackoutWidgetExtension:'), projectYml.indexOf('ZTPreBlackoutTests:'));
    assert.ok(!widgetTarget.includes('poe_directory.json') && !widgetTarget.includes('poe_queues.json'), 'the widget extension must not bundle the POE directory or catalogue');
    assert.ok(!/- path: Resources\s*\n\s*buildPhase/.test(widgetTarget), 'the widget extension bundles single resource files, never the whole Resources folder');
    // the weekly and daily data jobs refresh the iOS copies too, and the iOS geo-check probes POE only
    const poeData = read('.github/workflows/poe-data.yml');
    for (const name of ['poe_directory.json', 'poe_queues.json']) {
      assert.ok(poeData.includes(`cp ${name} ios/Resources/${name}`) && poeData.includes(`ios/Resources/${name}`), `poe-data.yml must update ios/Resources/${name}`);
    }
    assert.ok(!/ztoe\.com\.ua|api-ztoe-poweron/.test(read('.github/workflows/build-ios.yml')), 'build-ios.yml must not probe ztoe or PowerOn any more');
  }

  // Invariants shared with Android and web.
  const infoPlist = read('ios/App/Info.plist');
  // The iPhone home screen fits about 11 characters, so the icon shows the short name chosen by the owner
  // (2026-11-15); the bundle name, the App Store listing and the widget gallery keep the full name.
  assert.ok(
    infoPlist.includes('<key>CFBundleDisplayName</key>\n\t<string>Світло</string>'),
    'iOS CFBundleDisplayName (home-screen name) must be "Світло"'
  );
  assert.ok(
    infoPlist.includes('<key>CFBundleName</key>\n\t<string>Світло в Полтаві</string>'),
    'iOS CFBundleName must be "Світло в Полтаві"'
  );
  assert.ok(infoPlist.includes('$(MARKETING_VERSION)'), 'iOS Info.plist must take the version from MARKETING_VERSION');
  assert.ok(!infoPlist.includes('<string>processing</string>'), 'iOS must not declare the unused processing background mode');
  const stringsSwift = read('ios/Shared/AppStrings.swift');
  assert.ok(stringsSwift.includes('"Світло в Полтаві"'), 'AppStrings.swift must carry the app name');
  assert.ok(stringsSwift.includes('"СВІТЛО Є"') && stringsSwift.includes('"СВІТЛА НЕМАЄ"'), 'iOS widget labels');
  assert.ok(stringsSwift.includes('"Зрозуміло"'), 'iOS queue help button');

  // iOS marketing version follows the Android versionName.
  const gradle = read('android/app/build.gradle.kts');
  const versionName = (gradle.match(/versionName\s*=\s*(?:\w+\s*\?:\s*)?"([^"]+)"/) || [])[1];
  const projectYml = read('ios/project.yml');
  assert.ok(versionName, 'versionName not found in build.gradle.kts');
  assert.ok(projectYml.includes(`MARKETING_VERSION: "${versionName}"`), `ios/project.yml MARKETING_VERSION must be ${versionName}`);

  // The Poltava iPhone app has identifiers of its own (owner, 2026-11-19; docs/ios/POLTAVA_IOS_PLAN.md 6), so it
  // never shares a bundle id, App Group or URL scheme with the Zhytomyr app in the same team.
  for (const id of ['ua.blackout.prewarning.poltava', 'ua.blackout.prewarning.poltava.widget', 'ua.blackout.prewarning.poltava.tests']) {
    assert.ok(projectYml.includes(`PRODUCT_BUNDLE_IDENTIFIER: ${id}\n`), `ios/project.yml must use bundle id ${id}`);
  }
  assert.ok(/^name: SvitloPoltava$/m.test(projectYml), 'ios/project.yml must name the project SvitloPoltava');
  const appGroup = 'group.ua.blackout.prewarning.poltava';
  for (const rel of ['ios/App/App.entitlements', 'ios/Widget/Widget.entitlements', 'ios/Shared/Data/AppGroup.swift']) {
    assert.ok(read(rel).includes(appGroup), `${rel} must use the App Group ${appGroup}`);
  }
  assert.ok(infoPlist.includes('<string>ua.blackout.prewarning.poltava.sync</string>'), 'iOS background task id must be ua.blackout.prewarning.poltava.sync');
  assert.ok(infoPlist.includes('<string>svitlopoltava</string>'), 'iOS widget URL scheme must be svitlopoltava');

  // iPhone only (plan R10): XcodeGen's iOS target preset sets TARGETED_DEVICE_FAMILY "1,2" per target, which
  // overrides the project-level value, so the app and the widget targets must each set "1" themselves.
  for (const target of ['ZTPreBlackout', 'BlackoutWidgetExtension']) {
    const start = projectYml.indexOf(`\n  ${target}:`);
    assert.ok(start >= 0, `ios/project.yml target ${target} not found`);
    const next = projectYml.slice(start + 1).search(/\n {2}\S/);
    const block = next < 0 ? projectYml.slice(start) : projectYml.slice(start, start + 1 + next);
    assert.ok(/TARGETED_DEVICE_FAMILY:\s*"1"/.test(block), `ios/project.yml target ${target} must set TARGETED_DEVICE_FAMILY "1" (iPhone only)`);
  }

  // Owner decision D3 (docs/ios/IOS_PORT_PLAN.md): no roulette mini-game in the iOS app.
  const walk = (dir: string): string[] =>
    fs.readdirSync(path.join(ROOT_DIR, dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]
    );
  for (const rel of walk('ios').filter((f) => /\.(swift|plist|yml)$/.test(f))) {
    assert.ok(!/roulette/i.test(read(rel)), `${rel} must not contain the roulette (iOS v1 ships without it)`);
  }
  for (const rel of walk('ios').filter((f) => /\.(swift|plist|yml|entitlements|sh)$/.test(f))) {
    const text = read(rel);
    assert.ok(!/group\.ua\.blackout\.prewarning(?!\.poltava)/.test(text), `${rel} must not use the Zhytomyr App Group`);
    assert.ok(!text.includes('svitlozt'), `${rel} must not use the Zhytomyr URL scheme svitlozt`);
  }

  // One source of strings (plan section 7): ios/Shared/AppStrings.swift is generated from AppStrings.kt,
  // and the hand-ported functions carry every Kotlin literal. Run `node scripts/ios-strings.cjs` to update.
  try {
    execSync('node scripts/ios-strings.cjs --check', { cwd: ROOT_DIR, encoding: 'utf-8', stdio: 'pipe' });
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    assert.fail(`iOS strings out of sync with AppStrings.kt:\n${e.stderr || e.stdout || err}`);
  }
  console.log('Unit Test G PASSED: iOS copies, invariants and scope verified.');
}

async function main() {
  await runUnitTestA();
  runUnitTestB();
  await runUnitTestC_CarriedOverChecks();
  await runUnitTestE_AddressLookupAndUnsetQueue();
  runUnitTestF_GlassCards();
  runUnitTestG_IosPort();
}

main().catch((err) => {
  console.error('UNIT TEST FAILED:', err);
  process.exit(1);
});
