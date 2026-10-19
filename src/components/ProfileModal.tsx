import { useState, useEffect, useRef } from 'react'
import { X, Camera, Loader2, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import Avatar from './Avatar'

export default function ProfileModal({ onClose }: { onClose: () => void }) {
  const { profile, updateProfile, signOut } = useAuth()
  const [displayName, setDisplayName] = useState(profile?.display_name || '')
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saved, setSaved] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setDisplayName(profile?.display_name || '')
    setAvatarUrl(profile?.avatar_url || null)
  }, [profile])

  if (!profile) return null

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
    await updateProfile({
      display_name: displayName.trim(),
      avatar_url: avatarUrl,
    })
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-sm animate-slide-up">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-semibold text-gray-900 dark:text-white">Your Profile</h2>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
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
            <p className="text-xs text-gray-500 dark:text-gray-400">@{profile.username}</p>
          </div>

          {/* Display name */}
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1.5">Display Name</label>
            <input
              type="text"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              className="w-full bg-gray-100 dark:bg-gray-800 rounded-xl px-4 py-2.5 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
            />
          </div>

          {/* Email (read-only) */}
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1.5">Email</label>
            <p className="text-sm text-gray-500 dark:text-gray-400 px-4 py-2.5 bg-gray-50 dark:bg-gray-800/50 rounded-xl">{profile.email}</p>
          </div>

          {/* Save */}
          <button
            onClick={handleSave}
            disabled={saving || displayName.trim().length < 2}
            className="w-full bg-primary-500 hover:bg-primary-600 text-white font-medium rounded-xl py-2.5 transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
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
