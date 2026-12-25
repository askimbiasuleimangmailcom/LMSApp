const test = require('node:test');
const assert = require('node:assert/strict');
const {
  FORMS,
  PERIODS,
  SUBJECT_COURSES,
  buildStudentsForForm,
  buildTimetableEntries,
} = require('../scripts/seedSchoolData');

test('high-school seed defines four Forms with 30 school-only student records each', () => {
  assert.deepEqual(FORMS.map(({ number }) => number), [1, 2, 3, 4]);

  FORMS.forEach(({ number }) => {
    const students = buildStudentsForForm(number, `form-${number}`);
    assert.equal(students.length, 30);
    assert.equal(new Set(students.map(({ admissionNumber }) => admissionNumber)).size, 30);
    assert.ok(students.every((student) => student.class === `form-${number}`));
    assert.ok(students.every((student) => !Object.hasOwn(student, 'user')));
    assert.ok(students.every((student) => !/demo|grade|primary/i.test(
      `${student.admissionNumber} ${student.firstName} ${student.lastName}`,
    )));
  });
});

test('high-school timetables contain non-overlapping weekday periods for every form', () => {
  FORMS.forEach(({ number }) => {
    const entries = buildTimetableEntries({ _id: `form-${number}`, name: `Form ${number}` });
    assert.equal(entries.length, 5 * PERIODS.length);
    assert.ok(entries.every((entry) => entry.dayOfWeek >= 1 && entry.dayOfWeek <= 5));

    for (let day = 1; day <= 5; day += 1) {
      const dailyEntries = entries
        .filter((entry) => entry.dayOfWeek === day)
        .sort((left, right) => left.startTime.localeCompare(right.startTime));
      for (let index = 1; index < dailyEntries.length; index += 1) {
        assert.ok(dailyEntries[index - 1].endTime <= dailyEntries[index].startTime);
      }
    }
  });
});

test('LMS seed covers secondary-school subjects with structured lesson content', () => {
  assert.ok(SUBJECT_COURSES.length >= 8);
  assert.ok(SUBJECT_COURSES.every((course) => course.units.length >= 4));
  assert.ok(SUBJECT_COURSES.every((course) => (
    course.subject && course.description.length >= 100
      && !/demo|sample|primary|grade/i.test(`${course.subject} ${course.description}`)
  )));
});
