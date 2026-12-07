import { MAX_CONTENT_LENGTH, MAX_MESSAGES, departmentById } from './constants.js';
import type { SubjectRef, SyllabusDetail } from './types.js';

export function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
}

function percentValues(row: { values: { label: string; value: string }[] }): string {
  const parts = row.values
    .filter((entry) => entry.label !== '合計')
    .filter((entry) => entry.value !== '' && entry.value !== '0')
    .map((entry) => `${entry.label} ${entry.value}%`);
  return parts.length > 0 ? parts.join(' / ') : 'すべて 0%';
}

export function formatEvaluation(detail: SyllabusDetail): string {
  if (detail.evaluations.length === 0) return '評価割合は登録されていません。';

  const total =
    detail.evaluations.find((row) => row.label.includes('総合')) ?? detail.evaluations[0];
  if (!total) return '評価割合は登録されていません。';

  return truncate(percentValues(total), 1000);
}

export interface EmbedPayload {
  title: string;
  url: string;
  fields: { name: string; value: string }[];
  footer: string;
}

function categoryText(detail: SyllabusDetail): string {
  if (detail.category === '') return '未登録';
  return detail.requirement === '' ? detail.category : `${detail.category} / ${detail.requirement}`;
}

function unitTypeText(detail: SyllabusDetail): string {
  return detail.unitType === '' ? '未登録' : detail.unitType;
}

function creditsText(detail: SyllabusDetail): string {
  return detail.credits === '' ? '未登録' : detail.credits;
}

export function formatSyllabus(
  subject: SubjectRef,
  detail: SyllabusDetail,
  options: { detail: boolean },
): EmbedPayload {
  const department = departmentById(subject.departmentId);
  const fields: { name: string; value: string }[] = [
    { name: '授業科目', value: truncate(detail.name, 250) },
    { name: '科目区分', value: categoryText(detail) },
    { name: '単位種別', value: unitTypeText(detail) },
    { name: '単位数', value: creditsText(detail) },
    {
      name: '担当教員',
      value: detail.teachers.length > 0 ? truncate(detail.teachers.join('、'), 500) : '未登録',
    },
    { name: '評価割合', value: formatEvaluation(detail) },
  ];

  if (options.detail) {
    fields.push({
      name: '概要',
      value:
        detail.overview === ''
          ? '概要は登録されていません。'
          : truncate(detail.overview, 1000),
    });
  }

  return {
    title: `${detail.name}${department ? `（${department.name}）` : ''}`,
    url: detail.url,
    fields,
    footer: `${detail.yearLabel || `${detail.requestedYear}年度`} / 富山高等専門学校 Webシラバス`,
  };
}

export function splitContent(text: string, limit: number = MAX_CONTENT_LENGTH): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut <= 0) cut = limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n+/, '');
  }
  if (rest !== '') chunks.push(rest);
  return chunks.slice(0, MAX_MESSAGES);
}
