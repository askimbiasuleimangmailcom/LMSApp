import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import {
  Archive,
  Copy,
  Download,
  Headphones,
  Link,
  Mic,
  MicOff,
  MoreHorizontal,
  Pencil,
  Pin,
  Share2,
  Settings2,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import { confirmAction, promptAction } from '../services/actionFeedback.js'
import { collectFinalSpeechSegments } from '../utils/aiSpeech.js'

const MAX_AI_FILES = 3
const MAX_AI_ATTACHMENT_TEXT_LENGTH = 60000
const MAX_AI_PROMPT_LENGTH = 20000
const SPEECH_VOICE_STORAGE_KEY = 'kimbi_speech_voice'

const actionsByRole = {
  student: [
    { id: 'tutor', label: 'Ask a course tutor' },
    { id: 'quiz', label: 'Practice quiz' },
    { id: 'summary', label: 'Lesson summary' },
    { id: 'recommendations', label: 'Course recommendations' },
  ],
  instructor: [
    { id: 'instructor_draft', label: 'Instructor draft' },
    { id: 'timetable_draft', label: 'Timetable draft' },
  ],
  admin: [
    { id: 'admin_assistant', label: 'Admin assistant' },
    { id: 'timetable_draft', label: 'Timetable draft' },
  ],
  superadmin: [
    { id: 'platform_assistant', label: 'Platform assistant' },
    { id: 'timetable_draft', label: 'Timetable draft' },
  ],
}

const defaultActionByRole = Object.fromEntries(
  Object.entries(actionsByRole).map(([role, actions]) => [role, actions[0].id]),
)
const actionLabels = Object.fromEntries(Object.values(actionsByRole).flat().map((action) => [action.id, action.label]))
const providerLabels = { gemini: 'Kimbi', copilot: 'Kimbi', claude: 'Claude' }
const orderConversations = (items) => [...items].sort((left, right) => (
  Number(Boolean(right.isPinned)) - Number(Boolean(left.isPinned)) ||
  new Date(right.updatedAt || right.lastMessageAt || 0) - new Date(left.updatedAt || left.lastMessageAt || 0)
))
const speechTextFor = (markdown) => markdown
  .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1')
  .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/<[^>]*>/g, ' ')
  .replace(/^\s{0,3}#{1,6}\s+/gm, '')
  .replace(/^\s*[-*+]\s+/gm, '')
  .replace(/^\s*\d+[.)]\s+/gm, '')
  .replace(/^\s*>\s?/gm, '')
  .replace(/[`*_~|]/g, ' ')
  .replace(/^\s*[-: ]+\s*$/gm, '')
  .replace(/\s+/g, ' ')
  .trim()

const wordRangeAt = (text, index) => {
  let start = Math.max(0, Math.min(index, text.length))
  while (start < text.length && /\s/.test(text[start])) start += 1
  while (start > 0 && !/\s/.test(text[start - 1])) start -= 1
  let end = start
  while (end < text.length && !/\s/.test(text[end])) end += 1
  return { start, end }
}

function AIStudio() {
  const { user, can } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const isStudent = user?.role === 'student'
  const isInstructor = user?.role === 'instructor'
  const isAdmin = user?.role === 'admin'
  const isSuperAdmin = user?.role === 'superadmin'
  const isAdministrator = isAdmin || isSuperAdmin
  const [historyOpen, setHistoryOpen] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 761px)').matches,
  )
  const [showArchived, setShowArchived] = useState(false)
  const [openHistoryMenuId, setOpenHistoryMenuId] = useState('')
  const [historyMenuPosition, setHistoryMenuPosition] = useState({ top: 8, left: 8 })
  const [providers, setProviders] = useState([])
  const [courses, setCourses] = useState([])
  const [provider, setProvider] = useState('gemini')
  const [selectedAction, setAction] = useState(defaultActionByRole[user?.role] || '')
  const allowedActions = (actionsByRole[user?.role] || []).filter(({ id }) => can(`ai.feature.${id}`))
  const action = allowedActions.some(({ id }) => id === selectedAction)
    ? selectedAction
    : allowedActions[0]?.id || ''
  const [courseId, setCourseId] = useState(searchParams.get('courseId') || '')
  const [lessonId, setLessonId] = useState('')
  const [message, setMessage] = useState('')
  const [interests, setInterests] = useState('')
  const [topic, setTopic] = useState('')
  const [conversations, setConversations] = useState([])
  const [conversationId, setConversationId] = useState('')
  const [openedConversation, setOpenedConversation] = useState(null)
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
  const [includeLiveData, setIncludeLiveData] = useState(false)
  const [dictating, setDictating] = useState(false)
  const [voiceConversationEnabled, setVoiceConversationEnabled] = useState(false)
  const [voiceListening, setVoiceListening] = useState(false)
  const [voiceSpeaking, setVoiceSpeaking] = useState(false)
  const [speechVoices, setSpeechVoices] = useState([])
  const [selectedSpeechVoiceURI, setSelectedSpeechVoiceURI] = useState(
    () => window.localStorage.getItem(SPEECH_VOICE_STORAGE_KEY) || '',
  )
  const [attachments, setAttachments] = useState([])
  const [uploadingAttachments, setUploadingAttachments] = useState(false)
  const [speakingMessageId, setSpeakingMessageId] = useState('')
  const [readingHighlight, setReadingHighlight] = useState(null)
  const [notice, setNotice] = useState('')

  const messageEndRef = useRef(null)
  const previousMessageCountRef = useRef(0)
  const speechRecognitionRef = useRef(null)
  const speechSessionRef = useRef(0)
  const voiceModeRef = useRef(false)
  const voiceSessionRef = useRef(0)
  const voiceTurnTextRef = useRef('')
  const voiceSubmittingRef = useRef(false)
  const voiceSpeakingRef = useRef(false)
  const voiceRestartTimerRef = useRef(null)
  const voiceSubmitRef = useRef(null)
  const attachmentInputRef = useRef(null)
  const composerInputRef = useRef(null)
  const readingMarkRef = useRef(null)
  const historyMenuRef = useRef(null)
  const historyMenuTriggerRef = useRef(null)
  const selectedSpeechVoice = speechVoices.find((voice) => voice.voiceURI === selectedSpeechVoiceURI) || null

  useEffect(() => {
    const synthesis = window.speechSynthesis
    if (!synthesis) return undefined

    const loadSpeechVoices = () => {
      const availableVoices = synthesis.getVoices()
      setSpeechVoices(availableVoices)
      if (availableVoices.length > 0) {
        setSelectedSpeechVoiceURI((current) => (
          current && !availableVoices.some((voice) => voice.voiceURI === current) ? '' : current
        ))
      }
    }

    loadSpeechVoices()
    synthesis.addEventListener('voiceschanged', loadSpeechVoices)
    return () => synthesis.removeEventListener('voiceschanged', loadSpeechVoices)
  }, [])

  useEffect(() => {
    if (selectedSpeechVoiceURI) {
      window.localStorage.setItem(SPEECH_VOICE_STORAGE_KEY, selectedSpeechVoiceURI)
    } else {
      window.localStorage.removeItem(SPEECH_VOICE_STORAGE_KEY)
    }
  }, [selectedSpeechVoiceURI])

  useEffect(() => {
    if (!openHistoryMenuId) return undefined
    historyMenuRef.current?.querySelector('button')?.focus()
    const closeOnOutsideClick = (event) => {
      if (!historyMenuRef.current?.contains(event.target)) setOpenHistoryMenuId('')
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setOpenHistoryMenuId('')
        historyMenuTriggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [openHistoryMenuId])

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
      ? api.get('/ai/conversations', { params: { page: 1, archived: 'false' } })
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
  const currentConversation = conversations.find((item) => item._id === conversationId) ||
    (openedConversation?._id === conversationId ? openedConversation : null)

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [conversationId])

  useEffect(() => {
    if (messages.length > previousMessageCountRef.current && !loadingOlderMessages) {
      messageEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
    }
    previousMessageCountRef.current = messages.length
  }, [loadingOlderMessages, messages.length])

  useEffect(() => {
    readingMarkRef.current?.scrollIntoView({ block: 'nearest' })
  }, [readingHighlight?.start])

  useEffect(() => () => {
    voiceModeRef.current = false
    if (voiceRestartTimerRef.current) window.clearTimeout(voiceRestartTimerRef.current)
    speechRecognitionRef.current?.abort()
    speechSessionRef.current += 1
    voiceSessionRef.current += 1
    window.speechSynthesis?.cancel()
  }, [])

  const scheduleVoiceListening = () => {
    if (!voiceModeRef.current || voiceRestartTimerRef.current) return
    voiceRestartTimerRef.current = window.setTimeout(() => {
      voiceRestartTimerRef.current = null
      if (voiceModeRef.current) startVoiceListening()
    }, 350)
  }

  const startVoiceListening = () => {
    if (!voiceModeRef.current) return
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) return

    const recognition = new SpeechRecognition()
    const voiceSession = voiceSessionRef.current
    let processedResultCount = 0
    voiceTurnTextRef.current = ''
    recognition.lang = navigator.language || 'en-US'
    recognition.interimResults = false
    recognition.continuous = false
    recognition.onstart = () => {
      if (voiceModeRef.current && voiceSessionRef.current === voiceSession) {
        setVoiceListening(true)
        setNotice('Listening for your request...')
      }
    }
    recognition.onresult = (event) => {
      if (!voiceModeRef.current || voiceSessionRef.current !== voiceSession) return
      const { transcripts: newSegments, processedResultCount: nextProcessedResultCount } =
        collectFinalSpeechSegments(event.results, event.resultIndex, processedResultCount)
      processedResultCount = nextProcessedResultCount
      if (newSegments.length) {
        voiceTurnTextRef.current = [voiceTurnTextRef.current, ...newSegments].filter(Boolean).join(' ')
      }
    }
    recognition.onerror = (event) => {
      if (!voiceModeRef.current || voiceSessionRef.current !== voiceSession) return
      if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error)) {
        voiceModeRef.current = false
        voiceSessionRef.current += 1
        setVoiceConversationEnabled(false)
        setVoiceListening(false)
        setError(event.error === 'audio-capture'
          ? 'No microphone was found. Connect a microphone and try again.'
          : 'Allow microphone access in your browser to use voice conversation.')
      } else if (!['no-speech', 'aborted'].includes(event.error)) {
        voiceModeRef.current = false
        voiceSessionRef.current += 1
        setVoiceConversationEnabled(false)
        setVoiceListening(false)
        setError('Voice recognition stopped unexpectedly. Try voice conversation again or use dictation.')
      }
    }
    recognition.onend = () => {
      if (voiceSessionRef.current !== voiceSession) return
      if (speechRecognitionRef.current === recognition) speechRecognitionRef.current = null
      setVoiceListening(false)
      if (!voiceModeRef.current || voiceSubmittingRef.current) return
      const transcript = voiceTurnTextRef.current.trim()
      if (transcript) {
        voiceSubmittingRef.current = true
        void voiceSubmitRef.current?.(transcript)
      } else {
        scheduleVoiceListening()
      }
    }
    speechRecognitionRef.current = recognition
    try {
      recognition.start()
    } catch {
      speechRecognitionRef.current = null
      voiceModeRef.current = false
      setVoiceConversationEnabled(false)
      setVoiceListening(false)
      setError('Voice recognition could not start. Check microphone permission or use dictation.')
    }
  }

  const stopVoiceConversation = (statusMessage = '') => {
    voiceModeRef.current = false
    voiceSessionRef.current += 1
    voiceSubmittingRef.current = false
    voiceSpeakingRef.current = false
    if (voiceRestartTimerRef.current) {
      window.clearTimeout(voiceRestartTimerRef.current)
      voiceRestartTimerRef.current = null
    }
    speechRecognitionRef.current?.abort()
    speechRecognitionRef.current = null
    speechSessionRef.current += 1
    window.speechSynthesis?.cancel()
    setVoiceConversationEnabled(false)
    setVoiceListening(false)
    setVoiceSpeaking(false)
    setSpeakingMessageId('')
    setReadingHighlight(null)
    if (statusMessage) setNotice(statusMessage)
  }

  const startVoiceConversation = () => {
    if (voiceConversationEnabled) {
      stopVoiceConversation('Voice conversation ended.')
      return
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition || !window.speechSynthesis ||
      typeof window.SpeechSynthesisUtterance === 'undefined') {
      setError('Voice conversation is not supported in this browser. Try a current Chromium-based browser.')
      return
    }

    speechRecognitionRef.current?.abort()
    setDictating(false)
    voiceModeRef.current = true
    voiceSubmittingRef.current = false
    voiceSpeakingRef.current = false
    voiceSessionRef.current += 1
    speechSessionRef.current += 1
    setSpeakingMessageId('')
    setReadingHighlight(null)
    window.speechSynthesis.cancel()
    voiceSubmitRef.current = (transcript) => {
      const currentValue = composerInputRef.current?.value ??
        (action === 'instructor_draft' ? topic : action === 'recommendations' ? interests : message)
      const nextValue = `${currentValue}${currentValue.trim() ? ' ' : ''}${transcript}`
      if (nextValue.length > MAX_AI_PROMPT_LENGTH) {
        setError(`Voice input exceeds the ${MAX_AI_PROMPT_LENGTH.toLocaleString()}-character limit. Shorten it before continuing.`)
        voiceSubmittingRef.current = false
        scheduleVoiceListening()
        return
      }
      if (action === 'instructor_draft') {
        setTopic(nextValue)
        void submit(null, { topic: nextValue })
      } else if (action === 'recommendations') {
        setInterests(nextValue)
        void submit(null, { interests: nextValue })
      } else {
        setMessage(nextValue)
        void submit(null, { message: nextValue })
      }
    }
    setError('')
    setNotice('Starting voice conversation...')
    setVoiceConversationEnabled(true)
    startVoiceListening()
  }

  const startNewChat = () => {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.delete('conversationId')
    setSearchParams(nextSearchParams, { replace: true })
    setOpenHistoryMenuId('')
    setConversationId('')
    setOpenedConversation(null)
    setMessages([])
    setMessagePage(1)
    setMessageHasOlder(false)
    setMessage('')
    setTopic('')
    setError('')
    setNotice('')
    setAttachments([])
    stopVoiceConversation()
    speechRecognitionRef.current?.abort()
    setDictating(false)
    speechSessionRef.current += 1
    window.speechSynthesis?.cancel()
    setSpeakingMessageId('')
    setReadingHighlight(null)
  }

  const openConversation = async (item) => {
    stopVoiceConversation()
    setError('')
    setNotice('')
    setOpenHistoryMenuId('')
    setLoadingHistory(true)
    try {
      const { data } = await api.get(`/ai/conversations/${item._id}/messages`, { params: { page: 1 } })
      setConversationId(item._id)
      setOpenedConversation(data.conversation || item)
      setSearchParams((current) => {
        const next = new URLSearchParams(current)
        next.set('conversationId', item._id)
        return next
      }, { replace: true })
      setMessages(data.messages)
      setMessagePage(data.pagination.page)
      setMessageHasOlder(data.pagination.page < data.pagination.totalPages)
      setAction(item.action)
      setProvider(item.provider)
      setCourseId(item.courseId || '')
      setLessonId(item.lessonId || '')
      setMessage('')
      setTopic('')
      setAttachments([])
      speechRecognitionRef.current?.abort()
      setDictating(false)
      speechSessionRef.current += 1
      window.speechSynthesis?.cancel()
      setSpeakingMessageId('')
      setReadingHighlight(null)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load conversation')
    } finally {
      setLoadingHistory(false)
    }
  }

  const linkedConversationId = searchParams.get('conversationId')
  useEffect(() => {
    if (loadingSetup || !linkedConversationId || linkedConversationId === conversationId) return
    let active = true
    const loadLinkedConversation = async () => {
      try {
        const { data } = await api.get(
          `/ai/conversations/${linkedConversationId}/messages`,
          { params: { page: 1 } },
        )
        if (!active) return
        const item = data.conversation
        setConversationId(linkedConversationId)
        setOpenedConversation(item)
        setMessages(data.messages)
        setMessagePage(data.pagination.page)
        setMessageHasOlder(data.pagination.page < data.pagination.totalPages)
        setAction(item.action)
        setProvider(item.provider)
        setCourseId(item.courseId || '')
        setLessonId(item.lessonId || '')
        setMessage('')
        setTopic('')
        setAttachments([])
        speechRecognitionRef.current?.abort()
        setDictating(false)
        speechSessionRef.current += 1
        window.speechSynthesis?.cancel()
        setSpeakingMessageId('')
        setReadingHighlight(null)
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.message || 'Unable to load conversation')
      }
    }
    void loadLinkedConversation()
    return () => { active = false }
  }, [conversationId, linkedConversationId, loadingSetup])

  const loadOlderHistory = async () => {
    const nextPage = historyPage + 1
    setLoadingMoreHistory(true)
    setError('')
    try {
      const { data } = await api.get('/ai/conversations', {
        params: { page: nextPage, archived: String(showArchived) },
      })
      setConversations((current) => [...current, ...data.conversations])
      setHistoryPage(data.pagination.page)
      setHistoryHasMore(data.pagination.page < data.pagination.totalPages)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load older conversations')
    } finally {
      setLoadingMoreHistory(false)
    }
  }

  const toggleArchivedView = async () => {
    const nextShowArchived = !showArchived
    setLoadingHistory(true)
    setError('')
    try {
      const { data } = await api.get('/ai/conversations', {
        params: { page: 1, archived: String(nextShowArchived) },
      })
      setShowArchived(nextShowArchived)
      setConversations(data.conversations)
      setHistoryPage(1)
      setHistoryHasMore(data.pagination.page < data.pagination.totalPages)
      setOpenHistoryMenuId('')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load archived conversations')
    } finally {
      setLoadingHistory(false)
    }
  }

  const updateSavedConversation = async (item, updates, successNotice) => {
    setError('')
    try {
      const { data } = await api.patch(`/ai/conversations/${item._id}`, updates)
      const saved = data.conversation
      setConversations((current) => {
        const found = current.some((conversation) => conversation._id === saved._id)
        const updated = current.map((conversation) => (
          conversation._id === saved._id ? saved : conversation
        ))
        if (Boolean(saved.isArchived) !== showArchived) {
          return updated.filter((conversation) => conversation._id !== saved._id)
        }
        return orderConversations(found ? updated : [...updated, saved])
      })
      setOpenedConversation((current) => current?._id === saved._id ? saved : current)
      setOpenHistoryMenuId('')
      setNotice(successNotice)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update conversation')
    }
  }

  const renameConversation = async (item) => {
    setOpenHistoryMenuId('')
    const title = await promptAction(`Rename "${item.title}" (1-100 characters)`, item.title)
    if (title === null || !title.trim() || title.trim() === item.title) return
    if (title.trim().length > 100) {
      setError('Conversation titles must be 100 characters or fewer.')
      return
    }
    await updateSavedConversation(item, { title: title.trim() }, 'Conversation renamed.')
  }

  const copyConversationLink = async (item) => {
    const url = new URL('/ai', window.location.origin)
    url.searchParams.set('conversationId', item._id)
    await copyText(url.toString())
    setOpenHistoryMenuId('')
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
      setOpenHistoryMenuId('')
      if (conversationId === item._id) startNewChat()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete conversation')
    }
  }

  const startDictation = () => {
    if (voiceModeRef.current) {
      setError('Turn off voice conversation before using dictation.')
      return
    }
    if (dictating) {
      speechRecognitionRef.current?.stop()
      return
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setError('Voice dictation is not supported in this browser. Try a Chromium-based browser or type your message.')
      return
    }

    speechSessionRef.current += 1
    window.speechSynthesis?.cancel()
    setSpeakingMessageId('')
    setReadingHighlight(null)
    const recognition = new SpeechRecognition()
    let processedResultCount = 0
    let dictatedText = composerInputRef.current?.value ??
      (action === 'instructor_draft' ? topic : action === 'recommendations' ? interests : message)
    recognition.lang = navigator.language || 'en-US'
    recognition.interimResults = false
    recognition.continuous = false
    recognition.onresult = (event) => {
      if (speechRecognitionRef.current !== recognition) return
      const { transcripts, processedResultCount: nextProcessedResultCount } =
        collectFinalSpeechSegments(event.results, event.resultIndex, processedResultCount)
      processedResultCount = nextProcessedResultCount
      const transcript = transcripts.join(' ')
      if (!transcript) return
      const nextText = `${dictatedText}${dictatedText.trim() ? ' ' : ''}${transcript}`
      if (nextText.length > MAX_AI_PROMPT_LENGTH) {
        setError(`Dictation reached the ${MAX_AI_PROMPT_LENGTH.toLocaleString()}-character limit.`)
        recognition.stop()
        return
      }
      dictatedText = nextText
      if (action === 'instructor_draft') setTopic(nextText)
      else if (action === 'recommendations') setInterests(nextText)
      else setMessage(nextText)
    }
    recognition.onerror = (event) => {
      if (speechRecognitionRef.current !== recognition) return
      speechRecognitionRef.current = null
      setDictating(false)
      if (event.error === 'aborted') return
      setError(event.error === 'not-allowed'
        ? 'Allow microphone access in your browser to use voice dictation.'
        : 'Voice dictation could not start. Please try again or type your message.')
    }
    recognition.onend = () => {
      if (speechRecognitionRef.current === recognition) speechRecognitionRef.current = null
      setDictating(false)
    }
    speechRecognitionRef.current = recognition
    setError('')
    setDictating(true)
    try {
      recognition.start()
    } catch {
      speechRecognitionRef.current = null
      setDictating(false)
      setError('Voice dictation could not start. Check microphone permission or type your message.')
    }
  }

  const uploadFiles = async (files) => {
    setError('')
    setNotice('')
    setUploadingAttachments(true)
    try {
      const selectedFiles = Array.from(files)
      if (attachments.length + selectedFiles.length > MAX_AI_FILES) {
        throw new Error(`Kimbi accepts up to ${MAX_AI_FILES} files per request.`)
      }
      const { readAIFile } = await import('../utils/aiAttachments.js')
      const added = []
      let totalTextLength = attachments.reduce((total, item) => total + item.text.length, 0)
      for (const file of selectedFiles) {
        if (attachments.length + added.length >= MAX_AI_FILES) {
          throw new Error(`Kimbi accepts up to ${MAX_AI_FILES} files per request.`)
        }
        const extracted = await readAIFile(file)
        if (!extracted.text) {
          throw new Error(`${file.name} does not contain supported text. Use TXT, Markdown, CSV, DOCX, or XLSX files.`)
        }
        if (attachments.some((item) => item.id === extracted.id) ||
          added.some((item) => item.id === extracted.id)) {
          throw new Error(`${file.name} is already attached.`)
        }
        totalTextLength += extracted.text.length
        if (totalTextLength > MAX_AI_ATTACHMENT_TEXT_LENGTH) {
          throw new Error(`The combined extracted text from attachments must be ${MAX_AI_ATTACHMENT_TEXT_LENGTH.toLocaleString()} characters or fewer.`)
        }
        added.push({
          id: extracted.id,
          name: extracted.name,
          text: extracted.text,
          truncated: extracted.truncated,
        })
      }
      setAttachments((current) => [...current, ...added])
      if (added.length) setNotice(`${added.length} file${added.length === 1 ? '' : 's'} attached.`)
    } catch (requestError) {
      setError(requestError.message || 'Unable to read this file.')
    } finally {
      setUploadingAttachments(false)
    }
  }

  const copyText = async (text) => {
    if (!navigator.clipboard?.writeText) {
      setError('Clipboard access is unavailable. Use this app over HTTPS or copy the text manually.')
      return false
    }
    try {
      await navigator.clipboard.writeText(text)
      setError('')
      setNotice('Copied to clipboard.')
      return true
    } catch {
      setError('Clipboard permission was denied. Allow clipboard access or copy the text manually.')
      return false
    }
  }

  const preventOversizedPaste = (event, value) => {
    const pastedText = event.clipboardData?.getData('text')
    if (pastedText === undefined) return
    const selectionLength = event.currentTarget.selectionEnd - event.currentTarget.selectionStart
    if (value.length - selectionLength + pastedText.length > MAX_AI_PROMPT_LENGTH) {
      event.preventDefault()
      setError(`That paste exceeds the ${MAX_AI_PROMPT_LENGTH.toLocaleString()}-character limit. Upload a supported document or paste a smaller section.`)
    }
  }

  const conversationText = (turns, title = currentConversation?.title) => [
    `# ${title || 'Kimbi conversation'}`,
    '',
    ...turns.flatMap((turn) => [
      '## You',
      turn.prompt,
      '',
      `## ${providerLabels[turn.provider] || 'Kimbi'}`,
      turn.response,
      '',
    ]),
  ].join('\n')

  const getConversationTurns = async (targetConversationId = conversationId) => {
    if (!targetConversationId || !can('ai.conversations.read')) return messages
    const firstPage = await api.get(`/ai/conversations/${targetConversationId}/messages`, { params: { page: 1 } })
    const { totalPages } = firstPage.data.pagination
    let turns = firstPage.data.messages
    for (let page = 2; page <= totalPages; page += 1) {
      const { data } = await api.get(
        `/ai/conversations/${targetConversationId}/messages`,
        { params: { page } },
      )
      turns = [...data.messages, ...turns]
    }
    return turns
  }

  const downloadConversation = async (item = currentConversation) => {
    setError('')
    try {
      const blob = new Blob([conversationText(await getConversationTurns(item?._id), item?.title)], { type: 'text/markdown;charset=utf-8' })
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `${(item?.title || 'kimbi-conversation').replace(/[\s<>:"/\\|?*]+/g, '-').slice(0, 80)}.md`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to download this conversation.')
    }
  }

  const shareConversation = async (item = currentConversation) => {
    setOpenHistoryMenuId('')
    const title = item?.title || 'Kimbi conversation'
    setError('')
    try {
      const text = conversationText(await getConversationTurns(item?._id), title)
      if (navigator.share) {
        await navigator.share({ title, text })
        return
      }
      const copied = await copyText(text)
      if (copied) setNotice('Sharing is unavailable here; conversation copied so you can share it.')
    } catch (shareError) {
      if (shareError.name === 'AbortError') return
      setError(shareError.response?.data?.message || 'Unable to share this conversation.')
    }
  }

  const editPrompt = (prompt) => {
    if (action === 'instructor_draft') setTopic(prompt)
    else if (action === 'recommendations') setInterests(prompt)
    else setMessage(prompt)
    composerInputRef.current?.focus()
  }

  const reusePrompt = (turn) => {
    const hasAttachments = /\n\[Attached files: [^\]]+\]$/.test(turn.prompt)
    editPrompt(turn.prompt.replace(/\n\[Attached files: [^\]]+\]$/, ''))
    if (hasAttachments) setNotice('Reattach the original files if you want to include them again.')
  }

  const toggleReadAloud = (turn) => {
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance === 'undefined') {
      setError('Read aloud is not supported in this browser.')
      return
    }
    const messageId = turn._id || `${turn.createdAt}-${turn.prompt}`
    if (voiceModeRef.current) stopVoiceConversation()
    const stopCurrent = speakingMessageId === messageId
    speechSessionRef.current += 1
    const speechSession = speechSessionRef.current
    window.speechSynthesis.cancel()
    if (stopCurrent) {
      setSpeakingMessageId('')
      setReadingHighlight(null)
      return
    }
    const text = speechTextFor(turn.response)
    if (!text) {
      setError('There is no readable text in this response.')
      return
    }
    const firstWord = wordRangeAt(text, 0)
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = selectedSpeechVoice
    utterance.lang = selectedSpeechVoice?.lang || navigator.language || 'en-US'
    utterance.onboundary = (event) => {
      if (speechSessionRef.current !== speechSession || !Number.isFinite(event.charIndex)) return
      const range = wordRangeAt(text, event.charIndex)
      setReadingHighlight({ messageId, text, ...range })
    }
    utterance.onend = () => {
      if (speechSessionRef.current === speechSession) {
        setSpeakingMessageId('')
        setReadingHighlight(null)
      }
    }
    utterance.onerror = () => {
      if (speechSessionRef.current === speechSession) {
        setSpeakingMessageId('')
        setReadingHighlight(null)
        setError('Kimbi could not read this response aloud.')
      }
    }
    setError('')
    setSpeakingMessageId(messageId)
    setReadingHighlight({ messageId, text, ...firstWord })
    window.speechSynthesis.speak(utterance)
  }

  const speakVoiceResponse = (response) => {
    const text = speechTextFor(response)
    if (!text || !voiceModeRef.current) {
      voiceSubmittingRef.current = false
      scheduleVoiceListening()
      return
    }

    voiceSessionRef.current += 1
    const voiceSession = voiceSessionRef.current
    speechSessionRef.current += 1
    setSpeakingMessageId('')
    setReadingHighlight(null)
    window.speechSynthesis.cancel()
    const utterance = new window.SpeechSynthesisUtterance(text)
    utterance.voice = selectedSpeechVoice
    utterance.lang = selectedSpeechVoice?.lang || navigator.language || 'en-US'
    const finishSpeaking = () => {
      if (voiceSessionRef.current !== voiceSession) return
      voiceSpeakingRef.current = false
      voiceSubmittingRef.current = false
      setVoiceSpeaking(false)
      if (voiceModeRef.current) {
        setNotice('Listening for your next request...')
        scheduleVoiceListening()
      }
    }
    utterance.onend = finishSpeaking
    utterance.onerror = (event) => {
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        setError('Kimbi could not speak this response. Check your browser audio settings.')
      }
      finishSpeaking()
    }
    voiceSpeakingRef.current = true
    setVoiceSpeaking(true)
    setNotice('Speaking Kimbi response...')
    window.speechSynthesis.speak(utterance)
  }

  const submit = async (event, spokenInputs = {}) => {
    event?.preventDefault()
    if (event && voiceModeRef.current) {
      voiceSubmittingRef.current = true
      speechRecognitionRef.current?.abort()
      setVoiceListening(false)
    }
    setError('')
    setNotice('')
    setLoading(true)
    try {
      const { data } = await api.post('/ai/generate', {
        action,
        provider,
        courseId: ((isStudent && action !== 'recommendations') || isInstructor) ? courseId || undefined : undefined,
        lessonId: action === 'summary' ? lessonId : undefined,
        message: ['tutor', 'admin_assistant', 'platform_assistant', 'timetable_draft'].includes(action)
          ? spokenInputs.message ?? message
          : undefined,
        interests: action === 'recommendations' ? spokenInputs.interests ?? interests : undefined,
        topic: action === 'instructor_draft' ? spokenInputs.topic ?? topic : undefined,
        attachments: attachments.map(({ name, text }) => ({ name, text })),
        includeLiveData,
        ...(conversationId ? { conversationId } : {}),
      }, { timeout: 100000 })
      setConversationId(data.conversation._id)
      setOpenedConversation(data.conversation)
      setSearchParams((current) => {
        const next = new URLSearchParams(current)
        next.set('conversationId', data.conversation._id)
        return next
      }, { replace: true })
      setMessages((current) => [...current, data.turn])
      setConversations((current) => {
        const updated = [
          data.conversation,
          ...current.filter((item) => item._id !== data.conversation._id),
        ]
        return data.conversation.isArchived === showArchived ? orderConversations(updated) : updated.filter(
          (item) => item._id !== data.conversation._id,
        )
      })
      if (voiceModeRef.current) speakVoiceResponse(data.text)
      setMessage('')
      setTopic('')
      setAttachments([])
    } catch (requestError) {
      setError(requestError.code === 'ECONNABORTED'
        ? 'The AI response took too long. Try again with a shorter request.'
        : requestError.response?.data?.message || 'Unable to generate AI content')
      if (voiceModeRef.current) {
        stopVoiceConversation('Voice conversation paused after an error. Review the message and try again.')
      }
    } finally {
      setLoading(false)
      if (voiceModeRef.current && !voiceSpeakingRef.current) {
        voiceSubmittingRef.current = false
        scheduleVoiceListening()
      }
    }
  }

  const requiresCourse = isStudent && action !== 'recommendations'
  const showCourseContext = requiresCourse || (isInstructor && action === 'instructor_draft')
  const requiresMessage = ['tutor', 'admin_assistant', 'platform_assistant', 'timetable_draft'].includes(action)
  const canSubmit = !loadingSetup && !loading && providerAvailable &&
    allowedActions.some(({ id }) => id === action) &&
    !uploadingAttachments &&
    (!requiresCourse || Boolean(courseId)) &&
    (action !== 'summary' || Boolean(lessonId)) &&
    (!requiresMessage || Boolean(message.trim())) &&
    (action !== 'instructor_draft' || Boolean(topic.trim()))
  const canEditPrompt = requiresMessage || action === 'instructor_draft' || action === 'recommendations'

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
                  <div className="ai-history-heading-actions">
                    <button
                      className="ai-history-filter"
                      type="button"
                      aria-pressed={showArchived}
                      onClick={() => void toggleArchivedView()}
                      disabled={loadingHistory}
                    >{showArchived ? 'All chats' : 'Archived'}</button>
                    <button className="ai-history-close" type="button" onClick={() => setHistoryOpen(false)} aria-label="Collapse chat history">×</button>
                  </div>
                </div>
                <button
                  className="ai-new-chat"
                  type="button"
                  onClick={() => {
                    startNewChat()
                    if (window.matchMedia('(max-width: 760px)').matches) setHistoryOpen(false)
                  }}
                ><span aria-hidden="true">＋</span> New chat</button>
                <div className="ai-history-list" onScroll={() => setOpenHistoryMenuId('')}>
                  {loadingHistory && <p className="ai-sidebar-status">Loading conversation...</p>}
                  {!loadingHistory && conversations.length === 0 && (
                    <p className="ai-sidebar-status">{showArchived ? 'No archived chats.' : 'Your saved chats will appear here.'}</p>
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
                        className={`ai-history-pin${item.isPinned ? ' active' : ''}`}
                        type="button"
                        aria-label={item.isPinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                        title={item.isPinned ? 'Unpin chat' : 'Pin chat'}
                        onClick={() => void updateSavedConversation(
                          item,
                          { isPinned: !item.isPinned },
                          item.isPinned ? 'Chat unpinned.' : 'Chat pinned.',
                        )}
                      ><Pin size={15} aria-hidden="true" /></button>
                      <div className="ai-history-menu-wrap">
                        <button
                          className="ai-history-menu-trigger"
                          type="button"
                          aria-label={`More options for ${item.title}`}
                          aria-haspopup="menu"
                          aria-expanded={openHistoryMenuId === item._id}
                          title="More options"
                          onClick={(event) => {
                            historyMenuTriggerRef.current = event.currentTarget
                            if (openHistoryMenuId === item._id) {
                              setOpenHistoryMenuId('')
                              return
                            }
                            const bounds = event.currentTarget.getBoundingClientRect()
                            setHistoryMenuPosition({
                              top: Math.max(8, Math.min(bounds.bottom, window.innerHeight - 250)),
                              left: Math.max(8, Math.min(bounds.right - 176, window.innerWidth - 184)),
                            })
                            setOpenHistoryMenuId(item._id)
                          }}
                        ><MoreHorizontal size={17} aria-hidden="true" /></button>
                        {openHistoryMenuId === item._id && createPortal(
                          <div
                            className="ai-history-menu"
                            role="menu"
                            ref={historyMenuRef}
                            style={historyMenuPosition}
                            onKeyDown={(event) => {
                              const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
                              const currentIndex = buttons.indexOf(document.activeElement)
                              let nextIndex
                              if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % buttons.length
                              else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + buttons.length) % buttons.length
                              else if (event.key === 'Home') nextIndex = 0
                              else if (event.key === 'End') nextIndex = buttons.length - 1
                              else return
                              event.preventDefault()
                              buttons[nextIndex]?.focus()
                            }}
                          >
                            <button type="button" role="menuitem" onClick={() => void updateSavedConversation(
                              item,
                              { isPinned: !item.isPinned },
                              item.isPinned ? 'Chat unpinned.' : 'Chat pinned.',
                            )}>
                              <Pin size={15} aria-hidden="true" />{item.isPinned ? 'Unpin' : 'Pin'}
                            </button>
                            <button type="button" role="menuitem" onClick={() => void renameConversation(item)}>
                              <Pencil size={15} aria-hidden="true" />Rename
                            </button>
                            <button type="button" role="menuitem" onClick={() => void shareConversation(item)}>
                              <Share2 size={15} aria-hidden="true" />Share
                            </button>
                            <button type="button" role="menuitem" onClick={() => void copyConversationLink(item)}>
                              <Link size={15} aria-hidden="true" />Copy link
                            </button>
                            <button type="button" role="menuitem" onClick={() => void updateSavedConversation(
                              item,
                              { isArchived: !showArchived },
                              showArchived ? 'Chat restored.' : 'Chat archived.',
                            )}>
                              <Archive size={15} aria-hidden="true" />{showArchived ? 'Restore' : 'Archive'}
                            </button>
                            {can('ai.conversations.delete') && (
                              <button className="destructive" type="button" role="menuitem" onClick={(event) => void deleteConversation(event, item)}>
                                <Trash2 size={15} aria-hidden="true" />Delete
                              </button>
                            )}
                          </div>,
                          document.body,
                        )}
                      </div>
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
                  {messages.length > 0 && (
                    <>
                      <button className="ai-header-action" type="button" title="Download conversation" aria-label="Download conversation" onClick={() => void downloadConversation()}>
                        <Download size={17} aria-hidden="true" />
                      </button>
                      <button className="ai-header-action" type="button" title="Share conversation" aria-label="Share conversation" onClick={() => void shareConversation()}>
                        <Share2 size={17} aria-hidden="true" />
                      </button>
                    </>
                  )}
                  <button
                    className={`ai-settings-toggle${settingsOpen ? ' active' : ''}`}
                    type="button"
                    title={settingsOpen ? 'Close settings' : 'Context and settings'}
                    aria-label={settingsOpen ? 'Close settings' : 'Context and settings'}
                    aria-expanded={settingsOpen}
                    onClick={() => setSettingsOpen((current) => !current)}
                  ><Settings2 size={17} aria-hidden="true" /></button>
                </div>
              </header>

              <div className="ai-transcript" aria-live="polite">
                {error && <p className="alert ai-chat-alert" role="alert">{error}</p>}
                {notice && <p className="ai-chat-notice" role="status">{notice}</p>}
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
                          <div className="ai-user-bubble">
                            <p>{turn.prompt}</p>
                            <div className="ai-message-actions">
                              <button type="button" title="Copy prompt" aria-label="Copy prompt" onClick={() => void copyText(turn.prompt)}>
                                <Copy size={15} aria-hidden="true" />
                              </button>
                              {canEditPrompt && (
                                <button type="button" title="Edit and reuse prompt" aria-label="Edit and reuse prompt" onClick={() => reusePrompt(turn)}>
                                  <Pencil size={15} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="ai-message-row assistant">
                          <span className="ai-message-avatar" aria-hidden="true">K</span>
                          <div className="ai-message-content ai-chat-assistant">
                            <span className="ai-response-provider">{providerLabels[turn.provider] || turn.provider}</span>
                            <ReactMarkdown>{turn.response}</ReactMarkdown>
                            <div className="ai-message-actions">
                              <button type="button" title="Copy response" aria-label="Copy response" onClick={() => void copyText(turn.response)}>
                                <Copy size={15} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title={speakingMessageId === (turn._id || `${turn.createdAt}-${turn.prompt}`) ? 'Stop reading aloud' : 'Read aloud'}
                                aria-label={speakingMessageId === (turn._id || `${turn.createdAt}-${turn.prompt}`) ? 'Stop reading aloud' : 'Read aloud'}
                                aria-pressed={speakingMessageId === (turn._id || `${turn.createdAt}-${turn.prompt}`)}
                                onClick={() => toggleReadAloud(turn)}
                              >
                                {speakingMessageId === (turn._id || `${turn.createdAt}-${turn.prompt}`)
                                  ? <Square size={14} aria-hidden="true" />
                                  : <Volume2 size={16} aria-hidden="true" />}
                              </button>
                            </div>
                            {readingHighlight?.messageId === (turn._id || `${turn.createdAt}-${turn.prompt}`) && (
                              <div className="ai-read-along" role="region" aria-label="Read-along text">
                                <span>Follow along</span>
                                <p>
                                  {readingHighlight.text.slice(0, readingHighlight.start)}
                                  <mark ref={readingMarkRef}>
                                    {readingHighlight.text.slice(readingHighlight.start, readingHighlight.end)}
                                  </mark>
                                  {readingHighlight.text.slice(readingHighlight.end)}
                                </p>
                              </div>
                            )}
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
                          ? 'Draft course materials, learning activities, and weekly timetable plans with your AI assistant.'
                        : isAdmin
                            ? 'Ask for guidance about authorized administration tasks or draft a school timetable.'
                            : 'Ask for platform guidance, security, billing, integrations, or a school timetable draft.'}</p>
                    {allowedActions.length === 0 ? (
                      <p className="ai-settings-note" role="status">AI features are disabled for this account. Contact an administrator for access.</p>
                    ) : isStudent ? (
                      <div className="ai-suggestions">
                        {[
                          ['tutor', 'Ask a course question'],
                          ['quiz', 'Practice quiz'],
                          ['summary', 'Summarize a lesson'],
                        ].filter(([nextAction]) => allowedActions.some(({ id }) => id === nextAction)).map(([nextAction, label]) => (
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
                        {isAdministrator && allowedActions.some(({ id }) => id === (isAdmin ? 'admin_assistant' : 'platform_assistant')) && (
                          <button
                            className="ai-suggestion"
                            type="button"
                            onClick={() => setMessage('What are the recommended steps for ')}
                          >Recommended next steps</button>
                        )}
                        {(isInstructor || isAdministrator) && allowedActions.some(({ id }) => id === 'timetable_draft') && (
                          <button
                            className="ai-suggestion"
                            type="button"
                            onClick={() => {
                              startNewChat()
                              setAction('timetable_draft')
                              setMessage('Draft a weekly timetable for ')
                              setSettingsOpen(true)
                            }}
                          >Draft a timetable</button>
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
                      <div className="field">
                        <label htmlFor="ai-speech-voice">Spoken voice</label>
                        <select
                          className="select"
                          id="ai-speech-voice"
                          value={selectedSpeechVoiceURI}
                          disabled={speechVoices.length === 0}
                          onChange={(event) => setSelectedSpeechVoiceURI(event.target.value)}
                        >
                          <option value="">
                            {speechVoices.length ? 'System default voice' : 'No browser voices available'}
                          </option>
                          {speechVoices.map((voice, index) => (
                            <option key={`${voice.voiceURI}-${index}`} value={voice.voiceURI}>
                              {voice.name} ({voice.lang}){voice.default ? ' — default' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      {allowedActions.length > 1 && (
                        <div className="field">
                          <label htmlFor="ai-action">{isStudent ? 'Learning tool' : 'AI task'}</label>
                          <select
                            className="select"
                            id="ai-action"
                            value={action}
                            onChange={(event) => {
                              startNewChat()
                              setAction(event.target.value)
                            }}
                          >
                            {allowedActions.map((item) => (
                              <option key={item.id} value={item.id}>{item.label}</option>
                            ))}
                          </select>
                        </div>
                      )}
                      {can('ai.live_data.read') && (
                        <label className="permission-item ai-live-data-option">
                          <input
                            type="checkbox"
                            checked={includeLiveData}
                            onChange={(event) => setIncludeLiveData(event.target.checked)}
                          />
                          <span>
                            Use live LMS records for this request
                            <small>A bounded, read-only snapshot is sent to the selected AI provider. Leave off unless needed.</small>
                          </span>
                        </label>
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
                    <p className="ai-settings-note">
                      Voice options depend on your browser and device. The selected voice is used for read-aloud and voice conversation.
                    </p>
                    {!can('ai.providers.read') && (
                      <p className="ai-settings-note" role="status">
                        Provider selection is disabled. AI requests will use the selected provider and may report an error if it is unavailable.
                      </p>
                    )}
                    {can('ai.providers.read') && !configuredProvider?.available && (
                      <p className="ai-settings-note">This provider is not configured yet. Ask your administrator to add its backend credentials.</p>
                    )}
                    {isInstructor && <p className="ai-settings-note">Generated drafts are for review and editing; they are not saved or published automatically.</p>}
                    {isAdministrator && <p className="ai-settings-note">This assistant gives role-specific guidance only; it cannot perform administrative actions or access live LMS records.</p>}
                    {action === 'quiz' && <p className="ai-settings-note">A five-question practice quiz with answers and explanations will be generated from the course content.</p>}
                  </div>
                )}

                <div className="ai-composer">
                  {attachments.length > 0 && (
                    <div className="ai-attachment-list" aria-label="Attached files">
                      {attachments.map((attachment) => (
                        <div className="ai-attachment-chip" key={attachment.id}>
                          <span>{attachment.name}{attachment.truncated ? ' (text truncated)' : ''}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${attachment.name}`}
                            onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}
                          >×</button>
                        </div>
                      ))}
                    </div>
                  )}
                  {requiresMessage ? (
                    <textarea
                      ref={composerInputRef}
                      className="ai-composer-input"
                      aria-label={isStudent ? 'Your question' : 'What do you need help with?'}
                      maxLength={20000}
                      required
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      onPaste={(event) => preventOversizedPaste(event, message)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault()
                          event.currentTarget.form?.requestSubmit()
                        }
                      }}
                      placeholder={action === 'timetable_draft'
                        ? 'Describe the classes, subjects, school hours, and scheduling constraints...'
                        : isStudent
                          ? 'Ask anything about your course...'
                          : isAdmin
                            ? 'Ask about authorized student or instructor administration...'
                            : 'Ask about platform administration, security, billing, or integrations...'}
                    />
                  ) : action === 'instructor_draft' ? (
                    <textarea
                      ref={composerInputRef}
                      className="ai-composer-input"
                      aria-label="What should the draft cover?"
                      maxLength={20000}
                      required
                      value={topic}
                      onChange={(event) => setTopic(event.target.value)}
                      onPaste={(event) => preventOversizedPaste(event, topic)}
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
                      ref={composerInputRef}
                      className="ai-composer-input"
                      aria-label="Your interests (optional)"
                      maxLength={20000}
                      value={interests}
                      onChange={(event) => setInterests(event.target.value)}
                      onPaste={(event) => preventOversizedPaste(event, interests)}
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
                      {canEditPrompt && (
                        <button
                          className={`ai-mic-button${dictating ? ' active' : ''}`}
                          type="button"
                          disabled={voiceConversationEnabled}
                          aria-label={dictating ? 'Stop dictation' : 'Start voice dictation'}
                          title={dictating ? 'Stop dictation' : 'Dictate'}
                          aria-pressed={dictating}
                          onClick={startDictation}
                        >
                          {dictating ? <MicOff size={17} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
                        </button>
                      )}
                      {canEditPrompt && (
                        <button
                          className={`ai-voice-chat-button${voiceConversationEnabled ? ' active' : ''}`}
                          type="button"
                          aria-label={voiceConversationEnabled
                            ? 'Stop voice conversation'
                            : 'Start voice conversation; requests send after you pause and replies are spoken'}
                          aria-pressed={voiceConversationEnabled}
                          title={voiceConversationEnabled
                            ? voiceSpeaking
                              ? 'Voice conversation: speaking response'
                              : voiceListening
                                ? 'Voice conversation: listening'
                                : 'Stop voice conversation'
                            : 'Start voice conversation; speak after listening starts. Requests send after a pause and replies are spoken.'}
                          disabled={!voiceConversationEnabled && (
                            loading ||
                            !providerAvailable ||
                            (requiresCourse && !courseId) ||
                            (action === 'summary' && !lessonId)
                          )}
                          onClick={startVoiceConversation}
                        >
                          <Headphones size={17} aria-hidden="true" />
                        </button>
                      )}
                      <input
                        ref={attachmentInputRef}
                        className="ai-file-input"
                        type="file"
                        accept=".txt,.md,.csv,.docx,.xlsx"
                        multiple
                        title="Upload TXT, Markdown, CSV, DOCX, or XLSX files (up to 20 MB each)"
                        aria-label="Upload text document"
                        onChange={(event) => {
                          const files = event.currentTarget.files
                          if (files?.length) void uploadFiles(files)
                          event.currentTarget.value = ''
                        }}
                      />
                      <button
                        className="ai-composer-tool"
                        type="button"
                        title="Upload TXT, Markdown, CSV, DOCX, or XLSX files (up to 20 MB each)"
                        aria-label="Upload files"
                        aria-busy={uploadingAttachments}
                        disabled={loading || uploadingAttachments || attachments.length >= MAX_AI_FILES}
                        onClick={() => attachmentInputRef.current?.click()}
                      ><Upload size={16} aria-hidden="true" /></button>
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
                    ? attachments.length
                      ? 'Your prompt and attached text are sent to the selected provider; no LMS records are attached or changed.'
                      : 'Only your prompt is sent to the selected provider; no LMS records are attached or changed.'
                    : 'Your prompts and relevant course or catalog text are sent to the selected provider.'}{' '}
                  Pasted and uploaded content is treated as reference text and is never executed by the app.{' '}
                  {isInstructor && 'Generated drafts are for your review before you add them to a course.'}{' '}
                  {isStudent
                    ? 'Your chat history is retained until you delete it and may be reviewed by administrators.'
                    : 'Your chat history is private to your account and role, and retained until you delete it.'}{' '}
                  {attachments.length > 0 && 'Only attachment filenames are saved in chat history. '}{' '}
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
