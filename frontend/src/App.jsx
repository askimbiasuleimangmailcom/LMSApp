import AppRoutes from './routes/AppRoutes.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { AppearanceProvider } from './context/AppearanceProvider.jsx'

function App() {
  return (
    <AuthProvider>
      <AppearanceProvider>
        <AppRoutes />
      </AppearanceProvider>
    </AuthProvider>
  )
}

export default App

