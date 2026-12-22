// Project Phoenix — Remote Auto-Updating OLED Widget Core (loaded by phoenix-widget.js)
// Edits pushed to GitHub Pages take effect automatically on iPhone without re-pasting.

const API_URL = 'https://phoenix-push.muhannedausama-us.workers.dev/widget/summary';
const APP_URL = 'https://dragofreeze2.github.io/project-phoenix/';
const NATIVE_APP_SCHEME_URL = 'phoenix://open';

function getWidgetTapUrl() {
  return NATIVE_APP_SCHEME_URL;
}
const CACHE_FILENAME = 'phoenix-widget-cache-v1.json';

const COLOR_BG = new Color('#000000');
const COLOR_DIVIDER = new Color('#ffffff', 0.12);
const COLOR_AMBER = new Color('#f59e0b');
const COLOR_GOLD = new Color('#fbbf24');
const COLOR_EMERALD = new Color('#34d399');
const COLOR_EMERALD_BG = new Color('#10b981', 0.18);
const COLOR_URGENT = new Color('#fb7185');
const COLOR_URGENT_BG = new Color('#ef4444', 0.22);
const COLOR_ZINC_BG = new Color('#27272a');
const COLOR_WHITE = new Color('#ffffff');
const COLOR_MUTED = new Color('#a1a1aa');
const COLOR_DIM = new Color('#71717a');

function getCachePath(fm) {
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILENAME);
}

