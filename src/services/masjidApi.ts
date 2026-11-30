export interface SurahMeta {
  number: number;
  nameAr: string;
  nameEn: string;
  ayahs: number;
  revelation: 'Meccan' | 'Medinan';
  startPage: number;
  juz: number;
}

export interface JuzMeta {
  juz: number;
  startPage: number;
  surah: number;
  ayah: number;
  openingAr: string;
}

export type TajweedRule = 'ghunnah' | 'madd' | 'madd-long' | 'qalqalah' | 'ikhfa' | 'silent';

export interface TajweedSegment {
  text: string;
  rule?: TajweedRule;
}

export interface MushafAyah {
  number: number; // global 1..6236
  numberInSurah: number;
  surahNumber: number;
  surahNameAr: string;
  surahNameEn: string;
  juz: number;
  hizbQuarter: number;
  page: number;
  rawTajweed: string;
  plainArabic: string;
  segments: TajweedSegment[];
}

export interface MushafPageData {
  page: number;
  juz: number;
  hizb: number;
  primarySurahNumber: number;
  primarySurahNameEn: string;
  primarySurahNameAr: string;
  ayahs: MushafAyah[];
}

export interface HadithCollectionMeta {
  slug: 'bukhari' | 'muslim' | 'abudawud' | 'tirmidhi' | 'nasai' | 'ibnmajah';
  editionAr: string;
  titleAr: string;
  subtitleAr: string;
  accent: string;
}

export interface HadithSectionMeta {
  number: number;
  titleAr: string;
  firstHadith: number;
  lastHadith: number;
}

export interface ArabicHadithItem {
  hadithNumber: number;
  arabicNumber: number;
  text: string;
}

export interface AzkarItem {
  id: string;
  textAr: string;
  targetCount: number;
  noteAr?: string;
}

export interface AzkarCategory {
  id: 'morning' | 'evening' | 'after-prayer' | 'sleep';
  titleAr: string;
  subtitleAr: string;
  items: AzkarItem[];
}

