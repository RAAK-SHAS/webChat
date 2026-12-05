import DotBackground from './components/DotBackground'
import { useTheme as usePulseTheme } from './hooks/useTheme'
import { useAuth } from './context/AuthContext'
import { useTheme } from './context/ThemeContext'
import AuthScreen from './components/AuthScreen'
import ChatApp from './components/ChatApp'

export default function App() {
  usePulseTheme()
  const { session, loading } = useAuth()
  const { theme, toggleTheme } = useTheme()

  let content
  if (loading) {
    content = (
      <div className="flex items-center justify-center min-h-screen">
        <div className="flex flex-col items-center gap-3">
          <img src="/pulse-logo.png" alt="Pulse" className="logo-img h-14 w-14 object-contain animate-pulse" />
          <p className="text-sm text-gray-500 dark:text-gray-400">Loading...</p>
        </div>
      </div>
    )
  } else if (!session) {
    content = <AuthScreen />
  } else {
    content = <ChatApp theme={theme} toggleTheme={toggleTheme} />
  }

  return (
    <>
      <div className="aurora aurora-a" aria-hidden="true" />
      <div className="aurora aurora-b" aria-hidden="true" />
      <DotBackground />
      <div className="relative z-10 min-h-full">{content}</div>
    </>
  )
}