function readCachedData() {
  try {
    const fm = FileManager.local();
    const path = getCachePath(fm);
    if (!fm.fileExists(path)) return null;
    const raw = fm.readString(path);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeCachedData(data) {
  try {
    const fm = FileManager.local();
    const path = getCachePath(fm);
    fm.writeString(path, JSON.stringify(data));
  } catch {
    // Ignore local cache write errors
  }
}

async function loadSummary() {
  try {
    const req = new Request(`${API_URL}?t=${Math.floor(Date.now() / 60000)}`);
    req.timeoutInterval = 8;
    req.headers = { 'Cache-Control': 'no-cache' };
    const data = await req.loadJSON();
    if (data && typeof data === 'object') {
      writeCachedData(data);
      return { data, offline: false };
    }
  } catch {
    // Fall back to cached snapshot when offline
  }

  const cached = readCachedData();
  if (cached && typeof cached === 'object') {
    return { data: cached, offline: true };
  }

  return {
    data: {
      erbilDate: 'Erbil',
      nextPrayer: null,
      nextClass: null,
      nextDeadline: null,
      weather: null,
      appUrl: APP_URL,
      updatedAt: Date.now(),
    },
    offline: true,
  };
}

const IQAMA_OFFSETS_MIN = {
  fajr: 20,
  dhuhr: 15,
  asr: 15,
  maghrib: 10,
  isha: 15,
};
const IQAMA_STATE_FILENAME = 'phoenix-widget-iqama-v1.json';

function readIqamaState() {
  try {
    const fm = FileManager.local();
    const path = fm.joinPath(fm.documentsDirectory(), IQAMA_STATE_FILENAME);
    if (!fm.fileExists(path)) return null;
    const raw = fm.readString(path);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeIqamaState(state) {
  try {
    const fm = FileManager.local();
    const path = fm.joinPath(fm.documentsDirectory(), IQAMA_STATE_FILENAME);
    fm.writeString(path, JSON.stringify(state));
  } catch {
    // Ignore local cache write errors
  }
}

function getIqamaInfo(prayer) {
  if (!prayer || typeof prayer.name !== 'string' || typeof prayer.time !== 'string') return null;
  const key = prayer.name.toLowerCase().trim();
  const offsetMin = IQAMA_OFFSETS_MIN[key];
  if (!offsetMin) return null;
  const match = prayer.time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const totalMin = (Number(match[1]) * 60 + Number(match[2]) + offsetMin) % (24 * 60);
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return { offsetMin, time: `${hh}:${mm}` };
}

function resolveDisplayPrayer(data) {
  const now = Date.now();
  const prayer = data && data.nextPrayer;
  const prayerTarget = getPrayerTargetDate(data);

  // 1. If the Worker explicitly reports an active Iqama window, honor it directly
  if (prayer && prayer.isIqama && prayerTarget && prayerTarget.getTime() > now) {
    return {
      name: prayer.name,
      displayTime: prayer.iqamaTime || prayer.time,
      adhanTime: prayer.adhanTime || null,
      iqamaTime: prayer.iqamaTime || prayer.time,
      targetDate: prayerTarget,
      inText: prayer.inText,
      isIqama: true,
    };
  }

  // 2. If we have a saved obligatory prayer whose Adhan passed and Iqama is still active, stay on it
  const saved = readIqamaState();
  if (
    saved &&
    typeof saved.adhanMs === 'number' &&
    typeof saved.iqamaMs === 'number' &&
    now >= saved.adhanMs &&
    now < saved.iqamaMs
  ) {
    const minsLeft = Math.max(1, Math.ceil((saved.iqamaMs - now) / 60000));
    return {
      name: saved.name,
      displayTime: saved.iqamaTime,
      adhanTime: saved.adhanTime,
      iqamaTime: saved.iqamaTime,
      targetDate: new Date(saved.iqamaMs),
      inText: `in ${minsLeft}m`,
      isIqama: true,
    };
  }

  if (!prayer) return null;

  const iqama = getIqamaInfo(prayer);
  // 3. If the current payload's prayer itself just passed Adhan but is still within its Iqama window
  if (prayerTarget && iqama) {
    const adhanMs = prayerTarget.getTime();
    const iqamaMs = adhanMs + iqama.offsetMin * 60 * 1000;
    if (now >= adhanMs && now < iqamaMs) {
      const minsLeft = Math.max(1, Math.ceil((iqamaMs - now) / 60000));
      return {
        name: prayer.name,
        displayTime: iqama.time,
        adhanTime: prayer.time,
        iqamaTime: iqama.time,
        targetDate: new Date(iqamaMs),
        inText: `in ${minsLeft}m`,
        isIqama: true,
      };
    }
    // Persist upcoming obligatory prayer so we stay on it through its Iqama window after Adhan passes
    if (adhanMs > now) {
      writeIqamaState({
        name: prayer.name,
        adhanTime: prayer.time,
        iqamaTime: iqama.time,
        adhanMs,
        iqamaMs,
      });
    }
  }

  return {
    name: prayer.name,
    displayTime: prayer.time,
    adhanTime: prayer.time,
    iqamaTime: iqama ? iqama.time : null,
    targetDate: prayerTarget,
    inText: prayer.inText,
    isIqama: false,
  };
}

function getPrayerTargetDate(data) {
  const prayer = data && data.nextPrayer;
  if (!prayer || typeof prayer.minutesUntil !== 'number') return null;
  const baseMs = typeof data.updatedAt === 'number' && data.updatedAt > 0 ? data.updatedAt : Date.now();
  // Round to the nearest minute so the native iOS countdown aligns cleanly with the prayer clock
  const targetMs = Math.round((baseMs + prayer.minutesUntil * 60 * 1000) / 60000) * 60000;
  return new Date(targetMs);
}

function computeRefreshAfterDate(data) {
  const now = Date.now();
  const fiveMin = now + 5 * 60 * 1000;
  const display = resolveDisplayPrayer(data);
  if (display && display.targetDate) {
    const afterTarget = display.targetDate.getTime() + 15 * 1000;
    if (afterTarget > now + 30 * 1000 && afterTarget < fiveMin) {
      return new Date(afterTarget);
    }
  }
  return new Date(fiveMin);
}

function addLiveCountdown(parent, targetDate, fallbackText, font, color, minScale) {
  if (targetDate) {
    if (targetDate.getTime() <= Date.now()) {
      const nowTxt = parent.addText('Now');
      nowTxt.font = font;
      nowTxt.textColor = color;
      nowTxt.lineLimit = 1;
      if (minScale) nowTxt.minimumScaleFactor = minScale;
      return nowTxt;
    }
    const d = parent.addDate(targetDate);
    d.applyRelativeStyle();
    d.font = font;
    d.textColor = color;
    d.lineLimit = 1;
    if (minScale) d.minimumScaleFactor = minScale;
    return d;
  }
  const t = parent.addText(fallbackText || '');
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  if (minScale) t.minimumScaleFactor = minScale;
  return t;
}

function truncateText(text, maxLen) {
  if (!text || typeof text !== 'string') return '';
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trim()}…`;
}

function formatClassSlot(nextClass, compact) {
  if (!nextClass) return 'No upcoming class';
  const dayPart = nextClass.isToday ? (compact ? '' : 'Today ') : `${nextClass.day} `;
  const roomPart = nextClass.room ? ` · ${nextClass.room}` : '';
  return `${nextClass.code} · ${dayPart}${nextClass.startTime}${roomPart}`;
}

function buildLockScreenWidget(data) {
  const w = new ListWidget();
  w.url = getWidgetTapUrl(data);
  w.refreshAfterDate = computeRefreshAfterDate(data);
  w.setPadding(2, 4, 2, 4);

  const display = resolveDisplayPrayer(data);
  if (display) {
    const line1Row = w.addStack();
    line1Row.layoutHorizontally();
    line1Row.centerAlignContent();
    const prefixText = display.isIqama
      ? `${display.name} Iqama ${display.displayTime} · `
      : `${display.name} ${display.displayTime}${display.iqamaTime ? ` (${display.iqamaTime})` : ''} · `;
    const pPrefix = line1Row.addText(prefixText);
    pPrefix.font = Font.boldSystemFont(13);
    pPrefix.textColor = COLOR_WHITE;
    pPrefix.lineLimit = 1;
    pPrefix.minimumScaleFactor = 0.72;
    addLiveCountdown(line1Row, display.targetDate, display.inText, Font.boldSystemFont(13), COLOR_WHITE, 0.7);
  } else {
    const line1 = w.addText(`Phoenix · ${data.erbilDate || 'Erbil'}`);
    line1.font = Font.boldSystemFont(13);
    line1.textColor = COLOR_WHITE;
    line1.lineLimit = 1;
    line1.minimumScaleFactor = 0.8;
  }

  w.addSpacer(2);

  const line2Text = data.nextClass
    ? formatClassSlot(data.nextClass, true)
    : data.weather
      ? `Erbil · ${data.weather.tempC}°C ${data.weather.label}`
      : 'UKH · All clear';
  const line2 = w.addText(line2Text);
  line2.font = Font.mediumSystemFont(11.5);
  line2.textColor = new Color('#ffffff', 0.88);
  line2.lineLimit = 1;
  line2.minimumScaleFactor = 0.8;

  w.addSpacer(1);

  const deadline = data.nextDeadline;
  const line3Text = deadline
    ? `Due: ${truncateText(deadline.title, 18)} · ${deadline.inText}`
    : data.weather
      ? `Erbil · ${data.weather.tempC}°C · ${data.weather.label}`
      : 'No urgent deadlines';
  const line3 = w.addText(line3Text);
  line3.font = Font.regularSystemFont(11);
  line3.textColor = new Color('#ffffff', 0.72);
  line3.lineLimit = 1;
  line3.minimumScaleFactor = 0.8;

  return w;
}

function addHorizontalDivider(parent) {
  const line = parent.addStack();
  line.backgroundColor = COLOR_DIVIDER;
  line.size = new Size(0, 1);
  line.addSpacer();
}

function buildSmallWidget(data, offline) {
  const w = new ListWidget();
  w.backgroundColor = COLOR_BG;
  w.url = getWidgetTapUrl(data);
  w.refreshAfterDate = computeRefreshAfterDate(data);
  w.setPadding(13, 14, 13, 14);

  // Top row: amber dot + PHOENIX + live Erbil temp
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();

  const dot = header.addText('●');
  dot.font = Font.boldSystemFont(8);
  dot.textColor = COLOR_AMBER;
  header.addSpacer(4);

  const brand = header.addText('PHOENIX');
  brand.font = Font.boldSystemFont(10);
  brand.textColor = COLOR_MUTED;
  brand.lineLimit = 1;

  header.addSpacer();

  const rightLabel =
    data.weather && typeof data.weather.tempC === 'number'
      ? `${data.weather.tempC}°C`
      : offline
        ? 'OFF'
        : 'ERB';
  const temp = header.addText(rightLabel);
  temp.font = Font.semiboldSystemFont(10.5);
  temp.textColor = COLOR_MUTED;
  temp.lineLimit = 1;

  w.addSpacer(8);

  // Emerald Next Prayer hero
  const display = resolveDisplayPrayer(data);
  if (display) {
    const pHeader = w.addStack();
    pHeader.layoutHorizontally();
    pHeader.centerAlignContent();

    const pName = pHeader.addText(display.isIqama ? `${display.name} Iqama` : display.name);
    pName.font = Font.boldSystemFont(13);
    pName.textColor = display.isIqama ? COLOR_GOLD : COLOR_EMERALD;
    pName.lineLimit = 1;
    pName.minimumScaleFactor = 0.8;

    if (!display.isIqama && display.iqamaTime) {
      pHeader.addSpacer();
      const iqTxt = pHeader.addText(`Iq ${display.iqamaTime}`);
      iqTxt.font = Font.semiboldSystemFont(10);
      iqTxt.textColor = COLOR_MUTED;
      iqTxt.lineLimit = 1;
    }

    const pRow = w.addStack();
    pRow.layoutHorizontally();
    pRow.bottomAlignContent();

    const pTime = pRow.addText(display.displayTime);
    pTime.font = Font.boldSystemFont(24);
    pTime.textColor = COLOR_WHITE;
    pTime.lineLimit = 1;
    pTime.minimumScaleFactor = 0.8;

    pRow.addSpacer(5);

    addLiveCountdown(
      pRow,
      display.targetDate,
      display.inText,
      Font.semiboldSystemFont(10.5),
      display.isIqama ? COLOR_GOLD : COLOR_EMERALD,
      0.7
    );
  } else {
    const fallback = w.addText(data.erbilDate || 'Erbil');
    fallback.font = Font.boldSystemFont(16);
    fallback.textColor = COLOR_WHITE;
    fallback.lineLimit = 1;
  }

  w.addSpacer(8);
  addHorizontalDivider(w);
  w.addSpacer(8);

  // Bottom: urgent Moodle deadline if <=48h, otherwise Next UKH Class
  const deadline = data.nextDeadline;
  if (deadline && deadline.isUrgent) {
    const badgeRow = w.addStack();
    badgeRow.layoutHorizontally();
    badgeRow.centerAlignContent();

    const tag = badgeRow.addText('DUE');
    tag.font = Font.boldSystemFont(9.5);
    tag.textColor = COLOR_URGENT;

    badgeRow.addSpacer();

    const dueIn = badgeRow.addText(deadline.inText);
    dueIn.font = Font.boldSystemFont(9.5);
    dueIn.textColor = COLOR_URGENT;

    w.addSpacer(2);

    const dTitle = w.addText(truncateText(deadline.title, 26));
    dTitle.font = Font.semiboldSystemFont(11.5);
    dTitle.textColor = COLOR_WHITE;
    dTitle.lineLimit = 2;
    dTitle.minimumScaleFactor = 0.85;
  } else if (data.nextClass) {
    const cCode = w.addText(
      `${data.nextClass.code} · ${data.nextClass.isToday ? 'Today' : data.nextClass.day}`
    );
    cCode.font = Font.boldSystemFont(11);
    cCode.textColor = COLOR_GOLD;
    cCode.lineLimit = 1;

    w.addSpacer(2);

    const cDetail = w.addText(`${data.nextClass.startTime} · Room ${data.nextClass.room}`);
    cDetail.font = Font.mediumSystemFont(11);
    cDetail.textColor = COLOR_MUTED;
    cDetail.lineLimit = 1;
    cDetail.minimumScaleFactor = 0.85;
  } else {
    const clearText = w.addText('All clear today');
    clearText.font = Font.mediumSystemFont(11.5);
    clearText.textColor = COLOR_MUTED;
    clearText.lineLimit = 1;
  }

  w.addSpacer();
  return w;
}

function buildMediumWidget(data, offline) {
  const w = new ListWidget();
  w.backgroundColor = COLOR_BG;
  w.url = getWidgetTapUrl(data);
  w.refreshAfterDate = computeRefreshAfterDate(data);
  w.setPadding(14, 16, 14, 16);

  const root = w.addStack();
  root.layoutHorizontally();
  root.topAlignContent();

  // LEFT COLUMN — Phoenix · Erbil · Weather · Next Prayer
  const left = root.addStack();
  left.layoutVertically();
  left.size = new Size(138, 0);

  const brandRow = left.addStack();
  brandRow.layoutHorizontally();
  brandRow.centerAlignContent();

  const dot = brandRow.addText('●');
  dot.font = Font.boldSystemFont(8);
  dot.textColor = COLOR_AMBER;
  brandRow.addSpacer(4);

  const brandLabel = brandRow.addText('PHOENIX · ERBIL');
  brandLabel.font = Font.boldSystemFont(9.5);
  brandLabel.textColor = COLOR_MUTED;
  brandLabel.lineLimit = 1;
  brandLabel.minimumScaleFactor = 0.8;

  left.addSpacer(3);

  const metaParts = [];
  if (data.erbilDate) metaParts.push(data.erbilDate);
  if (data.weather && typeof data.weather.tempC === 'number') {
    metaParts.push(`${data.weather.tempC}°C`);
  } else if (offline) {
    metaParts.push('Cached');
  }
  const metaLine = left.addText(metaParts.join(' · ') || 'Erbil');
  metaLine.font = Font.mediumSystemFont(11);
  metaLine.textColor = COLOR_DIM;
  metaLine.lineLimit = 1;
  metaLine.minimumScaleFactor = 0.8;

  left.addSpacer(10);

  const display = resolveDisplayPrayer(data);
  if (display) {
    const pHeader = left.addStack();
    pHeader.layoutHorizontally();
    pHeader.centerAlignContent();

    const pName = pHeader.addText(
      display.isIqama ? `${display.name.toUpperCase()} IQAMA` : display.name.toUpperCase()
    );
    pName.font = Font.boldSystemFont(11);
    pName.textColor = display.isIqama ? COLOR_GOLD : COLOR_EMERALD;
    pName.lineLimit = 1;
    pName.minimumScaleFactor = 0.8;

    if (!display.isIqama && display.iqamaTime) {
      pHeader.addSpacer(6);
      const iqTxt = pHeader.addText(`IQ ${display.iqamaTime}`);
      iqTxt.font = Font.semiboldSystemFont(10);
      iqTxt.textColor = COLOR_MUTED;
      iqTxt.lineLimit = 1;
      iqTxt.minimumScaleFactor = 0.8;
    }

    left.addSpacer(1);

    const pTime = left.addText(display.displayTime);
    pTime.font = Font.boldSystemFont(28);
    pTime.textColor = COLOR_WHITE;
    pTime.lineLimit = 1;
    pTime.minimumScaleFactor = 0.8;

    left.addSpacer(5);

    const pill = left.addStack();
    pill.layoutHorizontally();
    pill.centerAlignContent();
    pill.backgroundColor = COLOR_EMERALD_BG;
    pill.cornerRadius = 999;
    pill.setPadding(3, 8, 3, 8);

    addLiveCountdown(
      pill,
      display.targetDate,
      display.inText,
      Font.boldSystemFont(10.5),
      display.isIqama ? COLOR_GOLD : COLOR_EMERALD,
      0.75
    );
  } else {
    const noPrayer = left.addText('Prayer times');
    noPrayer.font = Font.boldSystemFont(15);
    noPrayer.textColor = COLOR_WHITE;
    const sub = left.addText('Unavailable offline');
    sub.font = Font.regularSystemFont(11);
    sub.textColor = COLOR_DIM;
  }

  left.addSpacer();

  // VERTICAL DIVIDER
  root.addSpacer(12);
  const vDiv = root.addStack();
  vDiv.backgroundColor = COLOR_DIVIDER;
  vDiv.size = new Size(1, 118);
  root.addSpacer(12);

  // RIGHT COLUMN — Next UKH Class + Nearest Moodle Deadline
  const right = root.addStack();
  right.layoutVertically();

  // Block 1: Next UKH Class
  const classLabel = right.addText('NEXT UKH CLASS');
  classLabel.font = Font.boldSystemFont(9.5);
  classLabel.textColor = COLOR_DIM;
  classLabel.lineLimit = 1;

  right.addSpacer(3);

  if (data.nextClass) {
    const cTop = right.addText(formatClassSlot(data.nextClass, false));
    cTop.font = Font.boldSystemFont(12.5);
    cTop.textColor = COLOR_GOLD;
    cTop.lineLimit = 1;
    cTop.minimumScaleFactor = 0.8;

    right.addSpacer(2);

    const cName = right.addText(truncateText(data.nextClass.name, 34));
    cName.font = Font.regularSystemFont(11);
    cName.textColor = COLOR_MUTED;
    cName.lineLimit = 1;
    cName.minimumScaleFactor = 0.85;
  } else {
    const cNone = right.addText('No classes scheduled');
    cNone.font = Font.mediumSystemFont(12);
    cNone.textColor = COLOR_MUTED;
    cNone.lineLimit = 1;
  }

  right.addSpacer(10);
  addHorizontalDivider(right);
  right.addSpacer(9);

  // Block 2: Nearest Moodle Deadline
  const deadlineHeader = right.addStack();
  deadlineHeader.layoutHorizontally();
  deadlineHeader.centerAlignContent();

  const dLabel = deadlineHeader.addText('MOODLE DEADLINE');
  dLabel.font = Font.boldSystemFont(9.5);
  dLabel.textColor = COLOR_DIM;
  dLabel.lineLimit = 1;

  deadlineHeader.addSpacer();

  const deadline = data.nextDeadline;
  if (deadline) {
    const badge = deadlineHeader.addStack();
    badge.backgroundColor = deadline.isUrgent ? COLOR_URGENT_BG : COLOR_ZINC_BG;
    badge.cornerRadius = 999;
    badge.setPadding(2, 6, 2, 6);

    const badgeTxt = badge.addText(deadline.inText);
    badgeTxt.font = Font.boldSystemFont(9.5);
    badgeTxt.textColor = deadline.isUrgent ? COLOR_URGENT : COLOR_MUTED;
    badgeTxt.lineLimit = 1;

    right.addSpacer(3);

    const dTitle = right.addText(truncateText(deadline.title, 44));
    dTitle.font = Font.semiboldSystemFont(12);
    dTitle.textColor = COLOR_WHITE;
    dTitle.lineLimit = 2;
    dTitle.minimumScaleFactor = 0.85;
  } else {
    right.addSpacer(3);
    const dNone = right.addText('No upcoming deadlines');
    dNone.font = Font.mediumSystemFont(11.5);
    dNone.textColor = COLOR_MUTED;
    dNone.lineLimit = 1;
  }

  right.addSpacer();
  return w;
}

async function run() {
  const qp = (typeof args !== 'undefined' && args && args.queryParameters) ? args.queryParameters : {};
  if (!config.runsInWidget && qp.open === 'pwa') {
    const wv = new WebView();
    await wv.loadURL(APP_URL);
    await wv.present(true);
    Script.complete();
    return;
  }

  const { data, offline } = await loadSummary();
  const family = config.widgetFamily || 'medium';

  let widget;
  if (family === 'accessoryRectangular') {
    widget = buildLockScreenWidget(data);
  } else if (family === 'small') {
    widget = buildSmallWidget(data, offline);
  } else {
    widget = buildMediumWidget(data, offline);
  }

  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentMedium();
  }

  Script.complete();
}

module.exports = { run };
