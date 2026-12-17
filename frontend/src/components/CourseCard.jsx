import { Link } from 'react-router-dom'
import CourseAccessBadge from './CourseAccessBadge.jsx'
import CourseThumbnail from './CourseThumbnail.jsx'
import { useAuth } from '../context/useAuth.js'

function CourseCard({ course, onAddToCart, inCart = false, cartFull = false }) {
  const { can } = useAuth()
  const isPaidCourse = ['one_time', 'subscription'].includes(course.accessType)
  const canAddToCart = isPaidCourse && onAddToCart && can('payments.create')

  return (
    <article className="card course-card">
      {course.thumbnail ? (
        <Link className="course-cover-link" to={`/courses/${course._id}`} aria-label={`Open ${course.title}`}>
          <CourseThumbnail thumbnail={course.thumbnail} orientation={course.thumbnailOrientation} alt={course.title} />
        </Link>
      ) : (
        <Link className="course-cover-link" to={`/courses/${course._id}`} aria-label={`Open ${course.title}`}>
          <div className="course-cover course-cover-fallback" aria-hidden="true">
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z" stroke="currentColor" strokeWidth="1.5"/><path d="M4 19a2 2 0 0 1 2-2h14" stroke="currentColor" strokeWidth="1.5"/></svg>
          </div>
        </Link>
      )}
      <div className="course-card-body">
        <div className="course-card-heading">
          <h2>{course.title}</h2>
          <CourseAccessBadge course={course} />
        </div>
        <div className="course-meta">
          {course.instructor && <span>By {course.instructor.name}</span>}
          <span>{course.lessons?.length || 0} lessons</span>
        </div>
        {isPaidCourse && (
          <p className="course-price">
            KES {course.priceKes?.toLocaleString()} · {course.accessType === 'subscription'
              ? `${course.subscriptionDays} days`
              : 'Lifetime access'}
          </p>
        )}
        <div className={`course-card-actions${canAddToCart ? '' : ' course-card-actions--single'}`}>
          <Link className="course-link course-card-view-link" to={`/courses/${course._id}`}>
            View course <span aria-hidden="true">→</span>
          </Link>
          {canAddToCart && (
            <button
              className="btn btn-secondary course-cart-button"
              type="button"
              disabled={inCart || cartFull}
              onClick={() => onAddToCart(course)}
            >
              {inCart ? 'Added to cart' : cartFull ? 'Cart is full' : 'Add to cart'}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export default CourseCard
