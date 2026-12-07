import {
  DEPARTMENTS,
  SUBJECTS_CACHE_TTL_MS,
  SYLLABUS,
  SYLLABUS_CACHE_MAX,
  SYLLABUS_CACHE_TTL_MS,
  departmentById,
} from './constants.js';
import { fetchPage } from './client.js';
import { SingleFlight, TtlCache } from './cache.js';
import { parseSubjectList, parseSyllabus } from './parse.js';
import type { SubjectRef, SyllabusDetail } from './types.js';
import { logger } from './logger.js';

const subjectCache = new TtlCache<SubjectRef[]>(SUBJECTS_CACHE_TTL_MS, 20);
const syllabusCache = new TtlCache<SyllabusDetail>(SYLLABUS_CACHE_TTL_MS, SYLLABUS_CACHE_MAX);
const subjectFlight = new SingleFlight<string, SubjectRef[]>();
const syllabusFlight = new SingleFlight<string, SyllabusDetail>();

const index = new Map<string, SubjectRef>();
let indexBuiltAt = 0;
let indexBuilding: Promise<void> | null = null;

export async function loadSubjectList(departmentId: string, year: string): Promise<SubjectRef[]> {
  const key = `${departmentId}:${year}`;
  const cached = subjectCache.get(key);
  if (cached) return cached;

  return subjectFlight.run(key, async () => {
    const html = await fetchPage('/Pages/PublicSubjects', {
      school_id: SYLLABUS.schoolId,
      department_id: departmentId,
      year,
      lang: 'ja',
    });
    const subjects = parseSubjectList(html, departmentId, year);
    if (subjects.length === 0) {
      throw new Error('科目一覧を読み取れませんでした');
    }
    subjectCache.set(key, subjects);
    return subjects;
  });
}

export function syllabusUrl(subject: SubjectRef): string {
  const url = new URL('/Pages/PublicSyllabus', SYLLABUS.baseUrl);
  url.searchParams.set('school_id', SYLLABUS.schoolId);
  url.searchParams.set('department_id', subject.linkDepartmentId);
  if (subject.subjectId) {
    url.searchParams.set('subject_id', subject.subjectId);
  } else if (subject.subjectCode) {
    url.searchParams.set('subject_code', subject.subjectCode);
  }
  // 詳細ページは「その科目が存在する年度」を要求するが、内容は常に最新年度を返す。
  // URL には一覧リンクの年度をそのまま使い、表示年度はページ本文から取る。
  url.searchParams.set('year', subject.year);
  url.searchParams.set('lang', 'ja');
  return url.toString();
}

export async function loadSyllabus(subject: SubjectRef): Promise<SyllabusDetail> {
  const url = syllabusUrl(subject);
  const cached = syllabusCache.get(url);
  if (cached) return cached;

  return syllabusFlight.run(url, async () => {
    const params = new URL(url).searchParams;
    const query: Record<string, string> = {
      school_id: SYLLABUS.schoolId,
      department_id: params.get('department_id') ?? subject.linkDepartmentId,
      year: params.get('year') ?? subject.year,
      lang: 'ja',
    };
    const subjectId = params.get('subject_id');
    const subjectCode = params.get('subject_code');
    if (subjectId) query.subject_id = subjectId;
    if (subjectCode) query.subject_code = subjectCode;

    const html = await fetchPage('/Pages/PublicSyllabus', query);
    const detail = parseSyllabus(html, url, subject.year);
    syllabusCache.set(url, detail);
    return detail;
  });
}

export async function buildIndex(year: string): Promise<void> {
  if (indexBuilding) return indexBuilding;

  indexBuilding = (async () => {
    const started = Date.now();
    const results = await Promise.all(
      DEPARTMENTS.map(async (department) => {
        try {
          const subjects = await loadSubjectList(department.id, year);
          return subjects;
        } catch (error) {
          logger.warn(`${department.name} の科目一覧を取得できませんでした: ${String(error)}`);
          return [];
        }
      }),
    );

    index.clear();
    for (const subjects of results) {
      for (const subject of subjects) {
        const key = `${subject.departmentId}:${subject.code}`;
        if (!index.has(key)) index.set(key, subject);
        else {
          // 同じ科目番号で複数学年にまたがる場合は最初の学年を優先する
        }
      }
    }
    indexBuiltAt = Date.now();
    logger.info(`科目インデックスを構築しました: ${index.size} 件 (${Date.now() - started}ms)`);
  })().finally(() => {
    indexBuilding = null;
  });

  return indexBuilding;
}

export async function ensureIndex(year: string): Promise<SubjectRef[]> {
  if (index.size === 0) {
    await buildIndex(year);
  }
  return [...index.values()];
}

export function indexedSubjects(): SubjectRef[] {
  return [...index.values()];
}

export function indexAge(): number {
  return indexBuiltAt === 0 ? -1 : Date.now() - indexBuiltAt;
}

export interface SubjectQuery {
  departmentId: string;
  grade: string;
  name: string;
  year: string;
}

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

export function gradeOfSubject(subject: SubjectRef): number | null {
  return subject.grades[0] ?? null;
}

export function gradeLabel(subject: SubjectRef): string {
  const grade = gradeOfSubject(subject);
  if (grade === null) return '';
  if (grade >= 6) return `専${grade - 5}`;
  return `${grade}年`;
}

export function subjectKey(subject: SubjectRef): string {
  return `${subject.departmentId}/${subject.code}/${subject.year}`;
}

export function findSubject(subjects: SubjectRef[], query: SubjectQuery): SubjectRef | null {
  const department = departmentById(query.departmentId);
  if (!department) return null;

  const grade = Number(query.grade);
  const normalized = normalize(query.name);

  const inDepartment = subjects.filter(
    (subject) => subject.departmentId === query.departmentId && subject.grades.includes(grade),
  );

  const exact = inDepartment.find((subject) => normalize(subject.name) === normalized);
  if (exact) return exact;

  const partial = inDepartment.filter((subject) => normalize(subject.name).includes(normalized));
  if (partial.length === 1) return partial[0] ?? null;

  return null;
}

export function suggestSubjects(year: string): { name: string; value: string }[] {
  const subjects = [...index.values()].filter((subject) => subject.year === year);
  return subjects.map((subject) => {
    const department = departmentById(subject.departmentId);
    const grade = gradeLabel(subject);
    const prefix = [department?.name, grade].filter((part) => part !== '').join(' ');
    return {
      name: `${subject.name}（${prefix}）`.slice(0, 100),
      value: subject.name,
    };
  });
}

export function departmentsList(): typeof DEPARTMENTS {
  return DEPARTMENTS;
}
