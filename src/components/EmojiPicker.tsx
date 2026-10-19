import { useEffect, useRef, useState } from 'react'

interface Props {
  onSelect: (emoji: string) => void
  onClose: () => void
}

const EMOJI_CATEGORIES = {
  Smileys: ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇',
    '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚',
    '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥸',
    '🤩', '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️',
    '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡',
    '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓',
    '🤗', '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬', '🙄',
    '😯', '😦', '😧', '😮', '😲', '🥱', '😴', '🤤', '😪', '😵'],
  Gestures: ['👍', '👎', '👌', '🤌', '🤏', '✌️', '🤞', '🤟', '🤘', '🤙',
    '👈', '👉', '👆', '👇', '☝️', '👋', '🤚', '🖐️', '✋', '🖖',
    '👏', '🙌', '🤝', '🙏', '✍️', '💪', '🦾', '🦿', '🦵', '🦶'],
  Hearts: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔',
    '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟', '♥️'],
  Party: ['🎉', '🎊', '🎈', '🎁', '🎂', '🍰', '🧁', '🎀', '🔥', '⭐',
    '🌟', '✨', '⚡', '💫', '🎯', '🏆', '🥇', '🏅', '👑', '💎'],
  Animals: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯',
    '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐦', '🦆', '🦉'],
  Food: ['🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍈',
    '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅', '🍆', '🥑', '🥦',
    '☕', '🍵', '🍺', '🍷', '🥂', '🍽️', '🍴', '🥡', '🍔', '🍕'],
}

const TAB_EMOJIS = ['😀', '👍', '❤️', '🎉', '🐶', '🍎']

export default function EmojiPicker({ onSelect, onClose }: Props) {
  const [category, setCategory] = useState<keyof typeof EMOJI_CATEGORIES>('Smileys')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose()
      }
    }
    setTimeout(() => document.addEventListener('mousedown', handleClick), 0)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [onClose])

  const categoryNames = Object.keys(EMOJI_CATEGORIES) as (keyof typeof EMOJI_CATEGORIES)[]

  return (
    <div ref={ref} className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 w-72 overflow-hidden animate-slide-up">
      <div className="flex border-b border-gray-200 dark:border-gray-700">
        {categoryNames.map((cat, i) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`flex-1 py-2 text-lg transition-colors ${
              category === cat
                ? 'bg-gray-100 dark:bg-gray-700 border-b-2 border-primary-500'
                : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'
            }`}
            title={cat}
          >
            {TAB_EMOJIS[i]}
          </button>
        ))}
      </div>
      <div className="h-48 overflow-y-auto scrollbar-thin p-2 grid grid-cols-8 gap-0.5">
        {EMOJI_CATEGORIES[category].map((emoji, i) => (
          <button
            key={`${emoji}-${i}`}
            onClick={() => onSelect(emoji)}
            className="text-xl hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg p-1 transition-colors hover:scale-125"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  )
}
