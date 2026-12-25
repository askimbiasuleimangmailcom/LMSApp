import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api.js'
import { confirmAction } from '../services/actionFeedback.js'
import { useAuth } from '../context/useAuth.js'
import SchoolModal from './SchoolModal.jsx'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const errorMessage = (error) => error.response?.data?.message || 'Unable to complete the request.'

function SchoolTimetablePanel({ classes }) {
  const { can } = useAuth()
  const canManage = can('school.timetable.manage')
  const [entries, setEntries] = useState([])
  const [classFilter, setClassFilter] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState(null)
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
    api.get('/school/timetable')
      .then(({ data }) => {
        if (active) setEntries(data.timetable)
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const visibleEntries = useMemo(
    () => entries.filter((entry) => !classFilter || entry.schoolClass?._id === classFilter),
    [classFilter, entries],
  )

  const submitEntry = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const payload = Object.fromEntries(new FormData(form).entries())
    setSaving(true)
    setError('')
    setNotice('')
    try {
      let savedEntry
      if (editingEntry) {
        const { data } = await api.patch(`/school/timetable/${editingEntry._id}`, payload)
        savedEntry = data.timetableEntry
        setNotice('Timetable period updated.')
      } else {
        const { data } = await api.post('/school/timetable', payload)
        savedEntry = data.timetableEntry
        setNotice('Timetable period added.')
      }
      setEntries((current) => {
        const updated = editingEntry
          ? current.map((entry) => entry._id === editingEntry._id ? savedEntry : entry)
          : [...current, savedEntry]
        return updated.sort((left, right) => (
          left.dayOfWeek - right.dayOfWeek ||
          left.startTime.localeCompare(right.startTime)
        ))
      })
      setEditingEntry(null)
      setFormOpen(false)
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  const removeEntry = async (entry) => {
    if (!await confirmAction(
      `Remove ${entry.subject} from ${days[entry.dayOfWeek]}?`,
      { confirmLabel: 'Remove period', destructive: true },
    )) return
    setError('')
    setNotice('')
    try {
      await api.delete(`/school/timetable/${entry._id}`)
      setEntries((current) => current.filter((item) => item._id !== entry._id))
      setNotice('Timetable period removed.')
    } catch (requestError) {
      setError(errorMessage(requestError))
    }
  }

  return (
    <section className="card school-panel">
      <div className="school-panel-heading school-panel-toolbar">
        <div>
          <h2>Class timetable</h2>
          <p>Recurring weekly class periods. Staff can manage schedules only for classes they are authorized to manage.</p>
        </div>
        {canManage && (
          <button
            className="btn btn-primary"
            type="button"
            disabled={!classes.length}
            onClick={() => {
              if (formOpen && !editingEntry) {
                closeForm()
                return
              }
              setEditingEntry(null)
              setFormOpen(true)
              setError('')
            }}
          >{formOpen && !editingEntry ? 'Close form' : 'Add period'}</button>
        )}
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="school-notice" role="status">{notice}</p>}

      {canManage && formOpen && (
        <SchoolModal
          onClose={closeForm}
          title={editingEntry ? 'Edit timetable period' : 'Add timetable period'}
        >
          <section className="card school-form-panel">
            <div className="school-panel-heading">
              <div><h2>{editingEntry ? 'Edit timetable period' : 'Add timetable period'}</h2><p>Changes are saved to the class timetable.</p></div>
            </div>
            <form className="school-form-grid" onSubmit={submitEntry} key={editingEntry?._id || 'new-entry'}>
              <label className="field">
                <span>Class</span>
                <select className="select" name="classId" defaultValue={editingEntry?.schoolClass?._id || classes[0]?._id || ''} required>
                  <option value="" disabled>Choose a class</option>
                  {classes.map((schoolClass) => (
                    <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Day</span>
                <select className="select" name="dayOfWeek" defaultValue={String(editingEntry?.dayOfWeek ?? 1)} required>
                  {days.map((day, index) => <option value={index} key={day}>{day}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Subject or activity</span>
                <input className="input" name="subject" maxLength="120" defaultValue={editingEntry?.subject || ''} required />
              </label>
              <label className="field">
                <span>Starts</span>
                <input className="input" name="startTime" type="time" defaultValue={editingEntry?.startTime || '08:00'} required />
              </label>
              <label className="field">
                <span>Ends</span>
                <input className="input" name="endTime" type="time" defaultValue={editingEntry?.endTime || '08:40'} required />
              </label>
              <label className="field">
                <span>Room or location (optional)</span>
                <input className="input" name="location" maxLength="250" defaultValue={editingEntry?.location || ''} />
              </label>
              <div className="school-form-actions">
                <button className="btn btn-secondary" type="button" onClick={closeForm}>Cancel</button>
                <button className="btn btn-primary" type="submit" disabled={saving || !classes.length}>
                  {saving ? 'Saving…' : editingEntry ? 'Save changes' : 'Add period'}
                </button>
              </div>
            </form>
          </section>
        </SchoolModal>
      )}

      {classes.length > 1 && (
        <label className="field school-timetable-filter">
          <span>Show class</span>
          <select className="select" value={classFilter} onChange={(event) => setClassFilter(event.target.value)}>
            <option value="">All available classes</option>
            {classes.map((schoolClass) => (
              <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name}</option>
            ))}
          </select>
        </label>
      )}

      {loading ? <p className="school-empty-inline">Loading timetable…</p> : (
        <div className="school-table-wrap">
          <table className="school-table">
            <thead>
              <tr>
                <th>Day</th><th>Time</th><th>Class</th><th>Subject or activity</th><th>Teacher</th><th>Room</th>
                {canManage && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visibleEntries.map((entry) => (
                <tr key={entry._id}>
                  <td>{days[entry.dayOfWeek] || 'Unknown'}</td>
                  <td>{entry.startTime}–{entry.endTime}</td>
                  <td>{entry.schoolClass?.name || 'Class unavailable'}</td>
                  <td><strong>{entry.subject}</strong></td>
                  <td>{entry.schoolClass?.teacher?.name || 'Not assigned'}</td>
                  <td>{entry.location || '—'}</td>
                  {canManage && (
                    <td className="school-actions">
                      <button className="school-text-button" type="button" onClick={() => {
                        setEditingEntry(entry)
                        setFormOpen(true)
                        setError('')
                      }}>Edit</button>
                      <button className="school-text-button danger" type="button" onClick={() => void removeEntry(entry)}>Remove</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!visibleEntries.length && (
            <p className="school-empty-inline">
              {classes.length ? 'No timetable periods are scheduled for this view yet.' : 'No class is assigned to this account.'}
            </p>
          )}
        </div>
      )}
      {canManage && !classes.length && <p className="school-helper">A class must be assigned to you before you can add timetable periods.</p>}
    </section>
  )
}

export default SchoolTimetablePanel
