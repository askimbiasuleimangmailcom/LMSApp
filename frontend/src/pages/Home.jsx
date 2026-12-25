import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'
import { useAppearance } from '../context/useAppearance.js'
import { getUploadedAssetUrl } from '../utils/profile.js'

function Home() {
  const { branding } = useAppearance()
  const landingImage = getUploadedAssetUrl(branding.landingImageUrl)
  return (
    <div className="site-shell">
      <Navbar />
      <main className="page home-page">
        <div className="container home-grid">
          <div className="home-copy">
            <p className="eyebrow">{branding.landingEyebrow}</p>
            <h1>{branding.landingTitle}</h1>
            <p className="home-lead">{branding.landingDescription}</p>
            <div className="home-actions">
              <Link className="btn btn-primary" to="/courses">Explore courses</Link>
              <Link className="btn btn-secondary" to="/register">Create free account</Link>
              <Link className="btn btn-secondary" to="/contact">Contact us</Link>
            </div>
            <div className="trust-row"><span><strong>Expert-led</strong><br/>Practical content</span><span><strong>Learn anywhere</strong><br/>At your own pace</span></div>
          </div>
          <div className="home-visual" aria-label="Learning dashboard preview">
            <div className="visual-backdrop"></div>
            {landingImage ? (
              <img className="landing-hero-image" src={landingImage} alt={`${branding.schoolName} campus`} />
            ) : (
            <>
            <div className="learning-preview card">
              <div className="preview-top"><span className="preview-dot"></span><span>My learning</span><span className="preview-avatar">S</span></div>
              <div className="preview-body">
                <p>Continue learning</p>
                <h3>Product Design Essentials</h3>
                <div className="preview-progress"><span style={{width:'68%'}}></span></div>
                <div className="preview-bottom"><span>68% complete</span><strong>Lesson 8</strong></div>
              </div>
            </div>
            <div className="floating-stat card"><span className="stat-icon">✓</span><div><strong>12 lessons</strong><small>completed</small></div></div>
            </>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

export default Home
