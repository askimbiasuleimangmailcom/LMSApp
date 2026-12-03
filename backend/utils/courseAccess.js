const hasCourseAccess = (enrollment, course) => {
  if (!enrollment || !course || course.status === 'archived') return false;
  if (course.accessType === 'free') return true;
  if (!Array.isArray(enrollment.appliedPaymentIds) || enrollment.appliedPaymentIds.length === 0) {
    return false;
  }
  return enrollment.accessType !== 'subscription' ||
    Boolean(enrollment.accessExpiresAt && enrollment.accessExpiresAt > new Date());
};

module.exports = hasCourseAccess;
