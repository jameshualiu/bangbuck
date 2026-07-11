import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import api from '../api'

const TIER_COLORS = {
  'ELITE FUEL':        'var(--tier-elite)',
  'SOLID CHOICE':      'var(--tier-solid)',
  'BUDGET COMPROMISE': 'var(--tier-budget)',
  'USE SPARINGLY':     'var(--tier-sparingly)',
  'PROCESSED TRAP':    'var(--tier-trap)',
}

export default function ShoppingList() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    api.get('/list/items')
      .then(r => setItems(r.data))
      .catch(err => {
        if (err.response?.status === 401) navigate('/login')
      })
      .finally(() => setLoading(false))
  }, [])

  async function handleDelete(id) {
    await api.delete(`/list/items/${id}`)
    setItems(prev => prev.filter(i => i.id !== id))
  }

  const total = items.reduce((sum, i) => sum + (i.price || 0), 0)

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg)' }}>
      <Navbar />
      <div className="px-7 py-8 max-w-2xl mx-auto">

        {/* Heading */}
        <div className="flex items-end justify-between mb-6">
          <div>
            <button
              onClick={() => navigate(-1)}
              className="text-[14px] font-medium mb-[10px] transition-opacity hover:opacity-70"
              style={{ color: 'var(--text-muted)', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            >
              ← Back to results
            </button>
            <h1 className="text-[26px] font-bold tracking-[-0.02em]" style={{ color: 'var(--text-primary)' }}>
              Saved List
            </h1>
            <p className="text-[14px] mt-1" style={{ color: 'var(--text-muted)' }}>
              {items.length} saved items
            </p>
          </div>
          {items.length > 0 && (
            <div className="text-right">
              <p className="text-[12px]" style={{ color: 'var(--text-faint)' }}>Cart total</p>
              <p className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>
                ${total.toFixed(2)}
              </p>
            </div>
          )}
        </div>

        {loading && <p style={{ color: 'var(--text-muted)' }}>Loading…</p>}

        {!loading && items.length === 0 && (
          <div className="text-center py-16">
            <p className="text-[15px] mb-4" style={{ color: 'var(--text-muted)' }}>Your list is empty.</p>
            <button
              onClick={() => navigate('/')}
              className="btn-push px-6 py-3 rounded-[12px] text-[15px] font-bold"
              style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)' }}
            >
              Find foods →
            </button>
          </div>
        )}

        <div className="flex flex-col gap-[10px]">
          {items.map(item => (
            <div
              key={item.id}
              className="rounded-[14px] border p-[14px] flex items-start gap-3"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 1px 3px rgba(40,36,30,0.06)' }}
            >
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-[15px] leading-[1.3]" style={{ color: 'var(--text-primary)' }}>
                  {item.product_name.length > 55 ? item.product_name.slice(0, 55) + '…' : item.product_name}
                </p>
                <p className="text-[13px] mt-[3px]" style={{ color: 'var(--text-muted)' }}>{item.store_name}</p>
                {item.price != null && (
                  <p className="text-[14px] font-semibold mt-[5px]" style={{ color: 'var(--text-secondary)' }}>
                    ${item.price.toFixed(2)}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                {item.tier && (
                  <span
                    className="text-[10.5px] font-extrabold tracking-[0.02em] px-2 py-1 rounded-[7px]"
                    style={{ backgroundColor: TIER_COLORS[item.tier] || 'var(--text-muted)', color: 'var(--surface)' }}
                  >
                    {item.tier}
                  </span>
                )}
                <button
                  onClick={() => handleDelete(item.id)}
                  className="text-[13px] transition-opacity hover:opacity-70"
                  style={{ color: 'var(--text-faint)' }}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
