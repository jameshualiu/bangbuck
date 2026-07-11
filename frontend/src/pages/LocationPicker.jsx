import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Map from '../components/Map'
import Navbar from '../components/Navbar'
import api from '../api'
import { useDarkMode } from '../hooks/useDarkMode'
import { useIsMobile } from '../hooks/useIsMobile'

const RADIUS_OPTIONS = [1, 3, 5, 10, 25]

export default function LocationPicker() {
  const [center, setCenter] = useState([40.7128, -74.006])
  const [markerPos, setMarkerPos] = useState(null)
  const [label, setLabel] = useState('')
  const [textInput, setTextInput] = useState('')
  const [radiusIndex, setRadiusIndex] = useState(2) // default 5 mi
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [fitTrigger, setFitTrigger] = useState(0)
  const [sheetOpen, setSheetOpen] = useState(true)
  const [suggestions, setSuggestions] = useState([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [showDropdown, setShowDropdown] = useState(false)
  const [geoLoading, setGeoLoading] = useState(false)
  const [radiusOpen, setRadiusOpen] = useState(false)
  const [dark] = useDarkMode()
  const isMobile = useIsMobile()
  const debounceRef = useRef(null)
  const containerRef = useRef(null)
  const radiusRef = useRef(null)
  const abortRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    function handleMouseDown(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setShowDropdown(false)
        setActiveIndex(-1)
      }
      if (radiusRef.current && !radiusRef.current.contains(e.target)) {
        setRadiusOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      abortRef.current?.abort()
    }
  }, [])

  const radius = RADIUS_OPTIONS[radiusIndex]
  const radiusMeters = radius * 1609.34
  const sliderPct = (radiusIndex / (RADIUS_OPTIONS.length - 1)) * 100
  const sliderTrack = `linear-gradient(to right, var(--btn-bg) 0%, var(--btn-bg) ${sliderPct}%, var(--bg-hover) ${sliderPct}%, var(--bg-hover) 100%)`

  function getRecentLocations() {
    try {
      const raw = localStorage.getItem('bangbuck_recent_locations')
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  }

  function handleFocus() {
    if (textInput.trim().length >= 2) {
      if (suggestions.length) setShowDropdown(true)
      return
    }
    const recents = getRecentLocations()
    if (!recents.length) return
    setSuggestions(
      recents.map(r => ({
        kind: 'recent',
        label: r.locationLabel,
        subtitle: r.zip_code,
        lat: r.lat,
        lng: r.lng,
      }))
    )
    setShowDropdown(true)
  }

  function handleBlur() {
    clearTimeout(debounceRef.current)
    // Delay so a mousedown on a dropdown item fires before the dropdown closes
    setTimeout(() => setShowDropdown(false), 150)
  }

  async function fetchNominatimSuggestions(query) {
    if (abortRef.current) abortRef.current.abort()
    abortRef.current = new AbortController()
    try {
      const params = new URLSearchParams({ q: query, format: 'json', addressdetails: 1, limit: 5 })
      const r = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        headers: { 'User-Agent': 'BangBuck/1.0' },
        signal: abortRef.current.signal,
      })
      const results = await r.json()
      if (!results.length) { setShowDropdown(false); return }
      setSuggestions(
        results.map(res => ({
          kind: 'nominatim',
          label: res.display_name.split(',').slice(0, 2).join(',').trim(),
          subtitle: [res.type, res.address?.state || res.address?.country]
            .filter(Boolean)
            .join(' · '),
          lat: parseFloat(res.lat),
          lng: parseFloat(res.lon),
        }))
      )
      setShowDropdown(true)
    } catch (err) {
      if (err.name !== 'AbortError') setShowDropdown(false)
    }
  }

  function handleInputChange(e) {
    const val = e.target.value
    setTextInput(val)
    setActiveIndex(-1)

    clearTimeout(debounceRef.current)

    if (val.trim().length < 2) {
      const recents = getRecentLocations()
      if (recents.length) {
        setSuggestions(
          recents.map(r => ({
            kind: 'recent',
            label: r.locationLabel,
            subtitle: r.zip_code,
            lat: r.lat,
            lng: r.lng,
          }))
        )
        setShowDropdown(true)
      } else {
        setShowDropdown(false)
      }
      return
    }

    debounceRef.current = setTimeout(() => {
      fetchNominatimSuggestions(val.trim())
    }, 350)
  }

  function handleSelectSuggestion(suggestion) {
    setTextInput(suggestion.label)
    setLabel(suggestion.label)   // keeps handleFindStores from re-geocoding
    if (suggestion.lat != null && suggestion.lng != null) {
      setMarkerPos([suggestion.lat, suggestion.lng])
      setCenter([suggestion.lat, suggestion.lng])
    }
    setShowDropdown(false)
    setActiveIndex(-1)
    setSuggestions([])
  }

  function handleKeyDown(e) {
    if (!showDropdown || !suggestions.length) {
      if (e.key === 'Enter') handleFindStores()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex(i => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex(i => (i - 1 + suggestions.length) % suggestions.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (activeIndex >= 0) {
        handleSelectSuggestion(suggestions[activeIndex])
      } else {
        handleFindStores()
      }
    } else if (e.key === 'Escape') {
      setShowDropdown(false)
      setActiveIndex(-1)
    }
  }

  async function reverseGeocode(lat, lng) {
    try {
      const params = new URLSearchParams({ lat, lon: lng, format: 'json', zoom: 14 })
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
        headers: { 'User-Agent': 'BangBuck/1.0' },
      })
      const data = await r.json()
      const a = data.address || {}
      return a.neighbourhood || a.suburb || a.city_district || a.city || a.town || ''
    } catch {
      return ''
    }
  }

  async function handleMapClick({ lat, lng }) {
    setMarkerPos([lat, lng])
    const lbl = await reverseGeocode(lat, lng)
    setLabel(lbl)
    if (lbl) setTextInput(lbl)
  }

  async function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.')
      return
    }
    setGeoLoading(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      async ({ coords: { latitude: lat, longitude: lng } }) => {
        setMarkerPos([lat, lng])
        setCenter([lat, lng])
        const lbl = await reverseGeocode(lat, lng)
        setLabel(lbl)
        if (lbl) setTextInput(lbl)
        setShowDropdown(false)
        setActiveIndex(-1)
        setSuggestions([])
        setGeoLoading(false)
      },
      (err) => {
        const messages = {
          1: 'Location access denied. Type an address instead.',
          2: 'Could not get your location. Type an address instead.',
          3: 'Location request timed out. Type an address instead.',
        }
        setError(messages[err.code] || 'Could not get your location.')
        setGeoLoading(false)
      },
      { timeout: 10000 }
    )
  }

  async function handleFindStores() {
    setError('')
    setLoading(true)
    try {
      let lat, lng
      if (markerPos && textInput.trim() === label) {
        // Pin was placed by clicking the map and text wasn't changed — use exact pin coords
        ;[lat, lng] = markerPos
      } else if (textInput.trim()) {
        // User typed a location manually — geocode it
        const params = new URLSearchParams({ q: textInput.trim(), format: 'json', limit: 1 })
        const r = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
          headers: { 'User-Agent': 'BangBuck/1.0' },
        })
        const results = await r.json()
        if (!results.length) {
          setError('Location not found. Try a different search.')
          return
        }
        lat = parseFloat(results[0].lat)
        lng = parseFloat(results[0].lon)
        setCenter([lat, lng])
        setMarkerPos([lat, lng])
      } else {
        setError('Click the map or type a location to get started.')
        return
      }

      // Fly the map so the search radius is centered on screen while stores load
      setFitTrigger(t => t + 1)

      const zipParams = new URLSearchParams({ lat, lon: lng, format: 'json' })
      const zipResp = await fetch(`https://nominatim.openstreetmap.org/reverse?${zipParams}`, {
        headers: { 'User-Agent': 'BangBuck/1.0' },
      })
      const zipData = await zipResp.json()
      const zip_code = zipData.address?.postcode || '10001'

      const { data: stores } = await api.post('/stores/find', { lat, lng, zip_code, radius_miles: radius })
      if (!stores.length) {
        setError(`No stores found within ${radius} miles.`)
        return
      }

      navigate('/stores', {
        state: { stores, lat, lng, zip_code, locationLabel: textInput.trim() || label },
      })
    } catch (err) {
      setError('Failed to find stores. Try again.')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // Shared between the navbar slot (desktop) and the bottom sheet (mobile);
  // only one renders at a time, so the refs and ids stay unique
  function renderLocationField(compact = false) {
    return (
      <div ref={containerRef} className="relative">
        <div
          className={`flex items-center gap-[10px] rounded-[12px] border ${compact ? 'px-3 py-[8px]' : 'px-[14px] py-[13px]'}`}
          style={{ background: 'var(--surface)', borderColor: showDropdown ? 'var(--accent)' : 'var(--border-accent)' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
            <path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z" stroke="var(--accent-light)" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="12" cy="10" r="2.4" stroke="var(--accent-light)" strokeWidth="2" />
          </svg>
          <input
            role="combobox"
            aria-expanded={showDropdown && suggestions.length > 0}
            aria-autocomplete="list"
            aria-controls="location-suggestions"
            aria-activedescendant={activeIndex >= 0 ? `suggestion-${activeIndex}` : undefined}
            type="text"
            placeholder="Address, neighborhood, or ZIP"
            value={textInput}
            onChange={handleInputChange}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            className="flex-1 min-w-0 text-[15px] bg-transparent outline-none placeholder:text-[var(--text-faint)]"
            style={{ color: 'var(--text-primary)' }}
          />
          <div style={{ width: 1, height: 18, background: 'var(--border)', flexShrink: 0 }} />
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={geoLoading}
            aria-label="Use my current location"
            style={{
              flexShrink: 0,
              padding: '6px 8px',
              background: 'none',
              border: 'none',
              cursor: geoLoading ? 'not-allowed' : 'pointer',
              opacity: geoLoading ? 0.6 : 1,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {geoLoading ? (
              <svg
                width="16" height="16" viewBox="0 0 24 24" fill="none"
                className="animate-spin"
                style={{ color: 'var(--accent)' }}
              >
                <circle
                  cx="12" cy="12" r="9"
                  stroke="currentColor" strokeWidth="2"
                  strokeDasharray="28 56" strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ color: 'var(--accent)' }}>
                <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M12 2v3M12 19v3M2 12h3M19 12h3"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        </div>

        {/* Autocomplete dropdown */}
        {showDropdown && suggestions.length > 0 && (
          <div
            id="location-suggestions"
            role="listbox"
            className="absolute left-0 right-0 rounded-[12px] overflow-hidden z-50"
            style={{
              top: 'calc(100% + 6px)',
              background: 'var(--surface)',
              border: '1px solid var(--border-accent)',
              boxShadow: '0 8px 24px rgba(40,36,30,0.10)',
            }}
          >
            {suggestions[0]?.kind === 'recent' && (
              <div
                className="px-[14px] pt-[8px] pb-[4px] text-[12px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                Recent
              </div>
            )}

            {suggestions.map((s, i) => (
              <div
                key={i}
                id={`suggestion-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={() => handleSelectSuggestion(s)}
                className="flex items-start gap-[10px] px-[14px] py-[10px] cursor-pointer"
                style={{
                  borderBottom: i < suggestions.length - 1 ? '1px solid var(--border)' : 'none',
                  backgroundColor: i === activeIndex ? 'var(--bg-subtle)' : 'var(--surface)',
                }}
              >
                {s.kind === 'recent' ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" style={{ marginTop: 2, flexShrink: 0 }}>
                    <path d="M12 8v4l3 3" stroke="var(--text-faint)" strokeWidth="2" strokeLinecap="round" />
                    <circle cx="12" cy="12" r="9" stroke="var(--text-faint)" strokeWidth="2" />
                  </svg>
                ) : (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" style={{ marginTop: 2, flexShrink: 0 }}>
                    <path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z" stroke="var(--text-faint)" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                )}
                <div>
                  <div className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {s.label}
                  </div>
                  {s.subtitle && (
                    <div className="text-[12px] mt-[1px]" style={{ color: 'var(--text-muted)' }}>
                      {s.subtitle}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {suggestions[0]?.kind === 'nominatim' && (
              <div
                className="px-[12px] py-[6px] text-[11px] text-right"
                style={{ color: 'var(--text-faint)', backgroundColor: 'var(--bg-subtle)', borderTop: '1px solid var(--border)' }}
              >
                Powered by OpenStreetMap
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  // Desktop: search lives in the navbar, like the Results page
  const centerSlot = (
    <div className="flex items-center gap-2">
      <div className="flex-1 min-w-0">{renderLocationField(true)}</div>

      {/* Radius dropdown */}
      <div ref={radiusRef} className="relative shrink-0">
        <button
          onClick={() => setRadiusOpen(o => !o)}
          aria-expanded={radiusOpen}
          aria-label="Search radius"
          className="flex items-center gap-[6px] rounded-[12px] border px-3 py-[10px] text-[14px] font-semibold transition-colors"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-accent)', color: 'var(--text-primary)' }}
        >
          {radius} mi
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        {radiusOpen && (
          <div
            className="absolute right-0 rounded-[12px] border overflow-hidden py-[6px] z-50"
            style={{ top: 'calc(100% + 6px)', width: '140px', background: 'var(--surface)', borderColor: 'var(--border-accent)', boxShadow: '0 8px 24px rgba(40,36,30,0.10)' }}
          >
            {RADIUS_OPTIONS.map((r, i) => (
              <button
                key={r}
                onClick={() => { setRadiusIndex(i); setRadiusOpen(false) }}
                className="w-full text-left px-4 py-[9px] text-[14px] transition-colors hover:bg-[var(--bg-subtle)]"
                style={{ color: i === radiusIndex ? 'var(--accent)' : 'var(--text-secondary)', fontWeight: i === radiusIndex ? 700 : 500 }}
              >
                {r} mi radius
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={handleFindStores}
        disabled={loading}
        className="btn-push btn-push-sm shrink-0 px-4 py-[10px] rounded-[10px] text-[14px] font-bold disabled:opacity-50"
        style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)' }}
      >
        {loading ? 'Finding…' : 'Find Stores'}
      </button>
    </div>
  )

  return (
    <div className="h-screen flex flex-col" style={{ backgroundColor: 'var(--bg)' }}>
      <Navbar centerWide={isMobile ? undefined : centerSlot} />

      {/* Body */}
      <div className="relative flex-1 overflow-hidden">

        {/* Map pane */}
        <div className="absolute inset-0 overflow-hidden">
          <Map
            center={center}
            markerPos={markerPos}
            onMapClick={loading ? null : handleMapClick}
            lightTheme={!dark}
            radiusMeters={markerPos ? radiusMeters : 0}
            fitTrigger={fitTrigger}
            className="w-full h-full"
            style={{ borderRadius: 0 }}
          />
          {loading && (
            <div className="absolute inset-0 z-[500]" style={{ cursor: 'not-allowed' }} />
          )}
          {/* Radius label chip */}
          <div
            className="max-md:hidden absolute left-[18px] bottom-[18px] z-[400] text-[12px] px-[10px] py-[6px] rounded-[8px]"
            style={{
              fontFamily: "'SF Mono', ui-monospace, monospace",
              color: 'var(--map-chip-text)',
              backgroundColor: 'var(--map-chip-bg)',
            }}
          >
            {radius} mi radius{label ? ` · ${label}` : ''}
          </div>

          {/* First-run hint / error chip (desktop — the mobile sheet has its own) */}
          {!isMobile && (error ? (
            <div
              className="absolute left-1/2 top-5 -translate-x-1/2 z-[600] rounded-[12px] px-5 py-3 text-[14px] font-semibold text-center"
              style={{ backgroundColor: 'var(--map-chip-bg)', color: 'var(--danger)', backdropFilter: 'blur(6px)', boxShadow: '0 8px 24px rgba(40,36,30,0.14)' }}
            >
              {error}
            </div>
          ) : !markerPos ? (
            <div
              className="absolute left-1/2 top-5 -translate-x-1/2 z-[600] rounded-[12px] px-5 py-3 text-center whitespace-nowrap"
              style={{ backgroundColor: 'var(--map-chip-bg)', backdropFilter: 'blur(6px)', boxShadow: '0 8px 24px rgba(40,36,30,0.14)' }}
            >
              <p className="text-[15px] font-bold" style={{ color: 'var(--map-chip-text)' }}>Find the best protein value</p>
              <p className="text-[13px] mt-[2px] opacity-75" style={{ color: 'var(--map-chip-text)' }}>Drop a pin or search your neighborhood</p>
            </div>
          ) : null)}
        </div>

        {/* Bottom sheet (mobile only) — desktop search lives in the navbar */}
        {isMobile && (
        <div
          className={`absolute z-[1000] bottom-0 left-0 right-0 rounded-t-[20px] border-t px-5 pb-8 overflow-y-auto transition-[max-height] duration-300
            ${sheetOpen ? 'max-h-[60vh]' : 'max-h-[116px] overflow-hidden'}`}
          style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', boxShadow: '0 0 32px rgba(40,36,30,0.20)' }}
        >
          {/* Drag handle */}
          <button
            type="button"
            onClick={() => setSheetOpen(o => !o)}
            aria-expanded={sheetOpen}
            aria-label={sheetOpen ? 'Collapse panel' : 'Expand panel'}
            className="w-full flex justify-center pt-3 pb-2"
          >
            <span className="w-10 h-[5px] rounded-full" style={{ backgroundColor: 'var(--border-accent)' }} />
          </button>
          <h1 className="text-[24px] font-bold tracking-[-0.02em]" style={{ color: 'var(--text-primary)' }}>
            Find the best protein value
          </h1>
          <p className="text-[15px] mt-[6px] mb-[26px]" style={{ color: 'var(--text-muted)' }}>
            Drop a pin or search your neighborhood
          </p>

          {/* Location field */}
          <label className="block text-[13px] font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>
            Location
          </label>
          {renderLocationField(false)}

          {/* Radius slider */}
          <div className="flex items-baseline justify-between mt-7 mb-3">
            <span className="text-[14px]" style={{ color: 'var(--text-muted)' }}>Search radius</span>
            <span className="text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>{radius} mi</span>
          </div>
          <input
            type="range"
            min="0"
            max={RADIUS_OPTIONS.length - 1}
            step="1"
            value={radiusIndex}
            onChange={e => setRadiusIndex(Number(e.target.value))}
            className="w-full"
            style={{ background: sliderTrack }}
          />
          <div className="flex justify-between mt-[9px]">
            {RADIUS_OPTIONS.map((r, i) => (
              <span
                key={r}
                className="text-[12px] font-medium cursor-pointer"
                style={{ color: i === radiusIndex ? 'var(--accent)' : 'var(--text-faint)' }}
                onClick={() => setRadiusIndex(i)}
              >
                {r} mi
              </span>
            ))}
          </div>

          {/* Error */}
          {error && (
            <p className="text-[14px] mt-4" style={{ color: 'var(--danger)' }}>{error}</p>
          )}

          {/* CTA */}
          <button
            onClick={handleFindStores}
            disabled={loading}
            className="btn-push w-full mt-8 py-[15px] rounded-[12px] text-[16px] font-bold disabled:opacity-50"
            style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)' }}
          >
            {loading ? 'Finding stores…' : 'Find Stores →'}
          </button>
        </div>
        )}
      </div>
    </div>
  )
}
