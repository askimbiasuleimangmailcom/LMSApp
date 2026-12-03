function CourseAccessBadge({ course }) {
  const accessType = ['one_time', 'subscription'].includes(course?.accessType)
    ? course.accessType
    : 'free'
  const label = accessType === 'one_time'
    ? 'One-time payment'
    : accessType === 'subscription' ? 'Subscription' : 'Free'

  return <span className={`course-access-badge course-access-${accessType}`}>{label}</span>
}

export default CourseAccessBadge
