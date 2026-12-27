import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import CourseAccessBadge from '../components/CourseAccessBadge.jsx'
import CourseThumbnail from '../components/CourseThumbnail.jsx'
import RichTextEditor from '../components/RichTextEditor.jsx'
import { useAuth } from '../context/useAuth.js'
import UserAvatar from '../components/UserAvatar.jsx'
import AdminPermissionsPanel from '../components/AdminPermissionsPanel.jsx'
import AIAccessManager from '../components/AIAccessManager.jsx'
import BrandingSettingsPanel from '../components/BrandingSettingsPanel.jsx'
import { confirmAction, promptAction } from '../services/actionFeedback.js'

const availableRoles = ['student', 'instructor', 'admin', 'superadmin']
const roleLabel = (role) => role === 'superadmin'
  ? 'Super Admin'
  : role === 'admin' ? 'Sub Admin' : role
const errorMessage = (error, fallback) => error.response?.data?.message || fallback

function Pagination({ pagination, page, setPage }) {
  const pages = Math.max(pagination.pages, 1)
  return pages > 1 ? (
    <div className="pagination-controls">
      <button className="btn btn-secondary" type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
      <span>Page {page} of {pages} · {pagination.total} total</span>
      <button className="btn btn-secondary" type="button" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</button>
    </div>
  ) : null
}

function AdminActionFeedback({ error, notice, onDismiss }) {
  const message = error || notice
  if (!message) return null

  return (
    <div
      className={`admin-action-feedback ${error ? 'admin-action-feedback-error' : 'admin-action-feedback-success'}`}
      role={error ? 'alert' : 'status'}
      aria-atomic="true"
    >
      <span>{message}</span>
      <button className="admin-action-feedback-dismiss" type="button" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  )
}

