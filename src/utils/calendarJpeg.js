const COLORS = {
  M: { bg: '#fef3c7', border: '#fcd34d', text: '#78350f' },
  S: { bg: '#bfdbfe', border: '#60a5fa', text: '#1e3a8a' },
  N: { bg: '#312e81', border: '#312e81', text: '#ffffff' },
  CA: { bg: '#d1fae5', border: '#6ee7b7', text: '#064e3b' },
  RT: { bg: '#fae8ff', border: '#f0abfc', text: '#701a75' },
  R: { bg: '#e2e8f0', border: '#cbd5e1', text: '#64748b' },
}
const WEEKEND = { bg: '#e2e8f0', border: '#cbd5e1', text: '#94a3b8' }
const EMPTY = { bg: '#ffffff', border: '#e2e8f0', text: '#475569' }
const WEEKDAY_LETTER = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
]
const LEGEND = [
  ['M', 'Morning'],
  ['S', 'Evening'],
  ['N', 'Night'],
  ['CA', 'Annual leave'],
  ['RT', 'RTT'],
  ['R', 'Rest'],
]

const isoDay = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

const isoWeek = (date) => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7)
}

export function downloadCalendarJpeg({ year, schedule }) {
  const S = 2
  const margin = 24
  const labelW = 56
  const cellW = 30
  const cellH = 30
  const gap = 2
  const monthRowH = 26 + cellH + 12
  const titleH = 54
  const legendH = 40
  const width = margin * 2 + labelW + 31 * (cellW + gap)
  const height = margin * 2 + titleH + legendH + 12 * monthRowH + 6

  const canvas = document.createElement('canvas')
  canvas.width = width * S
  canvas.height = height * S
  const ctx = canvas.getContext('2d')
  ctx.scale(S, S)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 22px sans-serif'
  ctx.fillText(`Work calendar ${year}`, margin, margin + 14)

  const counts = { M: 0, S: 0, N: 0, CA: 0, RT: 0, R: 0 }
  Object.entries(schedule || {}).forEach(([k, v]) => {
    if (String(k).startsWith(`${year}-`) && counts[v] !== undefined) counts[v] += 1
  })

  let lx = margin
  const ly = margin + titleH - 8
  ctx.font = 'bold 11px sans-serif'
  LEGEND.forEach(([code, label]) => {
    const c = COLORS[code]
    ctx.fillStyle = c.bg
    ctx.fillRect(lx, ly - 6, 12, 12)
    ctx.strokeStyle = c.border
    ctx.lineWidth = 1
    ctx.strokeRect(lx + 0.5, ly - 5.5, 11, 11)
    ctx.fillStyle = c.text
    ctx.font = 'bold 9px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(code, lx + 6, ly + 0.5)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#334155'
    ctx.font = '11px sans-serif'
    const text = `${label} (${counts[code] || 0})`
    ctx.fillText(text, lx + 18, ly + 0.5)
    lx += 18 + ctx.measureText(text).width + 18
  })

  const now = new Date()
  const todayIso = isoDay(now.getFullYear(), now.getMonth(), now.getDate())

  let y = margin + titleH + legendH
  for (let m = 0; m < 12; m += 1) {
    const days = new Date(year, m + 1, 0).getDate()
    ctx.fillStyle = '#475569'
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(MONTHS[m], margin, y + 14)

    const x0 = margin + labelW
    for (let day = 1; day <= days; day += 1) {
      const x = x0 + (day - 1) * (cellW + gap)
      const d = new Date(year, m, day)
      const dow = d.getDay()
      if (day === 1 || dow === 1) {
        ctx.fillStyle = '#334155'
        ctx.font = 'bold 11px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(`S${isoWeek(d)}`, x + cellW / 2, y + 6)
      }
      ctx.fillStyle = '#94a3b8'
      ctx.font = 'bold 9px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(WEEKDAY_LETTER[dow], x + cellW / 2, y + 17)
    }

    for (let day = 1; day <= days; day += 1) {
      const x = x0 + (day - 1) * (cellW + gap)
      const iso = isoDay(year, m, day)
      const code = (schedule || {})[iso] || ''
      const weekend = [0, 6].includes(new Date(year, m, day).getDay())
      const c = code ? COLORS[code] || EMPTY : weekend ? WEEKEND : EMPTY
      const top = y + 26
      ctx.fillStyle = c.bg
      ctx.fillRect(x, top, cellW, cellH)
      ctx.strokeStyle = c.border
      ctx.lineWidth = 1
      ctx.strokeRect(x + 0.5, top + 0.5, cellW - 1, cellH - 1)
      ctx.fillStyle = iso === todayIso ? '#dc2626' : c.text
      ctx.font = 'bold 10px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(String(day), x + cellW / 2, top + 10)
      if (code && code !== 'R') {
        ctx.fillStyle = c.text
        ctx.font = 'bold 9px sans-serif'
        ctx.fillText(code, x + cellW / 2, top + 21)
      }
      if (iso === todayIso) {
        ctx.strokeStyle = '#dc2626'
        ctx.lineWidth = 2
        ctx.strokeRect(x + 1.5, top + 1.5, cellW - 3, cellH - 3)
        ctx.lineWidth = 1
      }
    }
    y += monthRowH
  }

  canvas.toBlob(
    (blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `work-calendar-${year}.jpg`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    },
    'image/jpeg',
    0.92
  )
}
