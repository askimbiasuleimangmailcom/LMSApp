import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import LessonManager from '../components/LessonManager.jsx'
import { useAuth } from '../context/useAuth.js'

function CreateCourse() {
  const { can } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState(null)
  const [form, setForm] = useState({ title: '', description: '', thumbnail: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [thumbnailError, setThumbnailError] = useState('')
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false)
  const [saving, setSaving] = useState(false)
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
    setNotice('')
    setSaving(true)

    try {
      if (id) {
        const { data } = await api.put(`/courses/${id}`, form)
        setCourse((current) => ({ ...current, ...data.course }))
        setNotice('Course details saved successfully.')
      } else {
        const { data } = await api.post('/courses', form)
        setCourse(data.course)
        setNotice('Course created successfully. You can now add chapters and lessons.')
        navigate(`/instructor/courses/${data.course._id}/edit`, { replace: true })
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save course')
    } finally {
      setSaving(false)
    }
  }

  const uploadThumbnail = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setThumbnailError('Choose a JPG, PNG, or WEBP image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setThumbnailError('The thumbnail must be 5 MB or smaller.')
      return
    }

    setThumbnailError('')
    setError('')
    setNotice('')
    setUploadingThumbnail(true)
    const uploadData = new FormData()
    uploadData.append('thumbnail', file)

    try {
      const { data } = await api.post('/courses/thumbnail', uploadData)
      const apiOrigin = new URL(api.defaults.baseURL).origin
      setForm((current) => ({
        ...current,
        thumbnail: new URL(data.thumbnail, apiOrigin).toString(),
      }))
      setNotice('Thumbnail uploaded and added to the course form.')
    } catch (requestError) {
      setThumbnailError(requestError.response?.data?.message || 'Unable to upload thumbnail')
    } finally {
      setUploadingThumbnail(false)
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
            {notice && <p className="admin-notice" role="status">{notice}</p>}
            <form className="course-form" onSubmit={submit}>
              <div className="field"><label htmlFor="course-title">Course title</label><input id="course-title" className="input" required minLength="3" placeholder="e.g. Introduction to Product Design" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></div>
              <div className="field"><label htmlFor="course-description">Description</label><textarea id="course-description" className="textarea" required minLength="10" placeholder="Describe what students will learn..." value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></div>
              <div className="field">
                <label htmlFor="course-thumbnail">Thumbnail URL <span className="optional-label">Optional</span></label>
                <input id="course-thumbnail" className="input" type="url" placeholder="https://example.com/course-cover.jpg" value={form.thumbnail} onChange={(event) => { setForm({ ...form, thumbnail: event.target.value }); setThumbnailError('') }} />
                {can('courses.thumbnail.upload') && <span className="thumbnail-upload-label">Or upload a JPG, PNG, or WEBP image (5 MB max)</span>}
                {can('courses.thumbnail.upload') && <input className="input thumbnail-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingThumbnail || saving} onChange={uploadThumbnail} aria-label="Upload course thumbnail" />}
                {uploadingThumbnail && <p className="muted" role="status">Uploading thumbnail...</p>}
                {thumbnailError && <p className="alert thumbnail-feedback" role="alert">{thumbnailError}</p>}
                {form.thumbnail && (
                  <div className="thumbnail-preview">
                    <strong>Thumbnail preview</strong>
                    <img
                      key={form.thumbnail}
                      src={form.thumbnail}
                      alt="Course thumbnail preview"
                      onError={() => setThumbnailError('This thumbnail could not be displayed. Check the URL or choose another image.')}
                      onLoad={() => setThumbnailError('')}
                    />
                  </div>
                )}
              </div>
              <div className="form-actions"><button className="btn btn-secondary" type="button" onClick={() => navigate('/instructor')}>Back to dashboard</button><button className="btn btn-primary" type="submit" disabled={saving || uploadingThumbnail}>{saving ? 'Saving...' : 'Save course details'}</button></div>
            </form>
          </div>
          {course && <LessonManager course={course} onCourseChange={setCourse} />}
        </div>
      </main>
    </div>
  )
}

export default CreateCourse
