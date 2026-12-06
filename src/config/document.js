// Human-editable defaults for the student cover-page workflow.
// Keep visual layout and PDF drawing code in DocumentStudio.jsx; keep business defaults here.
export const DEFAULT_COVER_DETAILS = Object.freeze({
  college: 'COLLEGE OF BUSINESS AND ECONOMICS',
  department: 'DEPARTMENT OF ACCOUNTING AND FINANCE.',
  programme: 'BACHELOR OF COMMERCE IN FINANCE',
  course: '', instructor: '', code: '', nature: 'INDIVIDUAL ASSIGNMENT',
  name: '', registration: '', courseShort: 'BCOM FIN', gender: '', signature: ''
});
export const MIN_GROUP_STUDENTS = 2;
export const MAX_GROUP_STUDENTS = 50;
export function clampGroupStudentCount(value) {
  const parsed = Number(value);
  const count = Number.isFinite(parsed) ? Math.floor(parsed) : MIN_GROUP_STUDENTS;
  return Math.max(MIN_GROUP_STUDENTS, Math.min(MAX_GROUP_STUDENTS, count));
}
export function createDefaultGroupStudent(course = DEFAULT_COVER_DETAILS.courseShort) {
  return { name: '', registration: '', course, gender: '', signature: '' };
}
export function createDefaultGroupStudents(count = MIN_GROUP_STUDENTS, course = DEFAULT_COVER_DETAILS.courseShort) {
  return Array.from({ length: clampGroupStudentCount(count) }, () => createDefaultGroupStudent(course));
}

export const GROUP_COVER_FIRST_PAGE_CAPACITY = 11;

export function splitGroupStudentsForCover(students = []) {
  const list = Array.isArray(students) ? students : [];
  return {
    firstPage: list.slice(0, GROUP_COVER_FIRST_PAGE_CAPACITY),
    continuation: list.slice(GROUP_COVER_FIRST_PAGE_CAPACITY)
  };
}