function AdminDashboard() {
  const { user: currentUser, can } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const isSuperAdmin = currentUser?.role === 'superadmin'
  const selectedTab = searchParams.get('tab') || ''
  const activeTab = selectedTab || (isSuperAdmin || can('admin.metrics.read') ? 'overview' : 'users')
  const pageTitle = isSuperAdmin && activeTab === 'overview'
    ? 'Super Admin console dashboard'
    : `${isSuperAdmin ? 'Super Admin' : 'Sub Admin'} console`
  const [metrics, setMetrics] = useState(null)
  const [metricsLoading, setMetricsLoading] = useState(true)
  const [metricsError, setMetricsError] = useState('')

  useEffect(() => {
    if (activeTab !== 'overview') return undefined

    let active = true
    api.get('/admin/metrics')
      .then(({ data }) => {
        if (active) {
          setMetrics(data)
          setMetricsError('')
        }
      })
      .catch((error) => {
        if (active) setMetricsError(errorMessage(error, 'Unable to load platform metrics'))
      })
      .finally(() => {
        if (active) setMetricsLoading(false)
      })

    return () => { active = false }
  }, [activeTab])

  const tabs = [
    ...(isSuperAdmin || can('admin.metrics.read') ? [['overview', 'Overview']] : []),
    ...(isSuperAdmin || can('admin.users.read') ? [['users', 'Users & roles']] : []),
    ...(!isSuperAdmin && can('ai.controls.manage') ? [['ai-controls', 'AI controls']] : []),
    ...(isSuperAdmin ? [
      ['courses', 'Courses'],
      ['enrollments', 'Enrollments'],
      ['audit', 'Audit history'],
      ['permissions', 'Permissions'],
      ['branding', 'Branding'],
    ] : []),
  ]

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page dashboard-page admin-page">
        <div className="container">
          <div className="page-header">
            <div>
              <p className="eyebrow">{isSuperAdmin ? 'Platform control' : 'Administration'}</p>
              <h1 className="page-title">{pageTitle}</h1>
              <p className="page-subtitle">
                {isSuperAdmin
                  ? 'Manage accounts, courses, enrollments, and platform activity.'
                  : 'Manage student and instructor accounts across the platform.'}
              </p>
            </div>
            {(can('courses.list') || can('courses.create')) && <Link className="btn btn-primary" to="/instructor">Manage courses</Link>}
          </div>

          <nav className="admin-tabs" aria-label="Admin sections">
            {tabs.map(([id, label]) => (
              <button
                className={`admin-tab ${activeTab === id ? 'active' : ''}`}
                key={id}
                type="button"
                aria-current={activeTab === id ? 'page' : undefined}
                onClick={() => {
                  setSearchParams({ tab: id })
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          {!tabs.length && <p className="admin-permission-note" role="status">No administration sections are enabled for your account. Contact a Super Admin.</p>}
          {activeTab === 'overview' && (isSuperAdmin || can('admin.metrics.read')) && (
            <OverviewPanel
              currentUser={currentUser}
              metrics={metrics}
              loading={metricsLoading}
              error={metricsError}
              isSuperAdmin={isSuperAdmin}
            />
          )}
          {activeTab === 'users' && (isSuperAdmin || can('admin.users.read')) && <UsersPanel currentUser={currentUser} isSuperAdmin={isSuperAdmin} can={can} />}
          {activeTab === 'courses' && isSuperAdmin && <CoursesPanel />}
          {activeTab === 'enrollments' && isSuperAdmin && <EnrollmentsPanel />}
          {activeTab === 'audit' && isSuperAdmin && <AuditPanel />}
          {activeTab === 'permissions' && isSuperAdmin && <AdminPermissionsPanel />}
          {activeTab === 'ai-controls' && !isSuperAdmin && can('ai.controls.manage') && <AIAccessManager />}
          {activeTab === 'branding' && isSuperAdmin && <BrandingSettingsPanel />}

          <p className="admin-permission-note">
            {isSuperAdmin
              ? 'You cannot change your own role or suspend your own account. The last active Super Admin is protected.'
              : 'Sub Admins may manage student and instructor roles. Only a Super Admin can manage administrator accounts or platform data.'}
          </p>
        </div>
      </main>
    </div>
  )
}

function OverviewPanel({ currentUser, metrics, loading, error, isSuperAdmin }) {
  if (loading) return <div className="empty-state">Loading platform summary...</div>
  if (error) return <p className="alert" role="alert">{error}</p>
  if (!metrics) return null

  return (
    <>
      <section className="admin-summary-grid" aria-label="Administration summary">
        <article className="card admin-summary-card"><span>Accounts</span><strong>{metrics.users.total}</strong><small>{metrics.users.active} active · {metrics.users.suspended} suspended</small></article>
        <article className="card admin-summary-card"><span>Courses</span><strong>{metrics.courses.total}</strong><small>{metrics.courses.published} published · {metrics.courses.archived} archived</small></article>
        <article className="card admin-summary-card"><span>Enrollments</span><strong>{metrics.enrollments.total}</strong><small>Student course registrations</small></article>
        <article className="card admin-summary-card"><span>Signed in as</span><strong>{roleLabel(currentUser?.role)}</strong><small>{currentUser?.name}</small></article>
      </section>
      {isSuperAdmin && (
        <section className="card users-panel">
          <div className="users-panel-heading">
            <div><h2>Accounts by role</h2><p>Current account distribution across LMSApp.</p></div>
          </div>
          <div className="role-metrics">
            {availableRoles.map((role) => (
              <div className="role-metric" key={role}>
                <span className={`role-pill role-${role}`}>{roleLabel(role)}</span>
                <strong>{metrics.users.byRole[role] || 0}</strong>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function UsersPanel({ currentUser, isSuperAdmin, can }) {
  const [users, setUsers] = useState([])
  const [roleDrafts, setRoleDrafts] = useState({})
  const [selectedIds, setSelectedIds] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [bulkRole, setBulkRole] = useState('student')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [savingId, setSavingId] = useState('')

  useEffect(() => {
    let active = true
    api.get('/admin/users', {
      params: { page, limit: 25, search, role: roleFilter, status: statusFilter },
    })
      .then(({ data }) => {
        if (!active) return
        setUsers(data.users)
        setPagination(data.pagination)
        setError('')
        setSelectedIds([])
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load users'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [page, search, roleFilter, statusFilter])

  const saveRole = async (targetUser) => {
    const role = roleDrafts[targetUser._id] || targetUser.role
    if (role === targetUser.role) return

    setSavingId(targetUser._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/admin/users/${targetUser._id}/role`, { role })
      setUsers((current) => current.map((item) => item._id === targetUser._id ? data.user : item))
      setRoleDrafts((current) => {
        const next = { ...current }
        delete next[targetUser._id]
        return next
      })
      setNotice(`Updated ${targetUser.email} to ${roleLabel(role)}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update account role'))
    } finally {
      setSavingId('')
    }
  }

  const applyBulkRole = async () => {
    if (!selectedIds.length) return
    setError('')
    setNotice('')
    setSavingId('bulk')
    try {
      const { data } = await api.patch('/admin/users/bulk-role', { userIds: selectedIds, role: bulkRole })
      setUsers((current) => current.map((user) =>
        data.users.find((updated) => updated._id === user._id) || user
      ))
      setSelectedIds([])
      setNotice(`Role updated for ${data.updatedCount} selected account(s).`)
    } catch (requestError) {
      const partialUsers = requestError.response?.data?.updatedUsers
      if (partialUsers?.length) {
        setUsers((current) => current.map((user) =>
          partialUsers.find((updated) => updated._id === user._id) || user
        ))
        setSelectedIds((current) => current.filter((id) =>
          !partialUsers.some((updated) => updated._id === id)
        ))
      }
      setError(errorMessage(requestError, 'Unable to update selected roles'))
    } finally {
      setSavingId('')
    }
  }

  const changeStatus = async (targetUser) => {
    const isActive = !targetUser.isActive
    setSavingId(targetUser._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/admin/users/${targetUser._id}/status`, { isActive })
      setUsers((current) => current.map((item) => item._id === targetUser._id ? data.user : item))
      setNotice(`${targetUser.email} is now ${isActive ? 'active' : 'suspended'}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to change account status'))
    } finally {
      setSavingId('')
    }
  }

  const deleteAccount = async (targetUser) => {
    if (!await confirmAction(`Permanently delete ${targetUser.email}? A student’s enrollments and progress will also be removed.`, { confirmLabel: 'Continue', destructive: true })) return
    if (await promptAction('Type DELETE to confirm permanent account deletion.') !== 'DELETE') return

    setSavingId(targetUser._id)
    setError('')
    setNotice('')
    try {
      await api.delete(`/admin/users/${targetUser._id}`)
      setUsers((current) => current.filter((user) => user._id !== targetUser._id))
      setPagination((current) => ({ ...current, total: Math.max(current.total - 1, 0) }))
      setSelectedIds((current) => current.filter((id) => id !== targetUser._id))
      setNotice(`Deleted ${targetUser.email}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete account'))
    } finally {
      setSavingId('')
    }
  }

  const resetTwoFactor = async (targetUser) => {
    if (!await confirmAction(`Reset two-factor authentication for ${targetUser.email}? They will need to enroll again at their next sign in.`, { confirmLabel: 'Reset authentication', destructive: true })) return

    setSavingId(targetUser._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post(`/admin/users/${targetUser._id}/two-factor/reset`)
      setUsers((current) => current.map((item) => item._id === targetUser._id ? data.user : item))
      setNotice(data.message)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to reset two-factor authentication'))
    } finally {
      setSavingId('')
    }
  }

  const selectableUsers = users.filter((user) => user._id !== currentUser?._id)
  const canUpdateRoles = isSuperAdmin || can('admin.users.roles.update')
  const allSelected = selectableUsers.length > 0 &&
    selectableUsers.every((user) => selectedIds.includes(user._id))

  const toggleAll = () => {
    setSelectedIds(allSelected ? [] : selectableUsers.map((user) => user._id))
  }

  return (
    <section className="card users-panel">
      <div className="users-panel-heading">
        <div><h2>User management</h2><p>Search accounts, assign roles, and manage account access.</p></div>
        <span>{pagination.total} total</span>
      </div>
      <div className="admin-toolbar">
        <input className="input" type="search" aria-label="Search users" placeholder="Search name or email" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        <select className="select" aria-label="Filter users by role" value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value); setPage(1) }}>
          <option value="all">All roles</option>
          {availableRoles.map((role) => <option value={role} key={role}>{roleLabel(role)}</option>)}
        </select>
        <select className="select" aria-label="Filter users by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>
      {isSuperAdmin && canUpdateRoles && selectedIds.length > 0 && (
        <div className="bulk-toolbar">
          <span>{selectedIds.length} selected</span>
          <select className="select role-select" aria-label="Bulk role" value={bulkRole} onChange={(event) => setBulkRole(event.target.value)}>
            {availableRoles.map((role) => <option value={role} key={role}>{roleLabel(role)}</option>)}
          </select>
          <button className="btn btn-secondary" type="button" disabled={savingId === 'bulk'} onClick={applyBulkRole}>
            {savingId === 'bulk' ? 'Applying...' : 'Apply role'}
          </button>
        </div>
      )}
      <AdminActionFeedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      {loading ? <div className="empty-state">Loading accounts...</div> : users.length === 0 ? (
        <div className="empty-state">No accounts match these filters.</div>
      ) : (
        <>
          {isSuperAdmin && canUpdateRoles && (
            <label className="select-all-users">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} />
              Select all manageable accounts on this page
            </label>
          )}
          <div className="user-list">
            {users.map((item) => {
              const canManage = canUpdateRoles && item._id !== currentUser?._id &&
                (isSuperAdmin || ['student', 'instructor'].includes(item.role))
              const roles = isSuperAdmin ? availableRoles : ['student', 'instructor']
              const selectedRole = roleDrafts[item._id] || item.role
              return (
                <article className="user-row" key={item._id}>
                  {isSuperAdmin && canUpdateRoles && item._id !== currentUser?._id ? (
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.email}`}
                      checked={selectedIds.includes(item._id)}
                      onChange={() => setSelectedIds((current) => current.includes(item._id)
                        ? current.filter((id) => id !== item._id)
                        : [...current, item._id])}
                    />
                  ) : <span className="user-row-spacer" />}
                  <UserAvatar user={item} className="avatar user-avatar" />
                  <div className="user-identity">
                    <strong>{item.name}</strong>
                    <span>{item.email}</span>
                  </div>
                  <span className={`role-pill role-${item.role}`}>{roleLabel(item.role)}</span>
                  <span className={`status-pill ${item.isActive ? 'status-active' : 'status-suspended'}`}>
                    {item.isActive ? 'Active' : 'Suspended'}
                  </span>
                  <div className="user-role-actions">
                    {canManage ? (
                      <>
                        <label className="visually-hidden" htmlFor={`role-${item._id}`}>Role for {item.name}</label>
                        <select
                          className="select role-select"
                          id={`role-${item._id}`}
                          value={selectedRole}
                          onChange={(event) => setRoleDrafts((current) => ({ ...current, [item._id]: event.target.value }))}
                        >
                          {roles.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
                        </select>
                        <button
                          className="btn btn-secondary role-save"
                          type="button"
                          disabled={selectedRole === item.role || savingId === item._id}
                          onClick={() => saveRole(item)}
                        >
                          {savingId === item._id ? 'Saving...' : 'Save role'}
                        </button>
                        {isSuperAdmin && (
                          <>
                            <span className="two-factor-admin-status">
                              {item.twoFactorMethods?.length
                                ? '2FA enabled'
                                : item.twoFactorSetupRequired ? '2FA setup required' : '2FA not set'}
                            </span>
                            <button
                              className="btn btn-secondary role-save"
                              type="button"
                              disabled={savingId === item._id}
                              onClick={() => resetTwoFactor(item)}
                            >
                              {savingId === item._id ? 'Working...' : 'Reset 2FA'}
                            </button>
                            <button className="btn btn-secondary role-save" type="button" disabled={savingId === item._id} onClick={() => changeStatus(item)}>
                              {item.isActive ? 'Suspend' : 'Reactivate'}
                            </button>
                            <button className="btn btn-danger role-save" type="button" disabled={savingId === item._id} onClick={() => deleteAccount(item)}>Delete</button>
                          </>
                        )}
                      </>
                    ) : <span className="account-protected">{item._id === currentUser?._id ? 'Your account' : 'Protected account'}</span>}
                  </div>
                </article>
              )
            })}
          </div>
          <Pagination pagination={pagination} page={page} setPage={setPage} />
        </>
      )}
    </section>
  )
}

function CoursesPanel() {
  const [courses, setCourses] = useState([])
  const [instructors, setInstructors] = useState([])
  const [drafts, setDrafts] = useState({})
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.get('/admin/users', { params: { role: 'instructor', status: 'active', limit: 100 } })
      .then(({ data }) => {
        if (active) setInstructors(data.users)
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load instructor accounts'))
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/admin/courses', { params: { page, limit: 10, search, status } })
      .then(({ data }) => {
        if (!active) return
        setCourses(data.courses)
        setPagination(data.pagination)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load courses'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [page, search, status])

  const getDraft = (course) => drafts[course._id] || {
    title: course.title,
    description: course.description,
    thumbnail: course.thumbnail || '',
    thumbnailOrientation: course.thumbnailOrientation || 'auto',
    status: course.status || 'published',
    instructorId: course.instructor?._id || '',
    accessType: course.accessType || 'free',
    priceKes: course.priceKes || 0,
    subscriptionDays: course.subscriptionDays || 30,
  }
  const updateDraft = (course, field, value) => {
    setDrafts((current) => ({
      ...current,
      [course._id]: { ...getDraft(course), [field]: value },
    }))
  }
  const saveCourse = async (course) => {
    const draft = getDraft(course)
    if (draft.accessType !== 'free' && (!Number.isInteger(draft.priceKes) || draft.priceKes < 1)) {
      setError('Enter a whole-number price greater than 0 KES before saving paid access.')
      setNotice('')
      return
    }
    if (
      draft.accessType === 'subscription' &&
      (!Number.isInteger(draft.subscriptionDays) || draft.subscriptionDays < 1 || draft.subscriptionDays > 3650)
    ) {
      setError('Set a subscription term between 1 and 3,650 days before saving.')
      setNotice('')
      return
    }
    setSavingId(course._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/admin/courses/${course._id}`, draft)
      setCourses((current) => current.map((item) => item._id === course._id ? data.course : item))
      setDrafts((current) => {
        const next = { ...current }
        delete next[course._id]
        return next
      })
      const accessDescription = data.course.accessType === 'free'
        ? 'Free'
        : data.course.accessType === 'subscription'
          ? `Subscription · KES ${data.course.priceKes.toLocaleString()} / ${data.course.subscriptionDays} days`
          : `One-time payment · KES ${data.course.priceKes.toLocaleString()}`
      setNotice(`Saved course “${data.course.title}”. Access set to ${accessDescription}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save course'))
    } finally {
      setSavingId('')
    }
  }
  const uploadCourseCover = async (course, event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WEBP cover image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Course cover images must be 5 MB or smaller.')
      return
    }

    setSavingId(course._id)
    setError('')
    setNotice('')
    const uploadData = new FormData()
    uploadData.append('thumbnail', file)
    try {
      const { data } = await api.post('/courses/thumbnail', uploadData)
      const apiOrigin = new URL(api.defaults.baseURL).origin
      updateDraft(course, 'thumbnail', new URL(data.thumbnail, apiOrigin).toString())
      setNotice('Cover photo uploaded. Save changes to apply it to the course.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to upload course cover photo'))
    } finally {
      setSavingId('')
    }
  }
  const removeCourse = async (course) => {
    if (!await confirmAction(`Permanently delete “${course.title}” and its enrollments and progress?`, { confirmLabel: 'Continue', destructive: true })) return
    if (await promptAction('Type DELETE to confirm permanent course deletion.') !== 'DELETE') return
    setSavingId(course._id)
    setError('')
    setNotice('')
    try {
      const { data } = await api.delete(`/admin/courses/${course._id}`)
      setCourses((current) => current.filter((item) => item._id !== course._id))
      setPagination((current) => ({ ...current, total: Math.max(current.total - 1, 0) }))
      setNotice(`${data.message}. Removed ${data.deletedEnrollments} enrollment(s).`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete course'))
    } finally {
      setSavingId('')
    }
  }

  return (
    <section className="card users-panel">
      <div className="users-panel-heading">
        <div><h2>Course management</h2><p>Edit course details, configure access and pricing, publish or archive, and remove courses.</p></div>
        <span>{pagination.total} total</span>
      </div>
      <div className="admin-toolbar">
        <input className="input" type="search" aria-label="Search courses" placeholder="Search title or description" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        <select className="select" aria-label="Filter courses by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="all">All courses</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      <AdminActionFeedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      {loading ? <div className="empty-state">Loading courses...</div> : courses.length === 0 ? (
        <div className="empty-state">No courses match these filters.</div>
      ) : (
        <div className="admin-course-list">
          {courses.map((course) => {
            const draft = getDraft(course)
            return (
              <article className="admin-course-row" key={course._id}>
                <div className="admin-course-heading">
                  <div className="admin-course-heading-copy"><h3>{course.title}</h3><span>{course.instructor?.name || 'Unknown instructor'} · {course.lessons?.length || 0} lessons</span></div>
                  <div className="admin-course-heading-badges">
                    <span className={`status-pill ${draft.status === 'archived' ? 'status-suspended' : 'status-active'}`}>{draft.status}</span>
                    <CourseAccessBadge course={draft} />
                  </div>
                </div>
                <div className="admin-course-form">
                  <label className="field"><span>Title</span><input className="input" maxLength="150" value={draft.title} onChange={(event) => updateDraft(course, 'title', event.target.value)} /></label>
                  <div className="field"><RichTextEditor label="Description" value={draft.description} onChange={(description) => updateDraft(course, 'description', description)} maxLength={3000} /></div>
                  <div className="field">
                    <label htmlFor={`course-cover-url-${course._id}`}>Course cover photo URL</label>
                    <input id={`course-cover-url-${course._id}`} className="input" type="url" value={draft.thumbnail} onChange={(event) => updateDraft(course, 'thumbnail', event.target.value)} />
                    <label htmlFor={`course-cover-file-${course._id}`}>Or upload a JPG, PNG, or WEBP image (5 MB max)</label>
                    <input id={`course-cover-file-${course._id}`} className="input thumbnail-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={savingId === course._id} onChange={(event) => uploadCourseCover(course, event)} />
                    {draft.thumbnail && <CourseThumbnail thumbnail={draft.thumbnail} orientation={draft.thumbnailOrientation} alt={`${course.title} cover preview`} />}
                  </div>
                  <label className="field"><span>Thumbnail layout</span><select className="select" value={draft.thumbnailOrientation} onChange={(event) => updateDraft(course, 'thumbnailOrientation', event.target.value)}><option value="auto">Auto-detect image shape</option><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label>
                  <label className="field"><span>Publication</span><select className="select" value={draft.status} onChange={(event) => updateDraft(course, 'status', event.target.value)}><option value="published">Published</option><option value="archived">Archived</option></select></label>
                  <label className="field"><span>Course access &amp; payment</span>
                    <select className="select" value={draft.accessType} onChange={(event) => updateDraft(course, 'accessType', event.target.value)}>
                      <option value="free">Free</option>
                      <option value="one_time">One-time purchase</option>
                      <option value="subscription">Subscription</option>
                    </select>
                  </label>
                  {draft.accessType !== 'free' && (
                    <label className="field"><span>Price (KES)</span>
                      <input className="input" type="number" min="1" step="1" required value={draft.priceKes} onChange={(event) => updateDraft(course, 'priceKes', Number(event.target.value))} />
                      <small className="field-hint">Required to save a paid course.</small>
                    </label>
                  )}
                  {draft.accessType === 'subscription' && (
                    <label className="field"><span>Access term (days)</span>
                      <input className="input" type="number" min="1" max="3650" step="1" required value={draft.subscriptionDays} onChange={(event) => updateDraft(course, 'subscriptionDays', Number(event.target.value))} />
                      <small className="field-hint">Subscription duration, from 1 to 3,650 days.</small>
                    </label>
                  )}
                  <label className="field"><span>Instructor</span>
                    <select className="select" value={draft.instructorId} onChange={(event) => updateDraft(course, 'instructorId', event.target.value)}>
                      {course.instructor && !instructors.some((instructor) => instructor._id === course.instructor._id) && (
                        <option value={course.instructor._id}>{course.instructor.name} (current)</option>
                      )}
                      {instructors.map((instructor) => <option value={instructor._id} key={instructor._id}>{instructor.name} · {instructor.email}</option>)}
                    </select>
                  </label>
                </div>
                <div className="admin-row-actions">
                  <Link className="btn btn-secondary" to={`/courses/${course._id}`}>Preview</Link>
                  <Link className="btn btn-secondary" to={`/instructor/courses/${course._id}/edit`}>Edit course content</Link>
                  <button className="btn btn-primary" type="button" disabled={savingId === course._id} onClick={() => saveCourse(course)}>{savingId === course._id ? 'Saving...' : 'Save changes'}</button>
                  <button className="btn btn-danger" type="button" disabled={savingId === course._id} onClick={() => removeCourse(course)}>Delete permanently</button>
                </div>
              </article>
            )
          })}
        </div>
      )}
      <Pagination pagination={pagination} page={page} setPage={setPage} />
    </section>
  )
}

function EnrollmentsPanel() {
  const [enrollments, setEnrollments] = useState([])
  const [students, setStudents] = useState([])
  const [courses, setCourses] = useState([])
  const [studentId, setStudentId] = useState('')
  const [courseId, setCourseId] = useState('')
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      api.get('/admin/users', { params: { role: 'student', status: 'active', limit: 100 } }),
      api.get('/admin/courses', { params: { status: 'published', limit: 100 } }),
    ])
      .then(([studentResponse, courseResponse]) => {
        if (!active) return
        setStudents(studentResponse.data.users)
        setCourses(courseResponse.data.courses)
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load enrollment options'))
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/admin/enrollments', { params: { page, limit: 25, search } })
      .then(({ data }) => {
        if (!active) return
        setEnrollments(data.enrollments)
        setPagination(data.pagination)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load enrollments'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [page, search])

  const createEnrollment = async (event) => {
    event.preventDefault()
    setSavingId('new')
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/admin/enrollments', { studentId, courseId })
      setNotice(`Enrolled ${data.enrollment.student.email} in “${data.enrollment.course.title}”.`)
      setStudentId('')
      setCourseId('')
      setPage(1)
      const { data: refreshed } = await api.get('/admin/enrollments', { params: { page: 1, limit: 25, search } })
      setEnrollments(refreshed.enrollments)
      setPagination(refreshed.pagination)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to create enrollment'))
    } finally {
      setSavingId('')
    }
  }
  const removeEnrollment = async (enrollment) => {
    const label = `${enrollment.student?.email || 'student'} in ${enrollment.course?.title || 'course'}`
    if (!await confirmAction(`Remove enrollment for ${label}? Their course progress will be removed too.`, { confirmLabel: 'Remove enrollment', destructive: true })) return
    setSavingId(enrollment._id)
    setError('')
    setNotice('')
    try {
      await api.delete(`/admin/enrollments/${enrollment._id}`)
      setEnrollments((current) => current.filter((item) => item._id !== enrollment._id))
      setPagination((current) => ({ ...current, total: Math.max(current.total - 1, 0) }))
      setNotice(`Removed enrollment for ${label}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to remove enrollment'))
    } finally {
      setSavingId('')
    }
  }

  return (
    <section className="card users-panel">
      <div className="users-panel-heading">
        <div><h2>Enrollment management</h2><p>Review learner progress, add enrollments, or remove them.</p></div>
        <span>{pagination.total} total</span>
      </div>
      <AdminActionFeedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      <form className="admin-enrollment-form" onSubmit={createEnrollment}>
        <label className="field"><span>Active student</span>
          <select className="select" required value={studentId} onChange={(event) => setStudentId(event.target.value)}>
            <option value="">Choose student</option>
            {students.map((student) => <option key={student._id} value={student._id}>{student.name} · {student.email}</option>)}
          </select>
        </label>
        <label className="field"><span>Published course</span>
          <select className="select" required value={courseId} onChange={(event) => setCourseId(event.target.value)}>
            <option value="">Choose course</option>
            {courses.map((course) => <option key={course._id} value={course._id}>{course.title}</option>)}
          </select>
        </label>
        <button className="btn btn-primary" type="submit" disabled={savingId === 'new' || !students.length || !courses.length}>
          {savingId === 'new' ? 'Adding...' : 'Add enrollment'}
        </button>
      </form>
      {!students.length && <p className="muted admin-hint">No active student accounts are available.</p>}
      {!courses.length && <p className="muted admin-hint">No published courses are available.</p>}
      <div className="admin-toolbar">
        <input className="input" type="search" aria-label="Search enrollments" placeholder="Search student or course" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
      </div>
      {loading ? <div className="empty-state">Loading enrollments...</div> : enrollments.length === 0 ? (
        <div className="empty-state">No enrollments match this search.</div>
      ) : (
        <div className="admin-enrollment-list">
          {enrollments.map((enrollment) => (
            <article className="admin-enrollment-row" key={enrollment._id}>
              <div><strong>{enrollment.student?.name || 'Deleted student'}</strong><span>{enrollment.student?.email || 'Account unavailable'}</span></div>
              <div><strong>{enrollment.course?.title || 'Deleted course'}</strong><span>{new Date(enrollment.enrolledAt).toLocaleDateString()}</span></div>
              <div className="enrollment-progress"><span>{enrollment.progress}% complete</span><div className="progress-bar"><span style={{ width: `${enrollment.progress}%` }} /></div></div>
              <button className="btn btn-danger" type="button" disabled={savingId === enrollment._id} onClick={() => removeEnrollment(enrollment)}>Remove</button>
            </article>
          ))}
        </div>
      )}
      <Pagination pagination={pagination} page={page} setPage={setPage} />
    </section>
  )
}

function AuditPanel() {
  const [logs, setLogs] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [entityType, setEntityType] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/admin/audit-logs', { params: {
      page,
      limit: 25,
      search,
      entityType,
      from: from ? new Date(from).toISOString() : undefined,
      to: to ? new Date(to).toISOString() : undefined,
    } })
      .then(({ data }) => {
        if (!active) return
        setLogs(data.logs)
        setPagination(data.pagination)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load audit history'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [page, search, entityType, from, to])

  return (
    <section className="card users-panel">
      <div className="users-panel-heading">
        <div><h2>Audit history</h2><p>Role, account, course, and enrollment changes made by administrators.</p></div>
        <span>{pagination.total} events</span>
      </div>
      <div className="admin-toolbar">
        <input className="input" type="search" aria-label="Search audit history" placeholder="Search actor, action, or record" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        <select className="select" aria-label="Filter audit history by record type" value={entityType} onChange={(event) => { setEntityType(event.target.value); setPage(1) }}>
          <option value="all">All records</option>
          <option value="user">Accounts</option>
          <option value="course">Courses</option>
          <option value="enrollment">Enrollments</option>
        </select>
        <label className="field"><span>From</span><input className="input" type="datetime-local" step="1" aria-label="Audit history from date and time" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1) }} /></label>
        <label className="field"><span>To</span><input className="input" type="datetime-local" step="1" aria-label="Audit history to date and time" value={to} onChange={(event) => { setTo(event.target.value); setPage(1) }} /></label>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading ? <div className="empty-state">Loading audit history...</div> : logs.length === 0 ? (
        <div className="empty-state">No audit events match this search.</div>
      ) : (
        <div className="admin-audit-list">
          {logs.map((log) => (
            <article className="admin-audit-row" key={log._id}>
              <div className="admin-audit-meta">
                <strong>{log.action.replaceAll('.', ' ')}</strong>
                <span>{log.entityType} · {log.entityName}</span>
              </div>
              <div className="admin-audit-meta">
                <span>By {log.actorName} ({log.actorEmail})</span>
                <small>{log.details}</small>
              </div>
              <time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time>
            </article>
          ))}
        </div>
      )}
      <Pagination pagination={pagination} page={page} setPage={setPage} />
    </section>
  )
}

export default AdminDashboard
