import { Link } from 'react-router-dom'
import { useAppearance } from '../context/useAppearance.js'
import { getUploadedAssetUrl } from '../utils/profile.js'

function AuthBrand() {
  const { branding } = useAppearance()

  return (
    <Link className="auth-brand" to="/" aria-label="LMS home">
      <img src={getUploadedAssetUrl(branding.logoUrl) || '/Icons.png'} alt="" />
      <span>{branding.schoolName || 'LMS'}</span>
    </Link>
  )
}

export default AuthBrand
