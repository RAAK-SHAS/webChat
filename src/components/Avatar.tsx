import { getInitials, getAvatarColor, cn } from '../lib/utils'
import type { PublicProfile } from '../types'

interface Props {
  profile: PublicProfile
  size?: 'sm' | 'md' | 'lg' | 'xl'
  online?: boolean
  className?: string
}

const sizeClass = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-24 h-24 text-2xl',
}

const dotSize = {
  sm: 'w-2 h-2',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
  xl: 'w-4 h-4',
}

export default function Avatar({ profile, size = 'md', online, className }: Props) {
  return (
    <div className={cn('relative shrink-0', className)}>
      {profile.avatar_url ? (
        <img
          src={profile.avatar_url}
          alt={profile.display_name}
          className={cn('rounded-full object-cover', sizeClass[size])}
        />
      ) : (
        <div
          className={cn(
            'rounded-full flex items-center justify-center font-semibold text-white',
            sizeClass[size],
            getAvatarColor(profile.id),
          )}
        >
          {getInitials(profile.display_name)}
        </div>
      )}
      {online !== undefined && (
        <span
          className={cn(
            'absolute bottom-0 right-0 rounded-full border-2 border-white dark:border-gray-900',
            dotSize[size],
            online ? 'bg-success-500' : 'bg-gray-400',
          )}
        />
      )}
    </div>
  )
}
