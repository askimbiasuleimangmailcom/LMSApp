import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'

const actionsByRole = {
  student: [
    { id: 'tutor', label: 'Ask a course tutor' },
    { id: 'quiz', label: 'Practice quiz' },
    { id: 'summary', label: 'Lesson summary' },
    { id: 'recommendations', label: 'Course recommendations' },
  ],
  instructor: [{ id: 'instructor_draft', label: 'Instructor draft' }],
  admin: [{ id: 'admin_assistant', label: 'Admin assistant' }],
  superadmin: [{ id: 'platform_assistant', label: 'Platform assistant' }],
}

const defaultActionByRole = Object.fromEntries(
  Object.entries(actionsByRole).map(([role, actions]) => [role, actions[0].id]),
)
const actionLabels = Object.fromEntries(Object.values(actionsByRole).flat().map((action) => [action.id, action.label]))
const providerLabels = { gemini: 'Kimbi', copilot: 'Copilot', claude: 'Claude' }

function AIStudio() {
  const { user, can } = useAuth()
  const [searchParams] = useSearchParams()
  const isStudent = user?.role === 'student'
  const isInstructor = user?.role === 'instructor'
  const isAdmin = user?.role === 'admin'
  const isSuperAdmin = user?.role === 'superadmin'
  const isAdministrator = isAdmin || isSuperAdmin
  const [providers, setProviders] = useState([])
  const [courses, setCourses] = useState([])
  const [provider, setProvider] = useState('gemini')
  const [action, setAction] = useState(defaultActionByRole[user?.role] || '')
  const [courseId, setCourseId] = useState(searchParams.get('courseId') || '')
  const [lessonId, setLessonId] = useState('')
  const [message, setMessage] = useState('')
  const [interests, setInterests] = useState('')
  const [topic, setTopic] = useState('')
  const [conversations, setConversations] = useState([])
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingSetup, setLoadingSetup] = useState(true)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyPage, setHistoryPage] = useState(1)
  const [historyHasMore, setHistoryHasMore] = useState(false)
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false)
  const [messagePage, setMessagePage] = useState(1)
  const [messageHasOlder, setMessageHasOlder] = useState(false)
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false)

  useEffect(() => {
    let active = true
    const courseRequest = isStudent && can('enrollments.mine.read')
      ? api.get('/enrollments/my-courses').then(({ data }) =>
        data.enrollments.map((enrollment) => enrollment.course).filter(Boolean))
      : isInstructor && can('courses.list')
        ? api.get('/courses', { params: { limit: 100 } }).then(({ data }) => data.courses)
        : Promise.resolve([])
    const providerRequest = can('ai.providers.read')
      ? api.get('/ai/providers')
      : Promise.resolve({ data: { providers: [] } })
    const historyRequest = can('ai.conversations.read')
      ? api.get('/ai/conversations', { params: { page: 1 } })
      : Promise.resolve({ data: { conversations: [], pagination: { page: 1, totalPages: 1 } } })

    Promise.all([
      providerRequest,
      courseRequest,
      historyRequest,
    ])
      .then(([providerResponse, availableCourses, conversationResponse]) => {
        if (!active) return
        setProviders(providerResponse.data.providers)
        setCourses(availableCourses)
        setConversations(conversationResponse.data.conversations)
        setHistoryPage(1)
        setHistoryHasMore(conversationResponse.data.pagination.page < conversationResponse.data.pagination.totalPages)
        setCourseId((currentCourseId) => {
          if (availableCourses.some((course) => course._id === currentCourseId)) {
            return currentCourseId
          }
          return isStudent ? availableCourses[0]?._id || '' : ''
        })
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || 'Unable to load AI tools')
        }
      })
      .finally(() => {
        if (active) setLoadingSetup(false)
      })

    return () => { active = false }
  }, [can, isInstructor, isStudent])

  const selectedCourse = useMemo(
    () => courses.find((course) => course._id === courseId) || null,
    [courses, courseId],
  )
  const configuredProvider = providers.find((item) => item.id === provider)
  const providerAvailable = can('ai.providers.read') ? Boolean(configuredProvider?.available) : true

  const startNewChat = () => {
    setConversationId('')
    setMessages([])
    setMessagePage(1)
    setMessageHasOlder(false)
    setMessage('')
    setTopic('')
    setError('')
  }

  const openConversation = async (item) => {
    setError('')
    setLoadingHistory(true)
    try {
      const { data } = await api.get(`/ai/conversations/${item._id}/messages`, { params: { page: 1 } })
      setConversationId(item._id)
      setMessages(data.messages)
      setMessagePage(data.pagination.page)
      setMessageHasOlder(data.pagination.page < data.pagination.totalPages)
      setAction(item.action)
      setProvider(item.provider)
      setCourseId(item.courseId || '')
      setLessonId(item.lessonId || '')
      setMessage('')
      setTopic('')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load conversation')
    } finally {
      setLoadingHistory(false)
    }
  }

  const loadOlderHistory = async () => {
    const nextPage = historyPage + 1
    setLoadingMoreHistory(true)
    setError('')
    try {
      const { data } = await api.get('/ai/conversations', { params: { page: nextPage } })
      setConversations((current) => [...current, ...data.conversations])
      setHistoryPage(data.pagination.page)
      setHistoryHasMore(data.pagination.page < data.pagination.totalPages)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load older conversations')
    } finally {
      setLoadingMoreHistory(false)
    }
  }

  const loadOlderMessages = async () => {
    if (!conversationId) return
    const nextPage = messagePage + 1
    setLoadingOlderMessages(true)
    setError('')
    try {
      const { data } = await api.get(
        `/ai/conversations/${conversationId}/messages`,
        { params: { page: nextPage } },
      )
      setMessages((current) => [...data.messages, ...current])
      setMessagePage(data.pagination.page)
      setMessageHasOlder(data.pagination.page < data.pagination.totalPages)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load older messages')
    } finally {
      setLoadingOlderMessages(false)
    }
  }

  const deleteConversation = async (event, item) => {
    event.stopPropagation()
    if (!window.confirm(`Delete "${item.title}" and its conversation history?`)) return

    try {
      await api.delete(`/ai/conversations/${item._id}`)
      setConversations((current) => current.filter((conversation) => conversation._id !== item._id))
      if (conversationId === item._id) startNewChat()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete conversation')
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { data } = await api.post('/ai/generate', {
        action,
        provider,
        courseId: ((isStudent && action !== 'recommendations') || isInstructor) ? courseId || undefined : undefined,
        lessonId: action === 'summary' ? lessonId : undefined,
        message: ['tutor', 'admin_assistant', 'platform_assistant'].includes(action) ? message : undefined,
        interests: action === 'recommendations' ? interests : undefined,
        topic: action === 'instructor_draft' ? topic : undefined,
        ...(conversationId ? { conversationId } : {}),
      }, { timeout: 100000 })
      setConversationId(data.conversation._id)
      setMessages((current) => [...current, data.turn])
      setConversations((current) => [
        data.conversation,
        ...current.filter((item) => item._id !== data.conversation._id),
      ])
      setMessage('')
      setTopic('')
    } catch (requestError) {
      setError(requestError.code === 'ECONNABORTED'
        ? 'The AI response took too long. Try again with a shorter request.'
        : requestError.response?.data?.message || 'Unable to generate AI content')
    } finally {
      setLoading(false)
    }
  }

  const requiresCourse = isStudent && action !== 'recommendations'
  const showCourseContext = requiresCourse || (isInstructor && action === 'instructor_draft')
  const requiresMessage = ['tutor', 'admin_assistant', 'platform_assistant'].includes(action)
  const canSubmit = !loadingSetup && !loading && providerAvailable &&
    (!requiresCourse || Boolean(courseId)) &&
    (action !== 'summary' || Boolean(lessonId)) &&
    (!requiresMessage || Boolean(message.trim())) &&
    (action !== 'instructor_draft' || Boolean(topic.trim()))

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page ai-page">
        <div className="container">
          <div className="page-header">
            <div>
              <p className="eyebrow">{isStudent ? 'AI learning tools' : 'AI workspace'}</p>
              <h1 className="page-title">
                {isStudent
                  ? 'Learn with AI'
                  : isInstructor
                    ? 'AI content assistant'
                    : isAdmin ? 'AI admin assistant' : 'AI platform assistant'}
              </h1>
              <p className="page-subtitle">
                {isStudent
                  ? 'Get help grounded in your enrolled courses.'
                  : isInstructor
                    ? 'Draft original course materials for review. The assistant can use only your courses.'
                    : isAdmin
                      ? 'Get guidance for authorized student and instructor administration. The assistant cannot access or change LMS records.'
                      : 'Get platform-level guidance. The assistant cannot inspect or change live records or settings.'}
              </p>
            </div>
          </div>

          {error && <p className="alert" role="alert">{error}</p>}
          {loadingSetup ? (
            <div className="empty-state">Loading AI tools...</div>
          ) : (
            <div className="ai-layout">
              <form className="card ai-form" onSubmit={submit}>
                <div className="field">
                  <label htmlFor="ai-provider">AI provider</label>
                  <select
                    className="select"
                    id="ai-provider"
                    value={provider}
                    disabled={!can('ai.providers.read')}
                    onChange={(event) => setProvider(event.target.value)}
                  >
                    {providers.length ? providers.map((item) => (
                      <option key={item.id} value={item.id} disabled={!item.available}>
                        {item.name}{item.available ? '' : ' — not configured'}
                      </option>
                    )) : <option value={provider}>Selected provider</option>}
                  </select>
                </div>

                {!can('ai.providers.read') && (
                  <p className="ai-note" role="status">
                    Provider selection is disabled. AI requests will use the selected provider and may report an error if it is unavailable.
                  </p>
                )}
                {can('ai.providers.read') && !configuredProvider?.available && (
                  <p className="ai-note">
                    This provider is not configured yet. Ask your administrator to add its backend credentials.
                  </p>
                )}

                {isStudent ? (
                  <div className="field">
                    <label htmlFor="ai-action">What do you need?</label>
                    <select
                      className="select"
                      id="ai-action"
                      value={action}
                      onChange={(event) => {
                        startNewChat()
                        setAction(event.target.value)
                      }}
                    >
                      {actionsByRole.student.map((item) => (
                        <option key={item.id} value={item.id}>{item.label}</option>
                      ))}
                    </select>
                  </div>
                ) : isInstructor ? (
                  <p className="ai-note">Your generated draft is for review and editing before you add it to a course.</p>
                ) : (
                  <p className="ai-note">This assistant gives role-specific guidance only; it cannot perform administrative actions or access live LMS records.</p>
                )}

                {showCourseContext && (
                  <div className="field">
                    <label htmlFor="ai-course">{isStudent ? 'Enrolled course' : 'Course context (optional)'}</label>
                    <select
                      className="select"
                      id="ai-course"
                      required={isStudent}
                      value={courseId}
                      onChange={(event) => {
                        startNewChat()
                        setCourseId(event.target.value)
                        setLessonId('')
                      }}
                    >
                      {!isStudent && <option value="">New course / no course context</option>}
                      {courses.map((course) => (
                        <option key={course._id} value={course._id}>{course.title}</option>
                      ))}
                    </select>
                    {isStudent && courses.length === 0 && (
                      <span className="ai-help">Enroll in a course to use its tutor, quiz, and lesson-summary tools.</span>
                    )}
                  </div>
                )}

                {action === 'summary' && selectedCourse && (
                  <div className="field">
                    <label htmlFor="ai-lesson">Lesson</label>
                    <select
                      className="select"
                      id="ai-lesson"
                      required
                      value={lessonId}
                      onChange={(event) => {
                        startNewChat()
                        setLessonId(event.target.value)
                      }}
                    >
                      <option value="">Choose a lesson</option>
                      {(selectedCourse.lessons || []).map((lesson) => (
                        <option key={lesson._id} value={lesson._id}>{lesson.title}</option>
                      ))}
                    </select>
                  </div>
                )}

                {action === 'tutor' && (
                  <div className="field">
                    <label htmlFor="ai-question">Your question</label>
                    <textarea
                      className="textarea"
                      id="ai-question"
                      maxLength={2000}
                      required
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      placeholder="What would you like help understanding?"
                    />
                  </div>
                )}

                {isAdministrator && (
                  <div className="field">
                    <label htmlFor="ai-admin-request">What do you need help with?</label>
                    <textarea
                      className="textarea"
                      id="ai-admin-request"
                      maxLength={2000}
                      required
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      placeholder={isAdmin
                        ? 'Ask about authorized student or instructor administration.'
                        : 'Ask about platform administration, security, billing, or integrations.'}
                    />
                  </div>
                )}

                {action === 'recommendations' && (
                  <div className="field">
                    <label htmlFor="ai-interests">Your interests (optional)</label>
                    <textarea
                      className="textarea ai-short-textarea"
                      id="ai-interests"
                      maxLength={500}
                      value={interests}
                      onChange={(event) => setInterests(event.target.value)}
                      placeholder="For example: user research, Python, or analytics"
                    />
                  </div>
                )}

                {action === 'instructor_draft' && (
                  <div className="field">
                    <label htmlFor="ai-topic">What should the draft cover?</label>
                    <textarea
                      className="textarea"
                      id="ai-topic"
                      maxLength={1000}
                      required
                      value={topic}
                      onChange={(event) => setTopic(event.target.value)}
                      placeholder="Describe the lesson, outline, exercise, or course copy you need."
                    />
                  </div>
                )}

                {action === 'quiz' && <p className="ai-note">A five-question practice quiz with answers and explanations will be generated from the course content.</p>}

                <button className="btn btn-primary" type="submit" disabled={!canSubmit}>
                  {loading ? 'Generating...' : conversationId ? 'Continue chat' : 'Start chat'}
                </button>
                <p className="ai-help">
                  {isAdministrator
                    ? 'Only your prompt is sent to the selected provider; no LMS records are attached or changed.'
                    : 'Your prompts and relevant course or catalog text are sent to the selected provider.'}{' '}
                  {isStudent
                    ? 'Your chat history is retained until you delete it and may be reviewed by administrators.'
                    : 'Your chat history is private to your account and role, and retained until you delete it.'}{' '}
                  Avoid sensitive personal information.
                </p>
              </form>

              {can('ai.conversations.read') ? <aside className="card ai-history">
                <div className="ai-history-heading">
                  <div><p className="eyebrow">Private history</p><h2>Conversations</h2></div>
                  <button className="btn btn-secondary" type="button" onClick={startNewChat}>New chat</button>
                </div>
                {loadingHistory && <p className="muted">Loading conversation...</p>}
                {!loadingHistory && conversations.length === 0 && (
                  <p className="muted">Your saved conversations will appear here.</p>
                )}
                <div className="ai-history-list">
                  {conversations.map((item) => (
                    <div className={`ai-history-row ${conversationId === item._id ? 'active' : ''}`} key={item._id}>
                      <button
                        className="ai-history-item"
                        type="button"
                        aria-current={conversationId === item._id ? 'true' : undefined}
                        onClick={() => openConversation(item)}
                        disabled={loadingHistory}
                      >
                        <strong>{item.title}</strong>
                        <span>{actionLabels[item.action] || 'AI conversation'}</span>
                        <small>{item.courseTitle || 'No course'} · {new Date(item.updatedAt).toLocaleDateString()}</small>
                      </button>
                      <button
                        className="ai-history-delete"
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        onClick={(event) => deleteConversation(event, item)}
                        hidden={!can('ai.conversations.delete')}
                      >Delete</button>
                    </div>
                  ))}
                </div>
                {historyHasMore && (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={loadingMoreHistory}
                    onClick={loadOlderHistory}
                  >{loadingMoreHistory ? 'Loading...' : 'Load older conversations'}</button>
                )}
              </aside> : <aside className="card ai-history"><p className="muted">Conversation history is disabled for your account.</p></aside>}

              <section className="card ai-result" aria-live="polite">
                <div>
                  <p className="eyebrow">AI response</p>
                  <h2>{messages.length ? 'Conversation' : 'Your response will appear here'}</h2>
                </div>
                {messages.length
                  ? <div className="ai-chat-messages">
                    {messageHasOlder && (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={loadingOlderMessages}
                        onClick={loadOlderMessages}
                      >{loadingOlderMessages ? 'Loading...' : 'Load older messages'}</button>
                    )}
                    {messages.map((turn) => (
                      <article className="ai-chat-turn" key={turn._id || `${turn.createdAt}-${turn.prompt}`}>
                        <div className="ai-chat-user"><strong>You</strong><p>{turn.prompt}</p></div>
                        <div className="ai-chat-assistant"><strong>{providerLabels[turn.provider] || turn.provider}</strong><ReactMarkdown>{turn.response}</ReactMarkdown></div>
                      </article>
                    ))}
                  </div>
                  : <p className="muted">Start a chat or choose one from your history to continue.</p>}
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

export default AIStudio
