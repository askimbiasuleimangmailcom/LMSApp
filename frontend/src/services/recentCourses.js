const maxRecentCourses = 5

const storageKey = (userId) => `lms_recent_courses:${userId}`

export function getRecentCourses(userId) {
  if (!userId) return []
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId)) || '[]')
    return Array.isArray(saved)
      ? saved.filter((course) => course?.id && course?.title).slice(0, maxRecentCourses)
      : []
  } catch {
    return []
  }
}

export function recordRecentCourse(userId, course, path) {
  if (!userId || !course?._id || !course?.title) return
  const recent = getRecentCourses(userId).filter((item) => item.id !== course._id)
  const nextRecent = [
    { id: course._id, title: course.title, path, viewedAt: new Date().toISOString() },
    ...recent,
  ].slice(0, maxRecentCourses)
  localStorage.setItem(storageKey(userId), JSON.stringify(nextRecent))
  window.dispatchEvent(new Event('lms:recent-courses-updated'))
}
