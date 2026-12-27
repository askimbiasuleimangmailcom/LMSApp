import { useCallback, useEffect, useState } from 'react'
import api from '../services/api.js'
import { useAuth } from '../context/useAuth.js'

const formatKes = (amount) => `KES ${Number(amount || 0).toLocaleString()}`
const errorMessage = (error, fallback) => error.response?.data?.message || fallback

function SchoolFeePaymentPanel() {
  const { can } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [balance, setBalance] = useState(null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('stk_push')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [payment, setPayment] = useState(null)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadBalance = useCallback(async () => {
    const { data } = await api.get('/school/overview')
    setBalance(data.balances?.[0] || null)
  }, [])

  const togglePaymentPanel = () => {
    if (isOpen) {
      setIsOpen(false)
      return
    }

    setIsOpen(true)
    setLoading(true)
    setError('')
    api.get('/school/overview')
      .then(({ data }) => {
        const currentBalance = data.balances?.[0] || null
        setBalance(currentBalance)
        setAmount(String(currentBalance?.balanceKes || ''))
      })
      .catch((requestError) => {
        setError(errorMessage(requestError, 'Unable to load your school fee balance'))
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (payment?.status !== 'pending') return undefined

    let active = true
    let timeout
    const poll = async () => {
      try {
        const { data } = await api.get(`/payments/school-fees/${payment._id}`)
        if (!active) return
        setPayment(data.payment)
        if (data.payment.status === 'paid') {
          setNotice(`Payment received. M-PESA receipt: ${data.payment.receiptNumber}.`)
          try {
            await loadBalance()
          } catch (requestError) {
            setError(errorMessage(requestError, 'Payment was received, but the updated balance could not be loaded.'))
          }
          return
        }
        if (['failed', 'cancelled', 'expired'].includes(data.payment.status)) {
          setNotice(data.payment.failureReason || 'The payment was not completed. You can try again.')
          return
        }
        timeout = setTimeout(poll, 3000)
      } catch (requestError) {
        if (!active) return
        setError(errorMessage(requestError, 'Unable to check school fee payment status'))
        timeout = setTimeout(poll, 5000)
      }
    }

    timeout = setTimeout(poll, 3000)
    return () => {
      active = false
      clearTimeout(timeout)
    }
  }, [loadBalance, payment?._id, payment?.status])

  const startPayment = async (requestedAmount) => {
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/payments/school-fees', {
        amountKes: requestedAmount,
        method,
        ...(method === 'stk_push' ? { phoneNumber } : {}),
      })
      setPayment(data.payment)
      setNotice(method === 'stk_push'
        ? 'M-PESA prompt sent. Enter your PIN on your phone to complete payment.'
        : 'Payment pending. Use the Paybill and account reference below; your balance updates after M-PESA confirms it.')
    } catch (requestError) {
      if (requestError.response?.data?.payment) setPayment(requestError.response.data.payment)
      setError(errorMessage(requestError, 'Unable to start school fee payment'))
    } finally {
      setSubmitting(false)
    }
  }

  const submitCustomAmount = (event) => {
    event.preventDefault()
    const amountKes = Number(amount)
    if (!Number.isSafeInteger(amountKes) || amountKes < 1) {
      setError('Enter a whole-number amount in KES.')
      return
    }
    if (amountKes > (balance?.balanceKes || 0)) {
      setError(`Payment cannot exceed your outstanding balance of ${formatKes(balance?.balanceKes)}.`)
      return
    }
    void startPayment(amountKes)
  }

  if (!can('school.fees.pay')) return null

  return (
    <div className="school-fee-payment-entry">
      <button
        className="btn btn-primary"
        type="button"
        aria-expanded={isOpen}
        aria-controls="school-fee-payment-details"
        onClick={togglePaymentPanel}
      >
        {isOpen ? 'Close fee payment' : 'Pay fee'}
      </button>
      {isOpen && (
        <section id="school-fee-payment-details" className="card school-fee-payment-panel" aria-labelledby="school-fee-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Student fees</p>
              <h2 id="school-fee-heading">School fee balance</h2>
            </div>
          </div>
          {loading ? <p className="muted">Loading your fee balance…</p> : balance ? (
            <>
              <p><strong>Class:</strong> {balance.className}</p>
              <p><strong>Fee:</strong> {formatKes(balance.requiredKes)} · <strong>Paid:</strong> {formatKes(balance.paidKes)} · <strong>Balance:</strong> {formatKes(balance.balanceKes)}</p>
              <div className="field">
                <label htmlFor="school-fee-method">M-PESA payment method</label>
                <select id="school-fee-method" className="select" value={method} onChange={(event) => setMethod(event.target.value)} disabled={payment?.status === 'pending'}>
                  <option value="stk_push">Phone prompt (STK Push)</option>
                  <option value="paybill">Paybill</option>
                </select>
              </div>
              {method === 'stk_push' && (
                <div className="field">
                  <label htmlFor="school-fee-phone">M-PESA phone number</label>
                  <input id="school-fee-phone" className="input" type="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} disabled={payment?.status === 'pending'} />
                </div>
              )}
              {balance.balanceKes > 0 && payment?.status !== 'pending' && (
                <>
                  <button className="btn btn-primary" type="button" disabled={submitting} onClick={() => void startPayment(balance.balanceKes)}>
                    {submitting ? 'Starting payment…' : `Pay full balance · ${formatKes(balance.balanceKes)}`}
                  </button>
                  <form className="auth-form" onSubmit={submitCustomAmount}>
                    <div className="field">
                      <label htmlFor="school-fee-amount">Or enter a partial amount (KES)</label>
                      <input id="school-fee-amount" className="input" type="number" min="1" max={balance.balanceKes} step="1" required value={amount} onChange={(event) => setAmount(event.target.value)} />
                    </div>
                    <button className="btn btn-secondary" type="submit" disabled={submitting}>
                      {submitting ? 'Starting payment…' : 'Pay entered amount'}
                    </button>
                  </form>
                </>
              )}
            </>
          ) : <p className="muted">No linked active school fee account was found. Contact your school administrator.</p>}
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="admin-notice" role="status">{notice}</p>}
          {payment?.status === 'pending' && payment.method === 'paybill' && (
            <p className="admin-notice">
              Paybill: <strong>{payment.paybillShortcode}</strong> · Account/reference: <strong>{payment.reference}</strong> · Amount: <strong>{formatKes(payment.amountKes)}</strong>
            </p>
          )}
          {payment?.status === 'pending' && payment.expiresAt && (
            <p className="muted">Waiting for M-PESA confirmation until {new Date(payment.expiresAt).toLocaleTimeString()}.</p>
          )}
        </section>
      )}
    </div>
  )
}

export default SchoolFeePaymentPanel