/** Complete 114-Surah catalog with exact standard Madani Mushaf start pages (1..604). */
const RAW_SURAHS: Array<[number, string, string, number, 'Meccan' | 'Medinan', number, number]> = [
  [1, 'الفاتحة', 'Al-Fatihah', 7, 'Meccan', 1, 1],
  [2, 'البقرة', 'Al-Baqarah', 286, 'Medinan', 2, 1],
  [3, 'آل عمران', "Ali 'Imran", 200, 'Medinan', 50, 3],
  [4, 'النساء', 'An-Nisa', 176, 'Medinan', 77, 4],
  [5, 'المائدة', "Al-Ma'idah", 120, 'Medinan', 106, 6],
  [6, 'الأنعام', "Al-An'am", 165, 'Meccan', 128, 7],
  [7, 'الأعراف', "Al-A'raf", 206, 'Meccan', 151, 8],
  [8, 'الأنفال', 'Al-Anfal', 75, 'Medinan', 177, 9],
  [9, 'التوبة', 'At-Tawbah', 129, 'Medinan', 187, 10],
  [10, 'يونس', 'Yunus', 109, 'Meccan', 208, 11],
  [11, 'هود', 'Hud', 123, 'Meccan', 221, 11],
  [12, 'يوسف', 'Yusuf', 111, 'Meccan', 235, 12],
  [13, 'الرعد', "Ar-Ra'd", 43, 'Medinan', 249, 13],
  [14, 'إبراهيم', 'Ibrahim', 52, 'Meccan', 255, 13],
  [15, 'الحجر', 'Al-Hijr', 99, 'Meccan', 262, 14],
  [16, 'النحل', 'An-Nahl', 128, 'Meccan', 267, 14],
  [17, 'الإسراء', 'Al-Isra', 111, 'Meccan', 282, 15],
  [18, 'الكهف', 'Al-Kahf', 110, 'Meccan', 293, 15],
  [19, 'مريم', 'Maryam', 98, 'Meccan', 305, 16],
  [20, 'طه', 'Taha', 135, 'Meccan', 312, 16],
  [21, 'الأنبياء', 'Al-Anbiya', 112, 'Meccan', 322, 17],
  [22, 'الحج', 'Al-Hajj', 78, 'Medinan', 332, 17],
  [23, 'المؤمنون', "Al-Mu'minun", 118, 'Meccan', 342, 18],
  [24, 'النور', 'An-Nur', 64, 'Medinan', 350, 18],
  [25, 'الفرقان', 'Al-Furqan', 77, 'Meccan', 359, 18],
  [26, 'الشعراء', "Ash-Shu'ara", 227, 'Meccan', 367, 19],
  [27, 'النمل', 'An-Naml', 93, 'Meccan', 377, 19],
  [28, 'القصص', 'Al-Qasas', 88, 'Meccan', 385, 20],
  [29, 'العنكبوت', 'Al-Ankabut', 69, 'Meccan', 396, 20],
  [30, 'الروم', 'Ar-Rum', 60, 'Meccan', 404, 21],
  [31, 'لقمان', 'Luqman', 34, 'Meccan', 411, 21],
  [32, 'السجدة', 'As-Sajdah', 30, 'Meccan', 415, 21],
  [33, 'الأحزاب', 'Al-Ahzab', 73, 'Medinan', 418, 21],
  [34, 'سبأ', 'Saba', 54, 'Meccan', 428, 22],
  [35, 'فاطر', 'Fatir', 45, 'Meccan', 434, 22],
  [36, 'يس', 'Ya-Sin', 83, 'Meccan', 440, 22],
  [37, 'الصافات', 'As-Saffat', 182, 'Meccan', 446, 23],
  [38, 'ص', 'Sad', 88, 'Meccan', 453, 23],
  [39, 'الزمر', 'Az-Zumar', 75, 'Meccan', 458, 23],
  [40, 'غافر', 'Ghafir', 85, 'Meccan', 467, 24],
  [41, 'فصلت', 'Fussilat', 54, 'Meccan', 477, 24],
  [42, 'الشورى', 'Ash-Shura', 53, 'Meccan', 483, 25],
  [43, 'الزخرف', 'Az-Zukhruf', 89, 'Meccan', 489, 25],
  [44, 'الدخان', 'Ad-Dukhan', 59, 'Meccan', 496, 25],
  [45, 'الجاثية', 'Al-Jathiyah', 37, 'Meccan', 499, 25],
  [46, 'الأحقاف', 'Al-Ahqaf', 35, 'Meccan', 502, 26],
  [47, 'محمد', 'Muhammad', 38, 'Medinan', 507, 26],
  [48, 'الفتح', 'Al-Fath', 29, 'Medinan', 511, 26],
  [49, 'الحجرات', 'Al-Hujurat', 18, 'Medinan', 515, 26],
  [50, 'ق', 'Qaf', 45, 'Meccan', 518, 26],
  [51, 'الذاريات', 'Adh-Dhariyat', 60, 'Meccan', 520, 26],
  [52, 'الطور', 'At-Tur', 49, 'Meccan', 523, 27],
  [53, 'النجم', 'An-Najm', 62, 'Meccan', 526, 27],
  [54, 'القمر', 'Al-Qamar', 55, 'Meccan', 528, 27],
  [55, 'الرحمن', 'Ar-Rahman', 78, 'Medinan', 531, 27],
  [56, 'الواقعة', "Al-Waqi'ah", 96, 'Meccan', 534, 27],
  [57, 'الحديد', 'Al-Hadid', 29, 'Medinan', 537, 27],
  [58, 'المجادلة', 'Al-Mujadila', 22, 'Medinan', 542, 28],
  [59, 'الحشر', 'Al-Hashr', 24, 'Medinan', 545, 28],
  [60, 'الممتحنة', 'Al-Mumtahanah', 13, 'Medinan', 549, 28],
  [61, 'الصف', 'As-Saf', 14, 'Medinan', 551, 28],
  [62, 'الجمعة', "Al-Jumu'ah", 11, 'Medinan', 553, 28],
  [63, 'المنافقون', 'Al-Munafiqun', 11, 'Medinan', 554, 28],
  [64, 'التغابن', 'At-Taghabun', 18, 'Medinan', 556, 28],
  [65, 'الطلاق', 'At-Talaq', 12, 'Medinan', 558, 28],
  [66, 'التحريم', 'At-Tahrim', 12, 'Medinan', 560, 28],
  [67, 'الملك', 'Al-Mulk', 30, 'Meccan', 562, 29],
  [68, 'القلم', 'Al-Qalam', 52, 'Meccan', 564, 29],
  [69, 'الحاقة', 'Al-Haqqah', 52, 'Meccan', 566, 29],
  [70, 'المعارج', "Al-Ma'arij", 44, 'Meccan', 568, 29],
  [71, 'نوح', 'Nuh', 28, 'Meccan', 570, 29],
  [72, 'الجن', 'Al-Jinn', 28, 'Meccan', 572, 29],
  [73, 'المزمل', 'Al-Muzzammil', 20, 'Meccan', 574, 29],
  [74, 'المدثر', 'Al-Muddaththir', 56, 'Meccan', 575, 29],
  [75, 'القيامة', 'Al-Qiyamah', 40, 'Meccan', 577, 29],
  [76, 'الإنسان', 'Al-Insan', 31, 'Medinan', 578, 29],
  [77, 'المرسلات', 'Al-Mursalat', 50, 'Meccan', 580, 29],
  [78, 'النبأ', 'An-Naba', 40, 'Meccan', 582, 30],
  [79, 'النازعات', "An-Nazi'at", 46, 'Meccan', 583, 30],
  [80, 'عبس', 'Abasa', 42, 'Meccan', 585, 30],
  [81, 'التكوير', 'At-Takwir', 29, 'Meccan', 586, 30],
  [82, 'الانفطار', 'Al-Infitar', 19, 'Meccan', 587, 30],
  [83, 'المطففين', 'Al-Mutaffifin', 36, 'Meccan', 587, 30],
  [84, 'الانشقاق', 'Al-Inshiqaq', 25, 'Meccan', 589, 30],
  [85, 'البروج', 'Al-Buruj', 22, 'Meccan', 590, 30],
  [86, 'الطارق', 'At-Tariq', 17, 'Meccan', 591, 30],
  [87, 'الأعلى', "Al-A'la", 19, 'Meccan', 591, 30],
  [88, 'الغاشية', 'Al-Ghashiyah', 26, 'Meccan', 592, 30],
  [89, 'الفجر', 'Al-Fajr', 30, 'Meccan', 593, 30],
  [90, 'البلد', 'Al-Balad', 20, 'Meccan', 594, 30],
  [91, 'الشمس', 'Ash-Shams', 15, 'Meccan', 595, 30],
  [92, 'الليل', 'Al-Layl', 21, 'Meccan', 595, 30],
  [93, 'الضحى', 'Ad-Duhaa', 11, 'Meccan', 596, 30],
  [94, 'الشرح', 'Ash-Sharh', 8, 'Meccan', 596, 30],
  [95, 'التين', 'At-Tin', 8, 'Meccan', 597, 30],
  [96, 'العلق', 'Al-Alaq', 19, 'Meccan', 597, 30],
  [97, 'القدر', 'Al-Qadr', 5, 'Meccan', 598, 30],
  [98, 'البينة', 'Al-Bayyinah', 8, 'Medinan', 598, 30],
  [99, 'الزلزلة', 'Az-Zalzalah', 8, 'Medinan', 599, 30],
  [100, 'العاديات', 'Al-Adiyat', 11, 'Meccan', 599, 30],
  [101, 'القارعة', "Al-Qari'ah", 11, 'Meccan', 600, 30],
  [102, 'التكاثر', 'At-Takathur', 8, 'Meccan', 600, 30],
  [103, 'العصر', 'Al-Asr', 3, 'Meccan', 601, 30],
  [104, 'الهمزة', 'Al-Humazah', 9, 'Meccan', 601, 30],
  [105, 'الفيل', 'Al-Fil', 5, 'Meccan', 601, 30],
  [106, 'قريش', 'Quraysh', 4, 'Meccan', 602, 30],
  [107, 'الماعون', "Al-Ma'un", 7, 'Meccan', 602, 30],
  [108, 'الكوثر', 'Al-Kawthar', 3, 'Meccan', 602, 30],
  [109, 'الكافرون', 'Al-Kafirun', 6, 'Meccan', 603, 30],
  [110, 'النصر', 'An-Nasr', 3, 'Medinan', 603, 30],
  [111, 'المسد', 'Al-Masad', 5, 'Meccan', 603, 30],
  [112, 'الإخلاص', 'Al-Ikhlas', 4, 'Meccan', 604, 30],
  [113, 'الفلق', 'Al-Falaq', 5, 'Meccan', 604, 30],
  [114, 'الناس', 'An-Nas', 6, 'Meccan', 604, 30],
];

