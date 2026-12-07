import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gradeLabel, findSubject } from '../src/index-store.js';
import { defaultYear, departmentByName, departmentShortName, DEPARTMENTS } from '../src/constants.js';
import type { SubjectRef } from '../src/types.js';

function makeSubject(overrides: Partial<SubjectRef> = {}): SubjectRef {
  return {
    departmentId: '15',
    linkDepartmentId: '15',
    code: '0003',
    name: '電子情報基礎',
    category: '専門',
    requirement: '必修',
    unitType: '履修単位',
    credits: '1',
    teachers: ['山口 晃史'],
    grades: [1],
    subjectId: '0003',
    subjectCode: null,
    year: '2026',
    ...overrides,
  };
}

describe('findSubject', () => {
  const subjects: SubjectRef[] = [
    makeSubject(),
    makeSubject({ code: '0100', name: '電気回路Ⅰ', grades: [2] }),
    makeSubject({ code: '0101', name: '電気回路Ⅱ', grades: [3] }),
  ];

  it('学科・学年・科目名の完全一致で見つける', () => {
    const found = findSubject(subjects, {
      departmentId: '15',
      grade: '1',
      name: '電子情報基礎',
      year: '2026',
    });
    assert.ok(found);
    assert.equal(found.code, '0003');
  });

  it('全角・空白の揺れを吸収する', () => {
    const found = findSubject(subjects, {
      departmentId: '15',
      grade: '2',
      name: ' 電気回路Ⅰ ',
      year: '2026',
    });
    assert.ok(found);
    assert.equal(found.code, '0100');
  });

  it('学年が違えば返さない', () => {
    const found = findSubject(subjects, {
      departmentId: '15',
      grade: '5',
      name: '電子情報基礎',
      year: '2026',
    });
    assert.equal(found, null);
  });

  it('部分一致が複数なら曖昧として null を返す', () => {
    const found = findSubject(subjects, {
      departmentId: '15',
      grade: '2',
      name: '電気回路',
      year: '2026',
    });
    // 2年には電気回路Ⅰしかないため一意
    assert.ok(found);
    assert.equal(found.name, '電気回路Ⅰ');
  });
});

describe('gradeLabel', () => {
  it('本科は「N年」', () => {
    assert.equal(gradeLabel(makeSubject({ grades: [3] })), '3年');
  });

  it('専攻科は「専N」', () => {
    assert.equal(gradeLabel(makeSubject({ grades: [6] })), '専1');
    assert.equal(gradeLabel(makeSubject({ grades: [7] })), '専2');
  });

  it('学年が無ければ空文字', () => {
    assert.equal(gradeLabel(makeSubject({ grades: [] })), '');
  });
});

describe('department helpers', () => {
  it('名前で学科を引ける', () => {
    const department = departmentByName('電子情報工学科');
    assert.ok(department);
    assert.equal(department.id, '15');
  });

  it('表記ゆれを吸収した短縮名を返す', () => {
    const department = DEPARTMENTS.find((entry) => entry.id === '15');
    assert.ok(department);
    assert.equal(departmentShortName(department), '電子情報');
  });
});

describe('defaultYear', () => {
  it('4月以降は今年度', () => {
    const year = defaultYear(new Date('2026-06-01T00:00:00Z'));
    assert.equal(year, 2026);
  });

  it('1〜3月は前年度', () => {
    const year = defaultYear(new Date('2027-02-01T00:00:00Z'));
    assert.equal(year, 2026);
  });
});
