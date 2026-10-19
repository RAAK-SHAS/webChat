import { MessageSquare } from 'lucide-react'
import { useAuth } from './context/AuthContext'
import { useTheme } from './context/ThemeContext'
import AuthScreen from './components/AuthScreen'
import ChatApp from './components/ChatApp'

export default function App() {
  const { session, loading } = useAuth()
  const { theme, toggleTheme } = useTheme()

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50 dark:bg-gray-950">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-primary-500 flex items-center justify-center animate-pulse">
            <MessageSquare className="w-6 h-6 text-white" />
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">Loading...</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return <AuthScreen theme={theme} toggleTheme={toggleTheme} />
  }

  return <ChatApp theme={theme} toggleTheme={toggleTheme} />
}