export const SURAH_LIST: SurahMeta[] = RAW_SURAHS.map(
  ([number, nameAr, nameEn, ayahs, revelation, startPage, juz]) => ({
    number,
    nameAr,
    nameEn,
    ayahs,
    revelation,
    startPage,
    juz,
  })
);

export const TOTAL_QURAN_AYAHS = 6236;

export const JUZ_LIST: JuzMeta[] = [
  { juz: 1, startPage: 1, surah: 1, ayah: 1, openingAr: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ' },
  { juz: 2, startPage: 22, surah: 2, ayah: 142, openingAr: 'سَيَقُولُ السُّفَهَاءُ مِنَ النَّاسِ' },
  { juz: 3, startPage: 42, surah: 2, ayah: 253, openingAr: 'تِلْكَ الرُّسُلُ فَضَّلْنَا بَعْضَهُمْ' },
  { juz: 4, startPage: 62, surah: 3, ayah: 93, openingAr: 'لَنْ تَنَالُوا الْبِرَّ حَتَّىٰ تُنْفِقُوا' },
  { juz: 5, startPage: 82, surah: 4, ayah: 24, openingAr: 'وَالْمُحْصَنَاتُ مِنَ النِّسَاءِ' },
  { juz: 6, startPage: 102, surah: 4, ayah: 148, openingAr: 'لَا يُحِبُّ اللَّهُ الْجَهْرَ بِالسُّوءِ' },
  { juz: 7, startPage: 121, surah: 5, ayah: 82, openingAr: 'وَإِذَا سَمِعُوا مَا أُنْزِلَ إِلَى الرَّسُولِ' },
  { juz: 8, startPage: 142, surah: 6, ayah: 111, openingAr: 'وَلَوْ أَنَّنَا نَزَّلْنَا إِلَيْهِمُ الْمَلَائِكَةَ' },
  { juz: 9, startPage: 162, surah: 7, ayah: 88, openingAr: 'قَالَ الْمَلَأُ الَّذِينَ اسْتَكْبَرُوا' },
  { juz: 10, startPage: 182, surah: 8, ayah: 41, openingAr: 'وَاعْلَمُوا أَنَّمَا غَنِمْتُمْ مِنْ شَيْءٍ' },
  { juz: 11, startPage: 201, surah: 9, ayah: 93, openingAr: 'يَعْتَذِرُونَ إِلَيْكُمْ إِذَا رَجَعْتُمْ' },
  { juz: 12, startPage: 222, surah: 11, ayah: 6, openingAr: 'وَمَا مِنْ دَابَّةٍ فِي الْأَرْضِ' },
  { juz: 13, startPage: 242, surah: 12, ayah: 53, openingAr: 'وَمَا أُبَرِّئُ نَفْسِي' },
  { juz: 14, startPage: 262, surah: 15, ayah: 1, openingAr: 'رُبَمَا يَوَدُّ الَّذِينَ كَفَرُوا' },
  { juz: 15, startPage: 282, surah: 17, ayah: 1, openingAr: 'سُبْحَانَ الَّذِي أَسْرَىٰ بِعَبْدِهِ' },
  { juz: 16, startPage: 302, surah: 18, ayah: 75, openingAr: 'قَالَ أَلَمْ أَقُلْ لَكَ إِنَّكَ لَنْ تَسْتَطِيعَ' },
  { juz: 17, startPage: 322, surah: 21, ayah: 1, openingAr: 'اقْتَرَبَ لِلنَّاسِ حِسَابُهُمْ' },
  { juz: 18, startPage: 342, surah: 23, ayah: 1, openingAr: 'قَدْ أَفْلَحَ الْمُؤْمِنُونَ' },
  { juz: 19, startPage: 362, surah: 25, ayah: 21, openingAr: 'وَقَالَ الَّذِينَ لَا يَرْجُونَ لِقَاءَنَا' },
  { juz: 20, startPage: 382, surah: 27, ayah: 56, openingAr: 'أَمَّنْ خَلَقَ السَّمَاوَاتِ وَالْأَرْضَ' },
  { juz: 21, startPage: 402, surah: 29, ayah: 46, openingAr: 'اتْلُ مَا أُوحِيَ إِلَيْكَ مِنَ الْكِتَابِ' },
  { juz: 22, startPage: 422, surah: 33, ayah: 31, openingAr: 'وَمَنْ يَقْنُتْ مِنْكُنَّ لِلَّهِ وَرَسُولِهِ' },
  { juz: 23, startPage: 442, surah: 36, ayah: 28, openingAr: 'وَمَا أَنْزَلْنَا عَلَىٰ قَوْمِهِ' },
  { juz: 24, startPage: 462, surah: 39, ayah: 32, openingAr: 'فَمَنْ أَظْلَمُ مِمَّنْ كَذَبَ عَلَى اللَّهِ' },
  { juz: 25, startPage: 482, surah: 41, ayah: 47, openingAr: 'إِلَيْهِ يُرَدُّ عِلْمُ السَّاعَةِ' },
  { juz: 26, startPage: 502, surah: 46, ayah: 1, openingAr: 'حم ۝ تَنْزِيلُ الْكِتَابِ مِنَ اللَّهِ' },
  { juz: 27, startPage: 522, surah: 51, ayah: 31, openingAr: 'قَالَ فَمَا خَطْبُكُمْ أَيُّهَا الْمُرْسَلُونَ' },
  { juz: 28, startPage: 542, surah: 58, ayah: 1, openingAr: 'قَدْ سَمِعَ اللَّهُ قَوْلَ الَّتِي تُجَادِلُكَ' },
  { juz: 29, startPage: 562, surah: 67, ayah: 1, openingAr: 'تَبَارَكَ الَّذِي بِيَدِهِ الْمُلْكُ' },
  { juz: 30, startPage: 582, surah: 78, ayah: 1, openingAr: 'عَمَّ يَتَسَاءَلُونَ' },
];

export function getSurahMeta(surahNumber: number): SurahMeta {
  return SURAH_LIST[Math.max(0, Math.min(113, surahNumber - 1))] ?? SURAH_LIST[0];
}

export function toArabicDigits(num: number | string): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

export function formatHijriDate(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).formatToParts(date);
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    if (month && day && year) return `${month} ${day}, ${year} AH`;
  } catch {
    // fallback below
  }
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

