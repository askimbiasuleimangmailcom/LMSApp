import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import { confirmAction } from '../services/actionFeedback.js'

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
const providerLabels = { gemini: 'Kimbi', copilot: 'Kimbi', claude: 'Claude' }

function AIStudio() {
  const { user, can } = useAuth()
  const [searchParams] = useSearchParams()
  const isStudent = user?.role === 'student'
  const isInstructor = user?.role === 'instructor'
  const isAdmin = user?.role === 'admin'
  const isSuperAdmin = user?.role === 'superadmin'
  const isAdministrator = isAdmin || isSuperAdmin
  const [historyOpen, setHistoryOpen] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 761px)').matches,
  )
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
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [dictating, setDictating] = useState(false)
  const messageEndRef = useRef(null)
  const previousMessageCountRef = useRef(0)
  const speechRecognitionRef = useRef(null)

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
  const currentConversation = conversations.find((item) => item._id === conversationId)

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [conversationId])

  useEffect(() => {
    if (messages.length > previousMessageCountRef.current && !loadingOlderMessages) {
      messageEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
    }
    previousMessageCountRef.current = messages.length
  }, [loadingOlderMessages, messages.length])

  useEffect(() => () => speechRecognitionRef.current?.abort(), [])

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
    if (!await confirmAction(`Delete "${item.title}" and its conversation history?`, { confirmLabel: 'Delete', destructive: true })) return

    try {
      await api.delete(`/ai/conversations/${item._id}`)
      setConversations((current) => current.filter((conversation) => conversation._id !== item._id))
      if (conversationId === item._id) startNewChat()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete conversation')
    }
  }

  const startDictation = () => {
    if (dictating) {
      speechRecognitionRef.current?.stop()
      return
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setError('Voice dictation is not supported in this browser. Try a Chromium-based browser or type your message.')
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = navigator.language || 'en-US'
    recognition.interimResults = false
    recognition.continuous = false
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim()
      if (!transcript) return
      const appendTranscript = (current) => `${current}${current.trim() ? ' ' : ''}${transcript}`
      if (action === 'instructor_draft') setTopic(appendTranscript)
      else if (action === 'recommendations') setInterests(appendTranscript)
      else setMessage(appendTranscript)
    }
    recognition.onerror = (event) => {
      setDictating(false)
      setError(event.error === 'not-allowed'
        ? 'Allow microphone access in your browser to use voice dictation.'
        : 'Voice dictation could not start. Please try again or type your message.')
    }
    recognition.onend = () => setDictating(false)
    speechRecognitionRef.current = recognition
    setError('')
    setDictating(true)
    recognition.start()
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
      <main className="page ai-page ai-studio-page">
        {loadingSetup ? (
          <div className="ai-loading-state">Loading AI workspace...</div>
        ) : (
          <div className={`ai-studio-layout${can('ai.conversations.read') ? ' has-history' : ''}${historyOpen ? ' history-open' : ''}`}>
            {can('ai.conversations.read') && historyOpen && (
              <>
                <button
                  className="ai-history-backdrop"
                  type="button"
                  aria-label="Close conversation history"
                  onClick={() => setHistoryOpen(false)}
                />
              <aside className="ai-history-sidebar" aria-label="Conversation history">
                <div className="ai-history-heading">
                  <div><p className="eyebrow">Your workspace</p><h2>Chats</h2></div>
                  <button className="ai-history-close" type="button" onClick={() => setHistoryOpen(false)} aria-label="Collapse chat history">×</button>
                </div>
                <button
                  className="ai-new-chat"
                  type="button"
                  onClick={() => {
                    startNewChat()
                    if (window.matchMedia('(max-width: 760px)').matches) setHistoryOpen(false)
                  }}
                ><span aria-hidden="true">＋</span> New chat</button>
                <div className="ai-history-list">
                  {loadingHistory && <p className="ai-sidebar-status">Loading conversation...</p>}
                  {!loadingHistory && conversations.length === 0 && (
                    <p className="ai-sidebar-status">Your saved chats will appear here.</p>
                  )}
                  {conversations.map((item) => (
                    <div className={`ai-history-row ${conversationId === item._id ? 'active' : ''}`} key={item._id}>
                      <button
                        className="ai-history-item"
                        type="button"
                        aria-current={conversationId === item._id ? 'true' : undefined}
                        onClick={() => {
                          openConversation(item)
                          if (window.matchMedia('(max-width: 760px)').matches) setHistoryOpen(false)
                        }}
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
                    className="btn btn-secondary ai-history-more"
                    type="button"
                    disabled={loadingMoreHistory}
                    onClick={loadOlderHistory}
                  >{loadingMoreHistory ? 'Loading...' : 'Load older chats'}</button>
                )}
              </aside>
              </>
            )}

            <section className="ai-chat-panel">
              <header className="ai-conversation-header">
                <div className="ai-conversation-title">
                  {can('ai.conversations.read') && (
                    <button
                      className="ai-history-toggle"
                      type="button"
                      aria-label={historyOpen ? 'Collapse conversation history' : 'Open conversation history'}
                      aria-expanded={historyOpen}
                      onClick={() => setHistoryOpen((current) => !current)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
                    </button>
                  )}
                  <span className="ai-brand-mark" aria-hidden="true">K</span>
                  <div>
                    <h1>{currentConversation?.title || 'New chat'}</h1>
                    <p>{providerLabels[provider] || configuredProvider?.name || 'AI assistant'}{selectedCourse ? ` · ${selectedCourse.title}` : ''}</p>
                  </div>
                </div>
                <div className="ai-header-actions">
                  {(!can('ai.conversations.read') || !historyOpen) && (
                    <button className="ai-header-new-chat" type="button" onClick={startNewChat}>＋ New chat</button>
                  )}
                  <button
                    className={`ai-settings-toggle${settingsOpen ? ' active' : ''}`}
                    type="button"
                    aria-expanded={settingsOpen}
                    onClick={() => setSettingsOpen((current) => !current)}
                  >{settingsOpen ? 'Close settings' : 'Context & settings'}</button>
                </div>
              </header>

              <div className="ai-transcript" aria-live="polite">
                {error && <p className="alert ai-chat-alert" role="alert">{error}</p>}
                {(messages.length > 0 || loading) && (
                  <div className="ai-message-list">
                    {messageHasOlder && (
                      <button
                        className="btn btn-secondary ai-load-older"
                        type="button"
                        disabled={loadingOlderMessages}
                        onClick={loadOlderMessages}
                      >{loadingOlderMessages ? 'Loading...' : 'Load earlier messages'}</button>
                    )}
                    {messages.map((turn) => (
                      <article className="ai-turn" key={turn._id || `${turn.createdAt}-${turn.prompt}`}>
                        <div className="ai-message-row user">
                          <div className="ai-user-bubble"><p>{turn.prompt}</p></div>
                        </div>
                        <div className="ai-message-row assistant">
                          <span className="ai-message-avatar" aria-hidden="true">K</span>
                          <div className="ai-message-content ai-chat-assistant">
                            <span className="ai-response-provider">{providerLabels[turn.provider] || turn.provider}</span>
                            <ReactMarkdown>{turn.response}</ReactMarkdown>
                          </div>
                        </div>
                      </article>
                    ))}
                    {loading && <div className="ai-thinking"><span className="ai-message-avatar" aria-hidden="true">K</span><span>Kimbi is thinking…</span></div>}
                    <div ref={messageEndRef} />
                  </div>
                )}

                {messages.length === 0 && !loading && (
                  <div className="ai-welcome">
                    <span className="ai-welcome-mark" aria-hidden="true">K</span>
                    <h2>{isStudent ? 'What would you like to learn today?' : 'How can I help?'}</h2>
                    <p>{isStudent
                      ? 'Ask a question about your enrolled course, or choose a learning tool below.'
                      : isInstructor
                        ? 'Draft course materials and learning activities with your AI assistant.'
                        : isAdmin
                          ? 'Ask for guidance about your authorized administration tasks.'
                          : 'Ask for platform guidance, security, billing, or integrations.'}</p>
                    {isStudent ? (
                      <div className="ai-suggestions">
                        {[
                          ['tutor', 'Ask a course question'],
                          ['quiz', 'Practice quiz'],
                          ['summary', 'Summarize a lesson'],
                        ].map(([nextAction, label]) => (
                          <button
                            className="ai-suggestion"
                            type="button"
                            key={nextAction}
                            onClick={() => {
                              startNewChat()
                              setAction(nextAction)
                              setSettingsOpen(nextAction !== 'tutor')
                            }}
                          >{label}</button>
                        ))}
                      </div>
                    ) : (
                      <div className="ai-suggestions">
                        <button
                          className="ai-suggestion"
                          type="button"
                          onClick={() => {
                            if (isInstructor) setTopic('Create a clear, beginner-friendly lesson outline about ')
                            else setMessage('Help me understand how to ')
                          }}
                        >{isInstructor ? 'Draft a lesson outline' : 'Help me understand a topic'}</button>
                        {isAdministrator && (
                          <button
                            className="ai-suggestion"
                            type="button"
                            onClick={() => setMessage('What are the recommended steps for ')}
                          >Recommended next steps</button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <form
                className="ai-composer-area"
                onSubmit={submit}
              >
                {settingsOpen && (
                  <div className="ai-settings-panel">
                    <div className="ai-settings-grid">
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
                      {isStudent && (
                        <div className="field">
                          <label htmlFor="ai-action">Learning tool</label>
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
                    </div>
                    {!can('ai.providers.read') && (
                      <p className="ai-settings-note" role="status">
                        Provider selection is disabled. AI requests will use the selected provider and may report an error if it is unavailable.
                      </p>
                    )}
                    {can('ai.providers.read') && !configuredProvider?.available && (
                      <p className="ai-settings-note">This provider is not configured yet. Ask your administrator to add its backend credentials.</p>
                    )}
                    {isInstructor && <p className="ai-settings-note">Your generated draft is for review and editing before you add it to a course.</p>}
                    {isAdministrator && <p className="ai-settings-note">This assistant gives role-specific guidance only; it cannot perform administrative actions or access live LMS records.</p>}
                    {action === 'quiz' && <p className="ai-settings-note">A five-question practice quiz with answers and explanations will be generated from the course content.</p>}
                  </div>
                )}

                <div className="ai-composer">
                  {requiresMessage ? (
                    <textarea
                      className="ai-composer-input"
                      aria-label={isStudent ? 'Your question' : 'What do you need help with?'}
                      maxLength={2000}
                      required
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault()
                          event.currentTarget.form?.requestSubmit()
                        }
                      }}
                      placeholder={isStudent
                        ? 'Ask anything about your course...'
                        : isAdmin
                          ? 'Ask about authorized student or instructor administration...'
                          : 'Ask about platform administration, security, billing, or integrations...'}
                    />
                  ) : action === 'instructor_draft' ? (
                    <textarea
                      className="ai-composer-input"
                      aria-label="What should the draft cover?"
                      maxLength={1000}
                      required
                      value={topic}
                      onChange={(event) => setTopic(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault()
                          event.currentTarget.form?.requestSubmit()
                        }
                      }}
                      placeholder="Describe the lesson, outline, exercise, or course copy you need..."
                    />
                  ) : action === 'recommendations' ? (
                    <textarea
                      className="ai-composer-input"
                      aria-label="Your interests (optional)"
                      maxLength={500}
                      value={interests}
                      onChange={(event) => setInterests(event.target.value)}
                      placeholder="Share your interests for more relevant course recommendations (optional)..."
                    />
                  ) : (
                    <div className="ai-composer-prompt">
                      {action === 'quiz'
                        ? 'Ready to create a practice quiz from your course.'
                        : 'Choose a lesson in Context & settings to create a summary.'}
                    </div>
                  )}
                  <div className="ai-composer-footer">
                    <span>{showCourseContext && selectedCourse ? selectedCourse.title : actionLabels[action] || 'AI assistant'}</span>
                    <div className="ai-composer-actions">
                      <button
                        className={`ai-mic-button${dictating ? ' active' : ''}`}
                        type="button"
                        aria-label={dictating ? 'Stop dictation' : 'Start voice dictation'}
                        aria-pressed={dictating}
                        onClick={startDictation}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8" /></svg>
                      </button>
                      <button className="ai-send-button" type="submit" disabled={!canSubmit} aria-label={loading ? 'Generating response' : 'Send message'}>
                        {loading ? <span className="ai-send-spinner" aria-hidden="true" /> : <span aria-hidden="true">↑</span>}
                      </button>
                    </div>
                  </div>
                </div>
                {((requiresCourse && !courseId) || (action === 'summary' && !lessonId) || !providerAvailable) && (
                  <p className="ai-composer-hint">
                    {!providerAvailable
                      ? 'The selected provider is not available. Choose a configured provider in Context & settings.'
                      : action === 'summary' && !lessonId
                        ? 'Choose a lesson in Context & settings before sending.'
                        : 'Choose an enrolled course in Context & settings before sending.'}
                  </p>
                )}
                <p className="ai-disclaimer">
                  {isAdministrator
                    ? 'Only your prompt is sent to the selected provider; no LMS records are attached or changed.'
                    : 'Your prompts and relevant course or catalog text are sent to the selected provider.'}{' '}
                  {isInstructor && 'Generated drafts are for your review before you add them to a course.'}{' '}
                  {isStudent
                    ? 'Your chat history is retained until you delete it and may be reviewed by administrators.'
                    : 'Your chat history is private to your account and role, and retained until you delete it.'}{' '}
                  Avoid sensitive personal information.
                </p>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}

export default AIStudio
