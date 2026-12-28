import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import RichTextEditor from '../components/RichTextEditor.jsx'
import RichTextContent from '../components/RichTextContent.jsx'
import { confirmAction } from '../services/actionFeedback.js'

const sections = {
  assignments: { label: 'Assignments', endpoint: '/learning-tools/assignments', key: 'assignments' },
  discussions: { label: 'Group discussion', endpoint: '/learning-tools/discussions', key: 'posts' },
  schedule: { label: 'Schedule', endpoint: '/learning-tools/schedule', key: 'events' },
  grades: { label: 'Grades', endpoint: '/learning-tools/grades', key: 'grades' },
  resources: { label: 'Resources', endpoint: '/learning-tools/resources', key: 'resources' },
}
const sectionPermissions = {
  assignments: 'learning.assignments.read',
  discussions: 'learning.discussions.read',
  schedule: 'learning.schedule.read',
  grades: 'learning.grades.read',
  resources: 'learning.resources.read',
}

const formatDate = (value) => value
  ? new Date(value).toLocaleString()
  : 'Not set'

const toDateTimeInput = (value) => {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}

function LMSWorkspace() {
  const { section } = useParams()
  const { user, can } = useAuth()
  const currentSection = sections[section]
  const [courses, setCourses] = useState([])
  const [courseId, setCourseId] = useState('')
  const [items, setItems] = useState([])
  const [loadingCourses, setLoadingCourses] = useState(true)
  const [loadingItems, setLoadingItems] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [replyTarget, setReplyTarget] = useState(null)
  const [replyText, setReplyText] = useState('')
  const [resourceType, setResourceType] = useState('file')
  const [editingAssignmentId, setEditingAssignmentId] = useState('')
  const [editingPostId, setEditingPostId] = useState('')
  const [editingPostText, setEditingPostText] = useState('')
  const [editingEventId, setEditingEventId] = useState('')
  const [editingResourceId, setEditingResourceId] = useState('')
  const [editingResourceType, setEditingResourceType] = useState('file')
  const [resourceCoverImages, setResourceCoverImages] = useState({})
  const [uploadingResourceCover, setUploadingResourceCover] = useState('')

  useEffect(() => {
    let active = true
    const request = user?.role === 'student'
      ? api.get('/enrollments/my-courses').then(({ data }) => (
        data.enrollments
          .filter((enrollment) => enrollment.hasAccess && enrollment.course)
          .map((enrollment) => enrollment.course)
      ))
      : api.get('/courses', {
        params: user?.role === 'instructor'
          ? { instructor: user._id, limit: 100 }
          : { limit: 100, includeArchived: true },
      }).then(({ data }) => data.courses)

    request
      .then((loadedCourses) => {
        if (!active) return
        setCourses(loadedCourses)
        setCourseId(loadedCourses[0]?._id || '')
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load courses')
      })
      .finally(() => {
        if (active) setLoadingCourses(false)
      })
    return () => { active = false }
  }, [user?._id, user?.role])

  useEffect(() => {
    if (!currentSection || !courseId) {
      return undefined
    }
    if (!can(sectionPermissions[section])) return undefined
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoadingItems(true)
        setError('')
        return api.get(currentSection.endpoint, { params: { courseId } })
      })
      .then((response) => {
        if (active && response) setItems(response.data[currentSection.key] || [])
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || `Unable to load ${currentSection.label.toLowerCase()}`)
      })
      .finally(() => {
        if (active) setLoadingItems(false)
      })
    return () => { active = false }
  }, [courseId, currentSection, section, can])

  const refreshItems = async () => {
    if (!currentSection || !courseId) return
    const { data } = await api.get(currentSection.endpoint, { params: { courseId } })
    setItems(data[currentSection.key] || [])
  }

  const runAction = async (action, successMessage) => {
    setError('')
    setNotice('')
    try {
      await action()
      await refreshItems()
      setNotice(successMessage)
      return true
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to complete this request')
      return false
    }
  }

  const createAssignment = (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    values.set('courseId', courseId)
    values.set('dueAt', new Date(values.get('dueAt')).toISOString())
    runAction(
      () => api.post('/learning-tools/assignments', Object.fromEntries(values)),
      'Assignment created.',
    ).then((succeeded) => { if (succeeded) form.reset() })
  }

  const submitAssignment = (event, assignmentId) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    if (!form.elements.namedItem('file')?.files?.length) values.delete('file')
    runAction(
      () => api.post(`/learning-tools/assignments/${assignmentId}/submissions`, values),
      'Submission saved.',
    ).then((succeeded) => { if (succeeded) form.reset() })
  }

  const updateAssignment = (event, assignmentId) => {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    values.dueAt = new Date(values.dueAt).toISOString()
    values.maxPoints = Number(values.maxPoints)
    runAction(
      () => api.patch(`/learning-tools/assignments/${assignmentId}`, values),
      'Assignment updated.',
    ).then((succeeded) => { if (succeeded) setEditingAssignmentId('') })
  }

  const gradeSubmission = (event, submissionId) => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    runAction(
      () => api.patch(`/learning-tools/submissions/${submissionId}/grade`, {
        points: Number(values.get('points')),
        feedback: values.get('feedback'),
      }),
      'Grade saved.',
    )
  }

  const createDiscussionPost = (event) => {
    event.preventDefault()
    const parentId = replyTarget?._id
    runAction(
      () => api.post('/learning-tools/discussions', {
        courseId,
        parentId,
        content: replyText,
      }),
      parentId ? 'Reply posted.' : 'Discussion started.',
    ).then((succeeded) => {
      if (!succeeded) return
      setReplyTarget(null)
      setReplyText('')
    })
  }

  const updateDiscussionPost = (event, postId) => {
    event.preventDefault()
    runAction(
      () => api.patch(`/learning-tools/discussions/${postId}`, { content: editingPostText }),
      'Discussion post updated.',
    ).then((succeeded) => {
      if (succeeded) setEditingPostId('')
    })
  }

  const createScheduleEvent = (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    values.startsAt = new Date(values.startsAt).toISOString()
    values.endsAt = values.endsAt ? new Date(values.endsAt).toISOString() : ''
    runAction(
      () => api.post('/learning-tools/schedule', { ...values, courseId }),
      'Schedule event added.',
    ).then((succeeded) => { if (succeeded) form.reset() })
  }

  const updateScheduleEvent = (event, eventId) => {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    values.startsAt = new Date(values.startsAt).toISOString()
    values.endsAt = values.endsAt ? new Date(values.endsAt).toISOString() : ''
    runAction(
      () => api.patch(`/learning-tools/schedule/${eventId}`, values),
      'Schedule event updated.',
    ).then((succeeded) => { if (succeeded) setEditingEventId('') })
  }

  const createResource = (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    values.set('courseId', courseId)
    values.set('type', resourceType)
    if (resourceType === 'file') {
      const files = [...form.querySelectorAll('input[name="files"]')]
        .flatMap((input) => [...input.files])
      setError('')
      setNotice('')
      if (files.length > 20) {
        setError('Choose up to 20 files at a time.')
        return
      }
      if (files.some((file) => file.size > 10 * 1024 * 1024)) {
        setError('Each file must be 10 MB or smaller.')
        return
      }
      values.delete('files')
      files.forEach((file) => {
        values.append('files', file)
        const relativePath = file.webkitRelativePath || ''
        const folders = relativePath.split('/').slice(0, -1)
        if (folders.length) folders.shift()
        values.append('folderPaths', folders.join('/'))
      })
    }
    runAction(
      () => api.post('/learning-tools/resources', values),
      'Course resource upload completed.',
    ).then((succeeded) => {
      if (!succeeded) return
      form.reset()
      setResourceCoverImages((current) => ({ ...current, new: '' }))
    })
  }

  const uploadResourceCover = async (event, resourceKey) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WEBP cover image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Book/resource cover images must be 5 MB or smaller.')
      return
    }

    setError('')
    setNotice('')
    setUploadingResourceCover(resourceKey)
    const uploadData = new FormData()
    uploadData.append('thumbnail', file)
    try {
      const { data } = await api.post('/courses/thumbnail', uploadData)
      const apiOrigin = new URL(api.defaults.baseURL).origin
      setResourceCoverImages((current) => ({
        ...current,
        [resourceKey]: new URL(data.thumbnail, apiOrigin).toString(),
      }))
      setNotice('Cover photo uploaded. Save the resource to apply it.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to upload cover photo')
    } finally {
      setUploadingResourceCover('')
    }
  }

  const updateResource = (event, resourceId) => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    values.set('type', editingResourceType)
    if (editingResourceType === 'link') values.delete('file')
    else if (!event.currentTarget.elements.namedItem('file')?.files?.length) values.delete('file')
    runAction(
      () => api.patch(`/learning-tools/resources/${resourceId}`, values),
      'Resource updated.',
    ).then((succeeded) => { if (succeeded) setEditingResourceId('') })
  }

  const downloadFile = async (url, filename) => {
    setError('')
    try {
      const { data } = await api.get(url, { responseType: 'blob' })
      const objectUrl = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = filename || 'course-file.pdf'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to download this file')
    }
  }

  const deleteItem = async (endpoint, id, label) => {
    if (!await confirmAction(`Remove this ${label.toLowerCase()}?`, { confirmLabel: 'Remove', destructive: true })) return
    runAction(
      () => api.delete(`${endpoint}/${id}`),
      `${label} removed.`,
    )
  }

  if (!currentSection) {
    return <div className="site-shell"><Navbar /><main className="page"><div className="container"><p className="alert">This workspace section is not available.</p></div></main></div>
  }

  const isStudent = user?.role === 'student'
  const isInstructor = user?.role === 'instructor'
  const isAdmin = ['admin', 'superadmin'].includes(user?.role)
  const canManage = isInstructor || isAdmin
  const hasSectionPermission = can(sectionPermissions[section])
  const selectedCourse = courses.find((course) => course._id === courseId)

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page dashboard-page">
        <div className="container">
          <div className="page-header">
            <div>
              <p className="eyebrow">{isStudent ? 'Student workspace' : isInstructor ? 'Instructor workspace' : 'Administration'}</p>
              <h1 className="page-title">{currentSection.label}</h1>
              <p className="page-subtitle">
                {isStudent
                  ? 'View and manage this area for your enrolled courses.'
                  : isInstructor
                    ? 'Manage this area for your courses.'
                    : 'Manage this area across courses.'}
              </p>
            </div>
          </div>
          <section className="card lms-workspace">
            <label className="field lms-course-select">
              <span>Course</span>
              <select
                className="select"
                value={courseId}
                onChange={(event) => {
                  setCourseId(event.target.value)
                  setNotice('')
                  setReplyTarget(null)
                  setReplyText('')
                }}
                disabled={loadingCourses || !courses.length}
              >
                {courses.map((course) => <option value={course._id} key={course._id}>{course.title}</option>)}
              </select>
            </label>
            {loadingCourses && <p className="muted">Loading courses...</p>}
            {!loadingCourses && !courses.length && (
              <p className="muted">
                {isStudent ? 'You need active course access to view this section.' : 'No courses are available.'}
              </p>
            )}
            {error && <p className="alert" role="alert">{error}</p>}
            {!hasSectionPermission && <p className="alert" role="alert">This workspace section is disabled for your account.</p>}
            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {hasSectionPermission && selectedCourse && loadingItems && <p className="muted" role="status">Loading {currentSection.label.toLowerCase()}...</p>}
            {hasSectionPermission && selectedCourse && !loadingItems && (
              <>
                {section === 'assignments' && (
                  <>
                    {canManage && can('learning.assignments.create') && (
                      <form className="lms-form" onSubmit={createAssignment}>
                        <h2>Create assignment</h2>
                        <label className="field"><span>Title</span><input className="input" name="title" maxLength="150" required /></label>
                        <RichTextEditor name="instructions" label="Instructions" maxLength={5000} required />
                        <label className="field"><span>Due date</span><input className="input" name="dueAt" type="datetime-local" required /></label>
                        <label className="field"><span>Maximum points</span><input className="input" name="maxPoints" type="number" min="1" max="10000" defaultValue="100" required /></label>
                        <button className="btn btn-primary" type="submit">Create assignment</button>
                      </form>
                    )}
                    <div className="lms-list">
                      {items.map((assignment) => (
                        <article className="card lms-item" key={assignment._id}>
                          <h2>{assignment.title}</h2>
                          <RichTextContent content={assignment.instructions} />
                          <p className="muted">Due {formatDate(assignment.dueAt)} · {assignment.maxPoints} points</p>
                          {canManage && (can('learning.assignments.update') || can('learning.assignments.delete')) && (
                            <div className="lms-action-row">
                              {can('learning.assignments.update') && <button className="btn btn-secondary" type="button" onClick={() => setEditingAssignmentId(editingAssignmentId === assignment._id ? '' : assignment._id)}>
                                {editingAssignmentId === assignment._id ? 'Cancel edit' : 'Edit assignment'}
                              </button>}
                              {can('learning.assignments.delete') && <button className="btn btn-danger" type="button" onClick={() => deleteItem('/learning-tools/assignments', assignment._id, 'Assignment')}>Delete assignment</button>}
                            </div>
                          )}
                          {canManage && can('learning.assignments.update') && editingAssignmentId === assignment._id && (
                            <form className="lms-form" onSubmit={(event) => updateAssignment(event, assignment._id)}>
                              <h3>Edit assignment</h3>
                              <label className="field"><span>Title</span><input className="input" name="title" maxLength="150" defaultValue={assignment.title} required /></label>
                              <RichTextEditor key={assignment._id} name="instructions" label="Instructions" maxLength={5000} defaultValue={assignment.instructions} required />
                              <label className="field"><span>Due date</span><input className="input" name="dueAt" type="datetime-local" defaultValue={toDateTimeInput(assignment.dueAt)} required /></label>
                              <label className="field"><span>Maximum points</span><input className="input" name="maxPoints" type="number" min="1" max="10000" defaultValue={assignment.maxPoints} required /></label>
                              <button className="btn btn-primary" type="submit">Save assignment</button>
                            </form>
                          )}
                          {isStudent && can('learning.assignments.submit') && (
                            <form className="lms-form" onSubmit={(event) => submitAssignment(event, assignment._id)}>
                              <label className="field"><span>Your response</span><textarea className="textarea" name="text" maxLength="20000" defaultValue={assignment.submission?.text || ''} disabled={Boolean(assignment.submission?.gradedAt) || new Date() >= new Date(assignment.dueAt)} /></label>
                              <label className="field"><span>Attach a document, image, or video (optional, up to 10 MB)</span><input className="input" name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.rtf,.txt,.csv,.jpg,.jpeg,.png,.gif,.webp,.avif,.bmp,.mp4,.m4v,.mov,.webm,.mpeg,.mpg,.3gp" disabled={Boolean(assignment.submission?.gradedAt) || new Date() >= new Date(assignment.dueAt)} /></label>
                              {can('learning.submissions.download') && assignment.submission?.file?.storageKey && (
                                <button
                                  className="text-button"
                                  type="button"
                                  onClick={() => downloadFile(`/learning-tools/submissions/${assignment.submission._id}/download`, assignment.submission.file.originalName)}
                                >
                                  Download submitted file: {assignment.submission.file.originalName}
                                </button>
                              )}
                              {assignment.submission?.gradedAt && <p className="muted">This submission has been graded and cannot be changed.</p>}
                              {!assignment.submission?.gradedAt && new Date() >= new Date(assignment.dueAt) && <p className="muted">The submission deadline has passed.</p>}
                              <button className="btn btn-secondary" type="submit" disabled={Boolean(assignment.submission?.gradedAt) || new Date() >= new Date(assignment.dueAt)}>Submit assignment</button>
                              {assignment.submission?.points !== null && assignment.submission?.points !== undefined && (
                                <p className="admin-notice">Grade: {assignment.submission.points} / {assignment.maxPoints}. {assignment.submission.feedback}</p>
                              )}
                            </form>
                          )}
                          {canManage && can('learning.assignments.read') && (
                            <div className="lms-submissions">
                              <h3>Submissions ({assignment.submissions?.length || 0})</h3>
                              {assignment.submissions?.map((submission) => (
                                <div className="lms-submission" key={submission._id}>
                                  <strong>{submission.student?.name || 'Student'}</strong>
                                  {submission.text && <p>{submission.text}</p>}
                                  {can('learning.submissions.download') && submission.file?.storageKey && (
                                    <button
                                      className="text-button"
                                      type="button"
                                      onClick={() => downloadFile(`/learning-tools/submissions/${submission._id}/download`, submission.file.originalName)}
                                    >
                                      Download {submission.file.originalName}
                                    </button>
                                  )}
                                  {canManage && can('learning.submissions.grade') && (
                                    <form className="lms-inline-form" onSubmit={(event) => gradeSubmission(event, submission._id)}>
                                      <label className="field"><span>Points (out of {assignment.maxPoints})</span><input className="input" name="points" type="number" min="0" max={assignment.maxPoints} step="any" defaultValue={submission.points ?? ''} required /></label>
                                      <label className="field"><span>Feedback</span><textarea className="textarea" name="feedback" maxLength="5000" defaultValue={submission.feedback} /></label>
                                      <button className="btn btn-secondary" type="submit">Save grade</button>
                                    </form>
                                  )}
                                  {isAdmin && submission.gradedAt && <p className="muted">Grade: {submission.points} / {assignment.maxPoints}</p>}
                                </div>
                              ))}
                            </div>
                          )}
                        </article>
                      ))}
                      {!items.length && <p className="muted">No assignments have been created for this course yet.</p>}
                    </div>
                  </>
                )}
                {section === 'discussions' && (
                  <>
                    {user && can('learning.discussions.create') && (
                      <form className="lms-form" onSubmit={createDiscussionPost}>
                        <h2>{replyTarget ? `Reply to ${replyTarget.author?.name || 'discussion'}` : 'Start a discussion'}</h2>
                        {replyTarget && <button className="text-button" type="button" onClick={() => setReplyTarget(null)}>Cancel reply</button>}
                        <label className="field"><span>Message</span><textarea className="textarea" maxLength="5000" required value={replyText} onChange={(event) => setReplyText(event.target.value)} /></label>
                        <button className="btn btn-primary" type="submit">{replyTarget ? 'Post reply' : 'Post discussion'}</button>
                      </form>
                    )}
                    <div className="lms-list">
                      {items.map((post) => (
                        <article className="card lms-item" key={post._id}>
                          {post.parent && <p className="muted">Reply to {post.parent.author?.name || 'a discussion'}</p>}
                          {post.deletedAt
                            ? <p className="muted">This discussion was removed by its author.</p>
                            : editingPostId === post._id
                            ? (
                              <form className="lms-form" onSubmit={(event) => updateDiscussionPost(event, post._id)}>
                                <label className="field"><span>Edit message</span><textarea className="textarea" maxLength="5000" required value={editingPostText} onChange={(event) => setEditingPostText(event.target.value)} /></label>
                                <div className="lms-action-row">
                                  <button className="btn btn-primary" type="submit">Save post</button>
                                  <button className="btn btn-secondary" type="button" onClick={() => setEditingPostId('')}>Cancel</button>
                                </div>
                              </form>
                            )
                            : <p>{post.content}</p>}
                          <p className="muted">{post.author?.name || 'User'} · {formatDate(post.createdAt)}</p>
                          {can('learning.discussions.create') && user && !post.parent && !post.deletedAt && <button className="text-button" type="button" onClick={() => { setReplyTarget(post); setReplyText('') }}>Reply</button>}
                          <div className="lms-action-row">
                            {can('learning.discussions.update') && !post.deletedAt && (canManage || String(post.author?._id) === String(user?._id)) && editingPostId !== post._id && (
                              <button className="btn btn-secondary" type="button" onClick={() => { setEditingPostId(post._id); setEditingPostText(post.content) }}>Edit post</button>
                            )}
                            {can('learning.discussions.delete') && (canManage || (!post.deletedAt && String(post.author?._id) === String(user?._id))) && (
                              <button className="btn btn-danger" type="button" onClick={() => deleteItem('/learning-tools/discussions', post._id, 'Discussion post')}>Delete post</button>
                            )}
                          </div>
                        </article>
                      ))}
                      {!items.length && <p className="muted">No discussions yet. Start the first one.</p>}
                    </div>
                  </>
                )}
                {section === 'schedule' && (
                  <>
                    {canManage && can('learning.schedule.create') && (
                      <form className="lms-form" onSubmit={createScheduleEvent}>
                        <h2>Add schedule event</h2>
                        <label className="field"><span>Event title</span><input className="input" name="title" maxLength="150" required /></label>
                        <label className="field"><span>Details</span><textarea className="textarea" name="description" maxLength="2000" /></label>
                        <label className="field"><span>Starts</span><input className="input" name="startsAt" type="datetime-local" required /></label>
                        <label className="field"><span>Ends (optional)</span><input className="input" name="endsAt" type="datetime-local" /></label>
                        <label className="field"><span>Location or meeting link</span><input className="input" name="location" maxLength="250" /></label>
                        <button className="btn btn-primary" type="submit">Add event</button>
                      </form>
                    )}
                    <div className="lms-list">
                      {items.map((event) => (
                        <article className="card lms-item" key={event._id}>
                          <h2>{event.title}</h2>
                          <p>{event.description}</p>
                          <p className="muted">{formatDate(event.startsAt)}{event.endsAt ? ` – ${formatDate(event.endsAt)}` : ''}</p>
                          {event.location && <p>{event.location}</p>}
                          {canManage && (can('learning.schedule.update') || can('learning.schedule.delete')) && (
                            <>
                              <div className="lms-action-row">
                                {can('learning.schedule.update') && <button className="btn btn-secondary" type="button" onClick={() => setEditingEventId(editingEventId === event._id ? '' : event._id)}>
                                  {editingEventId === event._id ? 'Cancel edit' : 'Edit event'}
                                </button>}
                                {can('learning.schedule.delete') && <button className="btn btn-danger" type="button" onClick={() => deleteItem('/learning-tools/schedule', event._id, 'Event')}>Remove event</button>}
                              </div>
                              {can('learning.schedule.update') && editingEventId === event._id && (
                                <form className="lms-form" onSubmit={(submitEvent) => updateScheduleEvent(submitEvent, event._id)}>
                                  <label className="field"><span>Event title</span><input className="input" name="title" maxLength="150" defaultValue={event.title} required /></label>
                                  <label className="field"><span>Details</span><textarea className="textarea" name="description" maxLength="2000" defaultValue={event.description} /></label>
                                  <label className="field"><span>Starts</span><input className="input" name="startsAt" type="datetime-local" defaultValue={toDateTimeInput(event.startsAt)} required /></label>
                                  <label className="field"><span>Ends (optional)</span><input className="input" name="endsAt" type="datetime-local" defaultValue={event.endsAt ? toDateTimeInput(event.endsAt) : ''} /></label>
                                  <label className="field"><span>Location or meeting link</span><input className="input" name="location" maxLength="250" defaultValue={event.location} /></label>
                                  <button className="btn btn-primary" type="submit">Save event</button>
                                </form>
                              )}
                            </>
                          )}
                        </article>
                      ))}
                      {!items.length && <p className="muted">No events are scheduled for this course.</p>}
                    </div>
                  </>
                )}
                {section === 'grades' && (
                  <div className="lms-list">
                    {items.map((grade) => (
                      <article className="card lms-item" key={grade._id}>
                        <h2>{grade.assignment?.title || 'Assignment'}</h2>
                        {canManage && <p className="muted">Student: {grade.student?.name || 'Student'}</p>}
                        {grade.points === null || grade.points === undefined
                          ? <p className="muted">Not graded yet.</p>
                          : <p className="lms-grade">{grade.points} / {grade.assignment?.maxPoints}</p>}
                        {grade.feedback && <p>{grade.feedback}</p>}
                        <p className="muted">Submitted {formatDate(grade.submittedAt)}{grade.gradedAt ? ` · Graded ${formatDate(grade.gradedAt)}` : ''}</p>
                        {canManage && can('learning.submissions.grade') && (
                          <form className="lms-inline-form" onSubmit={(event) => gradeSubmission(event, grade._id)}>
                            <label className="field"><span>Points (out of {grade.assignment?.maxPoints})</span><input className="input" name="points" type="number" min="0" max={grade.assignment?.maxPoints} step="any" defaultValue={grade.points ?? ''} required /></label>
                            <label className="field"><span>Feedback</span><textarea className="textarea" name="feedback" maxLength="5000" defaultValue={grade.feedback} /></label>
                            <button className="btn btn-secondary" type="submit">Save grade</button>
                          </form>
                        )}
                      </article>
                    ))}
                    {!items.length && <p className="muted">No assignment grades are available for this course yet.</p>}
                  </div>
                )}
                {section === 'resources' && (
                  <>
                    {canManage && can('learning.resources.create') && (
                      <form className="lms-form" onSubmit={createResource}>
                        <h2>Add course resource</h2>
                        <label className="field"><span>Title <span className="optional-label">{resourceType === 'file' ? 'Optional for file uploads' : 'Required for links'}</span></span><input className="input" name="title" maxLength="150" required={resourceType === 'link'} /></label>
                        <RichTextEditor name="description" label="Description" maxLength={2000} />
                        <label className="field"><span>Book/resource cover photo URL <span className="optional-label">Optional</span></span><input className="input" name="coverImage" type="url" maxLength="2048" value={resourceCoverImages.new || ''} onChange={(event) => setResourceCoverImages((current) => ({ ...current, new: event.target.value }))} /></label>
                        {can('courses.thumbnail.upload') && <label className="field"><span>Or upload a JPG, PNG, or WEBP cover (5 MB max)</span><input className="input thumbnail-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingResourceCover === 'new'} onChange={(event) => uploadResourceCover(event, 'new')} /></label>}
                        {resourceCoverImages.new && <img className="resource-cover-image" src={resourceCoverImages.new} alt="Book/resource cover preview" />}
                        <label className="field"><span>Resource type</span><select className="select" value={resourceType} onChange={(event) => setResourceType(event.target.value)}><option value="file">Documents, images, or videos</option><option value="link">External link</option></select></label>
                        {resourceType === 'file'
                          ? <>
                            <label className="field"><span>Select documents, images, or videos (up to 20 files, 10 MB each)</span><input className="input" name="files" type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.rtf,.txt,.csv,.jpg,.jpeg,.png,.gif,.webp,.avif,.bmp,.mp4,.m4v,.mov,.webm,.mpeg,.mpg,.3gp" /></label>
                            <label className="field"><span>Or select a course materials folder</span><input className="input" name="files" type="file" multiple directory="" webkitdirectory="" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.rtf,.txt,.csv,.jpg,.jpeg,.png,.gif,.webp,.avif,.bmp,.mp4,.m4v,.mov,.webm,.mpeg,.mpg,.3gp" /></label>
                          </>
                          : <label className="field"><span>URL</span><input className="input" name="url" type="url" maxLength="2048" required /></label>}
                        <button className="btn btn-primary" type="submit">Add resource</button>
                      </form>
                    )}
                    <div className="lms-list">
                      {items.map((resource) => (
                        <article className="card lms-item" key={resource._id}>
                          <h2>{resource.title}</h2>
                          {resource.file?.folderPath && <p className="muted">{resource.file.folderPath}</p>}
                          {resource.coverImage && <img className="resource-cover-image" src={resource.coverImage} alt={`Cover for ${resource.title}`} />}
                          {resource.description && <RichTextContent content={resource.description} />}
                          {resource.type === 'file'
                            ? can('learning.resources.download') && <button className="text-button" type="button" onClick={() => downloadFile(resource.downloadUrl, resource.file?.originalName)}>Download {resource.file?.originalName || 'course file'}</button>
                            : <a href={resource.url} target="_blank" rel="noreferrer">Open resource link</a>}
                          {canManage && (can('learning.resources.update') || can('learning.resources.delete')) && (
                            <>
                              <div className="lms-action-row">
                                {can('learning.resources.update') && <button
                                  className="btn btn-secondary"
                                  type="button"
                                  onClick={() => {
                                    setEditingResourceId(editingResourceId === resource._id ? '' : resource._id)
                                    setEditingResourceType(resource.type)
                                    setResourceCoverImages((current) => ({
                                      ...current,
                                      [resource._id]: resource.coverImage || '',
                                    }))
                                  }}
                                >
                                  {editingResourceId === resource._id ? 'Cancel edit' : 'Edit resource'}
                                </button>}
                                {can('learning.resources.delete') && <button className="btn btn-danger" type="button" onClick={() => deleteItem('/learning-tools/resources', resource._id, 'Resource')}>Remove resource</button>}
                              </div>
                              {can('learning.resources.update') && editingResourceId === resource._id && (
                                <form className="lms-form" onSubmit={(event) => updateResource(event, resource._id)}>
                                  <label className="field"><span>Title</span><input className="input" name="title" maxLength="150" defaultValue={resource.title} required /></label>
                                  <RichTextEditor key={resource._id} name="description" label="Description" maxLength={2000} defaultValue={resource.description} />
                                  <label className="field"><span>Book/resource cover photo URL <span className="optional-label">Optional</span></span><input className="input" name="coverImage" type="url" maxLength="2048" value={resourceCoverImages[resource._id] ?? resource.coverImage ?? ''} onChange={(event) => setResourceCoverImages((current) => ({ ...current, [resource._id]: event.target.value }))} /></label>
                                  {can('courses.thumbnail.upload') && <label className="field"><span>Or upload a replacement cover (5 MB max)</span><input className="input thumbnail-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingResourceCover === resource._id} onChange={(event) => uploadResourceCover(event, resource._id)} /></label>}
                                  {(resourceCoverImages[resource._id] ?? resource.coverImage) && <img className="resource-cover-image" src={resourceCoverImages[resource._id] ?? resource.coverImage} alt={`Cover preview for ${resource.title}`} />}
                                  <label className="field"><span>Resource type</span><select className="select" value={editingResourceType} onChange={(event) => setEditingResourceType(event.target.value)}><option value="file">Document, image, or video</option><option value="link">External link</option></select></label>
                                  {editingResourceType === 'file'
                                    ? <label className="field"><span>{resource.type === 'file' ? 'Replace file (optional, up to 10 MB)' : 'Select a document, image, or video (up to 10 MB)'}</span><input className="input" name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.rtf,.txt,.csv,.jpg,.jpeg,.png,.gif,.webp,.avif,.bmp,.mp4,.m4v,.mov,.webm,.mpeg,.mpg,.3gp" required={resource.type !== 'file'} /></label>
                                    : <label className="field"><span>URL</span><input className="input" name="url" type="url" maxLength="2048" defaultValue={resource.url} required /></label>}
                                  <button className="btn btn-primary" type="submit">Save resource</button>
                                </form>
                              )}
                            </>
                          )}
                        </article>
                      ))}
                      {!items.length && <p className="muted">No course resources have been added yet.</p>}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

export default LMSWorkspace