const TAJWEED_CODE_MAP: Record<string, TajweedRule> = {
  g: 'ghunnah',
  n: 'madd',
  p: 'madd',
  o: 'madd-long',
  m: 'madd-long',
  q: 'qalqalah',
  f: 'ikhfa',
  c: 'ikhfa',
  i: 'ikhfa',
  a: 'ghunnah',
  u: 'silent',
  w: 'ikhfa',
  d: 'qalqalah',
  b: 'qalqalah',
  h: 'silent',
  l: 'silent',
  s: 'silent',
};

/**
 * Parses api.alquran.cloud `quran-tajweed` bracket markup (e.g. `[g[مَّ]` or `[h:1[ٱ]`)
 * into clean color-coded Tajweed segments for Tarteel-style Mushaf rendering.
 */
export function parseTajweedText(raw: string): TajweedSegment[] {
  const segments: TajweedSegment[] = [];
  const regex = /\[([a-z])(?::\d+)?\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: raw.slice(lastIndex, match.index) });
    }
    const code = match[1];
    const inner = match[2];
    const rule = TAJWEED_CODE_MAP[code];
    segments.push(rule ? { text: inner, rule } : { text: inner });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    segments.push({ text: raw.slice(lastIndex) });
  }
  return segments;
}

export function stripTajweedMarkup(raw: string): string {
  return raw.replace(/\[[a-z](?::\d+)?\[([^\]]+)\]/g, '$1');
}

