import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import CourseAccessBadge from '../components/CourseAccessBadge.jsx'
import CourseThumbnail from '../components/CourseThumbnail.jsx'
import { useAuth } from '../context/useAuth.js'
import { confirmAction } from '../services/actionFeedback.js'
import AIAccessManager from '../components/AIAccessManager.jsx'

function InstructorDashboard() {
  const { user, can } = useAuth()
  const isInstructor = user?.role === 'instructor'
  const [courses, setCourses] = useState([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ pages: 1, total: 0 })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(() => can('courses.list'))

  useEffect(() => {
    if (!user?._id || !can('courses.list')) return undefined

    let active = true
    api.get('/courses', {
      params: isInstructor
        ? { instructor: user._id, page, limit: 100 }
        : { page, limit: 100, includeArchived: true },
    })
      .then(({ data }) => {
        if (!active) return
        setCourses(data.courses)
        setPagination(data.pagination)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load courses')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [can, isInstructor, page, user?._id])

  const deleteCourse = async (courseId) => {
    if (!await confirmAction('Delete this course?', { confirmLabel: 'Delete', destructive: true })) return

    try {
      await api.delete(`/courses/${courseId}`)
      setCourses((current) => current.filter((course) => course._id !== courseId))
      setPagination((current) => ({ ...current, total: Math.max(current.total - 1, 0) }))
      if (courses.length === 1 && page > 1) setPage((current) => current - 1)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete course')
    }
  }

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page dashboard-page">
        <div className="container">
        <div className="page-header"><div><p className="eyebrow">{isInstructor ? 'Instructor workspace' : 'Administration'}</p><h1 className="page-title">{isInstructor ? 'My courses' : 'Course management'}</h1><p className="page-subtitle">{isInstructor ? 'Create and manage your learning programs.' : 'Manage courses across the learning platform.'}</p></div><div className="dashboard-actions">{isInstructor && can('ai.generate') && <Link className="btn btn-secondary" to="/ai">AI content assistant</Link>}{can('courses.create') && <Link className="btn btn-primary" to="/instructor/courses/new">Create course</Link>}</div></div>
        {loading && <div className="empty-state">Loading courses...</div>}
        {error && <p className="alert" role="alert">{error}</p>}
        {!loading && courses.length === 0 && <div className="empty-state"><h2>{can('courses.create') ? 'Create your first course' : 'No courses available'}</h2><p className="muted">{can('courses.create') ? 'Share your knowledge with students.' : 'No courses are available for this account.'}</p>{can('courses.create') && <Link className="btn btn-primary" style={{marginTop:'18px'}} to="/instructor/courses/new">Create course</Link>}</div>}
        <section className="instructor-grid">
          {courses.map((course) => (
            <article className="card instructor-card" key={course._id}>
              {course.thumbnail && <Link className="dashboard-cover-link" to={`/courses/${course._id}`} aria-label={`View ${course.title}`}><CourseThumbnail thumbnail={course.thumbnail} orientation={course.thumbnailOrientation} alt={course.title} /></Link>}
              <div><p className="course-kicker">{course.status === 'archived' ? 'Archived course' : 'Published course'}</p><CourseAccessBadge course={course} /><h2>{course.title}</h2><p className="muted">{course.lessons?.length || 0} lessons</p><div className="card-actions">{can('courses.update') && <Link className="btn btn-secondary" to={`/instructor/courses/${course._id}/edit`}>Edit course</Link>}{can('courses.delete') && <button className="btn btn-danger" type="button" onClick={() => deleteCourse(course._id)}>Delete</button>}</div></div>
            </article>
          ))}
        </section>
        {isInstructor && can('ai.controls.manage') && <AIAccessManager />}
        {pagination.pages > 1 && <div className="pagination-controls">
          <button className="btn btn-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {page} of {pagination.pages} · {pagination.total} courses</span>
          <button className="btn btn-secondary" type="button" disabled={page >= pagination.pages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>}
        </div>
      </main>
    </div>
  )
}

export default InstructorDashboard
