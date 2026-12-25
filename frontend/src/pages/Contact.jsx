import Navbar from '../components/Navbar.jsx'
import { useAppearance } from '../context/useAppearance.js'

function Contact() {
  const { branding } = useAppearance()
  return (
    <div className="site-shell">
      <Navbar />
      <main className="page contact-page">
        <div className="container">
          <div className="page-header">
            <div>
              <p className="eyebrow">Contact us</p>
              <h1 className="page-title">{branding.schoolName}</h1>
              <p className="page-subtitle">Get in touch with the school administration.</p>
            </div>
          </div>
          <section className="contact-grid" aria-label="School contact details">
            <article className="card contact-card">
              <span>School address</span>
              <strong>{branding.schoolAddress || 'Address has not been set yet.'}</strong>
            </article>
            <article className="card contact-card">
              <span>Email</span>
              {branding.contactEmail
                ? <a href={`mailto:${branding.contactEmail}`}><strong>{branding.contactEmail}</strong></a>
                : <strong>Email has not been set yet.</strong>}
            </article>
            <article className="card contact-card">
              <span>Phone</span>
              {branding.contactPhone
                ? <a href={`tel:${branding.contactPhone}`}><strong>{branding.contactPhone}</strong></a>
                : <strong>Phone number has not been set yet.</strong>}
            </article>
          </section>
        </div>
      </main>
    </div>
  )
}

export default Contact
