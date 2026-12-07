import { load } from 'cheerio';
import { SYLLABUS } from './constants.js';
import type { EvaluationRow, SubjectRef, SyllabusDetail } from './types.js';

export class ParseError extends Error {}

function clean(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\u3000]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .trim();
}

function splitTeachers(text: string): string[] {
  return clean(text)
    .split(/[,、，\n]/)
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

function parseHref(href: string): URLSearchParams | null {
  try {
    return new URL(href, SYLLABUS.baseUrl).searchParams;
  } catch {
    return null;
  }
}

export function parseSubjectList(html: string, departmentId: string, year: string): SubjectRef[] {
  const $ = load(html);
  const subjects: SubjectRef[] = [];

  $('#sytablenc tr[data-course-value]').each((_, row) => {
    const cells = $(row).children('td');
    if (cells.length < 7) return;

    const anchor = cells.eq(2).find('div.subject-item a').first();
    if (anchor.length === 0) return;

    const name = clean(anchor.text());
    if (name === '') return;

    const href = anchor.attr('href') ?? '';
    const params = parseHref(href);
    if (!params) return;

    const subjectId = params.get('subject_id');
    const subjectCode = params.get('subject_code');
    if (!subjectId && !subjectCode) return;

    const grades: number[] = [];
    let lastGradeIndex = -1;
    cells.each((index, cell) => {
      const className = $(cell).attr('class') ?? '';
      const matched = /(?:^|\s)c([1-7])m(?:\s|$)/.exec(className);
      if (!matched) return;
      lastGradeIndex = index;
      if (clean($(cell).text()) === '') return;
      const grade = Number(matched[1]);
      if (!grades.includes(grade)) grades.push(grade);
    });
    grades.sort((a, b) => a - b);

    const teacherCell = lastGradeIndex >= 0 ? cells.eq(lastGradeIndex + 1) : cells.eq(6);

    subjects.push({
      departmentId,
      linkDepartmentId: params.get('department_id') ?? departmentId,
      code: clean(cells.eq(3).text()),
      name,
      category: clean(cells.eq(0).text()),
      requirement: clean(cells.eq(1).text()),
      unitType: clean(cells.eq(4).text()),
      credits: clean(cells.eq(5).text()),
      teachers: splitTeachers(teacherCell.text()),
      grades,
      subjectId,
      subjectCode,
      year: params.get('year') ?? year,
    });
  });

  return subjects;
}

function splitPair(value: string, separator: string): [string, string] | null {
  const index = value.indexOf(separator);
  if (index === -1) return null;
  return [clean(value.slice(0, index)), clean(value.slice(index + separator.length))];
}

export function parseSyllabus(html: string, url: string, requestedYear: string): SyllabusDetail {
  const $ = load(html);

  const baseTable = $('th')
    .filter((_, element) => clean($(element).text()) === '授業科目')
    .first()
    .closest('table');

  if (baseTable.length === 0) {
    throw new ParseError('シラバスの形式を解釈できませんでした');
  }

  const info = new Map<string, string>();
  baseTable.find('tr').each((_, row) => {
    const cells = $(row).children('th, td');
    cells.each((index, cell) => {
      if (cell.tagName !== 'th') return;
      const label = clean($(cell).text());
      if (label === '') return;
      const next = cells.eq(index + 1);
      if (next.length === 0 || next[0]?.tagName !== 'td') return;
      info.set(label, clean(next.text()));
    });
  });

  const name = info.get('授業科目') ?? '';
  if (name === '') {
    throw new ParseError('科目名を読み取れませんでした');
  }

  const categoryPair = splitPair(info.get('科目区分') ?? '', '/');
  const unitPair = splitPair(info.get('単位の種別と単位数') ?? '', ':');

  const evaluations: EvaluationRow[] = [];
  const evaluationTable = $('#MainContent_SubjectSyllabus_wariaiTable');
  const headers: string[] = [];
  evaluationTable
    .find('tr')
    .first()
    .children('th')
    .each((_, cell) => {
      headers.push(clean($(cell).text()));
    });

  if (headers.length > 0) {
    evaluationTable
      .find('tr')
      .slice(1)
      .each((_, row) => {
        const label = clean($(row).find('th').first().text());
        if (label === '') return;
        const values: EvaluationRow['values'] = [];
        $(row)
          .children('td')
          .each((index, cell) => {
            const header = headers[index];
            if (!header) return;
            values.push({ label: header, value: clean($(cell).text()) });
          });
        if (values.length > 0) evaluations.push({ label, values });
      });
  }

  const teacherText = clean($('#Teachers').first().text()) || (info.get('担当教員') ?? '');

  // 詳細ページは URL の year を無視して常に最新年度の内容を返すため、
  // 表示用の年度はページ本文から取る。
  const rawYear = info.get('開講年度') ?? '';
  const yearMatch = /(\d{4})年度/.exec(rawYear);
  const yearLabel = yearMatch ? `${yearMatch[1]}年度` : rawYear;
  const year = yearMatch?.[1] ?? requestedYear;

  let overview = '';
  $('b').each((_, element) => {
    const label = clean($(element).text()).replace(/[:：]\s*$/, '');
    if (label !== '概要') return;
    overview = clean($(element).nextAll('div').first().text());
    return false;
  });

  return {
    name,
    code: info.get('科目番号') ?? '',
    category: categoryPair?.[0] ?? '',
    requirement: categoryPair?.[1] ?? '',
    unitType: unitPair?.[0] ?? '',
    credits: unitPair?.[1] ?? '',
    department: info.get('開設学科') ?? '',
    grade: info.get('対象学年') ?? '',
    term: info.get('開設期') ?? '',
    teachers: splitTeachers(teacherText),
    evaluations,
    overview,
    yearLabel,
    year,
    requestedYear,
    url,
  };
}
