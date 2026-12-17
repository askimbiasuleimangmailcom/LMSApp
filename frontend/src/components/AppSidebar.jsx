import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { useAppearance } from '../context/useAppearance.js'
import { getRecentCourses } from '../services/recentCourses.js'
import { getUploadedAssetUrl } from '../utils/profile.js'

const workspaceLinks = [
  ['assignments', 'Assignments', 'learning.assignments.read'],
  ['discussions', 'Group discussions', 'learning.discussions.read'],
  ['schedule', 'Schedule', 'learning.schedule.read'],
  ['grades', 'Grades', 'learning.grades.read'],
  ['resources', 'Resources', 'learning.resources.read'],
]

function AppSidebar({ open, onClose }) {
  const { user, can } = useAuth()
  const { branding } = useAppearance()
  const [recentCourses, setRecentCourses] = useState(() => getRecentCourses(user?._id))

  useEffect(() => {
    const updateRecentCourses = () => setRecentCourses(getRecentCourses(user?._id))
    window.addEventListener('lms:recent-courses-updated', updateRecentCourses)
    return () => window.removeEventListener('lms:recent-courses-updated', updateRecentCourses)
  }, [user?._id])

  if (!open) return null

  const courseLinks = [
    ...(['student', 'superadmin'].includes(user?.role) && can('courses.list')
      ? [{ label: 'Courses', path: '/courses' }]
      : []),
    ...(can('payments.create') ? [{ label: 'Course cart', path: '/courses/cart' }] : []),
    ...(can('enrollments.mine.read') ? [{ label: 'My learning', path: '/dashboard' }] : []),
    ...(
      ['instructor', 'admin', 'superadmin'].includes(user?.role)
      && (can('courses.list') || can('courses.create'))
        ? [{ label: 'Course management', path: '/instructor' }]
        : []
    ),
  ]
  const aiLinks = [
    ...(can('ai.generate')
      ? [{ label: user?.role === 'student' ? 'AI tools' : 'AI assistant', path: '/ai' }]
      : []),
    ...(can('ai.history.read')
      ? [{ label: 'AI history', path: '/admin/ai-conversations' }]
      : []),
  ]
  const learningLinks = [
    ...workspaceLinks
      .filter(([, , permission]) => can(permission))
      .map(([section, label]) => ({ label, path: `/workspace/${section}` })),
    ...(can('announcements.read')
      ? [{ label: 'Announcements', path: '/announcements' }]
      : []),
  ]
  const adminLinks = (
    can('admin.metrics.read') || can('admin.users.read')
      ? [{ label: user?.role === 'superadmin' ? 'Super Admin' : 'Sub Admin', path: '/admin' }]
      : []
  )
  const groups = [
    { title: 'Courses', links: courseLinks },
    { title: 'AI', links: aiLinks },
    { title: 'Workspace', links: learningLinks },
    { title: 'Administration', links: adminLinks },
  ].filter(({ links }) => links.length > 0)

  const renderLink = ({ label, path }, end = false) => (
    <NavLink
      className={({ isActive }) => `app-sidebar-link${isActive ? ' is-active' : ''}`}
      to={path}
      key={path}
      aria-label={label}
      end={end}
      onClick={onClose}
    >
      <span>{label}</span>
    </NavLink>
  )

  return createPortal(
    <div className="app-sidebar-layer">
      <button className="app-sidebar-backdrop" type="button" aria-label="Close navigation panel" onClick={onClose} />
      <aside className="app-sidebar" aria-label="Application navigation">
        <div className="app-sidebar-heading">
          <img
            className="app-sidebar-logo"
            src={getUploadedAssetUrl(branding.logoUrl) || '/Icons.png'}
            alt=""
          />
          <strong>Quick navigation</strong>
        </div>
        <nav className="app-sidebar-links" aria-label="Quick links">
          {renderLink({ label: 'Home', path: '/' }, true)}
          {groups.map(({ title, links }) => (
            <details className="app-sidebar-group" key={title}>
              <summary aria-label={`${title} navigation group`}>
                <span>{title}</span>
                <span className="app-sidebar-group-chevron" aria-hidden="true">⌄</span>
              </summary>
              <div className="app-sidebar-group-links">
                {links.map((link) => renderLink(link))}
              </div>
            </details>
          ))}
        </nav>
        <details className="app-sidebar-group app-sidebar-recent">
          <summary aria-label="Recently viewed courses">
            <span>Recent courses</span>
            <span className="app-sidebar-group-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div className="app-sidebar-group-links">
            {recentCourses.length === 0 && <p>No recently viewed courses.</p>}
            {recentCourses.map((course) => (
              <Link
                className="app-sidebar-link app-sidebar-course"
                to={course.path || `/courses/${course.id}`}
                key={course.id}
                title={course.title}
                aria-label={course.title}
                onClick={onClose}
              >
                <span>{course.title}</span>
              </Link>
            ))}
          </div>
        </details>
      </aside>
    </div>,
    document.body,
  )
}

export default AppSidebar
