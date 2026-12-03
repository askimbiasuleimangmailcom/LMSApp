import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import { readCourseCart, saveCourseCart } from '../services/courseCart.js'

function CourseCart() {
  const { user } = useAuth()
  const [cartState, setCartState] = useState(() => {
    try {
      return { ids: readCourseCart(user?._id), error: '' }
    } catch (cartError) {
      return { ids: [], error: cartError.message }
    }
  })
  const { ids: courseIds } = cartState
  const setCourseIds = (ids) => setCartState((current) => ({ ...current, ids, error: '' }))
  const [items, setItems] = useState([])
  const [payment, setPayment] = useState(null)
  const [method, setMethod] = useState('stk_push')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(cartState.error)
  const [message, setMessage] = useState('')
  const [loadedCartKey, setLoadedCartKey] = useState('')
  const paymentId = payment?._id
  const paymentStatus = payment?.status
  const cartKey = courseIds.join(',')
  const loading = Boolean(courseIds.length && loadedCartKey !== cartKey)

  useEffect(() => {
    if (!user?._id || !courseIds.length) return undefined

    let active = true
    Promise.all(courseIds.map(async (courseId) => {
      try {
        const [courseResponse, accessResponse] = await Promise.all([
          api.get(`/courses/${courseId}`),
          api.get(`/payments/course/${courseId}`),
        ])
        return {
          courseId,
          course: courseResponse.data.course,
          hasAccess: accessResponse.data.hasAccess,
          pendingPayment: accessResponse.data.pendingPayment,
        }
      } catch (requestError) {
        return {
          courseId,
          error: requestError.response?.data?.message || 'Unable to load this course',
        }
      }
    }))
      .then((rows) => {
        if (!active) return
        setError('')
        const purchasedIds = rows
          .filter((row) => row.course && row.hasAccess)
          .map((row) => row.courseId)
        const remainingIds = courseIds.filter((id) => !purchasedIds.includes(id))
        if (remainingIds.length !== courseIds.length) {
          saveCourseCart(user._id, remainingIds)
          setCourseIds(remainingIds)
        }
        setItems(rows.filter((row) => !row.hasAccess))
        setLoadedCartKey(cartKey)
        const pending = rows.find((row) => row.pendingPayment)?.pendingPayment
        if (pending) {
          setPayment(pending)
          setMethod(pending.method)
        }
      })
      .catch((requestError) => {
        if (!active) return
        setError(requestError.response?.data?.message || 'Unable to load your course cart')
        setLoadedCartKey(cartKey)
      })

    return () => { active = false }
  }, [cartKey, courseIds, user?._id])

  useEffect(() => {
    if (!paymentId || !['pending', 'processing'].includes(paymentStatus)) return undefined

    let active = true
    let timeout
    const poll = async () => {
      try {
        const { data } = await api.get(`/payments/${paymentId}`)
        if (!active) return
        setPayment(data.payment)
        if (data.payment.status === 'paid') {
          const paidCourseIds = data.payment.courses.map((item) => String(item.course))
          const remainingIds = courseIds.filter((id) => !paidCourseIds.includes(id))
          saveCourseCart(user._id, remainingIds)
          setCourseIds(remainingIds)
          setItems((current) =>
            current.filter(({ courseId: id }) => !paidCourseIds.includes(id))
          )
          setMessage(
            `Payment successful. Access is unlocked for ${paidCourseIds.length} course${paidCourseIds.length === 1 ? '' : 's'}.`,
          )
          return
        }
        if (['failed', 'cancelled', 'expired'].includes(data.payment.status)) {
          setMessage('')
          return
        }
        timeout = setTimeout(poll, 3000)
      } catch (requestError) {
        if (!active) return
        setError(requestError.response?.data?.message || 'Unable to check payment status')
        timeout = setTimeout(poll, 5000)
      }
    }

    timeout = setTimeout(poll, 3000)
    return () => {
      active = false
      clearTimeout(timeout)
    }
  }, [courseIds, paymentId, paymentStatus, user?._id])

  const removeCourse = (courseId) => {
    const nextIds = courseIds.filter((id) => id !== courseId)
    saveCourseCart(user._id, nextIds)
    setCourseIds(nextIds)
    setItems((current) => current.filter((item) => item.courseId !== courseId))
  }

  const startPayment = async () => {
    setSubmitting(true)
    setError('')
    setMessage('')
    try {
      const { data } = await api.post('/payments', {
        courseIds: items.map((item) => item.course._id),
        method,
        ...(method === 'stk_push' ? { phoneNumber } : {}),
      })
      setPayment(data.payment)
      setMessage(method === 'stk_push'
        ? 'M-PESA request sent. Enter your PIN on your phone to pay for these courses.'
        : 'Payment pending. Use the Paybill and account reference below; course access unlocks after M-PESA confirms payment.')
    } catch (requestError) {
      const existingPayment = requestError.response?.data?.payment
      if (existingPayment) {
        setPayment(existingPayment)
        setMethod(existingPayment.method)
      }
      setError(requestError.response?.data?.message || 'Unable to start M-PESA payment')
    } finally {
      setSubmitting(false)
    }
  }

  const totalKes = items.reduce((total, item) => total + (item.course?.priceKes || 0), 0)
  const canCheckout = items.length > 0 &&
    items.every((item) =>
      item.course &&
      item.course.status !== 'archived' &&
      ['one_time', 'subscription'].includes(item.course.accessType) &&
      item.course.priceKes > 0
    )
  const paymentCourses = payment?.courses || []

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page cart-page">
        <div className="container">
          <div className="page-header">
            <div>
              <p className="eyebrow">Course checkout</p>
              <h1 className="page-title">Your course cart</h1>
              <p className="page-subtitle">Pay once for selected courses. Access is granted only to courses included in the confirmed payment.</p>
            </div>
            <Link className="btn btn-secondary" to="/courses">Browse courses</Link>
          </div>

          {error && <p className="alert" role="alert">{error}</p>}
          {message && <p className="cart-success" role="status">{message}</p>}
          {loading && <div className="empty-state">Loading your cart...</div>}

          {!loading && (
            <div className="cart-layout">
              <section className="cart-items" aria-label="Selected courses">
                {!items.length ? (
                  <div className="empty-state">
                    <h2>Your cart is empty</h2>
                    <p className="muted">Add paid courses from the course library to check out together.</p>
                    <Link className="btn btn-primary" to="/courses">Browse courses</Link>
                  </div>
                ) : items.map(({ course, courseId, error: itemError }) => (
                  <article className="card cart-course" key={courseId}>
                    <div>
                      <p className="eyebrow">{course?.accessType === 'subscription' ? 'Subscription' : 'Course'}</p>
                      <h2>
                        {course
                          ? <Link to={`/courses/${course._id}`}>{course.title}</Link>
                          : 'Course unavailable'}
                      </h2>
                      {course?.accessType === 'subscription' && (
                        <p className="muted">{course.subscriptionDays} days of access</p>
                      )}
                      {itemError && <p className="muted">{itemError}</p>}
                    </div>
                    {course && <strong>KES {course.priceKes.toLocaleString()}</strong>}
                    <button
                      className="btn btn-ghost"
                      type="button"
                      disabled={['pending', 'processing'].includes(paymentStatus)}
                      onClick={() => removeCourse(courseId)}
                    >
                      Remove
                    </button>
                  </article>
                ))}
              </section>

              {items.length > 0 && (
                <aside className="card cart-checkout">
                  <p className="eyebrow">Payment summary</p>
                  <div className="cart-total"><span>{items.length} course{items.length === 1 ? '' : 's'}</span><strong>KES {totalKes.toLocaleString()}</strong></div>
                  <label className="field">
                    <span>M-PESA payment method</span>
                    <select
                      className="select"
                      value={method}
                      disabled={['pending', 'processing'].includes(paymentStatus)}
                      onChange={(event) => setMethod(event.target.value)}
                    >
                      <option value="stk_push">STK Push to my phone</option>
                      <option value="paybill">Paybill with account reference</option>
                    </select>
                  </label>
                  {method === 'stk_push' && (
                    <label className="field">
                      <span>M-PESA phone number</span>
                      <input
                        className="input"
                        type="tel"
                        autoComplete="tel"
                        placeholder="07XX XXX XXX"
                        value={phoneNumber}
                        disabled={['pending', 'processing'].includes(paymentStatus)}
                        onChange={(event) => setPhoneNumber(event.target.value)}
                      />
                    </label>
                  )}
                  {payment?.method === 'paybill' && ['pending', 'processing'].includes(paymentStatus) && (
                    <div className="ai-note">
                      Pay KES {payment.amountKes?.toLocaleString()} to Paybill {payment.paybillShortcode} with account reference <strong>{payment.reference}</strong>.
                    </div>
                  )}
                  {payment?.method === 'stk_push' && ['pending', 'processing'].includes(paymentStatus) && (
                    <p className="muted" role="status">Enter your M-PESA PIN on your phone. This page will update when payment is confirmed.</p>
                  )}
                  {paymentStatus === 'processing' && (
                    <p className="muted" role="status">Payment confirmed; activating access for the purchased courses...</p>
                  )}
                  {paymentCourses.length > 0 && ['pending', 'processing'].includes(paymentStatus) && (
                    <div className="cart-payment-courses">
                      <strong>Courses in this payment</strong>
                      {paymentCourses.map((item) => (
                        <span key={String(item.course)}>{item.courseTitle}</span>
                      ))}
                    </div>
                  )}
                  {payment?.failureReason && ['failed', 'cancelled', 'expired'].includes(paymentStatus) && (
                    <p className="alert" role="alert">{payment.failureReason}</p>
                  )}
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={!canCheckout || submitting || ['pending', 'processing'].includes(paymentStatus)}
                    onClick={startPayment}
                  >
                    {submitting
                      ? 'Starting payment...'
                      : ['pending', 'processing'].includes(paymentStatus)
                        ? 'Waiting for payment'
                        : `Pay KES ${totalKes.toLocaleString()} with M-PESA`}
                  </button>
                  <p className="muted">Access is activated only after M-PESA confirms the transaction.</p>
                </aside>
              )}
            </div>
          )}

          {paymentStatus === 'paid' && (
            <section className="card cart-complete">
              <h2>Payment confirmed</h2>
              <p>{message || `Access is unlocked for ${paymentCourses.length} course${paymentCourses.length === 1 ? '' : 's'}.`}</p>
              {payment.receiptNumber && <p className="muted">M-PESA receipt: {payment.receiptNumber}</p>}
              <div className="cart-payment-courses">
                <strong>Courses unlocked</strong>
                {paymentCourses.map((item) => (
                  <span key={String(item.course)}><strong>Paid</strong> · {item.courseTitle}</span>
                ))}
              </div>
              <Link className="btn btn-primary" to="/dashboard">Go to My learning</Link>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}

export default CourseCart
