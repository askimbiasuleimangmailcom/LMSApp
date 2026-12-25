import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import { useAppearance } from '../context/useAppearance.js'
import AdminPermissionsPanel from '../components/AdminPermissionsPanel.jsx'
import BrandingSettingsPanel from '../components/BrandingSettingsPanel.jsx'
import SchoolTimetablePanel from '../components/SchoolTimetablePanel.jsx'
import {
  DynamicTablesPanel,
  SavedReportsPanel,
  SchoolAuditPanel,
  SchoolBrandingPanel,
  SchoolEnrollmentsPanel,
  SchoolUsersPanel,
} from '../components/SchoolAdminModules.jsx'
import api from '../services/api.js'
import { confirmAction } from '../services/actionFeedback.js'
import { DEFAULT_SCHOOL_FIELD_LABELS } from '../school/fieldLabels.js'
import { getUploadedAssetUrl } from '../utils/profile.js'

const adminRoles = ['admin', 'superadmin']
const SchoolLabelsContext = createContext(DEFAULT_SCHOOL_FIELD_LABELS)
const useSchoolLabels = () => useContext(SchoolLabelsContext)
const tabsFor = (role, labels) => role === 'student'
  ? [['overview', labels.overview], ['timetable', 'Timetable'], ['attendance', labels.attendance], ['fees', labels.fees], ['results', labels.results]]
  : role === 'instructor'
    ? [['overview', labels.overview], ['timetable', 'Timetable'], ['students', labels.students], ['attendance', labels.attendance], ['results', labels.results], ['reports', labels.reports]]
    : [
      ['overview', labels.overview], ['students', labels.students], ['teachers', labels.teachers], ['classes', labels.classes],
      ['timetable', 'Timetable'], ['attendance', labels.attendance], ['fees', labels.fees], ['results', labels.results], ['reports', labels.reports],
      ['users', labels.users], ['enrollments', labels.enrollments], ['audit', labels.audit],
      ['permissions', 'Permissions'], ['branding', 'Branding'], ['customTables', labels.customTables],
    ]
