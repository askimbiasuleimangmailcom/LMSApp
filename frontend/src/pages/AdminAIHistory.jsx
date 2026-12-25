import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'

const actionLabels = {
  tutor: 'Tutor',
  quiz: 'Practice quiz',
  summary: 'Lesson summary',
  recommendations: 'Recommendations',
  instructor_draft: 'Instructor draft',
  timetable_draft: 'Timetable draft',
}
const providerLabels = { gemini: 'Kimbi', copilot: 'Kimbi', claude: 'Claude' }

function Pagination({ pagination, onPageChange }) {
  if (pagination.pages <= 1) return null

  return (
    <div className="admin-ai-pagination">
      <button
        className="btn btn-secondary"
        type="button"
        disabled={pagination.page <= 1}
        onClick={() => onPageChange(pagination.page - 1)}
      >Previous</button>
      <span>Page {pagination.page} of {pagination.pages} · {pagination.total} total</span>
      <button
        className="btn btn-secondary"
        type="button"
        disabled={pagination.page >= pagination.pages}
        onClick={() => onPageChange(pagination.page + 1)}
      >Next</button>
    </div>
  )
}

function AdminAIHistory() {
  const requestId = useRef(0)
  const [learners, setLearners] = useState([])
  const [selectedLearner, setSelectedLearner] = useState(null)
  const [conversations, setConversations] = useState([])
  const [selectedConversation, setSelectedConversation] = useState(null)
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingConversations, setLoadingConversations] = useState(false)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [learnerPage, setLearnerPage] = useState(1)
  const [learnerSearch, setLearnerSearch] = useState('')
  const [learnerPagination, setLearnerPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [conversationPage, setConversationPage] = useState(1)
  const [conversationPagination, setConversationPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [messagePage, setMessagePage] = useState(1)
  const [messagesHaveOlder, setMessagesHaveOlder] = useState(false)
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/admin/users', {
      params: { role: 'student', limit: 25, page: learnerPage, search: learnerSearch },
    })
      .then(({ data }) => {
        if (active) {
          setLearners(data.users)
          setLearnerPagination(data.pagination)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load learners')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [learnerPage, learnerSearch])

  useEffect(() => {
    if (!selectedLearner) return undefined

    let active = true
    api.get('/ai/admin/conversations', {
      params: { studentId: selectedLearner._id, page: conversationPage },
    })
      .then(({ data }) => {
        if (active) {
          setConversations(data.conversations)
          setConversationPagination({
            page: data.pagination.page,
            pages: data.pagination.totalPages,
            total: data.pagination.total,
          })
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load learner conversations')
      })
      .finally(() => {
        if (active) setLoadingConversations(false)
      })

    return () => { active = false }
  }, [selectedLearner, conversationPage])

  const selectLearner = (learner) => {
    requestId.current += 1
    setError('')
    setSelectedLearner(learner)
    setConversations([])
    setSelectedConversation(null)
    setMessages([])
    setLoadingConversations(Boolean(learner))
    setLoadingMessages(false)
    setLoadingOlderMessages(false)
    setConversationPage(1)
    setConversationPagination({ page: 1, pages: 1, total: 0 })
    setMessagePage(1)
    setMessagesHaveOlder(false)
  }

  const openConversation = async (item) => {
    const currentRequestId = requestId.current + 1
    requestId.current = currentRequestId
    setError('')
    setSelectedConversation(item)
    setMessages([])
    setMessagePage(1)
    setMessagesHaveOlder(false)
    setLoadingOlderMessages(false)
    setLoadingMessages(true)
    try {
      const { data } = await api.get(
        `/ai/admin/conversations/${item._id}/messages`,
        { params: { page: 1 } },
      )
      if (currentRequestId !== requestId.current) return
      setSelectedConversation(data.conversation)
      setMessages(data.messages)
      setMessagePage(data.pagination.page)
      setMessagesHaveOlder(data.pagination.page < data.pagination.totalPages)
    } catch (requestError) {
      if (currentRequestId !== requestId.current) return
      setSelectedConversation(null)
      setError(requestError.response?.data?.message || 'Unable to load conversation')
    } finally {
      if (currentRequestId === requestId.current) setLoadingMessages(false)
    }
  }

  const loadOlderMessages = async () => {
    if (!selectedConversation) return
    const currentRequestId = requestId.current
    const nextPage = messagePage + 1
    setLoadingOlderMessages(true)
    setError('')
    try {
      const { data } = await api.get(
        `/ai/admin/conversations/${selectedConversation._id}/messages`,
        { params: { page: nextPage } },
      )
      if (currentRequestId !== requestId.current) return
      setMessages((current) => [...data.messages, ...current])
      setMessagePage(data.pagination.page)
      setMessagesHaveOlder(data.pagination.page < data.pagination.totalPages)
    } catch (requestError) {
      if (currentRequestId !== requestId.current) return
      setError(requestError.response?.data?.message || 'Unable to load older messages')
    } finally {
      if (currentRequestId === requestId.current) setLoadingOlderMessages(false)
    }
  }

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page ai-page">
        <div className="container">
          <div className="page-header">
            <div>
              <p className="eyebrow">Administrator review</p>
              <h1 className="page-title">Student AI conversations</h1>
              <p className="page-subtitle">Read-only review of student histories. Only student conversations are shown.</p>
            </div>
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="admin-ai-layout">
            <section className="card admin-ai-learners">
              <h2>Learners</h2>
              <input
                className="input"
                type="search"
                aria-label="Search learners"
                placeholder="Search name or email"
                value={learnerSearch}
                onChange={(event) => {
                  setLoading(true)
                  setLearnerSearch(event.target.value)
                  setLearnerPage(1)
                  selectLearner(null)
                }}
              />
              {loading && <p className="muted">Loading learners...</p>}
              {!loading && learners.length === 0 && <p className="muted">No learners match this search.</p>}
              {learners.map((learner) => (
                <button
                  className={`admin-ai-item ${selectedLearner?._id === learner._id ? 'active' : ''}`}
                  key={learner._id}
                  type="button"
                  aria-pressed={selectedLearner?._id === learner._id}
                  onClick={() => selectLearner(learner)}
                >
                  <strong>{learner.name}</strong>
                  <span>{learner.email}</span>
                </button>
              ))}
              <Pagination
                pagination={learnerPagination}
                onPageChange={(nextPage) => {
                  setLoading(true)
                  setLearnerPage(nextPage)
                  selectLearner(null)
                }}
              />
            </section>
            <section className="card admin-ai-conversations">
              <h2>{selectedLearner ? `${selectedLearner.name}'s conversations` : 'Conversations'}</h2>
              {selectedLearner && <p className="muted">{conversationPagination.total} saved conversations</p>}
              {!selectedLearner && <p className="muted">Select a learner to browse their AI history.</p>}
              {selectedLearner && loadingConversations && <p className="muted" role="status">Loading conversations...</p>}
              {selectedLearner && !loadingConversations && conversations.length === 0 && (
                <p className="muted">This learner has no saved AI conversations yet.</p>
              )}
              {selectedLearner && !loadingConversations && conversations.map((item) => (
                <button
                  className={`admin-ai-item ${selectedConversation?._id === item._id ? 'active' : ''}`}
                  key={item._id}
                  type="button"
                  aria-pressed={selectedConversation?._id === item._id}
                  disabled={loadingMessages}
                  onClick={() => openConversation(item)}
                >
                  <strong>{item.title}</strong>
                  <span>{actionLabels[item.action] || 'AI tool'}</span>
                  <small>{item.courseTitle || 'No course'} · {new Date(item.updatedAt).toLocaleString()}</small>
                </button>
              ))}
              {selectedLearner && (
                <Pagination
                  pagination={conversationPagination}
                  onPageChange={(nextPage) => {
                    setError('')
                    setLoadingConversations(true)
                    setConversationPage(nextPage)
                    requestId.current += 1
                    setSelectedConversation(null)
                    setMessages([])
                    setLoadingMessages(false)
                    setLoadingOlderMessages(false)
                  }}
                />
              )}
            </section>
            <section className="card admin-ai-detail" aria-live="polite">
              {loadingMessages && <p className="muted" role="status">Loading conversation...</p>}
              {!loadingMessages && !selectedConversation && (
                <div>
                  <p className="eyebrow">Conversation</p>
                  <h2>{selectedLearner ? 'Select a conversation to review' : 'Select a learner to review their history'}</h2>
                </div>
              )}
              {selectedConversation && (
                <>
                  <div className="admin-ai-detail-heading">
                    <div>
                      <p className="eyebrow">{selectedLearner?.name} · {actionLabels[selectedConversation.action]}</p>
                      <h2>{selectedConversation.title}</h2>
                      <p className="muted">{selectedConversation.courseTitle || 'No course'} · {selectedLearner?.email}</p>
                    </div>
                  </div>
                  <div className="ai-chat-messages">
                    {messagesHaveOlder && (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={loadingOlderMessages}
                        onClick={loadOlderMessages}
                      >{loadingOlderMessages ? 'Loading...' : 'Load older messages'}</button>
                    )}
                    {messages.map((turn) => (
                      <article className="ai-chat-turn" key={turn._id}>
                        <div className="ai-chat-user"><strong>Student</strong><p>{turn.prompt}</p></div>
                        <div className="ai-chat-assistant"><strong>{providerLabels[turn.provider] || turn.provider}</strong><ReactMarkdown>{turn.response}</ReactMarkdown></div>
                      </article>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  )
}

export default AdminAIHistory
