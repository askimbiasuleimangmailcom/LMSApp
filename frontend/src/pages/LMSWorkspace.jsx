import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'

const sections = {
  assignments: { label: 'Assignments', endpoint: '/learning-tools/assignments', key: 'assignments' },
  discussions: { label: 'Group discussion', endpoint: '/learning-tools/discussions', key: 'posts' },
  schedule: { label: 'Schedule', endpoint: '/learning-tools/schedule', key: 'events' },
  grades: { label: 'Grades', endpoint: '/learning-tools/grades', key: 'grades' },
  resources: { label: 'Resources', endpoint: '/learning-tools/resources', key: 'resources' },
}

const formatDate = (value) => value
  ? new Date(value).toLocaleString()
  : 'Not set'

function LMSWorkspace() {
  const { section } = useParams()
  const { user } = useAuth()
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

  useEffect(() => {
    let active = true
    const request = user?.role === 'student'
      ? api.get('/enrollments/my-courses').then(({ data }) => (
        data.enrollments
          .filter((enrollment) => enrollment.hasAccess && enrollment.course)
          .map((enrollment) => enrollment.course)
      ))
      : api.get('/courses', {
        params: user?.role === 'instructor' ? { instructor: user._id, limit: 100 } : { limit: 100 },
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
  }, [courseId, currentSection])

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

  const createResource = (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    values.set('courseId', courseId)
    values.set('type', resourceType)
    runAction(
      () => api.post('/learning-tools/resources', values),
      'Resource added.',
    ).then((succeeded) => { if (succeeded) form.reset() })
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

  const deleteItem = (endpoint, id, label) => {
    if (!window.confirm(`Remove this ${label.toLowerCase()}?`)) return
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
                    : 'Review this area across courses.'}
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
            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {selectedCourse && loadingItems && <p className="muted" role="status">Loading {currentSection.label.toLowerCase()}...</p>}
            {selectedCourse && !loadingItems && (
              <>
                {section === 'assignments' && (
                  <>
                    {isInstructor && (
                      <form className="lms-form" onSubmit={createAssignment}>
                        <h2>Create assignment</h2>
                        <label className="field"><span>Title</span><input className="input" name="title" maxLength="150" required /></label>
                        <label className="field"><span>Instructions</span><textarea className="textarea" name="instructions" maxLength="5000" required /></label>
                        <label className="field"><span>Due date</span><input className="input" name="dueAt" type="datetime-local" required /></label>
                        <label className="field"><span>Maximum points</span><input className="input" name="maxPoints" type="number" min="1" max="10000" defaultValue="100" required /></label>
                        <button className="btn btn-primary" type="submit">Create assignment</button>
                      </form>
                    )}
                    <div className="lms-list">
                      {items.map((assignment) => (
                        <article className="card lms-item" key={assignment._id}>
                          <h2>{assignment.title}</h2>
                          <p>{assignment.instructions}</p>
                          <p className="muted">Due {formatDate(assignment.dueAt)} · {assignment.maxPoints} points</p>
                          {isStudent && (
                            <form className="lms-form" onSubmit={(event) => submitAssignment(event, assignment._id)}>
                              <label className="field"><span>Your response</span><textarea className="textarea" name="text" maxLength="20000" defaultValue={assignment.submission?.text || ''} /></label>
                              <label className="field"><span>Attach PDF (optional, up to 10 MB)</span><input className="input" name="file" type="file" accept="application/pdf,.pdf" /></label>
                              {assignment.submission?.file?.storageKey && (
                                <button
                                  className="text-button"
                                  type="button"
                                  onClick={() => downloadFile(`/learning-tools/submissions/${assignment.submission._id}/download`, assignment.submission.file.originalName)}
                                >
                                  Download submitted file: {assignment.submission.file.originalName}
                                </button>
                              )}
                              {assignment.submission?.gradedAt && <p className="muted">This submission has been graded and cannot be changed.</p>}
                              <button className="btn btn-secondary" type="submit" disabled={Boolean(assignment.submission?.gradedAt)}>Submit assignment</button>
                              {assignment.submission?.points !== null && assignment.submission?.points !== undefined && (
                                <p className="admin-notice">Grade: {assignment.submission.points} / {assignment.maxPoints}. {assignment.submission.feedback}</p>
                              )}
                            </form>
                          )}
                          {(isInstructor || isAdmin) && (
                            <div className="lms-submissions">
                              <h3>Submissions ({assignment.submissions?.length || 0})</h3>
                              {assignment.submissions?.map((submission) => (
                                <div className="lms-submission" key={submission._id}>
                                  <strong>{submission.student?.name || 'Student'}</strong>
                                  {submission.text && <p>{submission.text}</p>}
                                  {submission.file?.storageKey && (
                                    <button
                                      className="text-button"
                                      type="button"
                                      onClick={() => downloadFile(`/learning-tools/submissions/${submission._id}/download`, submission.file.originalName)}
                                    >
                                      Download {submission.file.originalName}
                                    </button>
                                  )}
                                  {isInstructor && (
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
                    {isStudent && (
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
                          <p>{post.content}</p>
                          <p className="muted">{post.author?.name || 'User'} · {formatDate(post.createdAt)}</p>
                          {isStudent && !post.parent && <button className="text-button" type="button" onClick={() => { setReplyTarget(post); setReplyText('') }}>Reply</button>}
                          {isInstructor && <button className="btn btn-danger" type="button" onClick={() => deleteItem('/learning-tools/discussions', post._id, 'Discussion post')}>Remove post</button>}
                        </article>
                      ))}
                      {!items.length && <p className="muted">No discussions yet. Start the first one.</p>}
                    </div>
                  </>
                )}
                {section === 'schedule' && (
                  <>
                    {isInstructor && (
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
                          {isInstructor && <button className="btn btn-danger" type="button" onClick={() => deleteItem('/learning-tools/schedule', event._id, 'Event')}>Remove event</button>}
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
                        {isAdmin && <p className="muted">Student: {grade.student?.name || 'Student'}</p>}
                        {grade.points === null || grade.points === undefined
                          ? <p className="muted">Not graded yet.</p>
                          : <p className="lms-grade">{grade.points} / {grade.assignment?.maxPoints}</p>}
                        {grade.feedback && <p>{grade.feedback}</p>}
                        <p className="muted">Submitted {formatDate(grade.submittedAt)}{grade.gradedAt ? ` · Graded ${formatDate(grade.gradedAt)}` : ''}</p>
                      </article>
                    ))}
                    {!items.length && <p className="muted">No assignment grades are available for this course yet.</p>}
                  </div>
                )}
                {section === 'resources' && (
                  <>
                    {isInstructor && (
                      <form className="lms-form" onSubmit={createResource}>
                        <h2>Add course resource</h2>
                        <label className="field"><span>Title</span><input className="input" name="title" maxLength="150" required /></label>
                        <label className="field"><span>Description</span><textarea className="textarea" name="description" maxLength="2000" /></label>
                        <label className="field"><span>Resource type</span><select className="select" value={resourceType} onChange={(event) => setResourceType(event.target.value)}><option value="file">PDF file</option><option value="link">External link</option></select></label>
                        {resourceType === 'file'
                          ? <label className="field"><span>PDF file (up to 10 MB)</span><input className="input" name="file" type="file" accept="application/pdf,.pdf" required /></label>
                          : <label className="field"><span>URL</span><input className="input" name="url" type="url" maxLength="2048" required /></label>}
                        <button className="btn btn-primary" type="submit">Add resource</button>
                      </form>
                    )}
                    <div className="lms-list">
                      {items.map((resource) => (
                        <article className="card lms-item" key={resource._id}>
                          <h2>{resource.title}</h2>
                          {resource.description && <p>{resource.description}</p>}
                          {resource.type === 'file'
                            ? <button className="text-button" type="button" onClick={() => downloadFile(resource.downloadUrl, resource.file?.originalName)}>Download {resource.file?.originalName || 'PDF file'}</button>
                            : <a href={resource.url} target="_blank" rel="noreferrer">Open resource link</a>}
                          {isInstructor && <button className="btn btn-danger" type="button" onClick={() => deleteItem('/learning-tools/resources', resource._id, 'Resource')}>Remove resource</button>}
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