const errorMessage = (error) => error.response?.data?.message || 'Unable to complete the request.'
const studentName = (student) => student ? `${student.firstName} ${student.lastName}` : 'Unknown student'
const cleanSchoolValue = (value) => (
  typeof value === 'string' ? value.replace(/^demo(?:[\s_-]+)?/i, '').trim() : value
)
const displaySchoolValue = (value) => cleanSchoolValue(value) || '—'
const className = (schoolClass) => cleanSchoolValue(schoolClass?.name) || 'Unassigned'
const formatKes = (amount) => new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: 'KES',
  maximumFractionDigits: 0,
}).format(amount || 0)
const localDate = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function SchoolManagement() {
  const { user, can } = useAuth()
  const { branding } = useAppearance()
  const [searchParams, setSearchParams] = useSearchParams()
  const isAdmin = adminRoles.includes(user?.role)
  const isSuperAdmin = user?.role === 'superadmin'
  const [schoolBranding, setSchoolBranding] = useState({
    primaryColor: '#1d4ed8',
    backgroundColor: '',
    textColor: '',
    logoUrl: '',
    fieldLabels: DEFAULT_SCHOOL_FIELD_LABELS,
  })
  const labels = useMemo(
    () => ({ ...DEFAULT_SCHOOL_FIELD_LABELS, ...schoolBranding.fieldLabels }),
    [schoolBranding.fieldLabels],
  )
  const tabs = useMemo(() => tabsFor(user?.role, labels).filter(([id]) => (
    (id !== 'timetable' || can('school.timetable.read')) &&
    (id !== 'users' || isSuperAdmin || can('admin.users.read')) &&
    (id !== 'enrollments' && id !== 'permissions' || isSuperAdmin)
  )), [can, isSuperAdmin, labels, user?.role])
  const queryTab = searchParams.get('tab')
  const activeTab = tabs.some(([id]) => id === queryTab) ? queryTab : 'overview'
  const [data, setData] = useState({ summary: {}, students: [], classes: [], teachers: [], accounts: [], attendance: [], fees: [], results: [], balances: [] })
  const [records, setRecords] = useState([])
  const [selectedAttendanceClassId, setSelectedAttendanceClassId] = useState('')
  const [attendanceDate, setAttendanceDate] = useState(localDate)
  const [attendanceSaving, setAttendanceSaving] = useState({})
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [receipt, setReceipt] = useState(null)

  const loadData = useCallback(async () => {
    const [overviewResponse, accountsResponse] = await Promise.all([
      api.get('/school/overview'),
      isAdmin ? api.get('/school/accounts') : Promise.resolve({ data: { students: [] } }),
    ])
    return { ...overviewResponse.data, accounts: accountsResponse.data.students }
  }, [isAdmin])
  const refresh = useCallback(async () => setData(await loadData()), [loadData])

  useEffect(() => {
    let active = true
    api.get('/school/branding')
      .then(({ data: branding }) => { if (active) setSchoolBranding(branding) })
      .catch((requestError) => { if (active) setError(errorMessage(requestError)) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    loadData()
      .then((result) => {
        if (active) setData(result)
        if (active) setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [loadData])

  const attendanceClassId = data.classes.some((schoolClass) => schoolClass._id === selectedAttendanceClassId)
    ? selectedAttendanceClassId
    : data.classes[0]?._id || ''
  const canEditAttendance = isAdmin || user?.role === 'instructor'

  useEffect(() => {
    if (!['attendance', 'fees', 'results'].includes(activeTab)) return undefined
    if (activeTab === 'attendance' && canEditAttendance && !attendanceClassId) return undefined
    let active = true
    const params = activeTab === 'attendance' && canEditAttendance
      ? { class: attendanceClassId, date: attendanceDate }
      : undefined
    api.get(`/school/${activeTab}`, { params })
      .then(({ data: result }) => {
        if (active) setRecords(result[activeTab] || [])
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError))
      })
    return () => { active = false }
  }, [activeTab, attendanceClassId, attendanceDate, canEditAttendance])

  const filteredStudents = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return data.students.filter((student) => (
      !normalized ||
      `${student.firstName} ${student.lastName} ${student.admissionNumber} ${className(student.class)}`.toLowerCase().includes(normalized)
    ))
  }, [data.students, query])

  const beginCreate = () => {
    setEditing(null)
    setFormOpen(true)
    setError('')
    setNotice('')
  }

  const beginEdit = (record) => {
    setEditing(record)
    setFormOpen(true)
    setError('')
    setNotice('')
  }

  const closeForm = useCallback(() => {
    setFormOpen(false)
    setEditing(null)
  }, [])

  const markAttendance = async (student, status) => {
    setAttendanceSaving((current) => ({ ...current, [student._id]: true }))
    setError('')
    try {
      const { data: result } = await api.post('/school/attendance', {
        class: attendanceClassId,
        student: student._id,
        date: attendanceDate,
        status,
      })
      setRecords((current) => [
        result.attendance,
        ...current.filter((record) => record.student?._id !== student._id),
      ])
      await refresh()
      setNotice(`${studentName(student)} marked ${status.toLowerCase()}.`)
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setAttendanceSaving((current) => {
        const updated = { ...current }
        delete updated[student._id]
        return updated
      })
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const payload = Object.fromEntries(formData.entries())
    if (activeTab === 'students') {
      payload.dateOfBirth = payload.dateOfBirth || null
      if (payload.isActive !== undefined) payload.isActive = payload.isActive === 'true'
    }
    if (activeTab === 'students') payload.user = payload.user || null
    if (activeTab === 'fees') payload.amountKes = Number(payload.amountKes)
    if (activeTab === 'results') {
      payload.marks = Number(payload.marks)
      payload.maxMarks = Number(payload.maxMarks || 100)
    }
    const collection = activeTab === 'students' ? 'students'
      : activeTab === 'classes' ? 'classes'
        : activeTab === 'attendance' ? 'attendance'
          : activeTab === 'fees' ? 'fees' : 'results'
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (editing?._id) {
        await api.patch(`/school/${collection}/${editing._id}`, payload)
      } else {
        await api.post(`/school/${collection}`, payload)
      }
      await refresh()
      if (['attendance', 'fees', 'results'].includes(activeTab)) {
        const params = activeTab === 'attendance' && canEditAttendance
          ? { class: attendanceClassId, date: attendanceDate }
          : undefined
        const { data: updatedRecords } = await api.get(`/school/${activeTab}`, { params })
        setRecords(updatedRecords[activeTab] || [])
      }
      setFormOpen(false)
      setEditing(null)
      const savedLabel = {
        students: labels.student,
        classes: labels.class,
        attendance: labels.attendance,
        fees: labels.feePayment,
        results: `${labels.examination} ${labels.results.toLowerCase()}`,
      }[activeTab]
      setNotice(`${savedLabel} saved successfully.`)
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  const deactivateStudent = async (student) => {
    if (!await confirmAction(`Deactivate ${studentName(student)}? The record will remain in historical reports.`, { confirmLabel: 'Deactivate', destructive: true })) return
    try {
      await api.delete(`/school/students/${student._id}`)
      await refresh()
      setNotice(`${studentName(student)} has been deactivated.`)
    } catch (requestError) {
      setError(errorMessage(requestError))
    }
  }

  const deleteClass = async (schoolClass) => {
    if (!await confirmAction(`Delete ${displaySchoolValue(schoolClass.name)}? Classes with students cannot be removed.`, { confirmLabel: 'Delete', destructive: true })) return
    try {
      await api.delete(`/school/classes/${schoolClass._id}`)
      await refresh()
      setNotice(`${displaySchoolValue(schoolClass.name)} has been deleted.`)
    } catch (requestError) {
      setError(errorMessage(requestError))
    }
  }

  const deleteRecord = async (type, record) => {
    const label = type === 'attendance' ? `${studentName(record.student)} ${labels.attendance.toLowerCase()}`
      : type === 'fees' ? `${studentName(record.student)} ${labels.feePayment.toLowerCase()}`
        : `${studentName(record.student)} ${labels.examination.toLowerCase()} ${labels.results.toLowerCase()}`
    if (!await confirmAction(`Delete ${label}? This action cannot be undone.`, { confirmLabel: 'Delete record', destructive: true })) return
    try {
      await api.delete(`/school/${type}/${record._id}`)
      await refresh()
      const params = type === 'attendance' && canEditAttendance
        ? { class: attendanceClassId, date: attendanceDate }
        : undefined
      const { data: updatedRecords } = await api.get(`/school/${type}`, { params })
      setRecords(updatedRecords[type] || [])
      setNotice(`${label} deleted.`)
    } catch (requestError) {
      setError(errorMessage(requestError))
    }
  }

  const pageTitle = isAdmin
    ? `${labels.organization} management`
    : user?.role === 'instructor' ? `${labels.teacher} workspace` : `My ${labels.organization.toLowerCase()}`
  const recordLabels = {
    students: labels.student.toLowerCase(),
    classes: labels.class.toLowerCase(),
    attendance: labels.attendance.toLowerCase(),
    fees: labels.feePayment.toLowerCase(),
    results: `${labels.examination.toLowerCase()} ${labels.results.toLowerCase()}`,
  }
  const recordActions = {
    students: 'Register',
    classes: 'Create',
    attendance: 'Record',
    fees: 'Record',
    results: 'Enter',
  }

  return (
    <SchoolLabelsContext.Provider value={labels}>
    <div className="site-shell">
      <Navbar />
      <main
        className={`page school-page${receipt ? ' school-printing' : ''}`}
        style={{
          '--brand': schoolBranding.primaryColor,
          '--brand-text': schoolBranding.primaryColor,
          ...(schoolBranding.backgroundColor ? { '--page-background': schoolBranding.backgroundColor } : {}),
          ...(schoolBranding.textColor ? { '--ink': schoolBranding.textColor } : {}),
        }}
      >
        <div className="container">
          <div className="page-header">
            <img
              className="school-page-logo"
              src={getUploadedAssetUrl(branding.logoUrl) || '/Icons.png'}
              alt=""
            />
            <div>
              <p className="eyebrow">{labels.organization} operations</p>
              <h1 className="page-title">{pageTitle}</h1>
              <p className="page-subtitle">A {labels.organization.toLowerCase()} workspace alongside your existing LMS courses.</p>
            </div>
            {isAdmin && ['students', 'classes', 'fees'].includes(activeTab) && (
              <button className="btn btn-primary" type="button" onClick={beginCreate}>
                {activeTab === 'students' ? `Register ${labels.student.toLowerCase()}` : activeTab === 'classes' ? `Add ${labels.class.toLowerCase()}` : 'Record payment'}
              </button>
            )}
            {user?.role === 'instructor' && ['results'].includes(activeTab) && (
              <button className="btn btn-primary" type="button" onClick={beginCreate}>
                Enter marks
              </button>
            )}
          </div>

          <nav className="admin-tabs school-tabs" aria-label="School sections">
            {tabs.map(([id, label]) => (
              <button
                className={`admin-tab ${activeTab === id ? 'active' : ''}`}
                key={id}
                type="button"
                aria-current={activeTab === id ? 'page' : undefined}
                onClick={() => {
                  setSearchParams({ tab: id })
                  setRecords([])
                  setFormOpen(false)
                  setEditing(null)
                  setError('')
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="school-notice" role="status">{notice}</p>}
          {loading ? <div className="empty-state">Loading school records...</div> : (
            <>
              {activeTab === 'overview' && <Overview data={data} isAdmin={isAdmin} isStudent={user?.role === 'student'} showFinancials={user?.role !== 'instructor'} />}
              {activeTab === 'students' && (
                <StudentsPanel
                  students={filteredStudents}
                  search={query}
                  onSearch={setQuery}
                  isAdmin={isAdmin}
                  canSeeGuardian={isAdmin}
                  onEdit={beginEdit}
                  onDeactivate={deactivateStudent}
                />
              )}
              {activeTab === 'teachers' && (
                <TeachersPanel
                  teachers={data.teachers}
                  classes={data.classes}
                  isAdmin={isAdmin}
                  canManageUsers={isSuperAdmin || can('admin.users.read')}
                  onManageTeachers={() => {
                    setSearchParams({ tab: 'users' })
                  }}
                />
              )}
              {activeTab === 'classes' && (
                <ClassesPanel classes={data.classes} isAdmin={isAdmin} onEdit={beginEdit} onDelete={deleteClass} />
              )}
              {activeTab === 'timetable' && <SchoolTimetablePanel classes={data.classes} />}
              {activeTab === 'attendance' && (
                <AttendancePanel
                  records={records}
                  canEdit={canEditAttendance}
                  students={data.students}
                  classes={data.classes}
                  classId={attendanceClassId}
                  date={attendanceDate}
                  saving={attendanceSaving}
                  onEdit={beginEdit}
                  onDelete={(record) => deleteRecord('attendance', record)}
                  onClassChange={(classId) => {
                    setRecords([])
                    setSelectedAttendanceClassId(classId)
                  }}
                  onDateChange={(date) => {
                    setRecords([])
                    setAttendanceDate(date || localDate())
                  }}
                  onMark={markAttendance}
                />
              )}
              {activeTab === 'fees' && <FeesPanel records={records} isAdmin={isAdmin} showBalances={user?.role !== 'instructor'} students={data.students} balances={data.balances} onAdd={beginCreate} onEdit={beginEdit} onDelete={(record) => deleteRecord('fees', record)} onReceipt={setReceipt} />}
              {activeTab === 'results' && (
                <ResultsPanel records={records} isAdmin={isAdmin} students={data.students} classes={data.classes} onAdd={beginCreate} onEdit={beginEdit} onDelete={(record) => deleteRecord('results', record)} />
              )}
              {activeTab === 'reports' && <ReportsPanel data={data} showFinancials={user?.role !== 'instructor'} isAdmin={isAdmin} classes={data.classes} />}
              {activeTab === 'users' && <SchoolUsersPanel />}
              {activeTab === 'enrollments' && <SchoolEnrollmentsPanel />}
              {activeTab === 'audit' && <SchoolAuditPanel />}
              {activeTab === 'permissions' && <AdminPermissionsPanel />}
              {activeTab === 'branding' && (
                isSuperAdmin
                  ? (
                    <>
                      <BrandingSettingsPanel />
                      <SchoolBrandingPanel onBrandingChange={setSchoolBranding} />
                    </>
                  )
                  : <SchoolBrandingPanel onBrandingChange={setSchoolBranding} />
              )}
              {activeTab === 'customTables' && <DynamicTablesPanel />}
            </>
          )}

          {formOpen && (
            <SchoolModal
              onClose={closeForm}
              title={editing
                ? `Edit ${recordLabels[activeTab]}`
                : `${recordActions[activeTab]} ${activeTab === 'results'
                  ? `${labels.examination.toLowerCase()} ${labels.marks.toLowerCase()}`
                  : recordLabels[activeTab]}`}
            >
              <RecordForm
                type={activeTab}
                editing={editing}
                students={data.students.filter((student) => student.isActive)}
                accounts={data.accounts}
                classes={data.classes}
                teachers={data.teachers}
                saving={saving}
                onSubmit={submit}
                onCancel={closeForm}
              />
            </SchoolModal>
          )}
          {receipt && <PaymentReceipt payment={receipt} onClose={() => setReceipt(null)} />}
        </div>
      </main>
    </div>
    </SchoolLabelsContext.Provider>
  )
}

function Overview({ data, isAdmin, isStudent, showFinancials }) {
  const labels = useSchoolLabels()
  const { summary, classes, students, fees } = data
  const classRows = classes.map((schoolClass) => ({
    ...schoolClass,
    studentCount: students.filter((student) => student.isActive && student.class?._id === schoolClass._id).length,
  }))
  const totalPayments = fees.reduce((sum, payment) => sum + payment.amountKes, 0)
  const largest = Math.max(...classRows.map(({ studentCount }) => studentCount), 1)
  const myStudentRecord = data.students[0]

  return (
    <>
      {myStudentRecord && isStudent && (
        <section className="card school-panel school-student-profile">
          <div className="school-panel-heading"><div><h2>{labels.student} profile</h2><p>Your {labels.organization.toLowerCase()} enrollment details.</p></div></div>
          <div className="school-profile-grid">
            <div><span>{labels.student}</span><strong>{studentName(myStudentRecord)}</strong></div>
            <div><span>{labels.admissionNumber}</span><strong>{displaySchoolValue(myStudentRecord.admissionNumber)}</strong></div>
            <div><span>{labels.class}</span><strong>{className(myStudentRecord.class)}</strong></div>
            <div><span>{labels.guardian}</span><strong>{myStudentRecord.guardianName || 'Not recorded'}</strong></div>
            <div><span>{labels.guardianContact}</span><strong>{myStudentRecord.guardianPhone || 'Not recorded'}</strong></div>
          </div>
        </section>
      )}
      <section className="school-stat-grid" aria-label={`${labels.organization} summary`}>
        <StatCard label={labels.students} value={summary.students || 0} note={`Active ${labels.student.toLowerCase()} records`} />
        <StatCard label={isAdmin ? labels.teachers : `My ${labels.classes.toLowerCase()}`} value={summary.teachers || 0} note={isAdmin ? `Active LMS ${labels.teacher.toLowerCase()}s` : `Assigned ${labels.classes.toLowerCase()}`} />
        <StatCard label="Present today" value={summary.presentToday || 0} note={`${summary.attendanceMarkedToday || 0} attendance records today`} />
        {showFinancials
          ? <StatCard label="Fees collected" value={formatKes(summary.collectedKes)} note="Recorded payments" />
          : <StatCard label="Absent today" value={summary.absentToday || 0} note="Students marked absent" />}
      </section>
      <section className="school-overview-grid">
        <div className="card school-panel">
          <div className="school-panel-heading"><div><h2>Class enrollment</h2><p>Current active students by class</p></div></div>
          {classRows.length ? (
            <div className="school-bars">
              {classRows.map(({ _id, name, studentCount }) => (
                <div className="school-bar-row" key={_id}>
                  <span>{name}</span>
                  <div className="school-bar-track"><span style={{ width: `${Math.max(4, studentCount / largest * 100)}%` }} /></div>
                  <strong>{studentCount}</strong>
                </div>
              ))}
            </div>
          ) : <p className="muted school-empty-inline">Create a class to begin organizing enrollment.</p>}
        </div>
        <div className="card school-panel">
          <div className="school-panel-heading"><div><h2>School snapshot</h2><p>Live totals from your records</p></div></div>
          <div className="school-snapshot">
            <div><span>Classes</span><strong>{summary.classes || 0}</strong></div>
            <div><span>Absent today</span><strong>{summary.absentToday || 0}</strong></div>
            {showFinancials && <div><span>Recent payments</span><strong>{formatKes(totalPayments)}</strong></div>}
            {showFinancials && <div><span>Outstanding fees</span><strong>{formatKes(summary.outstandingKes)}</strong></div>}
          </div>
          <p className="school-helper">Payments and attendance are recorded in Kenyan Shillings and local school dates.</p>
        </div>
      </section>
    </>
  )
}

function StatCard({ label, value, note }) {
  return <article className="card school-stat-card"><span>{label}</span><strong>{value}</strong><small>{note}</small></article>
}

function StudentsPanel({ students, search, onSearch, isAdmin, canSeeGuardian, onEdit, onDeactivate }) {
  const labels = useSchoolLabels()
  return (
    <section className="card school-panel">
      <div className="school-panel-heading school-panel-toolbar">
        <div><h2>{labels.students}</h2><p>Search and manage {labels.organization.toLowerCase()} enrollment records.</p></div>
        <input className="input school-search" type="search" placeholder={`Search name, ${labels.admissionNumber.toLowerCase()} or ${labels.class.toLowerCase()}`} value={search} onChange={(event) => onSearch(event.target.value)} />
      </div>
      <div className="school-table-wrap">
        <table className="school-table">
          <thead><tr><th>{labels.student}</th><th>{labels.admissionNumber}</th><th>{labels.class}</th>{canSeeGuardian && <th>{labels.guardianContact}</th>}<th>Status</th>{isAdmin && <th>Actions</th>}</tr></thead>
          <tbody>
            {students.map((student) => (
              <tr key={student._id}>
                <td><strong>{studentName(student)}</strong><small>{student.gender}</small></td>
                <td>{displaySchoolValue(student.admissionNumber)}</td>
                <td>{className(student.class)}</td>
                {canSeeGuardian && <td>{student.guardianPhone || '—'}</td>}
                <td><span className={`school-status ${student.isActive ? 'is-active' : 'is-inactive'}`}>{student.isActive ? 'Active' : 'Inactive'}</span></td>
                {isAdmin && <td className="school-actions"><button className="school-text-button" type="button" onClick={() => onEdit(student)}>Edit</button>{student.isActive && <button className="school-text-button danger" type="button" onClick={() => onDeactivate(student)}>Deactivate</button>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {students.length === 0 && <p className="school-empty-inline">No matching students found.</p>}
      </div>
    </section>
  )
}

function TeachersPanel({ teachers, classes, isAdmin, canManageUsers, onManageTeachers }) {
  const labels = useSchoolLabels()
  return (
    <section className="card school-panel">
      <div className="school-panel-heading"><div><h2>{labels.teachers}</h2><p>{labels.teacher} accounts are shared LMS users; profile changes apply to both systems.</p></div>{isAdmin && canManageUsers && <button className="btn btn-secondary no-print" type="button" onClick={onManageTeachers}>Manage {labels.teacher.toLowerCase()} accounts</button>}</div>
      <div className="school-table-wrap">
        <table className="school-table">
          <thead><tr><th>{labels.teacher}</th><th>Email</th><th>Specialization</th><th>Assigned {labels.classes.toLowerCase()}</th></tr></thead>
          <tbody>{teachers.map((teacher) => (
            <tr key={teacher._id}>
              <td><strong>{teacher.name}</strong></td><td>{teacher.email}</td>
              <td>{teacher.profile?.specialization || (teacher.profile?.subjects || []).join(', ') || '—'}</td>
              <td>{classes.filter((schoolClass) => schoolClass.teacher?._id === teacher._id).map(({ name }) => name).join(', ') || 'Not assigned'}</td>
            </tr>
          ))}</tbody>
        </table>
        {teachers.length === 0 && <p className="school-empty-inline">Create instructor accounts in LMS administration to add {labels.teachers.toLowerCase()} here.</p>}
      </div>
    </section>
  )
}

function ClassesPanel({ classes, isAdmin, onEdit, onDelete }) {
  const labels = useSchoolLabels()
  return (
    <section className="card school-panel">
      <div className="school-panel-heading">      <div><h2>{labels.classes}</h2><p>Set up {labels.grade.toLowerCase()}s and assign LMS {labels.teachers.toLowerCase()}.</p></div></div>
      <div className="school-table-wrap">
        <table className="school-table">
          <thead><tr><th>{labels.className}</th><th>{labels.grade}</th><th>{labels.classTeacher}</th><th>{labels.studentCapacity}</th>{isAdmin && <th>Actions</th>}</tr></thead>
          <tbody>{classes.map((schoolClass) => (
            <tr key={schoolClass._id}>
              <td><strong>{displaySchoolValue(schoolClass.name)}</strong></td><td>{displaySchoolValue(schoolClass.grade)}</td>
              <td>{schoolClass.teacher?.name || 'Not assigned'}</td><td>{schoolClass.capacity}</td>
              {isAdmin && <td className="school-actions"><button className="school-text-button" type="button" onClick={() => onEdit(schoolClass)}>Edit</button><button className="school-text-button danger" type="button" onClick={() => onDelete(schoolClass)}>Delete</button></td>}
            </tr>
          ))}</tbody>
        </table>
        {classes.length === 0 && <p className="school-empty-inline">No classes yet. Add a class to start enrollment.</p>}
      </div>
    </section>
  )
}

function AttendancePanel({ records, canEdit, students, classes, classId, date, saving, onClassChange, onDateChange, onMark, onEdit, onDelete }) {
  const labels = useSchoolLabels()
  if (!canEdit) {
    return (
      <RecordsTable
        title={`My ${labels.attendance.toLowerCase()}`}
        description="Your personal attendance history."
        records={records}
        empty="No attendance records are available."
        type="attendance"
      />
    )
  }

  const classStudents = students
    .filter((student) => student.isActive && student.class?._id === classId)
    .sort((first, second) => first.firstName.localeCompare(second.firstName) || first.lastName.localeCompare(second.lastName))
  const attendanceByStudent = new Map(records.map((record) => [record.student?._id, record]))
  const isSaving = Object.keys(saving).length > 0

  return (
    <section className="card school-panel">
      <div className="school-panel-heading school-panel-toolbar">
        <div><h2>{labels.class} {labels.attendance.toLowerCase()}</h2><p>Select a {labels.class.toLowerCase()} and date, then mark or update each {labels.student.toLowerCase()}’s status.</p></div>
        <div className="school-attendance-filters">
          <label className="field">
            <span>{labels.class}</span>
            <select className="select" value={classId} onChange={(event) => onClassChange(event.target.value)} disabled={!classes.length || isSaving}>
              {classes.map((schoolClass) => <option value={schoolClass._id} key={schoolClass._id}>{displaySchoolValue(schoolClass.name)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{labels.attendanceDate}</span>
            <input className="input" type="date" value={date} onChange={(event) => onDateChange(event.target.value)} disabled={isSaving} />
          </label>
        </div>
      </div>
      <div className="school-table-wrap">
        <table className="school-table">
          <thead><tr><th>{labels.student}</th><th>{labels.admissionNumber}</th><th>{labels.currentStatus}</th><th>Mark {labels.attendance.toLowerCase()}</th><th>Actions</th></tr></thead>
          <tbody>
            {classStudents.map((student) => {
              const record = attendanceByStudent.get(student._id)
              return (
                <tr key={student._id}>
                  <td><strong>{studentName(student)}</strong></td>
                  <td>{displaySchoolValue(student.admissionNumber)}</td>
                  <td>{record ? <span className={`school-status ${record.status.toLowerCase()}`}>{record.status}</span> : <span className="school-status">Not marked</span>}</td>
                  <td>
                    <div className="school-attendance-actions" role="group" aria-label={`Set attendance for ${studentName(student)}`}>
                      {['Present', 'Absent', 'Late'].map((status) => (
                        <button
                          className={`school-attendance-choice ${status.toLowerCase()}${record?.status === status ? ' is-selected' : ''}`}
                          type="button"
                          key={status}
                          aria-pressed={record?.status === status}
                          disabled={Boolean(saving[student._id])}
                          onClick={() => onMark(student, status)}
                        >
                          {saving[student._id] ? 'Saving…' : status}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="school-actions">{record && <><button className="school-text-button" type="button" onClick={() => onEdit(record)}>Edit details</button><button className="school-text-button danger" type="button" onClick={() => onDelete(record)}>Delete</button></>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!classes.length
          ? <p className="school-empty-inline">No classes are assigned or available for attendance.</p>
          : classStudents.length === 0 && <p className="school-empty-inline">There are no active students in this class.</p>}
      </div>
    </section>
  )
}

function FeesPanel({ records, isAdmin, showBalances, students, onAdd, onEdit, onDelete, balances, onReceipt }) {
  const labels = useSchoolLabels()
  return (
    <>
      <RecordsTable
        title={labels.feePayments}
        description="Payment history recorded in Kenyan Shillings."
        records={records}
        empty="No fee payments have been recorded yet."
        action={isAdmin && students.length ? onAdd : null}
        actionLabel="Record payment"
        type="fees"
        canEdit={isAdmin}
        onEdit={onEdit}
        onDelete={onDelete}
        onReceipt={onReceipt}
      />
      {showBalances && <BalanceTable balances={balances} />}
    </>
  )
}

function ResultsPanel({ records, isAdmin, students, classes, onAdd, onEdit, onDelete }) {
  const labels = useSchoolLabels()
  return (
    <RecordsTable
      title={`${labels.examination} ${labels.results.toLowerCase()}`}
      description={`${labels.marks} entered by ${labels.classTeacher.toLowerCase()}s.`}
      records={records}
      empty="No examination results have been entered yet."
      action={(isAdmin || classes.length > 0) && students.length > 0 && classes.length > 0 ? onAdd : null}
      actionLabel="Enter marks"
      type="results"
      canEdit={isAdmin || classes.length > 0}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  )
}

function BalanceTable({ balances }) {
  const labels = useSchoolLabels()
  return (
    <section className="card school-panel school-balance-panel">
      <div className="school-panel-heading"><div><h2>Outstanding balances</h2><p>Current {labels.termFee.toLowerCase()} less recorded payments.</p></div></div>
      <div className="school-table-wrap">
        <table className="school-table"><thead><tr><th>{labels.student}</th><th>{labels.class}</th><th>Required</th><th>Paid</th><th>Balance</th></tr></thead>
          <tbody>{balances.map((balance) => <tr key={balance.student}><td><strong>{balance.studentName}</strong><small>{displaySchoolValue(balance.admissionNumber)}</small></td><td>{displaySchoolValue(balance.className)}</td><td>{formatKes(balance.requiredKes)}</td><td>{formatKes(balance.paidKes)}</td><td><strong>{formatKes(balance.balanceKes)}</strong></td></tr>)}</tbody>
        </table>
        {balances.length === 0 && <p className="school-empty-inline">No fee balances to show.</p>}
      </div>
    </section>
  )
}

function SchoolModal({ children, onClose, title }) {
  const dialogRef = useRef(null)

  useEffect(() => {
    const previousElement = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.querySelector('input, select, textarea')?.focus()

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...(dialogRef.current?.querySelectorAll('button, input, select, textarea, [href]') || [])]
        .filter((element) => !element.disabled)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      if (previousElement?.isConnected) previousElement.focus()
    }
  }, [onClose])

  return (
    <div className="school-modal-backdrop">
      <section
        className="school-modal-dialog"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        {children}
      </section>
    </div>
  )
}

function PaymentReceipt({ payment, onClose }) {
  const labels = useSchoolLabels()
  const student = payment.student
  return (
    <section className="card school-panel school-receipt-panel" aria-label="Fee payment receipt">
      <div className="school-panel-heading no-print"><div><h2>Payment receipt</h2><p>Receipt {payment._id.slice(-8).toUpperCase()}</p></div><button className="school-text-button" type="button" onClick={onClose}>Close receipt</button></div>
      <div className="school-receipt-content">
        <p className="eyebrow">School fee receipt</p>
        <h2>Payment received</h2>
        <div className="school-receipt-number">Receipt no. <strong>{payment._id.slice(-8).toUpperCase()}</strong></div>
        <dl>
          <div><dt>{labels.student}</dt><dd>{studentName(student)}</dd></div>
          <div><dt>{labels.admissionNumber}</dt><dd>{displaySchoolValue(student?.admissionNumber)}</dd></div>
          <div><dt>{labels.class}</dt><dd>{className(student?.class)}</dd></div>
          <div><dt>{labels.term}</dt><dd>{payment.term}</dd></div>
          <div><dt>{labels.paymentDate}</dt><dd>{new Date(payment.paidAt).toLocaleDateString()}</dd></div>
          <div><dt>{labels.paymentReference}</dt><dd>{displaySchoolValue(payment.reference)}</dd></div>
        </dl>
        <div className="school-receipt-total"><span>Amount received</span><strong>{formatKes(payment.amountKes)}</strong></div>
      </div>
      <div className="school-form-actions no-print"><button className="btn btn-secondary" type="button" onClick={onClose}>Back to fees</button><button className="btn btn-primary" type="button" onClick={() => window.print()}>Print receipt</button></div>
    </section>
  )
}

function RecordsTable({ title, description, records, empty, action, actionLabel, type, onReceipt, canEdit = false, onEdit, onDelete }) {
  const labels = useSchoolLabels()
  return (
    <section className="card school-panel">
      <div className="school-panel-heading school-panel-toolbar"><div><h2>{title}</h2><p>{description}</p></div>{action && <button className="btn btn-primary" type="button" onClick={action}>{actionLabel}</button>}</div>
      <div className="school-table-wrap">
        <table className="school-table">
          <thead>
            <tr><th>{labels.student}</th><th>{labels.class}</th>{type === 'attendance' && <><th>{labels.attendanceDate}</th><th>{labels.attendanceStatus}</th></>}{type === 'fees' && <><th>{labels.term}</th><th>{labels.paymentReference}</th><th>Paid</th><th className="no-print">Receipt</th></>}{type === 'results' && <><th>{labels.examination}</th><th>{labels.subject}</th><th>{labels.marks}</th></>}{canEdit && <th>Actions</th>}</tr>
          </thead>
          <tbody>{records.map((record) => (
            <tr key={record._id}>
              <td><strong>{studentName(record.student)}</strong><small>{displaySchoolValue(record.student?.admissionNumber)}</small></td>
              <td>{className(record.student?.class || record.class)}</td>
              {type === 'attendance' && <><td>{new Date(record.date).toLocaleDateString()}</td><td><span className={`school-status ${record.status.toLowerCase()}`}>{record.status}</span></td></>}
              {type === 'fees' && <><td>{record.term}</td><td>{displaySchoolValue(record.reference)}</td><td><strong>{formatKes(record.amountKes)}</strong></td><td className="no-print"><button className="school-text-button" type="button" onClick={() => onReceipt(record)}>Print receipt</button></td></>}
              {type === 'results' && <><td>{record.exam}</td><td>{record.subject}</td><td><strong>{record.marks} / {record.maxMarks}</strong></td></>}
              {canEdit && <td className="school-actions"><button className="school-text-button" type="button" onClick={() => onEdit(record)}>Edit</button><button className="school-text-button danger" type="button" onClick={() => onDelete(record)}>Delete</button></td>}
            </tr>
          ))}</tbody>
        </table>
        {records.length === 0 && <p className="school-empty-inline">{empty}</p>}
      </div>
    </section>
  )
}

function ReportsPanel({ data, showFinancials, isAdmin, classes }) {
  const labels = useSchoolLabels()
  const present = data.summary.presentToday || 0
  const attendanceTotal = data.summary.attendanceMarkedToday || 0
  const attendanceRate = attendanceTotal ? Math.round(present / attendanceTotal * 100) : 0
  const reportCards = data.results.reduce((grouped, result) => {
    const key = `${result.student?._id}:${result.exam}`
    const current = grouped.get(key) || { student: result.student, exam: result.exam, scoreTotal: 0, subjects: 0 }
    current.scoreTotal += result.maxMarks ? result.marks / result.maxMarks * 100 : 0
    current.subjects += 1
    grouped.set(key, current)
    return grouped
  }, new Map())
  return (
    <>
    <section className="card school-panel school-reports">
      <div className="school-panel-heading"><div><h2>{labels.organization} {labels.reports.toLowerCase()}</h2><p>Current enrollment, {labels.attendance.toLowerCase()}, and fee collection summary.</p></div><button className="btn btn-secondary no-print" type="button" onClick={() => window.print()}>Print report</button></div>
      <div className="school-report-grid">
        <div><span>Active {labels.students.toLowerCase()}</span><strong>{data.summary.students || 0}</strong></div>
        <div><span>Attendance today</span><strong>{attendanceRate}%</strong></div>
        {showFinancials && <div><span>Fees collected</span><strong>{formatKes(data.summary.collectedKes)}</strong></div>}
        {showFinancials && <div><span>Outstanding fees</span><strong>{formatKes(data.summary.outstandingKes)}</strong></div>}
      </div>
      <h3>Enrollment by {labels.class.toLowerCase()}</h3>
      <div className="school-table-wrap">
        <table className="school-table"><thead><tr><th>{labels.className}</th><th>Enrolled</th><th>{labels.studentCapacity}</th><th>Places remaining</th></tr></thead>
          <tbody>{data.classes.map((schoolClass) => {
            const count = data.students.filter((student) => student.isActive && student.class?._id === schoolClass._id).length
            return <tr key={schoolClass._id}><td>{displaySchoolValue(schoolClass.name)}</td><td>{count}</td><td>{schoolClass.capacity}</td><td>{Math.max(0, schoolClass.capacity - count)}</td></tr>
          })}</tbody>
        </table>
      </div>
      <h3 className="school-report-subheading">{labels.examination} performance / report cards</h3>
      <div className="school-table-wrap">
        <table className="school-table"><thead><tr><th>{labels.student}</th><th>{labels.admissionNumber}</th><th>{labels.examination}</th><th>{labels.subject} records</th><th>Average</th></tr></thead>
          <tbody>{Array.from(reportCards.values()).map((card) => <tr key={`${card.student?._id}-${card.exam}`}><td>{studentName(card.student)}</td><td>{displaySchoolValue(card.student?.admissionNumber)}</td><td>{card.exam}</td><td>{card.subjects}</td><td><strong>{(card.scoreTotal / card.subjects).toFixed(1)}%</strong></td></tr>)}</tbody>
        </table>
        {reportCards.size === 0 && <p className="school-empty-inline">No examination results are available for this report.</p>}
      </div>
      {showFinancials && <><h3 className="school-report-subheading">{labels.fees} balances by {labels.student.toLowerCase()}</h3><div className="school-table-wrap">
        <table className="school-table"><thead><tr><th>{labels.student}</th><th>{labels.class}</th><th>Required</th><th>Paid</th><th>Balance</th></tr></thead>
          <tbody>{data.balances.map((balance) => <tr key={balance.student}><td>{balance.studentName}</td><td>{balance.className}</td><td>{formatKes(balance.requiredKes)}</td><td>{formatKes(balance.paidKes)}</td><td><strong>{formatKes(balance.balanceKes)}</strong></td></tr>)}</tbody>
        </table>
      </div></>}
    </section>
    {isAdmin && <SavedReportsPanel classes={classes} />}
    </>
  )
}

function RecordForm({ type, editing, students, classes, teachers, accounts = [], saving, onSubmit, onCancel }) {
  const labels = useSchoolLabels()
  const recordLabels = {
    students: labels.student,
    classes: labels.class,
    attendance: labels.attendance,
    fees: labels.feePayment,
    results: `${labels.examination.toLowerCase()} ${labels.results.toLowerCase()}`,
  }
  const heading = editing ? `Edit ${recordLabels[type]}` : type === 'students' ? `Register ${labels.student.toLowerCase()}`
    : type === 'classes' ? `Create ${labels.class.toLowerCase()}`
      : type === 'attendance' ? `Record ${labels.attendance.toLowerCase()}`
        : type === 'fees' ? `Record ${labels.feePayment.toLowerCase()}` : `Enter ${labels.examination.toLowerCase()} ${labels.marks.toLowerCase()}`
  const defaultClassId = editing?.class?._id || editing?.class || classes[0]?._id || ''
  const defaultStudentId = editing?.student?._id || students[0]?._id || ''
  const field = (label, name, typeName = 'text', required = true, value = '') => (
    <label className="field" key={name}><span>{label}</span><input className="input" type={typeName} name={name} defaultValue={value} required={required} /></label>
  )
  const classSelect = (required = true) => (
    <label className="field" key="class"><span>{labels.class}</span><select className="select" name="class" defaultValue={defaultClassId} required={required}><option value="" disabled>Select a {labels.class.toLowerCase()}</option>{classes.map((item) => <option value={item._id} key={item._id}>{displaySchoolValue(item.name)}</option>)}</select></label>
  )
  const studentSelect = () => (
    <label className="field" key="student"><span>{labels.student}</span><select className="select" name="student" defaultValue={defaultStudentId} required><option value="" disabled>Select a {labels.student.toLowerCase()}</option>{students.map((item) => <option value={item._id} key={item._id}>{studentName(item)} · {displaySchoolValue(item.admissionNumber)}</option>)}</select></label>
  )
  let fields
  if (type === 'students') {
    fields = [
      field(`${labels.admissionNumber} (leave blank to assign)`, 'admissionNumber', 'text', false, cleanSchoolValue(editing?.admissionNumber)),
      field(labels.firstName, 'firstName', 'text', true, editing?.firstName),
      field(labels.lastName, 'lastName', 'text', true, editing?.lastName),
      <label className="field" key="gender"><span>{labels.gender}</span><select className="select" name="gender" defaultValue={editing?.gender || 'Female'}><option>Female</option><option>Male</option><option>Other</option></select></label>,
      field(labels.dateOfBirth, 'dateOfBirth', 'date', false, editing?.dateOfBirth?.slice(0, 10)),
      classSelect(),
      <label className="field" key="user"><span>Link LMS {labels.student.toLowerCase()} login</span><select className="select" name="user" defaultValue={editing?.user?._id || ''}><option value="">No linked login</option>{editing?.user?._id && !accounts.some((account) => account._id === editing.user._id) && <option value={editing.user._id}>{editing.user.name} · {editing.user.email} (inactive)</option>}{accounts.map((account) => <option value={account._id} key={account._id}>{account.name} · {account.email}</option>)}</select></label>,
      field(labels.guardian, 'guardianName', 'text', false, editing?.guardianName),
      field(labels.guardianContact, 'guardianPhone', 'tel', false, editing?.guardianPhone),
      field(labels.address, 'address', 'text', false, editing?.address),
      ...(editing ? [<label className="field" key="isActive"><span>{labels.enrollmentStatus}</span><select className="select" name="isActive" defaultValue={String(editing.isActive !== false)}><option value="true">Active</option><option value="false">Inactive</option></select></label>] : []),
    ]
  } else if (type === 'classes') {
    fields = [
      field(labels.className, 'name', 'text', true, cleanSchoolValue(editing?.name)),
      field(labels.grade, 'grade', 'text', false, editing?.grade),
      <label className="field" key="teacher"><span>{labels.classTeacher}</span><select className="select" name="teacher" defaultValue={editing?.teacher?._id || ''}><option value="">Not assigned</option>{teachers.map((teacher) => <option value={teacher._id} key={teacher._id}>{teacher.name}</option>)}</select></label>,
      field(labels.studentCapacity, 'capacity', 'number', true, editing?.capacity || 40),
      field(labels.termFee, 'termFeeKes', 'number', false, editing?.termFeeKes || 0),
    ]
  } else if (type === 'attendance') {
    fields = [
      classSelect(),
      studentSelect(),
      field(labels.attendanceDate, 'date', 'date', true, editing?.date?.slice(0, 10) || localDate()),
      <label className="field" key="status"><span>{labels.attendanceStatus}</span><select className="select" name="status" defaultValue={editing?.status || 'Present'}><option>Present</option><option>Absent</option><option>Late</option></select></label>,
    ]
  } else if (type === 'fees') {
    fields = [
      studentSelect(),
      field(labels.amount, 'amountKes', 'number', true, editing?.amountKes),
      field(labels.term, 'term', 'text', true, editing?.term || `${labels.term} 1`),
      field(labels.paymentReference, 'reference', 'text', false, cleanSchoolValue(editing?.reference)),
      field(labels.paymentDate, 'paidAt', 'date', true, editing?.paidAt?.slice(0, 10) || localDate()),
    ]
  } else {
    fields = [
      classSelect(),
      studentSelect(),
      field(labels.examination, 'exam', 'text', true, editing?.exam),
      field(labels.subject, 'subject', 'text', true, editing?.subject),
      field(labels.marks, 'marks', 'number', true, editing?.marks),
      field(labels.maximumMarks, 'maxMarks', 'number', true, editing?.maxMarks || 100),
    ]
  }

  return (
    <section className="card school-form-panel" aria-labelledby="school-form-title">
      <div className="school-panel-heading"><div><h2 id="school-form-title">{heading}</h2><p>Fields marked required must be completed.</p></div><button className="school-text-button" type="button" onClick={onCancel}>Close</button></div>
      <form className="school-form-grid" onSubmit={onSubmit}>
        {fields}
        <div className="school-form-actions"><button className="btn btn-secondary" type="button" onClick={onCancel}>Cancel</button><button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save record'}</button></div>
      </form>
    </section>
  )
}

export default SchoolManagement
