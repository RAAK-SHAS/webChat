import { useState, useEffect, useRef } from 'react'
import { X, Camera, Loader2, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { normalizeUsername, validateUsername } from '../lib/username'
import type { Profile } from '../types'
import Avatar from './Avatar'

type Availability = { username: string; status: 'checking' | 'available' | 'taken' | 'error' }

function describeSaveError(message: string): string {
  if (message.includes('profiles_username_lower_key')) return 'That username is already taken'
  if (message.includes('profiles_username_format')) return 'Usernames must be 3-20 letters, numbers or underscores'
  return 'Could not save your changes. Please try again.'
}

export default function ProfileModal({ onClose }: { onClose: () => void }) {
  const { profile, updateProfile, signOut } = useAuth()
  const [displayName, setDisplayName] = useState(profile?.display_name || '')
  const [username, setUsername] = useState(profile?.username || '')
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setDisplayName(profile?.display_name || '')
    setUsername(profile?.username || '')
    setAvatarUrl(profile?.avatar_url || null)
  }, [profile])

  const profileId = profile?.id
  const currentUsername = profile?.username
  const candidate = normalizeUsername(username)

  useEffect(() => {
    if (!profileId) return
    if (candidate === currentUsername || validateUsername(candidate)) {
      setAvailability(null)
      return
    }
    setAvailability({ username: candidate, status: 'checking' })
    let cancelled = false
    const timer = setTimeout(() => {
      supabase
        .from('profiles')
        .select('id')
        .eq('username', candidate)
        .neq('id', profileId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (cancelled) return
          if (error) {
            console.error('Error checking username:', error)
            setAvailability({ username: candidate, status: 'error' })
            return
          }
          setAvailability({ username: candidate, status: data ? 'taken' : 'available' })
        })
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [candidate, currentUsername, profileId])

  if (!profile) return null

  const usernameChanged = candidate !== profile.username
  const usernameError = usernameChanged ? validateUsername(candidate) : null
  const availabilityForCandidate = availability?.username === candidate ? availability.status : null
  const usernameReady = !usernameChanged || availabilityForCandidate === 'available'

  let usernameMessage: string | null = null
  let usernameOk = false
  if (usernameChanged) {
    if (usernameError) usernameMessage = usernameError
    else if (availabilityForCandidate === 'checking') usernameMessage = 'Checking availability...'
    else if (availabilityForCandidate === 'available') { usernameMessage = 'Username is available'; usernameOk = true }
    else if (availabilityForCandidate === 'taken') usernameMessage = 'Username is already taken'
    else if (availabilityForCandidate === 'error') usernameMessage = 'Could not check availability'
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    const ext = file.name.split('.').pop()
    const fileName = `${profile!.id}/avatar-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('chat-media').upload(fileName, file)
    if (error) {
      console.error('Upload error:', error)
      setUploading(false)
      return
    }
    const { data: { publicUrl } } = supabase.storage.from('chat-media').getPublicUrl(fileName)
    setAvatarUrl(publicUrl)
    setUploading(false)
  }

  async function handleSave() {
    setSaving(true)
    setSaveError(null)
    const updates: Partial<Profile> = {
      display_name: displayName.trim(),
      avatar_url: avatarUrl,
    }
    if (usernameChanged) updates.username = candidate
    const { error } = await updateProfile(updates)
    setSaving(false)
    if (error) {
      setSaveError(describeSaveError(error))
      return
    }
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div className="modal rounded-3xl w-full max-w-sm animate-slide-up">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-semibold text-gray-900 dark:text-white">Your Profile</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-11 w-11 place-items-center rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Avatar */}
          <div className="flex flex-col items-center gap-3">
            <div className="relative">
              {avatarUrl ? (
                <img src={avatarUrl} alt={displayName} className="w-20 h-20 rounded-full object-cover" />
              ) : (
                <div className="w-20 h-20 rounded-full bg-primary-500 flex items-center justify-center text-white text-2xl font-bold">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-primary-500 text-white flex items-center justify-center shadow-lg hover:bg-primary-600 transition-colors"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              </button>
              <input ref={fileRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
            </div>
          </div>

          {/* Display name */}
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1.5">Display Name</label>
            <input
              type="text"
              aria-label="Display name"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              className="w-full bg-gray-100 dark:bg-gray-800 rounded-xl px-4 py-2.5 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
            />
          </div>

          {/* Username */}
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1.5">Username</label>
            <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-xl px-4 focus-within:ring-2 focus-within:ring-primary-500 transition-all">
              <span className="text-sm text-gray-500 dark:text-gray-400 mr-0.5">@</span>
              <input
                type="text"
                aria-label="Username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                maxLength={20}
                autoCapitalize="none"
                autoComplete="off"
                className="w-full bg-transparent py-2.5 text-sm text-gray-900 dark:text-white focus:outline-none"
              />
            </div>
            {usernameMessage && (
              <p className={`mt-1.5 text-xs ${usernameOk ? 'text-success-600 dark:text-success-400' : 'text-error-600 dark:text-error-400'}`}>
                {usernameMessage}
              </p>
            )}
          </div>

          {/* Email (read-only) */}
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1.5">Email</label>
            <p className="text-sm text-gray-500 dark:text-gray-400 px-4 py-2.5 bg-gray-50 dark:bg-gray-800/50 rounded-xl">{profile.email}</p>
          </div>

          {saveError && (
            <div className="text-sm text-error-600 dark:text-error-400 bg-error-50 dark:bg-error-500/10 rounded-lg px-3 py-2 animate-fade-in">
              {saveError}
            </div>
          )}

          {/* Save */}
          <button
            onClick={handleSave}
            disabled={saving || displayName.trim().length < 2 || !usernameReady}
            className="w-full btn-primary font-medium rounded-xl py-2.5 transition-all disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <Check className="w-4 h-4" /> : null}
            {saved ? 'Saved!' : 'Save Changes'}
          </button>

          <button
            onClick={() => { signOut(); onClose() }}
            className="w-full text-error-600 dark:text-error-400 text-sm font-medium py-2 hover:bg-error-50 dark:hover:bg-error-500/10 rounded-xl transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  )
}
