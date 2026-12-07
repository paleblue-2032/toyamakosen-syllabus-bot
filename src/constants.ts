export const SYLLABUS = {
  baseUrl: 'https://syllabus.kosen-k.go.jp',
  schoolId: '17',
  schoolName: '富山高等専門学校',
  userAgent:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36 toyamakosen-syllabus-bot/0.1',
} as const;

export interface Department {
  id: string;
  name: string;
}

export const DEPARTMENTS: readonly Department[] = [
  { id: '12', name: '機械システム工学科' },
  { id: '13', name: '電気制御システム工学科' },
  { id: '14', name: '物質化学工学科' },
  { id: '15', name: '電子情報工学科' },
  { id: '16', name: '国際ビジネス学科' },
  { id: '17', name: '商船学科' },
  { id: '21', name: 'エコデザイン工学専攻' },
  { id: '22', name: '制御情報システム工学専攻' },
  { id: '23', name: '国際ビジネス学専攻' },
  { id: '24', name: '海事システム工学専攻' },
] as const;

export function departmentById(id: string): Department | null {
  return DEPARTMENTS.find((department) => department.id === id) ?? null;
}

export function departmentByName(name: string): Department | null {
  const trimmed = name.trim();
  return DEPARTMENTS.find((department) => department.name === trimmed) ?? null;
}

// 学科名の表記ゆれを吸収する（電子情報工学科 → 電子情報）
export function departmentShortName(department: Department): string {
  return department.name.replace(/工学科$/, '').replace(/学科$/, '').replace(/工学専攻$/, '').replace(/学専攻$/, '');
}

export const REQUEST_TIMEOUT_MS = 10_000;

export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export const SUBJECTS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export const SYLLABUS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const SYLLABUS_CACHE_MAX = 200;

export const DEPARTMENTS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export const FIRST_YEAR = 2015;

export function defaultYear(now: Date = new Date()): number {
  const override = process.env.SYLLABUS_DEFAULT_YEAR?.trim();
  if (override && /^\d{4}$/.test(override)) return Number(override);

  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = jst.getUTCFullYear();
  const month = jst.getUTCMonth() + 1;
  // 1〜3 月は前年度のシラバスが現行
  return month <= 3 ? year - 1 : year;
}

export function availableYears(now: Date = new Date()): number[] {
  const current = defaultYear(now);
  const years: number[] = [];
  for (let year = current; year >= FIRST_YEAR; year -= 1) years.push(year);
  return years;
}

export const GRADE_LABELS: readonly string[] = ['1年', '2年', '3年', '4年', '5年', '専1', '専2'];

export const MAX_CONTENT_LENGTH = 1900;

export const MAX_MESSAGES = 3;
