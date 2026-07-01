import { useState, useEffect } from 'react'

export function useDarkMode() {
  const [dark, setDark] = useState(() => localStorage.getItem('bangbuck_dark') === 'true')

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('bangbuck_dark', String(dark))
  }, [dark])

  // Keep all hook instances in sync — when any instance toggles the html class,
  // MutationObserver notifies all others so props like lightTheme={!dark} update too
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setDark(document.documentElement.classList.contains('dark'))
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  return [dark, setDark]
}
