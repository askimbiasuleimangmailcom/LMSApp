const hasCourseAccess = (enrollment, course) => {
  if (!enrollment || !course) return false;
  if (course.accessType === 'free') return true;
  if (!Array.isArray(enrollment.appliedPaymentIds) || enrollment.appliedPaymentIds.length === 0) {
    return false;
  }
  return enrollment.accessType !== 'subscription' ||
    Boolean(enrollment.accessExpiresAt && enrollment.accessExpiresAt > new Date());
};

module.exports = hasCourseAccess;
