import { Link } from 'react-router-dom'

function AuthBrand() {
  return (
    <Link className="auth-brand" to="/" aria-label="LMS home">
      <img src="/Icons.png" alt="" />
      <span>LMS</span>
    </Link>
  )
}

export default AuthBrand
