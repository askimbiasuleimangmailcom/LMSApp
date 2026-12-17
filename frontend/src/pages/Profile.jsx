import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'
import UserAvatar from '../components/UserAvatar.jsx'
import { useAuth } from '../context/useAuth.js'
import api from '../services/api.js'

const commonFields = [
  { name: 'firstName', label: 'First name', required: true },
  { name: 'middleName', label: 'Middle name' },
  { name: 'lastName', label: 'Last name', required: true },
  { name: 'phoneNumber', label: 'Phone number', type: 'tel' },
  { name: 'dateOfBirth', label: 'Date of birth', type: 'date' },
  {
    name: 'gender',
    label: 'Gender',
    type: 'select',
    options: [['', 'Prefer not to say'], ['female', 'Female'], ['male', 'Male'], ['non-binary', 'Non-binary'], ['other', 'Other']],
  },
  { name: 'nationality', label: 'Nationality' },
  { name: 'address', label: 'Address', wide: true },
  { name: 'city', label: 'City' },
  { name: 'country', label: 'Country' },
  { name: 'timezone', label: 'Timezone' },
  { name: 'preferredLanguage', label: 'Preferred language' },
  { name: 'bio', label: 'Bio', type: 'textarea', wide: true },
]

const roleFields = {
  superadmin: [
    { name: 'employeeId', label: 'Employee ID' },
    { name: 'designation', label: 'Designation' },
    { name: 'department', label: 'Department' },
    { name: 'organizationName', label: 'Organization name' },
    { name: 'officeLocation', label: 'Office location' },
    { name: 'recoveryEmail', label: 'Recovery contact email', type: 'email' },
    { name: 'recoveryPhone', label: 'Recovery contact phone', type: 'tel' },
  ],
  admin: [
    { name: 'employeeId', label: 'Employee ID' },
    { name: 'institutionName', label: 'Institution name' },
    { name: 'department', label: 'Department' },
    { name: 'designation', label: 'Designation' },
    { name: 'officePhone', label: 'Office phone', type: 'tel' },
    { name: 'assignedCampus', label: 'Assigned campus' },
    { name: 'assignedBranch', label: 'Assigned branch' },
    { name: 'reportingManager', label: 'Reporting manager' },
  ],
  instructor: [
    { name: 'employeeId', label: 'Employee ID' },
    { name: 'department', label: 'Department' },
    { name: 'specialization', label: 'Specialization' },
    { name: 'designation', label: 'Designation' },
    { name: 'highestQualification', label: 'Highest qualification' },
    { name: 'certifications', label: 'Certifications (comma-separated)', type: 'list' },
    { name: 'yearsOfExperience', label: 'Years of experience', type: 'number' },
    { name: 'linkedinProfile', label: 'LinkedIn profile', type: 'url' },
    { name: 'portfolioWebsite', label: 'Portfolio website', type: 'url' },
    { name: 'subjects', label: 'Subjects (comma-separated)', type: 'list', wide: true },
    {
      name: 'teachingMode',
      label: 'Teaching mode',
      type: 'select',
      options: [['', 'Select a mode'], ['online', 'Online'], ['in_person', 'In person'], ['hybrid', 'Hybrid']],
    },
    { name: 'availabilitySchedule', label: 'Availability schedule', type: 'textarea', wide: true },
  ],
  student: [
    { name: 'studentId', label: 'Student ID' },
    { name: 'admissionNumber', label: 'Admission number' },
    { name: 'department', label: 'Department' },
    { name: 'program', label: 'Program' },
    { name: 'course', label: 'Course of study' },
    { name: 'semester', label: 'Semester' },
    { name: 'batch', label: 'Batch' },
    { name: 'yearOfStudy', label: 'Year of study' },
    { name: 'guardianName', label: 'Guardian name' },
    { name: 'guardianRelationship', label: 'Guardian relationship' },
    { name: 'guardianPhone', label: 'Guardian phone', type: 'tel' },
    { name: 'guardianEmail', label: 'Guardian email', type: 'email' },
    { name: 'emergencyContactName', label: 'Emergency contact name' },
    { name: 'emergencyContactPhone', label: 'Emergency contact phone', type: 'tel' },
    { name: 'emergencyContactRelationship', label: 'Emergency contact relationship' },
  ],
}

