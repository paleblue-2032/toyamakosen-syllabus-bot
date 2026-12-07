import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { parseSubjectList, parseSyllabus } from '../src/parse.js';

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf-8');
}

const subjectsHtml = fixture('subjects-15-2026.html');
const advancedSubjectsHtml = fixture('subjects-21-2026.html');
const syllabusHtml = fixture('syllabus-15-0003-2026.html');
const advancedSyllabusHtml = fixture('syllabus-21-0001-2021.html');

describe('parseSubjectList', () => {
  const subjects = parseSubjectList(subjectsHtml, '15', '2026');

  it('電子情報工学科の科目を読み取る', () => {
    assert.ok(subjects.length > 10);

    const target = subjects.find((subject) => subject.name === '電子情報基礎');
    assert.ok(target);
    assert.equal(target.departmentId, '15');
    assert.equal(target.code, '0003');
    assert.equal(target.category, '専門');
    assert.equal(target.requirement, '必修');
    assert.equal(target.unitType, '履修単位');
    assert.equal(target.credits, '1');
    assert.deepEqual(target.teachers, ['山口 晃史']);
    assert.deepEqual(target.grades, [1]);
    assert.equal(target.subjectId, '0003');
    assert.equal(target.subjectCode, null);
    assert.equal(target.year, '2026');
  });

  it('学年を週時数のセルから推定する', () => {
    const target = subjects.find((subject) => subject.name === '英語表現Ⅰ');
    assert.ok(target);
    assert.deepEqual(target.grades, [1]);
  });

  it('複数教員を分割する', () => {
    const target = subjects.find((subject) => subject.name === '体育Ⅰ');
    assert.ok(target);
    assert.deepEqual(target.teachers, ['大橋 千里', '林 直人']);
  });

  it('一覧内のリンク年度をそのまま保持する', () => {
    const target = subjects.find((subject) => subject.name === '体育Ⅱ');
    assert.ok(target);
    assert.equal(target.year, '2025');
  });

  it('専攻科は subject_code 形式で読み取る', () => {
    const advanced = parseSubjectList(advancedSubjectsHtml, '21', '2026');
    assert.ok(advanced.length > 0);

    const target = advanced.find((subject) => subject.name === '言語と文化');
    assert.ok(target);
    assert.equal(target.departmentId, '21');
    assert.equal(target.code, '0001');
    assert.equal(target.subjectId, null);
    assert.equal(target.subjectCode, '0001');
    assert.equal(target.year, '2021');
    assert.deepEqual(target.grades, [6]);
  });
});

describe('parseSyllabus', () => {
  const detail = parseSyllabus(
    syllabusHtml,
    'https://syllabus.kosen-k.go.jp/Pages/PublicSyllabus?school_id=17&department_id=15&subject_id=0003&year=2026&lang=ja',
    '2026',
  );

  it('基礎情報を読み取る', () => {
    assert.equal(detail.name, '電子情報基礎');
    assert.equal(detail.code, '0003');
    assert.equal(detail.category, '専門');
    assert.equal(detail.requirement, '必修');
    assert.equal(detail.unitType, '履修単位');
    assert.equal(detail.credits, '1');
    assert.equal(detail.department, '電子情報工学科');
    assert.equal(detail.grade, '1');
    assert.deepEqual(detail.teachers, ['山口 晃史']);
  });

  it('評価割合を読み取る', () => {
    const total = detail.evaluations.find((row) => row.label === '総合評価割合');
    assert.ok(total);
    const exam = total.values.find((value) => value.label === '試験');
    assert.ok(exam);
    assert.equal(exam.value, '100');

    const ability = detail.evaluations.find((row) => row.label === '基礎的能力');
    assert.ok(ability);
  });

  it('概要を読み取る', () => {
    assert.match(detail.overview, /基本的な電気現象/);
  });
});

describe('parseSyllabus（専攻科）', () => {
  const detail = parseSyllabus(
    advancedSyllabusHtml,
    'https://syllabus.kosen-k.go.jp/Pages/PublicSyllabus?school_id=17&department_id=21&subject_code=0001&year=2021&lang=ja',
    '2021',
  );

  it('学修単位と専攻科の情報を読み取る', () => {
    assert.equal(detail.name, '言語と文化');
    assert.equal(detail.category, '一般');
    assert.equal(detail.requirement, '選択');
    assert.equal(detail.unitType, '学修単位');
    assert.equal(detail.credits, '2');
    assert.equal(detail.grade, '専1');
    assert.deepEqual(detail.teachers, ['足立 繭子']);
  });

  it('概要を読み取る', () => {
    assert.match(detail.overview, /現代語の評論/);
  });
});
