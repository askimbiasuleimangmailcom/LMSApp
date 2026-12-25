import { useState } from 'react'
import api from '../services/api.js'
import { useAuth } from '../context/useAuth.js'
import RichTextEditor from './RichTextEditor.jsx'
import { confirmAction } from '../services/actionFeedback.js'

const emptyLesson = {
  title: '',
  chapterTitle: '',
  subchapterTitle: '',
  content: '',
  videoUrl: '',
  duration: 0,
  objectives: '',
  keyTakeaways: '',
}

function toLines(value) {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

function LessonManager({ course, onCourseChange }) {
  const { can } = useAuth()
  const [form, setForm] = useState(emptyLesson)
  const [editingId, setEditingId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  const lessons = [...(course.lessons || [])].sort((a, b) => a.order - b.order)

  const startEditing = (lesson) => {
    setEditingId(lesson._id)
    setForm({
      title: lesson.title,
      chapterTitle: lesson.chapterTitle || '',
      subchapterTitle: lesson.subchapterTitle || '',
      content: lesson.content || '',
      videoUrl: lesson.videoUrl || '',
      duration: lesson.duration || 0,
      objectives: (lesson.objectives || []).join('\n'),
      keyTakeaways: (lesson.keyTakeaways || []).join('\n'),
    })
    setError('')
    setNotice(`Editing "${lesson.title}". Changes are not saved yet.`)
  }

  const resetForm = () => {
    setEditingId(null)
    setForm(emptyLesson)
    setError('')
    setNotice('Lesson editor reset. No unsaved changes were saved.')
  }

  const saveLesson = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const values = {
      ...form,
      duration: Number(form.duration),
      objectives: toLines(form.objectives),
      keyTakeaways: toLines(form.keyTakeaways),
    }

    try {
      if (editingId) {
        const { data } = await api.put(`/courses/${course._id}/lessons/${editingId}`, values)
        onCourseChange({
          ...course,
          lessons: course.lessons.map((lesson) => lesson._id === editingId ? data.lesson : lesson),
        })
      } else {
        const { data } = await api.post(`/courses/${course._id}/lessons`, values)
        onCourseChange({ ...course, lessons: [...course.lessons, data.lesson] })
      }
      resetForm()
      setNotice(editingId ? 'Lesson changes saved successfully.' : 'Lesson added successfully.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save lesson')
    } finally {
      setSaving(false)
    }
  }

  const deleteLesson = async (lessonId) => {
    if (!await confirmAction('Delete this lesson? This cannot be undone.', { confirmLabel: 'Delete', destructive: true })) {
      setNotice('Deletion canceled. The lesson was not changed.')
      return
    }
    setError('')
    setNotice('')
    try {
      await api.delete(`/courses/${course._id}/lessons/${lessonId}`)
      const remaining = lessons
        .filter((lesson) => lesson._id !== lessonId)
        .map((lesson, order) => ({ ...lesson, order }))
      onCourseChange({ ...course, lessons: remaining })
      if (editingId === lessonId) resetForm()
      setNotice('Lesson deleted successfully.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete lesson')
    }
  }

  const moveLesson = async (lessonIndex, direction) => {
    const targetIndex = lessonIndex + direction
    if (targetIndex < 0 || targetIndex >= lessons.length) return

    const reordered = [...lessons]
    ;[reordered[lessonIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[lessonIndex]]
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/courses/${course._id}/lessons/reorder`, {
        lessonIds: reordered.map((lesson) => lesson._id),
      })
      onCourseChange({ ...course, lessons: data.lessons })
      setNotice(`Lesson moved ${direction < 0 ? 'up' : 'down'} successfully.`)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to reorder lessons')
    }
  }

  const updateField = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  return (
    <section className="lesson-manager card">
      <div className="lesson-manager-heading">
        <div>
          <p className="eyebrow">Learning content</p>
          <h2>Chapters and lessons</h2>
          <p className="page-subtitle">Group lessons into chapters, add learning material, and arrange the course sequence.</p>
        </div>
        <span className="lesson-count">{lessons.length} lessons</span>
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}

      <div className="lesson-manager-layout">
        <div className="lesson-outline">
          {lessons.length === 0 && (
            <div className="lesson-outline-empty">
              <strong>Your course is ready for its first lesson</strong>
              <span>Add a chapter title and lesson details to start building the curriculum.</span>
            </div>
          )}
          {lessons.map((lesson, index) => (
            <article className="lesson-outline-item" key={lesson._id}>
              <span className="lesson-order">{String(index + 1).padStart(2, '0')}</span>
              <div className="lesson-outline-copy">
                <span>{lesson.chapterTitle || 'Unassigned chapter'}</span>
                <strong>{lesson.title}</strong>
                {lesson.subchapterTitle && <small>{lesson.subchapterTitle}</small>}
                <small>{lesson.duration || 0} min{lesson.videoUrl ? ' · Video included' : ''}</small>
              </div>
              <div className="lesson-outline-actions">
                {can('courses.lessons.reorder') && <button className="icon-button" type="button" aria-label={`Move ${lesson.title} up`} disabled={index === 0} onClick={() => moveLesson(index, -1)}>↑</button>}
                {can('courses.lessons.reorder') && <button className="icon-button" type="button" aria-label={`Move ${lesson.title} down`} disabled={index === lessons.length - 1} onClick={() => moveLesson(index, 1)}>↓</button>}
                {can('courses.lessons.update') && <button className="text-button" type="button" onClick={() => startEditing(lesson)}>Edit</button>}
                {can('courses.lessons.delete') && <button className="text-button danger-text" type="button" onClick={() => deleteLesson(lesson._id)}>Delete</button>}
              </div>
            </article>
          ))}
        </div>

        {(editingId ? can('courses.lessons.update') : can('courses.lessons.create')) && <form className="lesson-editor-form" onSubmit={saveLesson}>
          <div className="lesson-editor-title">
            <h3>{editingId ? 'Edit lesson' : 'Add a lesson'}</h3>
            <p>Lesson content is grouped by chapter title.</p>
          </div>
          <div className="field">
            <label htmlFor="lesson-chapter">Chapter title</label>
            <input id="lesson-chapter" className="input" name="chapterTitle" required maxLength="120" placeholder="e.g. Foundations" value={form.chapterTitle} onChange={updateField} />
          </div>
          <div className="field">
            <label htmlFor="lesson-title">Lesson title</label>
            <input id="lesson-title" className="input" name="title" required maxLength="120" placeholder="What will this lesson cover?" value={form.title} onChange={updateField} />
          </div>
          <div className="field">
            <label htmlFor="lesson-subchapter">Subchapter label <span className="optional-label">Optional</span></label>
            <input id="lesson-subchapter" className="input" name="subchapterTitle" maxLength="120" placeholder="e.g. Concepts and practice" value={form.subchapterTitle} onChange={updateField} />
          </div>
          <div className="field">
            <label htmlFor="lesson-content">Lesson content</label>
            <RichTextEditor
              label="Lesson content"
              value={form.content}
              onChange={(content) => setForm((current) => ({ ...current, content }))}
            />
          </div>
          <div className="lesson-input-row">
            <div className="field">
              <label htmlFor="lesson-video">Video URL <span className="optional-label">Optional</span></label>
              <input id="lesson-video" className="input" name="videoUrl" type="url" placeholder="https://..." value={form.videoUrl} onChange={updateField} />
            </div>
            <div className="field">
              <label htmlFor="lesson-duration">Minutes</label>
              <input id="lesson-duration" className="input" name="duration" type="number" min="0" max="1440" value={form.duration} onChange={updateField} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="lesson-objectives">Learning objectives <span className="optional-label">One per line</span></label>
            <textarea id="lesson-objectives" className="textarea lesson-list-input" name="objectives" placeholder={'Explain the core concept\nApply it to a practical example'} value={form.objectives} onChange={updateField} />
          </div>
          <div className="field">
            <label htmlFor="lesson-takeaways">Key takeaways <span className="optional-label">One per line</span></label>
            <textarea id="lesson-takeaways" className="textarea lesson-list-input" name="keyTakeaways" placeholder={'The main idea to remember\nA recommended next step'} value={form.keyTakeaways} onChange={updateField} />
          </div>
          <div className="form-actions">
            {editingId && <button className="btn btn-secondary" type="button" onClick={resetForm}>Cancel edit</button>}
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save lesson' : 'Add lesson'}</button>
          </div>
        </form>}
      </div>
    </section>
  )
}

export default LessonManager
