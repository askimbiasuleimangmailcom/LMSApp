import { useCallback, useEffect, useState } from 'react'
import api from '../services/api.js'
import { confirmAction } from '../services/actionFeedback.js'
import SchoolModal from './SchoolModal.jsx'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const errorMessage = (error) => error.response?.data?.message || 'Unable to complete the request.'
const sortEntries = (entries) => [...entries].sort((first, second) => (
  first.dayOfWeek - second.dayOfWeek || first.startTime.localeCompare(second.startTime)
))

function StudentPersonalTimetablePanel({ canManage }) {
  const [entries, setEntries] = useState([])
  const [editingEntry, setEditingEntry] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const closeForm = useCallback(() => {
    setFormOpen(false)
    setEditingEntry(null)
  }, [])

  useEffect(() => {
    let active = true
    api.get('/school/my-timetable')
      .then(({ data }) => {
        if (active) setEntries(sortEntries(data.entries))
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const openCreate = () => {
    setEditingEntry(null)
    setFormOpen(true)
    setError('')
    setNotice('')
  }

  const openEdit = (entry) => {
    setEditingEntry(entry)
    setFormOpen(true)
    setError('')
    setNotice('')
  }

  const saveEntry = async (event) => {
    event.preventDefault()
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries())
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (editingEntry) {
        const { data } = await api.patch(`/school/my-timetable/${editingEntry._id}`, payload)
        setEntries((current) => sortEntries(current.map((entry) => (
          entry._id === editingEntry._id ? data.entry : entry
        ))))
        setNotice('Personal timetable entry updated.')
      } else {
        const { data } = await api.post('/school/my-timetable', payload)
        setEntries((current) => sortEntries([...current, data.entry]))
        setNotice('Personal timetable entry added.')
      }
      closeForm()
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  const deleteEntry = async (entry) => {
    if (!await confirmAction(
      `Delete your ${entry.subject} entry on ${days[entry.dayOfWeek]}?`,
      { confirmLabel: 'Delete entry', destructive: true },
    )) return
    setError('')
    setNotice('')
    try {
      await api.delete(`/school/my-timetable/${entry._id}`)
      setEntries((current) => current.filter((item) => item._id !== entry._id))
      setNotice('Personal timetable entry deleted.')
    } catch (requestError) {
      setError(errorMessage(requestError))
    }
  }

  return (
    <section className="card school-panel">
      <div className="school-panel-heading school-panel-toolbar">
        <div>
          <h2>My personal timetable</h2>
          <p>Plan your own study time. These entries are private to you and do not change your official class timetable.</p>
        </div>
        {canManage && <button className="btn btn-primary" type="button" onClick={openCreate}>Add personal entry</button>}
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="school-notice" role="status">{notice}</p>}

      {loading ? <p className="school-empty-inline">Loading your personal timetable…</p> : (
        <div className="school-table-wrap">
          <table className="school-table">
            <thead>
              <tr><th>Day</th><th>Time</th><th>Subject or activity</th><th>Location</th>{canManage && <th>Actions</th>}</tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry._id}>
                  <td>{days[entry.dayOfWeek]}</td>
                  <td>{entry.startTime}–{entry.endTime}</td>
                  <td><strong>{entry.subject}</strong></td>
                  <td>{entry.location || '—'}</td>
                  {canManage && (
                    <td className="school-actions">
                      <button className="school-text-button" type="button" onClick={() => openEdit(entry)}>Edit</button>
                      <button className="school-text-button danger" type="button" onClick={() => void deleteEntry(entry)}>Delete</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!entries.length && <p className="school-empty-inline">You have not added any personal timetable entries yet.</p>}
        </div>
      )}

      {canManage && formOpen && (
        <SchoolModal
          onClose={closeForm}
          title={editingEntry ? 'Edit personal timetable entry' : 'Add personal timetable entry'}
        >
          <section className="card school-form-panel">
            <div className="school-panel-heading">
              <div>
                <h2>{editingEntry ? 'Edit personal timetable entry' : 'Add personal timetable entry'}</h2>
                <p>This changes only your private study plan.</p>
              </div>
            </div>
            <form className="school-form-grid" onSubmit={saveEntry} key={editingEntry?._id || 'new-entry'}>
              <label className="field">
                <span>Day</span>
                <select className="select" name="dayOfWeek" defaultValue={String(editingEntry?.dayOfWeek ?? 1)} required>
                  {days.map((day, index) => <option value={index} key={day}>{day}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Subject or activity</span>
                <input className="input" name="subject" maxLength="120" defaultValue={editingEntry?.subject || ''} placeholder="e.g. Mathematics revision" required />
              </label>
              <label className="field">
                <span>Starts</span>
                <input className="input" name="startTime" type="time" defaultValue={editingEntry?.startTime || '16:00'} required />
              </label>
              <label className="field">
                <span>Ends</span>
                <input className="input" name="endTime" type="time" defaultValue={editingEntry?.endTime || '17:00'} required />
              </label>
              <label className="field">
                <span>Location (optional)</span>
                <input className="input" name="location" maxLength="250" defaultValue={editingEntry?.location || ''} />
              </label>
              <div className="school-form-actions">
                <button className="btn btn-secondary" type="button" onClick={closeForm}>Cancel</button>
                <button className="btn btn-primary" type="submit" disabled={saving}>
                  {saving ? 'Saving…' : editingEntry ? 'Save changes' : 'Add entry'}
                </button>
              </div>
            </form>
          </section>
        </SchoolModal>
      )}
    </section>
  )
}

export default StudentPersonalTimetablePanel