const roleLabel = (role) => ({
  superadmin: 'Super Admin',
  admin: 'Admin',
  instructor: 'Instructor',
  student: 'Student',
}[role] || role)

const profileState = (user) => {
  const saved = user?.profile || {}
  const nameParts = (user?.name || '').trim().split(/\s+/).filter(Boolean)
  const profile = {
    ...saved,
    firstName: saved.firstName || nameParts[0] || '',
    lastName: saved.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : ''),
  }
  if (user?.role === 'superadmin' && !profile.designation) profile.designation = 'Super Administrator'
  if (user?.role === 'instructor' && !profile.designation) profile.designation = 'Instructor'
  if (profile.dateOfBirth) profile.dateOfBirth = String(profile.dateOfBirth).slice(0, 10)
  if (Array.isArray(profile.certifications)) profile.certifications = profile.certifications.join(', ')
  if (Array.isArray(profile.subjects)) profile.subjects = profile.subjects.join(', ')
  return profile
}

function Profile() {
  const { user, updateUser, can } = useAuth()
  const [profileDraft, setProfileDraft] = useState(null)
  const profile = profileDraft || profileState(user)
  const [photoSelection, setPhotoSelection] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!photoSelection) return undefined
    const url = photoSelection.previewUrl
    return () => URL.revokeObjectURL(url)
  }, [photoSelection])

  const fields = [...commonFields, ...(roleFields[user?.role] || [])]

  const updateField = (event) => {
    setError('')
    setNotice('')
    setProfileDraft((current) => ({
      ...(current || profileState(user)),
      [event.target.name]: event.target.value,
    }))
  }

  const choosePhoto = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    setNotice('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setPhotoError('Choose a JPG, PNG, or WEBP photo no larger than 5 MB.')
      event.target.value = ''
      setPhotoSelection(null)
      return
    }
    setPhotoError('')
    setPhotoSelection({ file, previewUrl: URL.createObjectURL(file) })
    setRemovePhoto(false)
  }

  const submit = async (event) => {
    event.preventDefault()
    const token = localStorage.getItem('lms_token')
    if (!token) {
      setNotice('')
      setError('Your session has expired. Sign in again before saving your profile.')
      return
    }

    setSaving(true)
    setError('')
    setNotice('')
    const updatedProfile = { ...profile }
    for (const field of ['certifications', 'subjects']) {
      if (typeof updatedProfile[field] === 'string') {
        updatedProfile[field] = updatedProfile[field].split(/[,\n]/).map((value) => value.trim()).filter(Boolean)
      }
    }
    const payload = new FormData()
    payload.append('profile', JSON.stringify(updatedProfile))
    if (photoSelection) payload.append('profilePhoto', photoSelection.file)
    if (removePhoto) payload.append('removeProfilePhoto', 'true')

    try {
      const { data } = await api.patch('/auth/profile', payload, {
        headers: { Authorization: `Bearer ${token}` },
      })
      updateUser(data.user)
      setProfileDraft(profileState(data.user))
      setPhotoSelection(null)
      setRemovePhoto(false)
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.status === 401
        ? 'Profile was not saved. Your session may have expired; sign in again and retry.'
        : requestError.response?.data?.message || 'Unable to save profile')
    } finally {
      setSaving(false)
    }
  }

  const renderField = (field) => {
    const value = profile[field.name] ?? ''
    const commonProps = {
      id: `profile-${field.name}`,
      name: field.name,
      value,
      onChange: updateField,
      maxLength: field.name === 'bio' ? 1000 : undefined,
      required: field.required,
    }
    let input
    if (field.type === 'select') {
      input = <select className="select" {...commonProps}>{field.options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
    } else if (field.type === 'textarea') {
      input = <textarea className="textarea" {...commonProps} />
    } else {
      input = (
        <input
          className="input"
          type={field.type || 'text'}
          min={field.type === 'number' ? 0 : undefined}
          max={field.type === 'number' ? 70 : undefined}
          step={field.type === 'number' ? 1 : undefined}
          {...commonProps}
        />
      )
    }
    return (
      <label className={`field ${field.wide ? 'field-span-two' : ''}`} htmlFor={commonProps.id} key={field.name}>
        <span>{field.label}{field.required ? ' *' : ''}</span>
        {input}
      </label>
    )
  }

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page dashboard-page">
        <div className="container profile-page">
          <div className="page-header">
            <div>
              <p className="eyebrow">Account</p>
              <h1 className="page-title">Your profile</h1>
              <p className="page-subtitle">Keep your contact and role-specific information up to date.</p>
            </div>
            <Link className="btn btn-secondary" to="/account/security">Security settings</Link>
          </div>
          <div className="profile-layout">
            <section className="card profile-summary">
              <div className="profile-avatar-large">
                {photoSelection
                  ? <img src={photoSelection.previewUrl} alt="Selected profile preview" />
                  : <UserAvatar user={user} className="profile-avatar-fallback" />}
              </div>
              <h2>{user?.name}</h2>
              <p>{user?.email}</p>
              <span className="role-pill">{roleLabel(user?.role)}</span>
              <span className={`status-pill ${user?.isActive ? 'status-active' : 'status-suspended'}`}>
                {user?.isActive ? 'Active' : 'Suspended'}
              </span>
              <p className="profile-security-summary">
                Two-factor authentication: {user?.twoFactorMethods?.length ? 'enabled' : user?.twoFactorRequired ? 'setup required' : 'optional'}
              </p>
            </section>
            <section className="card profile-form-card">
              <form className="profile-form" onSubmit={submit}>
                <h2>Common information</h2>
                <p className="muted profile-section-note">Email and role are managed by the LMS. Phone numbers are required for new registrations; existing accounts can update them here.</p>
                <div className="profile-form-grid">
                  {fields.slice(0, commonFields.length).map(renderField)}
                </div>

                <div className="profile-photo-control">
                  <label className="field" htmlFor="profile-photo">
                    <span>Profile photo (optional)</span>
                    <input id="profile-photo" className="input profile-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
                    <small className="field-hint">JPG, PNG, or WEBP; maximum 5 MB. Without a photo, initials are displayed.</small>
                    {photoError && <span className="alert profile-photo-error" role="alert">{photoError}</span>}
                  </label>
                  {(photoSelection || user?.avatar) && (
                    <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => { setPhotoSelection(null); setPhotoError(''); setError(''); setNotice(''); setRemovePhoto(true) }}>
                      Remove photo
                    </button>
                  )}
                  {removePhoto && <span className="muted">Photo will be removed when you save.</span>}
                </div>

                {fields.length > commonFields.length && (
                  <>
                    <h2>{roleLabel(user?.role)} information</h2>
                    {user?.role === 'superadmin' && (
                      <p className="muted profile-section-note">Recovery contacts are stored as profile details; account recovery still uses the Super Admin 2FA reset process.</p>
                    )}
                    <div className="profile-form-grid">
                      {fields.slice(commonFields.length).map(renderField)}
                    </div>
                  </>
                )}
                <div className="profile-save-row">
                  <div className="profile-save-feedback" aria-live="polite">
                    {error && <p className="alert" role="alert">{error}</p>}
                    {notice && <p className="admin-notice" role="status">{notice}</p>}
                  </div>
                  {can('account.profile.update')
                    ? <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</button>
                    : <p className="muted" role="status">Profile updates are disabled for your account.</p>}
                </div>
              </form>
            </section>
          </div>
        </div>
      </main>
    </div>
  )
}

export default Profile
