export interface SubjectRef {
  departmentId: string;
  linkDepartmentId: string;
  code: string;
  name: string;
  category: string;
  requirement: string;
  unitType: string;
  credits: string;
  teachers: string[];
  grades: number[];
  subjectId: string | null;
  subjectCode: string | null;
  year: string;
}

export interface EvaluationValue {
  label: string;
  value: string;
}

export interface EvaluationRow {
  label: string;
  values: EvaluationValue[];
}

export interface SyllabusDetail {
  name: string;
  code: string;
  category: string;
  requirement: string;
  unitType: string;
  credits: string;
  department: string;
  grade: string;
  term: string;
  teachers: string[];
  evaluations: EvaluationRow[];
  overview: string;
  yearLabel: string;
  year: string;
  requestedYear: string;
  url: string;
}

export interface FormattedSyllabus {
  title: string;
  url: string;
  fields: { name: string; value: string }[];
  footer: string;
}
