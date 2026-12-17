import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import { recordRecentCourse } from '../services/recentCourses.js'

function getVideoEmbed(url) {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.hostname.includes('youtube.com')) {
      const id = parsed.searchParams.get('v')
      return id ? `https://www.youtube.com/embed/${id}` : null
    }
    if (parsed.hostname === 'youtu.be') {
      return `https://www.youtube.com/embed${parsed.pathname}`
    }
  } catch {
    return null
  }
  return null
}

function LearningView() {
  const { courseId } = useParams()
  const { user } = useAuth()
  const [course, setCourse] = useState(null)
  const [selectedLessonId, setSelectedLessonId] = useState(null)
  const [completedLessonIds, setCompletedLessonIds] = useState([])
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [openChapters, setOpenChapters] = useState(new Set([0]))

  useEffect(() => {
    Promise.all([
      api.get(`/courses/${courseId}`),
      api.get(`/enrollments/course/${courseId}/progress`),
    ])
      .then(([courseResponse, progressResponse]) => {
        const loadedCourse = courseResponse.data.course
        setCourse(loadedCourse)
        recordRecentCourse(user?._id, loadedCourse, `/learning/${courseId}`)
        setSelectedLessonId(loadedCourse.lessons?.[0]?._id || null)
        setCompletedLessonIds(progressResponse.data.completedLessons.map((id) => id.toString()))
        setProgress(progressResponse.data.progress)
      })
      .catch((requestError) => {
        setError(requestError.response?.data?.message || 'Unable to load course')
      })
  }, [courseId, user?._id])

  const selectedLesson = useMemo(
    () => course?.lessons?.find((lesson) => lesson._id === selectedLessonId) || null,
    [course, selectedLessonId],
  )

  const markComplete = async () => {
    if (!selectedLesson) return

    try {
      const { data } = await api.post(
        `/enrollments/course/${courseId}/lessons/${selectedLesson._id}/complete`,
      )
      setCompletedLessonIds(data.completedLessons.map((id) => id.toString()))
      setProgress(data.progress)

      const lessonIndex = course.lessons.findIndex((lesson) => lesson._id === selectedLesson._id)
      if (lessonIndex >= 0 && lessonIndex < course.lessons.length - 1) {
        setSelectedLessonId(course.lessons[lessonIndex + 1]._id)
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update progress')
    }
  }

  if (error) return <div className="site-shell"><Navbar /><main className="page"><div className="container learning-page"><p className="alert" role="alert">{error}</p></div></main></div>
  if (!course) return <div className="site-shell"><Navbar /><main className="page"><div className="container learning-page"><div className="empty-state">Loading course...</div></div></main></div>

  const embedUrl = getVideoEmbed(selectedLesson?.videoUrl)
  const chapters = course.lessons?.reduce((groups, lesson) => {
    const chapterTitle = lesson.chapterTitle || `Chapter ${groups.length + 1}`
    let chapter = groups.find((item) => item.title === chapterTitle)
    if (!chapter) {
      chapter = { title: chapterTitle, lessons: [] }
      groups.push(chapter)
    }
    chapter.lessons.push(lesson)
    return groups
  }, []) || []
  const toggleChapter = (chapterIndex) => {
    setOpenChapters((current) => {
      const next = new Set(current)
      if (next.has(chapterIndex)) next.delete(chapterIndex)
      else next.add(chapterIndex)
      return next
    })
  }

  return (
    <div className="site-shell learning-shell">
      <Navbar />
      <main className="page learning-page">
        <div className="learning-header">
          <div><p className="eyebrow">Course player</p><h1>{course.title}</h1></div>
          <div className="player-progress"><span>{progress}% complete</span><div className="progress-bar"><span style={{width:`${progress}%`}}></span></div></div>
        </div>
        <div className="player-layout">
        <aside className="lesson-sidebar card">
          <div className="lesson-sidebar-head"><h2>Course content</h2><span>{course.lessons.length} lessons</span></div>
          <div className="lesson-list">
          {chapters.map((chapter, chapterIndex) => {
            const isOpen = openChapters.has(chapterIndex)
            return (
              <div className="player-chapter" key={chapter.title}>
                <button className="player-chapter-toggle" type="button" aria-expanded={isOpen} onClick={() => toggleChapter(chapterIndex)}>
                  <span><strong>{chapter.title}</strong><small>{chapter.lessons.length} subchapters</small></span>
                  <span>{isOpen ? '−' : '+'}</span>
                </button>
                {isOpen && chapter.lessons.map((lesson) => {
                  const lessonIndex = course.lessons.findIndex((item) => item._id === lesson._id)
                  return (
                    <button
                      className={`lesson-button ${lesson._id === selectedLessonId ? 'active' : ''}`}
                      type="button"
                      key={lesson._id}
                      onClick={() => setSelectedLessonId(lesson._id)}
                    >
                      <span className={`lesson-status ${completedLessonIds.includes(lesson._id) ? 'done' : ''}`}>{completedLessonIds.includes(lesson._id) ? '✓' : lessonIndex + 1}</span>
                      <span><strong>{lesson.title}</strong>{lesson.subchapterTitle && <small>{lesson.subchapterTitle}</small>}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
          </div>
        </aside>

        {selectedLesson ? (
          <section className="lesson-content card">
            <div className="lesson-content-head"><p>{selectedLesson.subchapterTitle || `Lesson ${course.lessons.findIndex((lesson) => lesson._id === selectedLesson._id) + 1}`}</p><h2>{selectedLesson.title}</h2></div>
            {embedUrl ? (
              <iframe className="lesson-video"
                src={embedUrl}
                title={selectedLesson.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : selectedLesson.videoUrl ? (
              <video className="lesson-video" src={selectedLesson.videoUrl} controls />
            ) : null}
            {selectedLesson.content && (
              <div className="lesson-text">
                <p className="lesson-lead">{selectedLesson.content}</p>
                {selectedLesson.objectives?.length > 0 && (
                  <div className="lesson-objectives">
                    <h3>In this subchapter you will</h3>
                    <ul>{selectedLesson.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
                  </div>
                )}
                {selectedLesson.keyTakeaways?.length > 0 && (
                  <div className="lesson-takeaways">
                    <h3>Key takeaways</h3>
                    <ul>{selectedLesson.keyTakeaways.map((takeaway) => <li key={takeaway}>{takeaway}</li>)}</ul>
                  </div>
                )}
              </div>
            )}
            <button
              className="btn btn-primary complete-button"
              type="button"
              onClick={markComplete}
              disabled={completedLessonIds.includes(selectedLesson._id)}
            >
              {completedLessonIds.includes(selectedLesson._id) ? 'Completed' : 'Mark Complete'}
            </button>
          </section>
        ) : (
          <p>This course does not have any lessons yet.</p>
        )}
        </div>
      </main>
    </div>
  )
}

export default LearningView
