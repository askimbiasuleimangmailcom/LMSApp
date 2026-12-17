const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');

const validCourse = {
  title: 'Responsive Course',
  description: 'A course description long enough for validation.',
  instructor: '507f1f77bcf86cd799439011',
};

test('course thumbnail layout defaults to automatic orientation', () => {
  const course = new Course(validCourse);
  assert.equal(course.thumbnailOrientation, 'auto');
});

test('course thumbnail layout accepts explicit orientations and rejects unknown values', () => {
  const portraitCourse = new Course({ ...validCourse, thumbnailOrientation: 'portrait' });
  const landscapeCourse = new Course({ ...validCourse, thumbnailOrientation: 'landscape' });
  const invalidCourse = new Course({ ...validCourse, thumbnailOrientation: 'square' });

  assert.equal(portraitCourse.validateSync(), undefined);
  assert.equal(landscapeCourse.validateSync(), undefined);
  assert.equal(invalidCourse.validateSync().errors.thumbnailOrientation.kind, 'enum');
});
