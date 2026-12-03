const getCartKey = (userId) => `lms_course_cart_${userId}`

export const readCourseCart = (userId) => {
  const stored = localStorage.getItem(getCartKey(userId))
  if (!stored) return []

  const courseIds = JSON.parse(stored)
  if (!Array.isArray(courseIds) || courseIds.some((id) => typeof id !== 'string')) {
    throw new Error('Your saved course cart is invalid. Clear it and add courses again.')
  }
  return [...new Set(courseIds)]
}

export const saveCourseCart = (userId, courseIds) => {
  localStorage.setItem(getCartKey(userId), JSON.stringify([...new Set(courseIds)]))
}
