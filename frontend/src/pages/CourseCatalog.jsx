import { useEffect, useState } from 'react'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import CourseCard from '../components/CourseCard.jsx'

function CourseCatalog() {
  const [courses, setCourses] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    api.get('/courses', {
      params: search ? { search } : {},
      signal: controller.signal,
    })
      .then(({ data }) => setCourses(data.courses))
      .catch((requestError) => {
        if (requestError.code !== 'ERR_CANCELED') {
          setError(requestError.response?.data?.message || 'Unable to load courses')
        }
      })
      .finally(() => setLoading(false))

    return () => controller.abort()
  }, [search])

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page catalog-page">
        <div className="container">
          <div className="page-header">
            <div><p className="eyebrow">Course library</p><h1 className="page-title">Find your next course</h1><p className="page-subtitle">Build practical skills with focused, instructor-led lessons.</p></div>
          </div>
          <div className="catalog-toolbar">
            <div className="search-wrap">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8"/><path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
              <input type="search" className="input" placeholder="Search courses..." value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
          </div>
          {loading && <div className="empty-state"><p>Loading courses...</p></div>}
          {error && <p className="alert" role="alert">{error}</p>}
          {!loading && !error && courses.length === 0 && <div className="empty-state"><h2>No courses found</h2><p className="muted">Try another search term.</p></div>}
          <section className="course-grid">
            {courses.map((course) => <CourseCard key={course._id} course={course} />)}
          </section>
        </div>
      </main>
    </div>
  )
}

export default CourseCatalog
