import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_COVER_DETAILS, MAX_GROUP_STUDENTS, MIN_GROUP_STUDENTS, clampGroupStudentCount, createDefaultGroupStudents } from '../src/config/document.js';
test('cover defaults preserve the current UDOM programme defaults', () => { assert.equal(DEFAULT_COVER_DETAILS.college, 'COLLEGE OF BUSINESS AND ECONOMICS'); assert.equal(DEFAULT_COVER_DETAILS.courseShort, 'BCOM FIN'); });
test('group size is clamped to the supported range', () => { assert.equal(clampGroupStudentCount(1), MIN_GROUP_STUDENTS); assert.equal(clampGroupStudentCount(999), MAX_GROUP_STUDENTS); assert.equal(clampGroupStudentCount('invalid'), MIN_GROUP_STUDENTS); });
test('group student factory creates the requested number with selected course', () => { const students = createDefaultGroupStudents(4, 'BCOM FIN'); assert.equal(students.length, 4); assert.equal(students[0].course, 'BCOM FIN'); });

import { splitGroupStudentsForCover, GROUP_COVER_FIRST_PAGE_CAPACITY } from '../src/config/document.js';

test('cover PDF roster pagination retains all group members up to the supported maximum', () => {
  const students = Array.from({ length: MAX_GROUP_STUDENTS }, (_, index) => ({ name: 'Student ' + (index + 1) }));
  const pages = splitGroupStudentsForCover(students);
  assert.equal(pages.firstPage.length, GROUP_COVER_FIRST_PAGE_CAPACITY);
  assert.equal(pages.continuation.length, MAX_GROUP_STUDENTS - GROUP_COVER_FIRST_PAGE_CAPACITY);
  assert.equal([...pages.firstPage, ...pages.continuation].length, MAX_GROUP_STUDENTS);
  assert.equal(pages.continuation.at(-1).name, 'Student 50');
});
