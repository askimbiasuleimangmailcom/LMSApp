import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import LessonManager from '../components/LessonManager.jsx'

function CreateCourse() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState(null)
  const [form, setForm] = useState({ title: '', description: '', thumbnail: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(Boolean(id))

  useEffect(() => {
    if (!id) return

    api.get(`/courses/${id}`)
      .then(({ data }) => {
        const { title, description, thumbnail } = data.course
        setCourse(data.course)
        setForm({ title, description, thumbnail: thumbnail || '' })
      })
      .catch((requestError) => setError(requestError.response?.data?.message || 'Unable to load course'))
      .finally(() => setLoading(false))
  }, [id])

  const submit = async (event) => {
    event.preventDefault()
    setError('')

    try {
      if (id) {
        const { data } = await api.put(`/courses/${id}`, form)
        setCourse((current) => ({ ...current, ...data.course }))
      } else {
        const { data } = await api.post('/courses', form)
        navigate(`/instructor/courses/${data.course._id}/edit`, { replace: true })
        return
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save course')
    }
  }

  if (loading) return <div className="site-shell"><Navbar /><main className="page"><div className="container form-page"><div className="empty-state">Loading course...</div></div></main></div>

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page form-page">
        <div className="container">
          <div className="page-header"><div><p className="eyebrow">Course setup</p><h1 className="page-title">{id ? 'Edit course' : 'Create course'}</h1><p className="page-subtitle">{id ? 'Update your course details and build its curriculum.' : 'Start with the course information, then add chapters and lessons.'}</p></div></div>
          <div className="card course-form-card">
            {error && <p className="alert" role="alert">{error}</p>}
            <form className="course-form" onSubmit={submit}>
              <div className="field"><label htmlFor="course-title">Course title</label><input id="course-title" className="input" required minLength="3" placeholder="e.g. Introduction to Product Design" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></div>
              <div className="field"><label htmlFor="course-description">Description</label><textarea id="course-description" className="textarea" required minLength="10" placeholder="Describe what students will learn..." value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></div>
              <div className="field"><label htmlFor="course-thumbnail">Thumbnail URL</label><input id="course-thumbnail" className="input" type="url" placeholder="https://example.com/course-cover.jpg" value={form.thumbnail} onChange={(event) => setForm({ ...form, thumbnail: event.target.value })} /></div>
              <div className="form-actions"><button className="btn btn-secondary" type="button" onClick={() => navigate('/instructor')}>Back to dashboard</button><button className="btn btn-primary" type="submit">Save course details</button></div>
            </form>
          </div>
          {course && <LessonManager course={course} onCourseChange={setCourse} />}
        </div>
      </main>
    </div>
  )
}

export default CreateCourse
