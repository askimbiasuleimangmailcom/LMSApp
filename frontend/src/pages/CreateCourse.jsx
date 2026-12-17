import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import LessonManager from '../components/LessonManager.jsx'
import CourseThumbnail from '../components/CourseThumbnail.jsx'
import RichTextEditor from '../components/RichTextEditor.jsx'
import { useAuth } from '../context/useAuth.js'

function CreateCourse() {
  const { can } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState(null)
  const [form, setForm] = useState({
    title: '',
    description: '',
    thumbnail: '',
    thumbnailOrientation: 'auto',
    status: 'published',
    accessType: 'free',
    priceKes: 0,
    subscriptionDays: 30,
  })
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
        const {
          title,
          description,
          thumbnail,
          thumbnailOrientation,
          status,
          accessType,
          priceKes,
          subscriptionDays,
        } = data.course
        setCourse(data.course)
        setForm({
          title,
          description,
          thumbnail: thumbnail || '',
          thumbnailOrientation: thumbnailOrientation || 'auto',
          status: status || 'published',
          accessType: accessType || 'free',
          priceKes: priceKes || 0,
          subscriptionDays: subscriptionDays || 30,
        })
      })
      .catch((requestError) => setError(requestError.response?.data?.message || 'Unable to load course'))
      .finally(() => setLoading(false))
  }, [id])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (form.accessType !== 'free' && (!Number.isInteger(form.priceKes) || form.priceKes < 1)) {
      setError('Enter a whole-number price greater than 0 KES for paid access.')
      return
    }
    if (
      form.accessType === 'subscription' &&
      (!Number.isInteger(form.subscriptionDays) || form.subscriptionDays < 1 || form.subscriptionDays > 3650)
    ) {
      setError('Set a subscription term between 1 and 3,650 days.')
      return
    }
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
              <div className="field">
                <RichTextEditor
                  label="Description"
                  value={form.description}
                  onChange={(description) => setForm((current) => ({ ...current, description }))}
                  maxLength={3000}
                  required
                />
              </div>
              <div className="course-settings-grid">
                <div className="field">
                  <label htmlFor="course-status">Publication</label>
                  <select id="course-status" className="select" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="course-access-type">Course access and payment</label>
                  <select id="course-access-type" className="select" value={form.accessType} onChange={(event) => setForm({ ...form, accessType: event.target.value })}>
                    <option value="free">Free</option>
                    <option value="one_time">One-time payment</option>
                    <option value="subscription">Subscription</option>
                  </select>
                </div>
                {form.accessType !== 'free' && (
                  <div className="field">
                    <label htmlFor="course-price">Price (KES)</label>
                    <input id="course-price" className="input" type="number" min="1" step="1" required value={form.priceKes} onChange={(event) => setForm({ ...form, priceKes: event.target.value === '' ? '' : Number(event.target.value) })} />
                  </div>
                )}
                {form.accessType === 'subscription' && (
                  <div className="field">
                    <label htmlFor="course-subscription-days">Subscription term (days)</label>
                    <input id="course-subscription-days" className="input" type="number" min="1" max="3650" step="1" required value={form.subscriptionDays} onChange={(event) => setForm({ ...form, subscriptionDays: event.target.value === '' ? '' : Number(event.target.value) })} />
                  </div>
                )}
              </div>
              <div className="field">
                <label htmlFor="course-thumbnail">Thumbnail URL <span className="optional-label">Optional</span></label>
                <input id="course-thumbnail" className="input" type="url" placeholder="https://example.com/course-cover.jpg" value={form.thumbnail} onChange={(event) => { setForm({ ...form, thumbnail: event.target.value }); setThumbnailError('') }} />
                <label htmlFor="course-thumbnail-orientation">Thumbnail layout</label>
                <select
                  id="course-thumbnail-orientation"
                  className="select"
                  value={form.thumbnailOrientation}
                  onChange={(event) => setForm({ ...form, thumbnailOrientation: event.target.value })}
                >
                  <option value="auto">Auto-detect image shape</option>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
                <span className="thumbnail-upload-label">Auto matches the image shape. You can override it; the full image stays visible either way.</span>
                {can('courses.thumbnail.upload') && <span className="thumbnail-upload-label">Or upload a JPG, PNG, or WEBP image (5 MB max)</span>}
                {can('courses.thumbnail.upload') && <input className="input thumbnail-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingThumbnail || saving} onChange={uploadThumbnail} aria-label="Upload course thumbnail" />}
                {uploadingThumbnail && <p className="muted" role="status">Uploading thumbnail...</p>}
                {thumbnailError && <p className="alert thumbnail-feedback" role="alert">{thumbnailError}</p>}
                {form.thumbnail && (
                  <div className="thumbnail-preview">
                    <strong>Thumbnail preview</strong>
                    <CourseThumbnail
                      key={`${form.thumbnail}-${form.thumbnailOrientation}`}
                      thumbnail={form.thumbnail}
                      orientation={form.thumbnailOrientation}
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
