import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import CourseAccessBadge from '../components/CourseAccessBadge.jsx'
import CourseThumbnail from '../components/CourseThumbnail.jsx'

function Dashboard() {
  const [enrollments, setEnrollments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/enrollments/my-courses')
      .then(({ data }) => setEnrollments(data.enrollments))
      .catch((requestError) => {
        setError(requestError.response?.data?.message || 'Unable to load your courses')
      })
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page dashboard-page">
        <div className="container">
        <div className="page-header"><div><p className="eyebrow">Student workspace</p><h1 className="page-title">My learning</h1><p className="page-subtitle">Pick up where you left off.</p></div><div className="dashboard-actions"><Link className="btn btn-secondary" to="/ai">AI learning tools</Link><Link className="btn btn-primary" to="/courses">Browse courses</Link></div></div>
        {loading && <div className="empty-state">Loading courses...</div>}
        {error && <p className="alert" role="alert">{error}</p>}
        {!loading && !error && enrollments.length === 0 && (
          <div className="empty-state"><h2>Start your learning journey</h2><p className="muted">You are not enrolled in any courses yet.</p><Link className="btn btn-primary" style={{marginTop:'18px'}} to="/courses">Explore courses</Link></div>
        )}
        <section className="learning-grid">
          {enrollments.map((enrollment) => {
            const course = enrollment.course
            if (!course) return null
            const expired = enrollment.accessType === 'subscription' &&
              (!enrollment.accessExpiresAt || new Date(enrollment.accessExpiresAt) <= new Date())
            const archived = course.status === 'archived'
            const hasAccess = enrollment.hasAccess !== false && !expired && !archived
            const courseLink = hasAccess ? `/learning/${course._id}` : `/courses/${course._id}`
            const courseStatus = archived
              ? 'Archived by administrator'
              : expired
                ? 'Subscription expired'
                : hasAccess && enrollment.accessType !== 'free'
                  ? 'Paid'
                  : hasAccess ? 'In progress' : 'Payment required'
            const courseLinkLabel = archived
              ? 'Course unavailable'
              : expired
                ? 'Renew access'
                : hasAccess ? 'Continue learning' : 'View payment options'

            return (
              <article className="card learning-card" key={enrollment._id}>
                {course.thumbnail && <Link className="dashboard-cover-link" to={courseLink} aria-label={`${hasAccess ? 'Continue learning' : 'Get access to'} ${course.title}`}><CourseThumbnail thumbnail={course.thumbnail} orientation={course.thumbnailOrientation} alt={course.title} /></Link>}
                <div><p className="course-kicker">{courseStatus}</p><CourseAccessBadge course={course} /><h2>{course.title}</h2>{enrollment.accessType === 'subscription' && enrollment.accessExpiresAt && <p className="muted">{expired ? 'Access expired' : 'Access until'} {new Date(enrollment.accessExpiresAt).toLocaleDateString()}</p>}<div className="progress-meta"><span>{enrollment.progress}% complete</span><strong>{enrollment.progress}%</strong></div><div className="progress-bar"><span style={{width:`${enrollment.progress}%`}}></span></div><Link className="course-link" to={courseLink}>{courseLinkLabel} <span>→</span></Link></div>
              </article>
            )
          })}
        </section>
        </div>
      </main>
    </div>
  )
}

export default Dashboard
