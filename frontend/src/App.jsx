import AppRoutes from './routes/AppRoutes.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { AppearanceProvider } from './context/AppearanceProvider.jsx'
import ActionFeedback from './components/ActionFeedback.jsx'

function App() {
  return (
    <AuthProvider>
      <AppearanceProvider>
        <AppRoutes />
        <ActionFeedback />
      </AppearanceProvider>
    </AuthProvider>
  )
}

export default App

