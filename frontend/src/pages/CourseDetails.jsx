import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import CourseThumbnail from '../components/CourseThumbnail.jsx'
import CourseAccessBadge from '../components/CourseAccessBadge.jsx'
import { useAuth } from '../context/useAuth.js'
import UserAvatar from '../components/UserAvatar.jsx'
import RichTextContent from '../components/RichTextContent.jsx'
import { recordRecentCourse } from '../services/recentCourses.js'
import { useAppearance } from '../context/useAppearance.js'

function CourseDetails() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isAuthenticated, user, can } = useAuth()
  const { branding } = useAppearance()
  const [course, setCourse] = useState(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [courseAccess, setCourseAccess] = useState({ hasAccess: false, accessExpiresAt: null, pendingPayment: null })
  const [paymentMethod, setPaymentMethod] = useState('stk_push')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [payment, setPayment] = useState(null)
  const [submittingPayment, setSubmittingPayment] = useState(false)
  const [openChapters, setOpenChapters] = useState(new Set([0]))
  const pendingPaymentId = payment?._id
  const pendingPaymentStatus = payment?.status

  useEffect(() => {
    let active = true
    const requests = [api.get(`/courses/${id}`)]
    if (user?.role === 'student') requests.push(api.get(`/payments/course/${id}`))
    Promise.all(requests)
      .then(([courseResponse, accessResponse]) => {
        if (!active) return
        setCourse(courseResponse.data.course)
        recordRecentCourse(user?._id, courseResponse.data.course, `/courses/${id}`)
        if (accessResponse) {
          setCourseAccess(accessResponse.data)
          setPayment(accessResponse.data.pendingPayment)
          if (accessResponse.data.pendingPayment?.method) {
            setPaymentMethod(accessResponse.data.pendingPayment.method)
          }
        }
      })
      .catch((error) => {
        if (active) setMessage(error.response?.data?.message || 'Unable to load course')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [id, user?._id, user?.role])

  useEffect(() => {
    if (!pendingPaymentId || !['pending', 'processing'].includes(pendingPaymentStatus)) return undefined

    let active = true
    let timeout
    const poll = async () => {
      try {
        const { data } = await api.get(`/payments/${pendingPaymentId}`)
        if (!active) return
        setPayment(data.payment)
        if (data.payment.status === 'paid') {
          const [accessResponse, courseResponse] = await Promise.all([
            api.get(`/payments/course/${id}`),
            api.get(`/courses/${id}`),
          ])
          if (!active) return
          setCourseAccess(accessResponse.data)
          setCourse(courseResponse.data.course)
          setMessage('Payment confirmed. Your course is now unlocked.')
          return
        }
        if (['failed', 'cancelled', 'expired'].includes(data.payment.status)) {
          setMessage('')
          return
        }
        timeout = setTimeout(poll, 3000)
      } catch (error) {
        if (!active) return
        setMessage(error.response?.data?.message || 'Unable to check payment status')
        timeout = setTimeout(poll, 5000)
      }
    }

    timeout = setTimeout(poll, 3000)
    return () => {
      active = false
      clearTimeout(timeout)
    }
  }, [id, pendingPaymentId, pendingPaymentStatus])

  const enroll = async () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/courses/${id}` } })
      return
    }

    if (user?.role !== 'student') {
      setMessage('Only students can enroll in courses')
      return
    }

    if (course.accessType === 'free') {
      try {
        await api.post('/enrollments', { courseId: id })
        setMessage('Successfully enrolled')
        navigate('/dashboard')
      } catch (error) {
        setMessage(error.response?.data?.message || 'Unable to enroll')
      }
      return
    }

    setSubmittingPayment(true)
    setMessage('')
    try {
      const { data } = await api.post('/payments', {
        courseId: id,
        method: paymentMethod,
        ...(paymentMethod === 'stk_push' ? { phoneNumber } : {}),
      })
      setPayment(data.payment)
      setMessage(paymentMethod === 'stk_push'
        ? 'M-PESA request sent. Enter your PIN on your phone to complete payment.'
        : 'Payment pending. Use the Paybill and account reference below; access unlocks after M-PESA confirms payment.')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to start M-PESA payment')
    } finally {
      setSubmittingPayment(false)
    }
  }

  if (loading) return <div className="site-shell"><Navbar /><main className="page"><div className="container detail-page"><div className="empty-state">Loading course...</div></div></main></div>
  if (!course) return <><Navbar /><main>{message}</main></>

  const hasCourseContent = user?.role !== 'student' || courseAccess.hasAccess
  const lessonCount = course.lessonCount ?? course.lessons?.length ?? 0
  const totalMinutes = hasCourseContent ? course.lessons?.reduce(
    (total, lesson) => total + (Number(lesson.duration) || 0),
    0,
  ) || 0 : 0
  const durationLabel = !hasCourseContent
    ? 'Locked'
    : totalMinutes >= 60
    ? `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60 ? `${totalMinutes % 60}m` : ''}`.trim()
    : `${totalMinutes}m`
  const learningOutcomes = [
    'Build practical skills through an instructor-led, project-focused curriculum',
    'Understand the core principles and apply them to real-world scenarios',
    'Complete structured lessons at a steady pace and track your progress',
    'Finish the course with a portfolio-ready understanding of the subject',
  ]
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
    <div className="site-shell">
      <Navbar />
      <main className="page detail-page">
        <div className="container">
          <div className="detail-hero card">
            <div className="detail-copy"><p className="eyebrow">{course.status === 'archived' ? 'Archived course' : 'Featured course'}</p><h1>{course.title}</h1><RichTextContent content={course.description} /><div className="detail-meta">{course.instructor && <span>Instructor: <strong>{course.instructor.name}</strong></span>}<span>{lessonCount} lessons</span><span>{durationLabel}</span></div></div>
            {course.thumbnail ? <CourseThumbnail thumbnail={course.thumbnail} orientation={course.thumbnailOrientation} alt="" /> : <div className="detail-cover-fallback">{branding.schoolName || 'LMS'}</div>}
          </div>
          <div className="detail-content">
            <div className="detail-main">
              <section className="card detail-section">
                <p className="eyebrow">What you will learn</p>
                <h2>Course overview</h2>
                <RichTextContent className="detail-description" content={course.description} />
                <div className="outcome-grid">
                  {learningOutcomes.map((outcome) => (
                    <div className="outcome-item" key={outcome}>
                      <span aria-hidden="true">✓</span>
                      <p>{outcome}</p>
                    </div>
                  ))}
                </div>
              </section>

              {hasCourseContent ? <section className="card curriculum-card">
                <div className="section-heading">
                  <div><p className="eyebrow">Course content</p><h2>Curriculum</h2></div>
                  <span>{lessonCount} lessons · {durationLabel}</span>
                </div>
                {chapters.length ? chapters.map((chapter, chapterIndex) => {
                  const chapterMinutes = chapter.lessons.reduce((total, lesson) => total + (Number(lesson.duration) || 0), 0)
                  const isOpen = openChapters.has(chapterIndex)
                  return (
                    <div className={`chapter-block ${isOpen ? 'open' : ''}`} key={chapter.title}>
                      <button className="chapter-toggle" type="button" aria-expanded={isOpen} onClick={() => toggleChapter(chapterIndex)}>
                        <span className="chapter-number">{String(chapterIndex + 1).padStart(2, '0')}</span>
                        <span className="chapter-heading"><strong>{chapter.title}</strong><small>{chapter.lessons.length} subchapters · {chapterMinutes} min</small></span>
                        <span className="chapter-chevron" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                      </button>
                      {isOpen && (
                        <div className="chapter-lessons">
                          {chapter.lessons.map((lesson, lessonIndex) => (
                            <div className="subchapter" key={lesson._id}>
                              <div className="subchapter-head">
                                <span className="lesson-number">{chapterIndex + 1}.{lessonIndex + 1}</span>
                                <div><strong>{lesson.title}</strong>{lesson.subchapterTitle && <small>{lesson.subchapterTitle}</small>}</div>
                                {lesson.duration > 0 && <span className="lesson-duration">{lesson.duration} min</span>}
                              </div>
                              {lesson.content && <RichTextContent className="subchapter-content" content={lesson.content} />}
                              {lesson.objectives?.length > 0 && (
                                <div className="subchapter-details">
                                  <div><h3>Learning objectives</h3><ul>{lesson.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul></div>
                                  {lesson.keyTakeaways?.length > 0 && <div><h3>Key takeaways</h3><ul>{lesson.keyTakeaways.map((takeaway) => <li key={takeaway}>{takeaway}</li>)}</ul></div>}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                }) : <p className="muted">Lessons will be added soon.</p>}
              </section> : <section className="card curriculum-card">
                <div className="section-heading">
                  <div><p className="eyebrow">Locked content</p><h2>Course curriculum</h2></div>
                  <span>{lessonCount} lessons</span>
                </div>
                <p className="muted">
                  {course.accessType === 'free'
                    ? 'Enroll in this course to open and read the lessons.'
                    : 'Complete payment to open and read the lessons and course books.'}
                </p>
              </section>}

              {course.instructor && (
                <section className="card instructor-profile">
                  <p className="eyebrow">Your instructor</p>
                  <div className="instructor-profile-body">
                    <UserAvatar user={course.instructor} className="instructor-avatar" />
                    <div>
                      <h2>{course.instructor.name}</h2>
                      <p>Instructor on LMS</p>
                      <span>Practical, structured instruction for modern professional skills.</span>
                    </div>
                  </div>
                </section>
              )}
            </div>
            <aside className="card enroll-card">
              <p className="eyebrow">Start learning</p>
              <CourseAccessBadge course={course} />
              <h2>Ready to begin?</h2>
              <p>Get instant access and track your progress as you complete each lesson.</p>
              <div className="enroll-summary">
                <div><span>Lessons</span><strong>{lessonCount}</strong></div>
                <div><span>Duration</span><strong>{durationLabel}</strong></div>
                <div><span>Level</span><strong>All levels</strong></div>
                <div><span>Access</span><strong>
                  {course.accessType === 'subscription'
                    ? `${course.subscriptionDays} days`
                    : course.accessType === 'one_time' ? 'Lifetime' : 'Free'}
                </strong></div>
                {course.accessType !== 'free' && (
                  <div><span>Price</span><strong>KES {course.priceKes?.toLocaleString()}</strong></div>
                )}
              </div>
              {message && <p className="alert" role="alert">{message}</p>}
              {courseAccess.accessExpiresAt && (
                <p className="muted">Access expires {new Date(courseAccess.accessExpiresAt).toLocaleDateString()}.</p>
              )}
              {['failed', 'cancelled', 'expired'].includes(payment?.status) && (
                <p className="alert" role="status">
                  {payment.status === 'expired' ? 'Not paid: the 5-minute payment window ended. Start a new payment to try again.' : payment.failureReason || 'The payment did not complete. You can try again.'}
                </p>
              )}
              {course.status === 'archived' ? (
                <p className="muted">This course is archived and no longer accepts new enrollments.</p>
              ) : user?.role !== 'student' ? (
                <p className="muted">Course enrollment and payment are available to student accounts.</p>
              ) : courseAccess.hasAccess ? (
                <Link className="btn btn-primary" to={`/learning/${id}`}>Continue learning</Link>
              ) : course.accessType === 'free' && can('enrollments.create') ? (
                <button className="btn btn-primary" type="button" disabled={submittingPayment} onClick={enroll}>
                  {submittingPayment ? 'Enrolling...' : 'Enroll for free'}
                </button>
              ) : course.accessType === 'free' ? (
                <p className="muted">Free course enrollment is disabled for your account.</p>
              ) : !can('payments.create') ? (
                <p className="muted">Course payments are disabled for your account.</p>
              ) : (
                <>
                  <label className="field">
                    <span>M-PESA payment method</span>
                    <select
                      className="select"
                      value={paymentMethod}
                      disabled={['pending', 'processing'].includes(payment?.status)}
                      onChange={(event) => setPaymentMethod(event.target.value)}
                    >
                      <option value="stk_push">STK Push to my phone</option>
                      <option value="paybill">Paybill with account reference</option>
                    </select>
                  </label>
                  {paymentMethod === 'stk_push' && (
                    <label className="field">
                      <span>M-PESA phone number</span>
                      <input
                        className="input"
                        type="tel"
                        autoComplete="tel"
                        placeholder="07XX XXX XXX"
                        value={phoneNumber}
                        disabled={['pending', 'processing'].includes(payment?.status)}
                        onChange={(event) => setPhoneNumber(event.target.value)}
                      />
                    </label>
                  )}
                  {payment?.method === 'paybill' && ['pending', 'processing'].includes(payment.status) && (
                    <div className="ai-note">
                      Pay KES {payment.amountKes?.toLocaleString()} to Paybill {payment.paybillShortcode} with account reference <strong>{payment.reference}</strong>. Access unlocks automatically when M-PESA confirms payment.
                    </div>
                  )}
                  {payment?.method === 'stk_push' && ['pending', 'processing'].includes(payment.status) && (
                    <p className="muted">Check your phone and enter your M-PESA PIN. This page will update when payment is confirmed.</p>
                  )}
                  {payment?.status === 'processing' && (
                    <p className="muted" role="status">Payment confirmed; activating course access...</p>
                  )}
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={submittingPayment || ['pending', 'processing'].includes(payment?.status)}
                    onClick={enroll}
                  >
                    {submittingPayment
                      ? 'Starting payment...'
                      : ['pending', 'processing'].includes(payment?.status)
                        ? 'Waiting for payment'
                        : ['failed', 'cancelled', 'expired'].includes(payment?.status)
                          ? 'Retry M-PESA payment'
                        : course.accessType === 'subscription' ? 'Subscribe with M-PESA' : 'Pay with M-PESA'}
                  </button>
                </>
              )}
            </aside>
          </div>
        </div>
      </main>
    </div>
  )
}

export default CourseDetails
