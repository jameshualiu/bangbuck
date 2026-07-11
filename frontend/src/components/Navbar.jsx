import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useDarkMode } from '../hooks/useDarkMode'

export function getUserInitials() {
  const token = localStorage.getItem('token')
  if (!token) return 'U'
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    const sub = (payload.sub || '').toUpperCase()
    return sub.slice(0, 2) || 'U'
  } catch {
    return 'U'
  }
}

export default function Navbar({ center, savedCount = 0, onLoginClick }) {
  const navigate = useNavigate()
  const isLoggedIn = !!localStorage.getItem('token')
  const initials = getUserInitials()
  const [avatarOpen, setAvatarOpen] = useState(false)
  const avatarRef = useRef(null)
  const [dark, setDark] = useDarkMode()

  useEffect(() => {
    function handleClick(e) {
      if (avatarRef.current && !avatarRef.current.contains(e.target)) setAvatarOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function logout() {
    localStorage.removeItem('token')
    navigate('/login')
  }

  return (
    <header
      className="sticky top-0 z-[1100] border-b shrink-0 h-14 md:h-[64px]"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', position: 'relative' }}
    >
      <div className="flex items-center h-full px-4 md:px-[26px]">
        {/* Logo */}
        <Link
          to="/"
          className="font-condensed text-[22px] md:text-[24px] font-bold tracking-[0.01em] shrink-0"
          style={{ color: 'var(--text-primary)', textDecoration: 'none' }}
        >
          Bang<span style={{ color: 'var(--accent)' }}>buck</span>
        </Link>

        {/* Optional centered slot (e.g. search bar on /results) */}
        {center && (
          <div
            className="max-md:hidden"
            style={{
              position: 'absolute',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '100%',
              maxWidth: '520px',
            }}
          >
            {center}
          </div>
        )}

        {/* Right cluster */}
        <div className="flex items-center gap-3 md:gap-4 ml-auto shrink-0">
          {!isLoggedIn && (
            <button
              onClick={() => setDark(d => !d)}
              aria-label="Toggle dark mode"
              className="w-[38px] h-[38px] rounded-full flex items-center justify-center transition-colors"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
            >
              {dark ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5"/>
                  <line x1="12" y1="1" x2="12" y2="3"/>
                  <line x1="12" y1="21" x2="12" y2="23"/>
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                  <line x1="1" y1="12" x2="3" y2="12"/>
                  <line x1="21" y1="12" x2="23" y2="12"/>
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                  <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              )}
            </button>
          )}

          <button
            onClick={() => isLoggedIn ? navigate('/list') : (onLoginClick ? onLoginClick() : navigate('/login'))}
            className="btn-push btn-push-sm inline-flex items-center gap-2 h-[38px] px-[16px] rounded-[10px]"
            style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)', fontSize: '14.5px', fontWeight: 700 }}
          >
            Saved
            {savedCount > 0 && (
              <span className="text-[12px] font-bold px-[6px] py-[2px] rounded-full" style={{ backgroundColor: 'color-mix(in srgb, var(--btn-text) 18%, transparent)', color: 'var(--btn-text)' }}>
                {savedCount}
              </span>
            )}
          </button>

          {isLoggedIn ? (
            <div ref={avatarRef} style={{ position: 'relative' }}>
              <button
                onClick={() => setAvatarOpen(o => !o)}
                aria-label="Account menu"
                aria-expanded={avatarOpen}
                className="w-[38px] h-[38px] rounded-full flex items-center justify-center text-[15px] font-bold"
                style={{ background: 'linear-gradient(135deg, var(--accent-light), var(--accent))', color: 'var(--btn-text)' }}
              >
                {initials}
              </button>
              {avatarOpen && (
                <div
                  className="absolute rounded-[14px] border overflow-hidden py-2"
                  style={{
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: '232px',
                    background: 'var(--surface)',
                    borderColor: 'var(--border-accent)',
                    boxShadow: '0 12px 28px rgba(40,36,30,0.16)',
                  }}
                >
                  <button
                    onClick={() => setDark(d => !d)}
                    role="switch"
                    aria-checked={dark}
                    className="w-full flex items-center gap-3 px-[18px] py-[11px] text-[15px] font-semibold transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                    </svg>
                    Dark mode
                    <span
                      className="ml-auto relative inline-block rounded-full transition-colors"
                      style={{ width: '34px', height: '19px', backgroundColor: dark ? 'var(--btn-bg)' : 'var(--bg-hover)' }}
                    >
                      <span
                        className="absolute rounded-full transition-transform"
                        style={{
                          top: '2px',
                          left: '2px',
                          width: '15px',
                          height: '15px',
                          backgroundColor: '#ffffff',
                          transform: dark ? 'translateX(15px)' : 'translateX(0)',
                        }}
                      />
                    </span>
                  </button>
                  <div className="my-2" style={{ height: '1px', background: 'var(--border)' }} />
                  <button
                    onClick={() => { setAvatarOpen(false); logout() }}
                    className="w-full flex items-center gap-3 px-[18px] py-[11px] text-[15px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                      <polyline points="16 17 21 12 16 7"/>
                      <line x1="21" y1="12" x2="9" y2="12"/>
                    </svg>
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : onLoginClick ? (
            <button
              onClick={onLoginClick}
              className="h-[38px] px-[14px] inline-flex items-center rounded-full text-[14.5px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent)' }}
            >
              Sign in
            </button>
          ) : (
            <Link
              to="/login"
              className="h-[38px] px-[14px] inline-flex items-center rounded-full text-[14.5px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent)', textDecoration: 'none' }}
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
