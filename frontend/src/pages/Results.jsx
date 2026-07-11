import { useState, useRef, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import Navbar from '../components/Navbar'
import api from '../api'

const TIERS = {
  'ELITE FUEL':        { color: 'var(--tier-elite)',     label: 'Elite',     range: '0.80–1.00' },
  'SOLID CHOICE':      { color: 'var(--tier-solid)',     label: 'Solid',     range: '0.50–0.79' },
  'BUDGET COMPROMISE': { color: 'var(--tier-budget)',    label: 'Budget',    range: '0.20–0.49' },
  'USE SPARINGLY':     { color: 'var(--tier-sparingly)', label: 'Sparingly', range: '0.00–0.19' },
  'PROCESSED TRAP':    { color: 'var(--tier-trap)',      label: 'Trap',      range: 'below 0'   },
}

const TIER_ORDER = ['ELITE FUEL', 'SOLID CHOICE', 'BUDGET COMPROMISE', 'USE SPARINGLY', 'PROCESSED TRAP']

const SORT_OPTIONS = [
  { key: 'score',   label: 'Best value score' },
  { key: 'protein', label: 'Protein per serving' },
  { key: 'density', label: 'Protein per calorie' },
  { key: 'cost',    label: 'Cheapest $/g protein' },
]

function sortResults(results, sort) {
  const copy = [...results]
  switch (sort) {
    case 'protein':
      return copy.sort((a, b) => (b.protein_per_100g || 0) - (a.protein_per_100g || 0))
    case 'density':
      return copy.sort((a, b) => {
        const ra = a.calories_per_100g ? (a.protein_per_100g || 0) / a.calories_per_100g : 0
        const rb = b.calories_per_100g ? (b.protein_per_100g || 0) / b.calories_per_100g : 0
        return rb - ra
      })
    case 'cost':
      return copy.sort((a, b) => (a.price_per_protein_gram || 0) - (b.price_per_protein_gram || 0))
    default:
      return copy.sort((a, b) => (b.score || 0) - (a.score || 0))
  }
}

export default function Results() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { results: initialResults = [], query: initialQuery = '', locationLabel = '', zip_code, slugs = [] } = state || {}

  const [results, setResults] = useState(initialResults)
  const [query, setQuery] = useState(initialQuery)
  const [sort, setSort] = useState('score')
  const [selectedTiers, setSelectedTiers] = useState(new Set())
  const [locOpen, setLocOpen] = useState(false)
  const [savedCount, setSavedCount] = useState(0)
  const [searching, setSearching] = useState(false)
  const [pendingItem, setPendingItem] = useState(null)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const locRef = useRef(null)

  const recentLocations = (() => {
    try {
      const raw = localStorage.getItem('bangbuck_recent_locations')
      return raw ? JSON.parse(raw) : []
    } catch { return [] }
  })()

  useEffect(() => {
    function handleClick(e) {
      if (locRef.current && !locRef.current.contains(e.target)) setLocOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const tierCounts = TIER_ORDER.reduce((acc, t) => {
    acc[t] = results.filter(r => r.tier === t).length
    return acc
  }, {})

  const filtered = sortResults(
    selectedTiers.size > 0 ? results.filter(r => selectedTiers.has(r.tier)) : results,
    sort
  )

  async function handleSearch() {
    if (!query.trim()) return
    setSearching(true)
    try {
      const { data } = await api.post('/search', { query: query.trim(), zip_code, slugs })
      setResults(data)
      setSelectedTiers(new Set())
    } catch {
      // keep existing results on failure
    } finally {
      setSearching(false)
    }
  }

  async function handleLoginAndSave(e) {
    e.preventDefault()
    setLoginError('')
    setLoginLoading(true)
    try {
      const { data } = await api.post('/auth/login', { email: loginEmail, password: loginPassword })
      localStorage.setItem('token', data.access_token)
      if (pendingItem !== 'auth') {
        await api.post('/list/items', pendingItem)
        setSavedCount(c => c + 1)
      }
      setPendingItem(null)
      setLoginEmail('')
      setLoginPassword('')
    } catch (err) {
      if (err.response?.status === 401) {
        setLoginError('Invalid email or password.')
      } else {
        setLoginError('Something went wrong. Try again.')
      }
    } finally {
      setLoginLoading(false)
    }
  }

  function toggleTier(tier) {
    setSelectedTiers(prev => {
      const next = new Set(prev)
      if (next.has(tier)) next.delete(tier)
      else next.add(tier)
      return next
    })
  }

  const centerSlot = (
    <div className="flex items-center gap-2">
      {/* Search input */}
      <div
        className="flex-1 flex items-center gap-2 px-[14px] py-[10px] rounded-[12px] border"
        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-accent)' }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
          <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
        </svg>
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSearch()}
          disabled={searching}
          placeholder="Search for a food item…"
          className="flex-1 text-[14px] bg-transparent outline-none placeholder:text-[var(--text-faint)] disabled:opacity-50"
          style={{ color: 'var(--text-primary)' }}
        />
        {searching && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" className="animate-spin" style={{ flexShrink: 0 }}>
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        )}
      </div>

      {/* Location button */}
      <div ref={locRef} style={{ position: 'relative' }}>
        <button
          onClick={() => setLocOpen(o => !o)}
          aria-label="Change location"
          aria-expanded={locOpen}
          className="flex items-center justify-center rounded-[12px] border transition-colors"
          style={{
            width: '42px', height: '42px',
            ...(locOpen
              ? { backgroundColor: 'var(--bg-hover)', borderColor: 'var(--accent)' }
              : { backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-accent)' })
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" />
          </svg>
        </button>
        {locOpen && (
          <div
            className="absolute rounded-[14px] border overflow-hidden pb-2"
            style={{ top: 'calc(100% + 8px)', right: 0, width: '260px', zIndex: 50, backgroundColor: 'var(--surface)', borderColor: 'var(--border-accent)', boxShadow: '0 16px 36px rgba(42,35,86,0.24)' }}
          >
            <p className="text-[11px] font-bold tracking-[0.06em] uppercase px-4 pt-4 pb-2" style={{ color: 'var(--text-faint)' }}>
              SHOPPING NEAR
            </p>
            <button
              className="w-full text-left px-4 py-[11px] text-[13px] font-semibold flex items-center justify-between transition-colors hover:bg-[var(--bg-subtle)]"
              style={{ color: 'var(--text-primary)' }}
              onClick={() => setLocOpen(false)}
            >
              <span className="truncate pr-2">{locationLabel || 'Current location'}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>

            {recentLocations.filter(l => l.zip_code !== zip_code).length > 0 && (
              <>
                <div className="border-t mx-4 my-2" style={{ borderColor: 'var(--bg-hover)' }} />
                <p className="text-[11px] font-bold tracking-[0.06em] uppercase px-4 pt-2 pb-1" style={{ color: 'var(--text-faint)' }}>
                  RECENT
                </p>
                {recentLocations.filter(l => l.zip_code !== zip_code).map(loc => (
                  <button
                    key={loc.zip_code}
                    className="w-full text-left px-4 py-[10px] text-[13px] font-medium flex items-center gap-2 transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-secondary)' }}
                    onClick={() => {
                      setLocOpen(false)
                      navigate('/stores', { state: { stores: loc.stores, lat: loc.lat, lng: loc.lng, zip_code: loc.zip_code, locationLabel: loc.locationLabel } })
                    }}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.6 }}>
                      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" />
                    </svg>
                    <span className="truncate">{loc.locationLabel || loc.zip_code}</span>
                  </button>
                ))}
              </>
            )}

            <div className="border-t mx-4 my-2" style={{ borderColor: 'var(--bg-hover)' }} />
            <button
              className="w-full text-left px-4 py-[11px] text-[13px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
              style={{ color: 'var(--accent)' }}
              onClick={() => { setLocOpen(false); navigate('/') }}
            >
              New location →
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="h-screen flex flex-col" style={{ backgroundColor: 'var(--bg-subtle)' }}>
      <Navbar center={centerSlot} savedCount={savedCount} onLoginClick={() => setPendingItem('auth')} />

      {/* Body: sidebar + main */}
      <div className="flex flex-1 overflow-hidden">

        {/* Sidebar */}
        <aside
          className="w-[300px] shrink-0 border-r overflow-y-auto flex flex-col gap-6 px-[22px] py-6"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          {/* Sort */}
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.06em] mb-3" style={{ color: 'var(--text-faint)' }}>
              SORT BY
            </p>
            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Sort by">
              {SORT_OPTIONS.map(opt => (
                <button
                  key={opt.key}
                  role="radio"
                  aria-checked={sort === opt.key}
                  tabIndex={0}
                  onClick={() => setSort(opt.key)}
                  onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && setSort(opt.key)}
                  className="text-[13px] font-semibold px-[14px] py-[9px] rounded-[10px] text-left transition-colors"
                  style={sort === opt.key
                    ? { backgroundColor: 'var(--chip-active-bg)', color: 'var(--chip-active-text)' }
                    : { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tier filter */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[12px] font-bold uppercase tracking-[0.06em]" style={{ color: 'var(--text-faint)' }}>
                VALUE TIER
              </p>
              {selectedTiers.size > 0 && (
                <button
                  onClick={() => setSelectedTiers(new Set())}
                  className="text-[12px] font-semibold"
                  style={{ color: 'var(--accent)' }}
                >
                  Clear
                </button>
              )}
            </div>

            {results.length > 0 && (
              <div className="flex gap-[2px] h-[9px] rounded-[6px] overflow-hidden mb-3">
                {TIER_ORDER.filter(t => tierCounts[t] > 0).map(t => (
                  <div
                    key={t}
                    className="rounded-sm"
                    style={{ flex: tierCounts[t], backgroundColor: TIERS[t].color }}
                  />
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1">
              <button
                role="checkbox"
                aria-checked={selectedTiers.size === 0}
                aria-label={`All foods, ${results.length} foods${selectedTiers.size === 0 ? ', selected' : ''}`}
                tabIndex={0}
                onClick={() => setSelectedTiers(new Set())}
                onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && setSelectedTiers(new Set())}
                className="flex items-center gap-2 text-[13px] font-semibold px-[11px] py-[9px] rounded-[10px] text-left transition-colors"
                style={selectedTiers.size === 0
                  ? { border: '1px solid var(--accent)', backgroundColor: 'rgba(79,81,168,0.08)', color: 'var(--text-primary)' }
                  : { border: '1px solid transparent', color: 'var(--text-primary)' }
                }
              >
                <span className="flex-1">All foods</span>
                <span style={{ opacity: 0.55, color: 'var(--text-primary)' }}>{results.length}</span>
              </button>

              {TIER_ORDER.filter(t => tierCounts[t] > 0).map(t => {
                const active = selectedTiers.has(t)
                const { color, label } = TIERS[t]
                return (
                  <button
                    key={t}
                    role="checkbox"
                    aria-checked={active}
                    aria-label={`${label}, ${tierCounts[t]} foods${active ? ', selected' : ''}`}
                    tabIndex={0}
                    onClick={() => toggleTier(t)}
                    onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && toggleTier(t)}
                    className="flex items-center gap-2 text-[13px] font-semibold px-[11px] py-[9px] rounded-[10px] text-left transition-colors"
                    style={active
                      ? { border: `1px solid ${color}`, backgroundColor: `${color}1e`, color: 'var(--text-primary)' }
                      : { border: '1px solid transparent', color: 'var(--text-primary)' }
                    }
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <span className="flex-1">{label}</span>
                    <span style={{ opacity: 0.55, color: 'var(--text-primary)' }}>{tierCounts[t]}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Score explainer */}
          <div className="rounded-[14px] border p-4" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}>
            <p className="text-[13px] font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
              What the value score means
            </p>
            <p className="text-[11.5px] leading-[1.5] mb-3" style={{ color: 'var(--text-muted)' }}>
              A 0–1 score balancing protein you get against what you pay — penalised for excess sugar and heavy processing.
            </p>
            <div className="flex flex-col gap-1.5 mb-3">
              {TIER_ORDER.map(t => (
                <div key={t} className="flex items-center justify-between gap-2">
                  <span
                    className="inline-block text-white text-[9px] font-extrabold tracking-[0.02em] px-2 py-[3px] rounded-[7px]"
                    style={{ backgroundColor: TIERS[t].color }}
                  >
                    {TIERS[t].label}
                  </span>
                  <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>{TIERS[t].range}</span>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t" style={{ borderColor: 'var(--bg-hover)' }}>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <strong>Quick read:</strong> aim for ~1g protein per 10–15 cal, and protein higher than sugar.
              </p>
            </div>
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 overflow-y-auto px-7 py-6 pb-10">
          <div className="mb-5">
            <h1 className="text-[20px] font-bold tracking-[-0.02em]" style={{ color: 'var(--text-primary)' }}>
              High-protein picks near {locationLabel || 'you'}
            </h1>
            <p className="text-[13px] mt-1" aria-live="polite" style={{ color: 'var(--text-muted)' }}>
              {selectedTiers.size > 0
                ? `${filtered.length} of ${results.length} foods · ${selectedTiers.size} tier${selectedTiers.size > 1 ? 's' : ''} selected`
                : `${results.length} foods ranked · per 100g`
              }
            </p>
          </div>

          {selectedTiers.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 mb-[18px]">
              <span className="text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>Filtered by</span>
              {[...selectedTiers].map(t => (
                <button
                  key={t}
                  aria-label={`Remove filter ${TIERS[t]?.label}`}
                  tabIndex={0}
                  onClick={() => toggleTier(t)}
                  onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && toggleTier(t)}
                  className="inline-flex items-center gap-[7px] text-[12px] font-semibold px-[10px] py-[5px] rounded-full transition-opacity hover:opacity-70"
                  style={{
                    color: 'var(--text-primary)',
                    backgroundColor: `${TIERS[t]?.color}24`,
                    border: `1px solid ${TIERS[t]?.color}66`,
                  }}
                >
                  <span className="w-[6px] h-[6px] rounded-full shrink-0" style={{ backgroundColor: TIERS[t]?.color }} />
                  {TIERS[t]?.label}
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l6 6M8 2l-6 6" />
                  </svg>
                </button>
              ))}
              <button
                onClick={() => setSelectedTiers(new Set())}
                className="text-[12px] font-semibold"
                style={{ color: 'var(--accent)' }}
              >
                Clear all
              </button>
            </div>
          )}

          {results.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>
              No results found. Try a different search term or select more stores.
            </p>
          ) : filtered.length === 0 ? (
            <div
              className="flex flex-col items-center text-center rounded-[16px] border py-14 px-6"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <div className="w-12 h-12 rounded-full flex items-center justify-center mb-4" style={{ backgroundColor: 'var(--bg-hover)' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
                </svg>
              </div>
              <h3 className="text-[17px] font-bold mb-1" style={{ color: 'var(--text-primary)' }}>No foods in these tiers</h3>
              <p className="mb-4" style={{ color: 'var(--text-muted)' }}>Try selecting different tiers or clearing filters.</p>
              <button
                onClick={() => setSelectedTiers(new Set())}
                className="btn-push btn-push-sm text-[13px] font-bold px-5 py-2.5 rounded-[11px]"
                style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)' }}
              >
                Show all foods
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {filtered.map((r, i) => (
                <ProductCard key={i} result={r} onSave={() => setSavedCount(c => c + 1)} onAuthRequired={setPendingItem} />
              ))}
            </div>
          )}
        </main>
      </div>

      {pendingItem && (
        <div
          className="fixed inset-0 flex items-center justify-center z-50 px-4"
          style={{ backgroundColor: 'rgba(2,8,20,0.55)' }}
          onClick={e => { if (e.target === e.currentTarget) setPendingItem(null) }}
        >
          <div
            className="w-full max-w-sm rounded-[20px] p-8 border"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 16px 36px rgba(2,8,20,0.35)' }}
          >
            <h2 className="text-[24px] font-extrabold tracking-[-0.02em] mb-1" style={{ color: 'var(--text-primary)' }}>
              {pendingItem === 'auth' ? 'Sign in' : 'Sign in to save'}
            </h2>
            <p className="text-[15px] mb-6" style={{ color: 'var(--text-muted)' }}>
              {pendingItem === 'auth'
                ? 'Sign in to save items to your list.'
                : <>Sign in and we'll save <span className="font-semibold" style={{ color: 'var(--accent)' }}>{pendingItem.product_name}</span> to your list.</>}
            </p>
            {loginError && <p className="text-[14px] mb-4" style={{ color: 'var(--danger)' }}>{loginError}</p>}
            <form onSubmit={handleLoginAndSave} className="space-y-3">
              <input
                type="email"
                placeholder="Email"
                value={loginEmail}
                onChange={e => setLoginEmail(e.target.value)}
                required
                autoComplete="email"
                className="w-full px-[14px] py-[13px] rounded-[12px] border text-[15px] outline-none transition-colors focus:border-[var(--accent)] placeholder:text-[var(--text-faint)]"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-accent)', color: 'var(--text-primary)' }}
              />
              <input
                type="password"
                placeholder="Password"
                value={loginPassword}
                onChange={e => setLoginPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="w-full px-[14px] py-[13px] rounded-[12px] border text-[15px] outline-none transition-colors focus:border-[var(--accent)] placeholder:text-[var(--text-faint)]"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-accent)', color: 'var(--text-primary)' }}
              />
              <button
                type="submit"
                disabled={loginLoading}
                className="btn-push w-full py-[14px] rounded-[12px] text-[16px] font-bold disabled:opacity-50"
                style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)' }}
              >
                {loginLoading ? 'Signing in…' : 'Sign In & Save'}
              </button>
            </form>
            <p className="text-[14px] text-center mt-4" style={{ color: 'var(--text-muted)' }}>
              No account?{' '}
              <a href="/register" className="font-semibold hover:underline" style={{ color: 'var(--accent)' }}>Register</a>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
