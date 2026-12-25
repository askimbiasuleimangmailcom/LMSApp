import { Link } from 'react-router-dom'
import { useAppearance } from '../context/useAppearance.js'
import { getUploadedAssetUrl } from '../utils/profile.js'

function AuthAside({ eyebrow, title, description, features }) {
  const { branding } = useAppearance()

  return (
    <aside className="auth-aside" aria-label={`About ${branding.schoolName || 'the LMS'} learning platform`}>
      <div className="auth-aside-top">
        <Link className="auth-aside-brand" to="/" aria-label="LMS home">
          <img src={getUploadedAssetUrl(branding.logoUrl) || '/Icons.png'} alt="" />
          <span>{branding.schoolName || 'LMS'}</span>
        </Link>
        <span className="auth-aside-label">LEARNING PLATFORM</span>
      </div>

      <div className="auth-aside-content">
        <p className="auth-aside-eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p className="auth-aside-description">{description}</p>

        <ul className="auth-aside-features">
          {features.map((feature, index) => (
            <li key={feature.title}>
              <span className="auth-feature-index" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="auth-feature-copy">
                <strong>{feature.title}</strong>
                <span>{feature.description}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="auth-aside-footer">A focused space for every step of learning.</p>
    </aside>
  )
}

export default AuthAside
