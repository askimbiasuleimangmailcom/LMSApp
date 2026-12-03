import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'

function Home() {
  return (
    <div className="site-shell">
      <Navbar />
      <main className="page home-page">
        <div className="container home-grid">
          <div className="home-copy">
            <p className="eyebrow">Learn without limits</p>
            <h1>Build skills that move your career forward.</h1>
            <p className="home-lead">Explore practical courses, learn from expert instructors, and track your progress—all in one focused learning workspace.</p>
            <div className="home-actions">
              <Link className="btn btn-primary" to="/courses">Explore courses</Link>
              <Link className="btn btn-secondary" to="/register">Create free account</Link>
            </div>
            <div className="trust-row"><span><strong>Expert-led</strong><br/>Practical content</span><span><strong>Learn anywhere</strong><br/>At your own pace</span></div>
          </div>
          <div className="home-visual" aria-label="Learning dashboard preview">
            <div className="visual-backdrop"></div>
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
          </div>
        </div>
      </main>
    </div>
  )
}

export default Home
