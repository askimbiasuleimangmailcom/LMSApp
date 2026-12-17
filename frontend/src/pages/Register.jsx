import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthAside from '../components/AuthAside.jsx'
import AuthBrand from '../components/AuthBrand.jsx'
import PasswordInput from '../components/PasswordInput.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { useAuth } from '../context/useAuth.js'

const photoTypes = ['image/jpeg', 'image/png', 'image/webp']
const emptyForm = {
  firstName: '',
  middleName: '',
  lastName: '',
  phoneNumber: '',
  email: '',
  password: '',
  confirmPassword: '',
  dateOfBirth: '',
  gender: '',
  nationality: '',
  address: '',
  city: '',
  country: '',
  timezone: '',
  preferredLanguage: '',
  bio: '',
  studentId: '',
  admissionNumber: '',
  program: '',
  course: '',
  semester: '',
  batch: '',
  yearOfStudy: '',
  guardianName: '',
  guardianRelationship: '',
  guardianPhone: '',
  guardianEmail: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelationship: '',
}

function Register() {
  const { register, loading } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(emptyForm)
  const [profilePhoto, setProfilePhoto] = useState(null)
  const [error, setError] = useState('')

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const choosePhoto = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!photoTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPG, PNG, or WEBP photo no larger than 5 MB.')
      event.target.value = ''
      setProfilePhoto(null)
      return
    }
    setError('')
    setProfilePhoto(file)
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (form.password !== form.confirmPassword) {
      setError('Password and confirmation must match.')
      return
    }

    const {
      email,
      password,
      confirmPassword,
      ...profile
    } = form
    const payload = new FormData()
    payload.append('email', email.trim())
    payload.append('password', password)
    payload.append('confirmPassword', confirmPassword)
    payload.append('profile', JSON.stringify(profile))
    if (profilePhoto) payload.append('profilePhoto', profilePhoto)

    try {
      await register(payload)
      navigate('/dashboard', { replace: true })
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to create account')
    }
  }

  return (
    <main className="auth-page">
      <AuthAside
        eyebrow="YOUR NEXT CHAPTER"
        title="Start learning with a clear path."
        description="Create your student account and make a little progress every day."
        features={[
          { title: 'Find courses for your goals', description: 'Explore learning opportunities in one place.' },
          { title: 'See your progress clearly', description: 'Keep track of your learning as you move forward.' },
          { title: 'Get the right workspace', description: 'Your account access is tailored to your role.' },
        ]}
      />
      <section className="auth-panel register-panel">
        <ThemeToggle className="auth-theme-toggle" />
        <div className="auth-card register-card">
          <AuthBrand />
          <h1>Create your account</h1>
          <p>Required information is marked. Profile photo and additional details are optional.</p>
          {error && <p className="alert" role="alert">{error}</p>}
          <form className="auth-form" onSubmit={submit}>
            <div className="profile-form-grid">
              <label className="field"><span>First name *</span><input className="input" name="firstName" required maxLength="80" autoComplete="given-name" value={form.firstName} onChange={updateField} /></label>
              <label className="field"><span>Last name *</span><input className="input" name="lastName" required maxLength="80" autoComplete="family-name" value={form.lastName} onChange={updateField} /></label>
              <label className="field"><span>Middle name</span><input className="input" name="middleName" maxLength="80" autoComplete="additional-name" value={form.middleName} onChange={updateField} /></label>
              <label className="field"><span>Phone number *</span><input className="input" name="phoneNumber" type="tel" required maxLength="24" autoComplete="tel" value={form.phoneNumber} onChange={updateField} /></label>
              <label className="field field-span-two"><span>Email address *</span><input className="input" name="email" type="email" required autoComplete="email" value={form.email} onChange={updateField} /></label>
              <PasswordInput id="register-password" label="Password *" name="password" required minLength="8" autoComplete="new-password" value={form.password} onChange={updateField} />
              <PasswordInput id="register-confirm-password" label="Confirm password *" name="confirmPassword" required minLength="8" autoComplete="new-password" value={form.confirmPassword} onChange={updateField} />
            </div>
            <label className="field">
              <span>Profile photo (optional)</span>
              <input className="input profile-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
              <small className="field-hint">JPG, PNG, or WEBP; maximum 5 MB. Without a photo, your initials are shown.</small>
            </label>
            {profilePhoto && <p className="profile-selected-photo" role="status">Selected: {profilePhoto.name}</p>}

            <details className="profile-optional-details">
              <summary>Optional personal and student information</summary>
              <div className="profile-form-grid">
                <label className="field"><span>Date of birth</span><input className="input" name="dateOfBirth" type="date" value={form.dateOfBirth} onChange={updateField} /></label>
                <label className="field"><span>Gender</span><select className="select" name="gender" value={form.gender} onChange={updateField}><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="non-binary">Non-binary</option><option value="other">Other</option></select></label>
                <label className="field"><span>Nationality</span><input className="input" name="nationality" maxLength="80" value={form.nationality} onChange={updateField} /></label>
                <label className="field"><span>Preferred language</span><input className="input" name="preferredLanguage" maxLength="80" value={form.preferredLanguage} onChange={updateField} /></label>
                <label className="field"><span>City</span><input className="input" name="city" maxLength="100" autoComplete="address-level2" value={form.city} onChange={updateField} /></label>
                <label className="field"><span>Country</span><input className="input" name="country" maxLength="100" autoComplete="country-name" value={form.country} onChange={updateField} /></label>
                <label className="field"><span>Timezone</span><input className="input" name="timezone" maxLength="80" value={form.timezone} onChange={updateField} /></label>
                <label className="field"><span>Student ID</span><input className="input" name="studentId" maxLength="80" value={form.studentId} onChange={updateField} /></label>
                <label className="field"><span>Admission number</span><input className="input" name="admissionNumber" maxLength="80" value={form.admissionNumber} onChange={updateField} /></label>
                <label className="field"><span>Program</span><input className="input" name="program" maxLength="160" value={form.program} onChange={updateField} /></label>
                <label className="field"><span>Course of study</span><input className="input" name="course" maxLength="160" value={form.course} onChange={updateField} /></label>
                <label className="field"><span>Semester</span><input className="input" name="semester" maxLength="80" value={form.semester} onChange={updateField} /></label>
                <label className="field"><span>Batch</span><input className="input" name="batch" maxLength="80" value={form.batch} onChange={updateField} /></label>
                <label className="field"><span>Year of study</span><input className="input" name="yearOfStudy" maxLength="40" value={form.yearOfStudy} onChange={updateField} /></label>
                <label className="field"><span>Guardian name</span><input className="input" name="guardianName" maxLength="160" value={form.guardianName} onChange={updateField} /></label>
                <label className="field"><span>Guardian relationship</span><input className="input" name="guardianRelationship" maxLength="80" value={form.guardianRelationship} onChange={updateField} /></label>
                <label className="field"><span>Guardian phone</span><input className="input" name="guardianPhone" type="tel" maxLength="24" value={form.guardianPhone} onChange={updateField} /></label>
                <label className="field"><span>Guardian email</span><input className="input" name="guardianEmail" type="email" maxLength="254" value={form.guardianEmail} onChange={updateField} /></label>
                <label className="field"><span>Emergency contact name</span><input className="input" name="emergencyContactName" maxLength="160" value={form.emergencyContactName} onChange={updateField} /></label>
                <label className="field"><span>Emergency contact relationship</span><input className="input" name="emergencyContactRelationship" maxLength="80" value={form.emergencyContactRelationship} onChange={updateField} /></label>
                <label className="field"><span>Emergency contact phone</span><input className="input" name="emergencyContactPhone" type="tel" maxLength="24" value={form.emergencyContactPhone} onChange={updateField} /></label>
                <label className="field field-span-two"><span>Address</span><input className="input" name="address" maxLength="240" autoComplete="street-address" value={form.address} onChange={updateField} /></label>
                <label className="field field-span-two"><span>Bio</span><textarea className="textarea" name="bio" maxLength="1000" value={form.bio} onChange={updateField} /></label>
              </div>
            </details>
            <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>{loading ? 'Creating account...' : 'Create student account'}</button>
          </form>
          <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
        </div>
      </section>
    </main>
  )
}

export default Register
