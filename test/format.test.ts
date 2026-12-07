import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { parseSubjectList, parseSyllabus } from '../src/parse.js';
import { formatEvaluation, formatSyllabus, splitContent, truncate } from '../src/format.js';

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf-8');
}

const subjects = parseSubjectList(fixture('subjects-15-2026.html'), '15', '2026');
const subject = subjects.find((entry) => entry.name === '電子情報基礎');
if (!subject) throw new Error('fixture に電子情報基礎がありません');

const detail = parseSyllabus(
  fixture('syllabus-15-0003-2026.html'),
  'https://syllabus.kosen-k.go.jp/Pages/PublicSyllabus?school_id=17&department_id=15&subject_id=0003&year=2026&lang=ja',
  '2026',
);

describe('formatEvaluation', () => {
  it('総合評価割合をパーセントで並べる', () => {
    const text = formatEvaluation(detail);
    assert.match(text, /試験 100%/);
  });
});

describe('formatSyllabus', () => {
  it('既定では 6 項目だけを出す', () => {
    const payload = formatSyllabus(subject, detail, { detail: false });
    assert.deepEqual(
      payload.fields.map((field) => field.name),
      ['授業科目', '科目区分', '単位種別', '単位数', '担当教員', '評価割合'],
    );
  });

  it('詳細オプションで概要を追加する', () => {
    const payload = formatSyllabus(subject, detail, { detail: true });
    assert.deepEqual(
      payload.fields.map((field) => field.name),
      ['授業科目', '科目区分', '単位種別', '単位数', '担当教員', '評価割合', '概要'],
    );
    const overview = payload.fields.find((field) => field.name === '概要');
    assert.ok(overview);
    assert.match(overview.value, /基本的な電気現象/);
  });

  it('科目区分は専門/必修の形にする', () => {
    const payload = formatSyllabus(subject, detail, { detail: false });
    const category = payload.fields.find((field) => field.name === '科目区分');
    assert.ok(category);
    assert.equal(category.value, '専門 / 必修');
  });

  it('単位種別と単位数を分けて出す', () => {
    const payload = formatSyllabus(subject, detail, { detail: false });
    const unitType = payload.fields.find((field) => field.name === '単位種別');
    assert.ok(unitType);
    assert.equal(unitType.value, '履修単位');
    const credits = payload.fields.find((field) => field.name === '単位数');
    assert.ok(credits);
    assert.equal(credits.value, '1');
  });

  it('タイトルに学科名を添える', () => {
    const payload = formatSyllabus(subject, detail, { detail: false });
    assert.equal(payload.title, '電子情報基礎（電子情報工学科）');
  });
});

describe('splitContent', () => {
  it('上限を超えたら改行で分割する', () => {
    const text = `${'a'.repeat(30)}\n${'b'.repeat(30)}`;
    const chunks = splitContent(text, 40);
    assert.ok(chunks.length >= 2);
    for (const chunk of chunks) assert.ok(chunk.length <= 40);
    assert.equal(chunks.join('').replace(/\n/g, '').length, 60);
  });

  it('分割は最大 3 件に制限する', () => {
    const chunks = splitContent('x'.repeat(1000), 10);
    assert.equal(chunks.length, 3);
  });
});

describe('truncate', () => {
  it('上限以内はそのまま返す', () => {
    assert.equal(truncate('abc', 10), 'abc');
  });

  it('上限を超えたら省略記号を付ける', () => {
    assert.equal(truncate('abcdef', 4), 'abc…');
  });
});
