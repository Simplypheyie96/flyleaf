import { useState } from 'react'
import GlassSurface from '../components/GlassSurface'
import styles from '../components/ThemeToggle.module.css'

/** Two styles of one part of the journal, in words: the keep sheet toggle's
    material, for Settings → Pages. */
export default function PagesToggle<T extends string>({
  label,
  options,
  get,
  set,
}: {
  label: string
  options: { value: T; label: string }[]
  get: () => T
  set: (value: T) => void
}) {
  const [value, setValue] = useState(get)
  return (
    <GlassSurface className={styles.surface}>
      <div className={styles.group} role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={styles.option}
            aria-pressed={value === option.value}
            onClick={() => {
              set(option.value)
              setValue(option.value)
            }}
          >
            <span className={styles.optionLabel}>{option.label}</span>
          </button>
        ))}
      </div>
    </GlassSurface>
  )
}
