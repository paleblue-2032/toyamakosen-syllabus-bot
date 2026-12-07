import { defaultYear } from '../src/constants.js';
import { buildIndex, findSubject, indexedSubjects, loadSyllabus } from '../src/index-store.js';
import { formatSyllabus, formatEvaluation } from '../src/format.js';

const year = String(defaultYear());
console.log(`年度: ${year}`);

await buildIndex(year);
const subjects = indexedSubjects();
console.log(`インデックス: ${subjects.length} 件`);

const departmentId = process.argv[2] ?? '15';
const grade = Number(process.argv[3] ?? '1');
const name = process.argv[4] ?? '電子情報基礎';

const subject = findSubject(subjects, {
  departmentId,
  grade: String(grade),
  name,
  year,
});

if (!subject) {
  console.error(`見つかりません: ${departmentId} ${grade}年 ${name}`);
  process.exit(1);
}

const detail = await loadSyllabus(subject);
console.log('--- 評価割合 ---');
console.log(formatEvaluation(detail));
console.log('--- 既定表示 ---');
console.log(JSON.stringify(formatSyllabus(subject, detail, { detail: false }), null, 2));
console.log('--- 詳細表示 ---');
console.log(JSON.stringify(formatSyllabus(subject, detail, { detail: true }), null, 2));