/** Normalizes Arabic text (removes diacritics/tatweel, unifies alef/ya/ta-marbuta) for speech matching. */
export function normalizeArabicForMatch(text: string): string {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countArabicLetters(text: string): number {
  const matches = normalizeArabicForMatch(text).match(/[\u0621-\u064A]/g);
  return matches ? matches.length : 0;
}

/**
 * Checks if spoken Arabic transcript overlaps sufficiently with a target ayah
 * (for Hybrid Tarteel Hide-Verses recitation reveal).
 */
export function doesSpeechMatchAyah(spokenArabic: string, ayahPlainArabic: string): boolean {
  const spokenWords = normalizeArabicForMatch(spokenArabic)
    .split(' ')
    .filter((w) => w.length >= 2);
  const ayahWords = normalizeArabicForMatch(ayahPlainArabic)
    .split(' ')
    .filter((w) => w.length >= 2);
  if (spokenWords.length === 0 || ayahWords.length === 0) return false;

  const spokenSet = new Set(spokenWords);
  let hits = 0;
  for (const w of ayahWords) {
    if (spokenSet.has(w)) {
      hits += 1;
    } else {
      for (const sw of spokenWords) {
        if ((w.length >= 3 && sw.includes(w)) || (sw.length >= 3 && w.includes(sw))) {
          hits += 1;
          break;
        }
      }
    }
  }
  const required = ayahWords.length <= 3 ? 1 : Math.max(2, Math.ceil(ayahWords.length * 0.35));
  return hits >= required;
}

const pageMemCache = new Map<number, MushafPageData>();
const PAGE_STORAGE_PREFIX = 'phoenix_mushaf_p_';

export async function fetchMushafPage(pageNum: number): Promise<MushafPageData> {
  const page = Math.max(1, Math.min(604, Math.round(pageNum)));
  const cached = pageMemCache.get(page);
  if (cached) return cached;

  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(`${PAGE_STORAGE_PREFIX}${page}`);
      if (stored) {
        const parsed = JSON.parse(stored) as MushafPageData;
        if (parsed && Array.isArray(parsed.ayahs) && parsed.ayahs.length > 0) {
          pageMemCache.set(page, parsed);
          return parsed;
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  const res = await fetch(`https://api.alquran.cloud/v1/page/${page}/quran-tajweed`);
  if (!res.ok) {
    throw new Error(`Could not load Mushaf page ${page} (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as {
    data?: {
      ayahs?: Array<{
        number: number;
        numberInSurah: number;
        text: string;
        juz: number;
        hizbQuarter: number;
        page: number;
        surah: { number: number; name: string; englishName: string };
      }>;
    };
  };

  const rawAyahs = json.data?.ayahs ?? [];
  if (rawAyahs.length === 0) {
    throw new Error(`Page ${page} returned no verses.`);
  }

  const ayahs: MushafAyah[] = rawAyahs.map((a) => {
    const meta = getSurahMeta(a.surah.number);
    return {
      number: a.number,
      numberInSurah: a.numberInSurah,
      surahNumber: a.surah.number,
      surahNameAr: meta.nameAr,
      surahNameEn: meta.nameEn,
      juz: a.juz,
      hizbQuarter: a.hizbQuarter,
      page: a.page,
      rawTajweed: a.text,
      plainArabic: stripTajweedMarkup(a.text),
      segments: parseTajweedText(a.text),
    };
  });

  const first = ayahs[0];
  const data: MushafPageData = {
    page,
    juz: first.juz,
    hizb: Math.max(1, Math.ceil(first.hizbQuarter / 4)),
    primarySurahNumber: first.surahNumber,
    primarySurahNameEn: first.surahNameEn,
    primarySurahNameAr: first.surahNameAr,
    ayahs,
  };

  pageMemCache.set(page, data);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${PAGE_STORAGE_PREFIX}${page}`, JSON.stringify(data));
    } catch {
      // Quota full — memory cache still works
    }
  }
  return data;
}

const tafsirCache = new Map<string, string>();

export async function fetchAyahTafsir(
  surah: number,
  ayah: number,
  edition: 'muyassar' | 'ibn-kathir'
): Promise<string> {
  const key = `${edition}:${surah}:${ayah}`;
  const cached = tafsirCache.get(key);
  if (cached) return cached;

  const slug = edition === 'muyassar' ? 'ar-tafsir-muyassar' : 'ar-tafsir-ibn-kathir';
  const res = await fetch(
    `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${slug}/${surah}/${ayah}.json`
  );
  if (!res.ok) {
    throw new Error('تعذّر تحميل التفسير حالياً.');
  }
  const json = (await res.json()) as { text?: string };
  const text = (json.text ?? '').trim() || 'لا يتوفر نص تفسير لهذه الآية.';
  tafsirCache.set(key, text);
  return text;
}

export function computeQuranStreak(
  readingDays: string[],
  todayKey: string
): { current: number; longest: number } {
  const unique = Array.from(new Set(readingDays)).sort();
  if (unique.length === 0) return { current: 0, longest: 0 };

  const set = new Set(unique);
  let current = 0;
  const cursor = new Date(`${todayKey}T12:00:00`);
  if (!set.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (true) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const k = `${y}-${m}-${d}`;
    if (set.has(k)) {
      current += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  let longest = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i += 1) {
    const prev = new Date(`${unique[i - 1]}T12:00:00`).getTime();
    const cur = new Date(`${unique[i]}T12:00:00`).getTime();
    const diffDays = Math.round((cur - prev) / 86_400_000);
    if (diffDays === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  return { current, longest: Math.max(longest, current) };
}

/* =====================================================================
   ARABIC HADITH COLLECTIONS (الكتب الستة — Arabic Only per user choice)
   ===================================================================== */

export const HADITH_COLLECTIONS: HadithCollectionMeta[] = [
  {
    slug: 'bukhari',
    editionAr: 'ara-bukhari',
    titleAr: 'صحيح البخاري',
    subtitleAr: 'الجامع المسند الصحيح المختصر — للإمام أبي عبد الله محمد بن إسماعيل البخاري رحمه الله، أصح كتب السنة النبوية.',
    accent: '#22c55e',
  },
  {
    slug: 'muslim',
    editionAr: 'ara-muslim',
    titleAr: 'صحيح مسلم',
    subtitleAr: 'المسند الصحيح المختصر — للإمام مسلم بن الحجاج النيسابوري رحمه الله، ثاني أصح كتب الحديث الشريف.',
    accent: '#10b981',
  },
  {
    slug: 'abudawud',
    editionAr: 'ara-abudawud',
    titleAr: 'سنن أبي داود',
    subtitleAr: 'للإمام أبي داود سليمان بن الأشعث السجستاني رحمه الله، من أهم كتب السنن وأحاديث الأحكام.',
    accent: '#d97706',
  },
  {
    slug: 'tirmidhi',
    editionAr: 'ara-tirmidhi',
    titleAr: 'جامع الترمذي',
    subtitleAr: 'الجامع الكبير — للإمام أبي عيسى محمد بن عيسى الترمذي رحمه الله، يضم نحو ٤٤٠٠ حديث مع بيان درجتها.',
    accent: '#84cc16',
  },
  {
    slug: 'nasai',
    editionAr: 'ara-nasai',
    titleAr: 'سنن النسائي',
    subtitleAr: 'المجتبى من السنن — للإمام أحمد بن شعيب النسائي رحمه الله، معروف بدقة شروطه في الرواة.',
    accent: '#38bdf8',
  },
  {
    slug: 'ibnmajah',
    editionAr: 'ara-ibnmajah',
    titleAr: 'سنن ابن ماجه',
    subtitleAr: 'للإمام محمد بن يزيد بن ماجه القزويني رحمه الله، سادس الكتب الستة في السنة النبوية.',
    accent: '#a78bfa',
  },
];

/** Common book title translations so section lists stay pure Arabic RTL. */
const SECTION_AR_MAP: Record<string, string> = {
  revelation: 'بدء الوحي',
  belief: 'الإيمان',
  faith: 'الإيمان',
  knowledge: 'العلم',
  "ablutions (wudu')": 'الوضوء',
  purification: 'الطهارة',
  'purification (kitab al-taharah)': 'الطهارة',
  'bathing (ghusl)': 'الغسل',
  'menstrual periods': 'الحيض',
  menstruation: 'الحيض',
  'rubbing hands and feet with dust (tayammum)': 'التيمم',
  'prayers (salat)': 'الصلاة',
  prayer: 'الصلاة',
  'the book of prayers': 'الصلاة',
  'times of the prayers': 'مواقيت الصلاة',
  'call to prayers (adhaan)': 'الأذان',
  'friday prayer': 'الجمعة',
  'fear prayer': 'صلاة الخوف',
  'the two festivals (eids)': 'العيدين',
  'witr prayer': 'الوتر',
  'invoking allah for rain (istisqaa)': 'الاستسقاء',
  eclipses: 'الكسوف',
  'prostration during recital of qur\'an': 'سجود القرآن',
  'shortening the prayers (at-taqseer)': 'التقصير',
  'prayer at night (tahajjud)': 'التهجد',
  'virtues of prayer at masjid makkah and madinah': 'فضل الصلاة في مسجد مكة والمدينة',
  'actions while praying': 'العمل في الصلاة',
  forgetfulness: 'السهو',
  'funerals (al-janaa\'iz)': 'الجنائز',
  funerals: 'الجنائز',
  'obligatory charity tax (zakat)': 'الزكاة',
  zakat: 'الزكاة',
  'hajj (pilgrimage)': 'الحج',
  pilgrimage: 'الحج',
  umrah: 'العمرة',
  fasting: 'الصوم',
  'praying at night in ramadaan (taraweeh)': 'صلاة التراويح',
  'virtues of the night of qadr': 'فضل ليلة القدر',
  "retiring to a mosque for remembrance of allah (i'tikaf)": 'الاعتكاف',
  'sales and trade': 'البيوع',
  'business transactions': 'البيوع',
  'jihad and expeditions': 'الجهاد والسير',
  'fighting for the cause of allah (jihaad)': 'الجهاد والسير',
  'beginning of creation': 'بدء الخلق',
  prophets: 'أحاديث الأنبياء',
  'virtues and merits of the prophet (pbuh) and his companions': 'المناقب',
  'companions of the prophet': 'فضائل أصحاب النبي ﷺ',
  'military expeditions led by the prophet (pbuh) (al-maghaazi)': 'المغازي',
  'prophetic commentary on the qur\'an (tafsir of the prophet (pbuh))': 'التفسير',
  "virtues of the qur'an": 'فضائل القرآن',
  'wedlock, marriage (nikaah)': 'النكاح',
  marriage: 'النكاح',
  divorce: 'الطلاق',
  'food, meals': 'الأطعمة',
  foods: 'الأطعمة',
  drinks: 'الأشربة',
  patients: 'المرضى',
  medicine: 'الطب',
  dress: 'اللباس',
  'good manners and form (al-adab)': 'الأدب',
  'asking permission': 'الاستئذان',
  invocations: 'الدعوات',
  'to make the heart tender (ar-riqaq)': 'الرقاق',
  'divine will (al-qadar)': 'القدر',
  'oaths and vows': 'الأيمان والنذور',
  'laws of inheritance (al-faraa\'id)': 'الفرائض',
  'limits and punishments set by allah (hudood)': 'الحدود',
  'blood money (ad-diyat)': 'الديات',
  'interpretation of dreams': 'التعبير',
  'afflictions and the end of the world': 'الفتن',
  'judgments (ahkaam)': 'الأحكام',
  'holding fast to the qur\'an and sunnah': 'الاعتصام بالكتاب والسنة',
  'oneness, uniqueness of allah (tawheed)': 'التوحيد',
};

function translateHadithSectionToArabic(secNum: number, englishName: string): string {
  const key = englishName.trim().toLowerCase();
  if (SECTION_AR_MAP[key]) return `كتاب ${SECTION_AR_MAP[key]}`;
  for (const [k, ar] of Object.entries(SECTION_AR_MAP)) {
    if (key.includes(k) || k.includes(key)) return `كتاب ${ar}`;
  }
  return `الكتاب ${toArabicDigits(secNum)}`;
}

let hadithInfoPromise: Promise<Record<string, unknown>> | null = null;

async function getHadithGlobalInfo(): Promise<Record<string, unknown>> {
  if (!hadithInfoPromise) {
    hadithInfoPromise = fetch('https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/info.json')
      .then((r) => {
        if (!r.ok) throw new Error('تعذّر تحميل فهرس الكتب.');
        return r.json() as Promise<Record<string, unknown>>;
      })
      .catch((err) => {
        hadithInfoPromise = null;
        throw err;
      });
  }
  return hadithInfoPromise;
}

export async function fetchHadithSections(
  slug: HadithCollectionMeta['slug']
): Promise<HadithSectionMeta[]> {
  const info = await getHadithGlobalInfo();
  const book = info[slug] as
    | {
        metadata?: {
          sections?: Record<string, string>;
          section_details?: Record<string, { arabicnumber_first?: number; arabicnumber_last?: number; hadithnumber_first?: number; hadithnumber_last?: number }>;
        };
      }
    | undefined;

  const sections = book?.metadata?.sections ?? {};
  const details = book?.metadata?.section_details ?? {};
  const list: HadithSectionMeta[] = [];

  for (const [k, name] of Object.entries(sections)) {
    const num = Number(k);
    if (!Number.isFinite(num) || num <= 0 || !name) continue;
    const det = details[k];
    list.push({
      number: num,
      titleAr: translateHadithSectionToArabic(num, name),
      firstHadith: det?.arabicnumber_first ?? det?.hadithnumber_first ?? num,
      lastHadith: det?.arabicnumber_last ?? det?.hadithnumber_last ?? num,
    });
  }
  return list.sort((a, b) => a.number - b.number);
}

const hadithSectionCache = new Map<string, ArabicHadithItem[]>();

export async function fetchHadithSectionArabic(
  editionAr: string,
  sectionNum: number
): Promise<ArabicHadithItem[]> {
  const key = `${editionAr}:${sectionNum}`;
  const cached = hadithSectionCache.get(key);
  if (cached) return cached;

  const res = await fetch(
    `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${editionAr}/sections/${sectionNum}.json`
  );
  if (!res.ok) {
    throw new Error('تعذّر تحميل أحاديث هذا الباب حالياً.');
  }
  const json = (await res.json()) as {
    hadiths?: Array<{ hadithnumber?: number; arabicnumber?: number; text?: string }>;
  };
  const items: ArabicHadithItem[] = (json.hadiths ?? [])
    .filter((h) => typeof h.text === 'string' && h.text.trim().length > 0)
    .map((h, i) => ({
      hadithNumber: h.hadithnumber ?? i + 1,
      arabicNumber: h.arabicnumber ?? h.hadithnumber ?? i + 1,
      text: (h.text ?? '').trim(),
    }));
  hadithSectionCache.set(key, items);
  return items;
}

/* =====================================================================
   AUTHENTIC ARABIC AZKAR (أذكار المسلم اليومية)
   ===================================================================== */

export const AZKAR_CATEGORIES: AzkarCategory[] = [
  {
    id: 'morning',
    titleAr: 'أذكار الصباح',
    subtitleAr: 'بعد صلاة الفجر حتى طلوع الشمس',
    items: [
      {
        id: 'm-kursi',
        textAr:
          'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
        targetCount: 1,
        noteAr: 'آية الكرسي — من قرأها حين يصبح أجير من الجن حتى يمسي',
      },
      {
        id: 'm-ikhlas',
        textAr:
          'قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ ۝ لَمْ يَلِدْ وَلَمْ يُولَدْ ۝ وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ',
        targetCount: 3,
        noteAr: 'سورة الإخلاص (٣ مرات)',
      },
      {
        id: 'm-falaq',
        textAr:
          'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ ۝ مِن شَرِّ مَا خَلَقَ ۝ وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ ۝ وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ ۝ وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ',
        targetCount: 3,
        noteAr: 'سورة الفلق (٣ مرات)',
      },
      {
        id: 'm-nas',
        textAr:
          'قُلْ أَعُوذُ بِرَبِّ النَّاسِ ۝ مَلِكِ النَّاسِ ۝ إِلَٰهِ النَّاسِ ۝ مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ ۝ الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ ۝ مِنَ الْجِنَّةِ وَالنَّاسِ',
        targetCount: 3,
        noteAr: 'سورة الناس (٣ مرات)',
      },
      {
        id: 'm-sayyid',
        textAr:
          'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
        targetCount: 1,
        noteAr: 'سيد الاستغفار',
      },
      {
        id: 'm-bismillah',
        textAr:
          'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
        targetCount: 3,
        noteAr: 'لم يضره شيء (٣ مرات)',
      },
      {
        id: 'm-radiytu',
        textAr: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا',
        targetCount: 3,
      },
      {
        id: 'm-subhan',
        textAr: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
        targetCount: 100,
        noteAr: 'حُطّت خطاياه وإن كانت مثل زبد البحر',
      },
    ],
  },
  {
    id: 'evening',
    titleAr: 'أذكار المساء',
    subtitleAr: 'من العصر حتى الليل',
    items: [
      {
        id: 'e-amsayna',
        textAr:
          'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
        targetCount: 1,
      },
      {
        id: 'e-kalimat',
        textAr: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ',
        targetCount: 3,
        noteAr: '٣ مرات في المساء',
      },
      {
        id: 'e-bismillah',
        textAr:
          'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
        targetCount: 3,
      },
      {
        id: 'e-sayyid',
        textAr:
          'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
        targetCount: 1,
        noteAr: 'سيد الاستغفار',
      },
      {
        id: 'e-hasbi',
        textAr: 'حَسْبِيَ اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ',
        targetCount: 7,
        noteAr: 'كفاه الله ما أهمه (٧ مرات)',
      },
    ],
  },
  {
    id: 'after-prayer',
    titleAr: 'أذكار بعد الصلاة',
    subtitleAr: 'عقب السلام من الصلوات المفروضة',
    items: [
      {
        id: 'p-istighfar',
        textAr: 'أَسْتَغْفِرُ اللَّهَ',
        targetCount: 3,
      },
      {
        id: 'p-salam',
        textAr: 'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ',
        targetCount: 1,
      },
      {
        id: 'p-subhan',
        textAr: 'سُبْحَانَ اللَّهِ',
        targetCount: 33,
      },
      {
        id: 'p-hamd',
        textAr: 'الْحَمْدُ لِلَّهِ',
        targetCount: 33,
      },
      {
        id: 'p-akbar',
        textAr: 'اللَّهُ أَكْبَرُ',
        targetCount: 33,
      },
      {
        id: 'p-tahlil',
        textAr: 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
        targetCount: 1,
        noteAr: 'تمام المائة',
      },
    ],
  },
  {
    id: 'sleep',
    titleAr: 'أذكار النوم',
    subtitleAr: 'قبل النوم على طهارة',
    items: [
      {
        id: 's-bismika',
        textAr: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
        targetCount: 1,
      },
      {
        id: 's-subhan',
        textAr: 'سُبْحَانَ اللَّهِ (٣٣) · الْحَمْدُ لِلَّهِ (٣٣) · اللَّهُ أَكْبَرُ (٣٤)',
        targetCount: 1,
        noteAr: 'وصية النبي ﷺ لفاطمة وعلي رضي الله عنهما',
      },
      {
        id: 's-baqarah-end',
        textAr: 'قراءة آخر آيتين من سورة البقرة (آمَنَ الرَّسُولُ بِمَا أُنزِلَ إِلَيْهِ مِن رَّبِّهِ...)',
        targetCount: 1,
        noteAr: 'من قرأهما في ليلة كفتاه',
      },
    ],
  },
];
