import { useMemo, useState } from 'react'
import { useApp } from '../context/AppContext'
import TrfxLink from '../components/TrfxLink'
import { downloadToiletPrimePdf, printToiletPrimePdf } from '../utils/toiletPrimePdf'
import {
  getCategoryColor,
  getCategoryLabel,
  getZoneColor,
  cleanShortValue,
  cleanTaskText,
  priorityToken,
} from '../utils/helpers'
import {
  CheckCircle2,
  RotateCcw,
  Pause,
  Play,
  FileText,
  ListChecks,
  X,
  ClipboardList,
  StickyNote,
  ChevronDown,
  ChevronRight,
  History,
  BarChart3,
  Toilet,
  Download,
  Printer,
  Trash2,
  Plus,
} from 'lucide-react'

const ATA_COLORS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#ca8a04',
  '#4f46e5',
  '#dc2626',
  '#65a30d',
  '#9333ea',
  '#0d9488',
  '#ea580c',
  '#475569',
  '#be185d',
  '#1d4ed8',
]

const formatChargeDate = (iso) => {
  if (!iso) return ''
  const d = new Date(`${iso}T12:00:00`)
  if (isNaN(d)) return iso
  const s = d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const shortDate = (iso) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '')
}

const monthLabelOf = (key) => {
  const d = new Date(`${key}-01T12:00:00`)
  return isNaN(d)
    ? key
    : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

const statusPill = (status) =>
  status === 'ACTV'
    ? 'bg-green-100 text-green-700'
    : status === 'PAUSE'
    ? 'bg-amber-100 text-amber-700'
    : status === 'COMPLETE'
    ? 'bg-green-800 text-white'
    : 'bg-slate-100 text-slate-700'

export default function MaCharge() {
  const { charge, chargeHistory, ataStats, updateChargeTask, updateChargeTasks, reclassifyAtaTask, removeChargeHistoryEntry, removeAtaTask, activeProfile, toiletPrimes, addToiletPrime, updateToiletPrime, removeToiletPrime } = useApp()
  const [descTask, setDescTask] = useState(null)
  const [openNoteId, setOpenNoteId] = useState(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [openHistory, setOpenHistory] = useState([])

  const tasks = useMemo(
    () => (charge && Array.isArray(charge.tasks) ? charge.tasks : []),
    [charge]
  )

  const groups = useMemo(() => {
    const byBlock = {}
    tasks.forEach((t) => {
      const b = t.taskType || 'AUTRE'
      const z = t.workArea || 'Other'
      if (!byBlock[b]) byBlock[b] = {}
      if (!byBlock[b][z]) byBlock[b][z] = []
      byBlock[b][z].push(t)
    })
    return Object.entries(byBlock)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([block, zones]) => ({
        block,
        zones: Object.entries(zones)
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([zone, list]) => ({
            zone,
            tasks: [...list].sort((x, y) => Number(x.seq) - Number(y.seq)),
          })),
      }))
  }, [tasks])

  const done = tasks.filter((t) => t.mtxStatus === 'COMPLETE').length
  const paused = tasks.filter((t) => t.mtxStatus === 'PAUSE').length
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0

  // Statistiques cumulées par ATA (archive annuelle, sauvegardée dans le profil)
  const statsYears = useMemo(() => {
    const ys = new Set(Object.keys(ataStats || {}))
    ys.add(String(new Date().getFullYear()))
    return [...ys].sort((a, b) => b.localeCompare(a))
  }, [ataStats])

  const [statsYear, setStatsYear] = useState(() => String(new Date().getFullYear()))

  const yearLists = useMemo(() => {
    const y = (ataStats && ataStats[statsYear]) || {}
    return Object.entries(y)
      .map(([ata, list]) => ({
        ata,
        tasks: (Array.isArray(list) ? list : []).map((t) => ({ ...t, _ata: ata })),
      }))
      .filter((g) => g.tasks.length > 0)
      .sort((a, b) => b.tasks.length - a.tasks.length)
  }, [ataStats, statsYear])

  const yearDone = yearLists.reduce((n, g) => n + g.tasks.length, 0)

  const chartSlices = useMemo(() => {
    if (yearLists.length <= 9) return yearLists
    const top = yearLists.slice(0, 8)
    const rest = yearLists.slice(8)
    return [
      ...top,
      { ata: '', other: true, tasks: rest.flatMap((g) => g.tasks) },
    ]
  }, [yearLists])

  const [ataPopup, setAtaPopup] = useState(null)
  const [slotDrafts, setSlotDrafts] = useState({})

  const draftKeyOf = (t) =>
    [t._ata || '', t.seq ?? '', t.description || '', t.workArea || '', t.taskBarcode || ''].join(
      '|'
    )

  const assignSlot = (task, value) => {
    const slot = String(value || '').trim()
    if (!slot) return
    reclassifyAtaTask(statsYear, task._ata || '', task, slot)
    const dk = draftKeyOf(task)
    setSlotDrafts((prev) => {
      if (!(dk in prev)) return prev
      const next = { ...prev }
      delete next[dk]
      return next
    })
    setAtaPopup((prev) => {
      if (!prev) return prev
      const same = (s) =>
        String(s.seq ?? '') === String(task.seq ?? '') &&
        String(s.description || '') === String(task.description || '') &&
        String(s.workArea || '') === String(task.workArea || '')
      const remaining = prev.tasks.filter((x) => !same(x))
      return remaining.length ? { ...prev, tasks: remaining } : null
    })
  }

  const ataLabel = (ata) => (ata ? (/^\d{2}$/.test(ata) ? `ATA ${ata}` : ata) : 'No slot')

  const removeStatLine = (t) => {
    if (
      !window.confirm(
        `Remove this line from the ${statsYear} ATA stats?\n\n${t.description || ''}`
      )
    )
      return
    removeAtaTask(statsYear, t._ata || '', t)
    setAtaPopup((prev) => {
      if (!prev) return prev
      const k = draftKeyOf(t)
      const remaining = prev.tasks.filter((x) => draftKeyOf(x) !== k)
      return remaining.length ? { ...prev, tasks: remaining } : null
    })
  }

  const openAtaPopup = (s) => {
    setSlotDrafts({})
    setAtaPopup({
      label: s.other ? 'Other ATAs' : ataLabel(s.ata),
      tasks: s.tasks,
      other: !!s.other,
    })
  }

  const [tab, setTab] = useState('tasks')
  const [primeYear, setPrimeYear] = useState(() => String(new Date().getFullYear()))
  const primeKeyFor = (c, t) =>
    [
      c?.date || '',
      c?.aircraft || '',
      t.seq ?? '',
      t.description || '',
      t.workArea || '',
    ].join('|')

  const primeKeys = useMemo(
    () => new Set((toiletPrimes || []).map((r) => r.key).filter(Boolean)),
    [toiletPrimes]
  )

  const requestPrimeFrom = (c, t) => {
    if (!c || !t) return
    const key = primeKeyFor(c, t)
    if (primeKeys.has(key)) return
    addToiletPrime({
      id: `tp-${key}`,
      key,
      createdAt: new Date().toISOString(),
      date: c.date || new Date().toISOString().slice(0, 10),
      aircraft: c.aircraft || '',
      teamName: c.teamName || '',
      seq: t.seq ?? '',
      description: t.description || '',
      taskBarcode: t.taskBarcode || '',
      workArea: t.workArea || '',
      visitType: '',
    })
    openPrimeMonth(c.date)
  }

  const requestPrime = (t) => requestPrimeFrom(charge, t)

  const deleteArchived = (h, i) => {
    const label = [formatChargeDate(h.date), h.aircraft || '', h.teamName || '']
      .filter(Boolean)
      .join(' · ')
    if (
      !window.confirm(
        `Delete this archived workload?\n\n${label}\n\nThe other archives are kept.`
      )
    )
      return
    removeChargeHistoryEntry(i)
    setOpenHistory((prev) =>
      prev.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x))
    )
  }

  const primeYears = useMemo(() => {
    const ys = new Set(
      (toiletPrimes || []).map((r) => String(r.date || '').slice(0, 4)).filter(Boolean)
    )
    ys.add(String(new Date().getFullYear()))
    return [...ys].sort((a, b) => b.localeCompare(a))
  }, [toiletPrimes])

  const primeList = useMemo(
    () =>
      (toiletPrimes || [])
        .filter((r) => String(r.date || '').startsWith(primeYear))
        .sort(
          (a, b) =>
            String(b.date || '').localeCompare(String(a.date || '')) ||
            Number(a.seq || 0) - Number(b.seq || 0)
        ),
    [toiletPrimes, primeYear]
  )

  const [openPrimeMonths, setOpenPrimeMonths] = useState(() => {
    const d = new Date()
    return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`]
  })

  const primeMonths = useMemo(() => {
    const map = new Map()
    ;(primeList || []).forEach((r) => {
      const key = String(r.date || '').slice(0, 7)
      if (!key) return
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(r)
    })
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, items]) => ({ key, label: monthLabelOf(key), items }))
  }, [primeList])

  const togglePrimeMonth = (key) => {
    setOpenPrimeMonths((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const openPrimeMonth = (date) => {
    const key = String(date || '').slice(0, 7)
    if (!key) return
    setOpenPrimeMonths((prev) => (prev.includes(key) ? prev : [...prev, key]))
  }

  const [primeForm, setPrimeForm] = useState(null)

  const openPrimeForm = () => {
    setPrimeForm({
      date: charge?.date || new Date().toISOString().slice(0, 10),
      aircraft: 'F-',
      trfx: '',
      visitType: '',
      description: '',
    })
  }

  const submitPrimeForm = () => {
    if (!primeForm) return
    const description = String(primeForm.description || '').trim()
    if (!description) return
    const date = String(primeForm.date || '').trim()
    const aircraft = String(primeForm.aircraft || '').trim()
    const trfx = String(primeForm.trfx || '').trim()
    const key = ['manual', date, aircraft, trfx, description].join('|')
    if (!primeKeys.has(key)) {
      addToiletPrime({
        id: `tp-${key}`,
        key,
        createdAt: new Date().toISOString(),
        date,
        aircraft,
        teamName: charge?.teamName || '',
        seq: '',
        description,
        taskBarcode: trfx,
        workArea: '',
        visitType: String(primeForm.visitType || '').trim(),
        manual: true,
      })
    }
    openPrimeMonth(date)
    if (date.length >= 4) setPrimeYear(date.slice(0, 4))
    setPrimeForm(null)
  }

  const applyStatus = (list, status) =>
    updateChargeTasks(list.map((t) => t.id), { mtxStatus: status })

  const toggleNote = (t) => {
    if (openNoteId === t.id) {
      setOpenNoteId(null)
      setNoteDraft('')
      return
    }
    setOpenNoteId(t.id)
    setNoteDraft(t.note || '')
  }

  const saveNote = (taskId) => {
    updateChargeTask(taskId, { note: noteDraft.trim() || undefined })
    setOpenNoteId(null)
    setNoteDraft('')
  }

  const removeNote = (taskId) => {
    updateChargeTask(taskId, { note: undefined })
    setOpenNoteId(null)
    setNoteDraft('')
  }

  // Statistiques cumulées par ATA (archive annuelle, sauvegardée dans le profil)
  const ataSection = (
    <div className="bg-white rounded-xl shadow p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-sky-500" /> Completed by ATA — cumulative
        </h2>
        <label className="text-xs text-slate-500 flex items-center gap-2">
          Year
          <select
            value={statsYear}
            onChange={(e) => setStatsYear(e.target.value)}
            className="border border-slate-300 rounded-md px-2 py-1 text-xs bg-white"
          >
            {statsYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      {yearDone === 0 ? (
        <p className="text-sm text-slate-400 italic">
          No completed task archived for {statsYear} yet — totals accumulate (and are saved
          in the profile) as lines are completed.
        </p>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          {(() => {
            const R = 60
            const CIRC = 2 * Math.PI * R
            const COLORS = ATA_COLORS
            let acc = 0
            return (
              <div className="relative w-44 h-44 shrink-0">
                <svg viewBox="0 0 160 160" className="w-44 h-44 -rotate-90">
                  <circle cx="80" cy="80" r={R} fill="none" stroke="#e2e8f0" strokeWidth="22" />
                  {chartSlices.map((s, i) => {
                    const len = (s.tasks.length / yearDone) * CIRC
                    const color = s.other ? '#767676' : COLORS[i % COLORS.length]
                    const el = (
                      <circle
                        key={i}
                        cx="80"
                        cy="80"
                        r={R}
                        fill="none"
                        stroke={color}
                        strokeWidth="22"
                        strokeDasharray={`${len} ${CIRC - len}`}
                        strokeDashoffset={-acc}
                        className="cursor-pointer"
                        onClick={() => openAtaPopup(s)}
                      />
                    )
                    acc += len
                    return el
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold text-slate-900">{yearDone}</span>
                  <span className="text-[10px] text-slate-500">done · {statsYear}</span>
                </div>
              </div>
            )
          })()}
          <div className="flex-1 min-w-0 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {chartSlices.map((s, i) => {
              const COLORS = ATA_COLORS
              const color = s.other ? '#767676' : COLORS[i % COLORS.length]
              const pct = Math.round((s.tasks.length / yearDone) * 100)
              return (
                <button
                  key={i}
                  onClick={() => openAtaPopup(s)}
                  className="flex items-center gap-2 text-xs min-w-0 text-left hover:bg-slate-50 rounded px-1 py-0.5"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="font-semibold text-slate-700 truncate">
                    {s.other ? 'Other ATAs' : ataLabel(s.ata)}
                  </span>
                  <span className="shrink-0 text-slate-500">
                    {s.tasks.length} · {pct}%
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      <p className="text-[11px] text-slate-400 mt-2">
        Click an ATA to see its tasks; any line's slot can be changed from its popup, and
        lines without a slot ("No slot") can be classified there too. ATA = first two digits
        of the Config Slot (a label such as MPC is also accepted); totals are saved in the
        profile, year by year.
      </p>
    </div>
  )

  const historySection = (
    <div className="bg-white rounded-xl shadow overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b bg-slate-50/50">
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
          <History className="h-4 w-4 text-slate-500" /> Previous workloads (
          {chargeHistory.length})
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          The last 10 archived workloads (past days) — click to view the lines and add a
          toilet prime request if needed.
        </p>
      </div>
      {chargeHistory.length === 0 && (
        <p className="px-4 sm:px-5 py-4 text-sm text-slate-400 italic">
          No previous workloads yet.
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {chargeHistory.map((h, i) => {
          if (!h || typeof h !== 'object') return null
          const list = Array.isArray(h.tasks) ? h.tasks : []
          const done = list.filter((t) => t.mtxStatus === 'COMPLETE').length
          const open = openHistory.includes(i)
          return (
            <li key={i}>
              <div className="flex items-stretch">
              <button
                onClick={() =>
                  setOpenHistory((prev) =>
                    prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]
                  )
                }
                className="flex-1 min-w-0 flex items-center gap-2 px-4 py-2.5 text-sm text-left hover:bg-slate-50"
              >
                {open ? (
                  <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                )}
                <span className="font-semibold text-slate-700 shrink-0">
                  {formatChargeDate(h.date)}
                </span>
                <span className="text-slate-500 truncate">
                  {h.aircraft ? `✈ ${h.aircraft}` : ''}
                  {h.teamName ? ` · ${h.teamName}` : ''}
                </span>
                <span className="ml-auto shrink-0 text-xs font-bold text-slate-500">
                  {done}/{list.length} {list.length > 0 && done === list.length ? '✓' : ''}
                </span>
              </button>
              <button
                onClick={() => deleteArchived(h, i)}
                className="px-3 shrink-0 text-slate-300 hover:text-red-600"
                title="Delete this archived workload"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              </div>
              {open && (
                <ul className="px-4 pb-3 space-y-0.5">
                  {list.map((t) => (
                    <li key={t.id} className="flex items-center gap-2 text-xs text-slate-600">
                      <span className="w-10 shrink-0 font-mono font-bold text-slate-400">
                        {cleanShortValue(t.seq) || '—'}
                      </span>
                      <span className="flex-1 min-w-0 truncate" title={t.description}>
                        {t.description}
                      </span>
                      {t.taskBarcode && (
                        <TrfxLink
                          value={t.taskBarcode}
                          className="shrink-0 font-mono text-[10px] font-bold text-sky-700 bg-slate-100 border border-slate-200 rounded px-1 py-0.5"
                        />
                      )}
                      <button
                        onClick={() => requestPrimeFrom(h, t)}
                        disabled={primeKeys.has(primeKeyFor(h, t))}
                        className={`shrink-0 inline-flex items-center justify-center border rounded-full p-1 ${
                          primeKeys.has(primeKeyFor(h, t))
                            ? 'bg-sky-100 border-sky-300 text-sky-700'
                            : 'text-slate-300 border-transparent hover:text-sky-700'
                        }`}
                        title={
                          primeKeys.has(primeKeyFor(h, t))
                            ? 'Toilet prime requested'
                            : 'Request toilet prime'
                        }
                      >
                        <Toilet className="h-3.5 w-3.5" />
                      </button>
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${statusPill(
                          t.mtxStatus
                        )}`}
                      >
                        {t.mtxStatus || '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )

  const tabBar = (
    <div className="flex items-center gap-1 border-b border-slate-200">
      <button
        onClick={() => setTab('tasks')}
        className={`px-3 py-2 text-sm font-semibold -mb-px border-b-2 ${
          tab === 'tasks'
            ? 'border-[#003165] text-[#003165]'
            : 'border-transparent text-slate-400 hover:text-slate-600'
        }`}
      >
        My tasks{tasks.length ? ` (${tasks.length})` : ''}
      </button>
      <button
        onClick={() => setTab('toilet')}
        className={`px-3 py-2 text-sm font-semibold -mb-px border-b-2 inline-flex items-center gap-1.5 ${
          tab === 'toilet'
            ? 'border-[#003165] text-[#003165]'
            : 'border-transparent text-slate-400 hover:text-slate-600'
        }`}
      >
        <Toilet className="h-4 w-4" /> Toilet prime
        {toiletPrimes.length ? ` (${toiletPrimes.length})` : ''}
      </button>
    </div>
  )

  const toiletSection = (
    <div className="bg-white rounded-xl shadow overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <Toilet className="h-4 w-4 text-sky-600" /> Toilet prime — MTCC
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Requests recorded from your workload lines or added manually. Each month has
            its own MTCC form (PDF / print) — kept and downloadable even after the month
            has passed.
          </p>
        </div>
        <label className="text-xs text-slate-500 flex items-center gap-2">
          Year
          <select
            value={primeYear}
            onChange={(e) => setPrimeYear(e.target.value)}
            className="border border-slate-300 rounded-md px-2 py-1 text-xs bg-white"
          >
            {primeYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Matricule (login ID printed on the form):{' '}
            <span className="font-semibold text-slate-700">
              {activeProfile?.identifiant || activeProfile?.code || '—'}
            </span>
          </p>
          <div className="flex gap-2">
            <button
              onClick={openPrimeForm}
              className="inline-flex items-center gap-1.5 border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-md px-3 py-2"
            >
              <Plus className="h-3.5 w-3.5" /> Add prime
            </button>
          </div>
        </div>
        {primeList.length === 0 ? (
          <p className="text-sm text-slate-400 italic">
            No toilet prime request for {primeYear}. Use the toilet icon in "My tasks" or
            the "Add prime" button.
          </p>
        ) : (
          <div className="space-y-2">
            {primeMonths.map(({ key, label, items }) => {
              const open = openPrimeMonths.includes(key)
              const args = {
                agentName: activeProfile?.name || '',
                matricule: activeProfile?.identifiant || activeProfile?.code || '',
                requests: items,
                period: label,
              }
              return (
                <div
                  key={key}
                  className="border border-slate-200 rounded-lg overflow-hidden"
                >
                  <div className="flex items-center gap-2 px-3 py-2 bg-slate-50">
                    <button
                      onClick={() => togglePrimeMonth(key)}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left"
                    >
                      {open ? (
                        <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                      )}
                      <span className="font-semibold text-sm text-slate-700 truncate">
                        {label}
                      </span>
                      <span className="text-xs text-slate-400 shrink-0">
                        ({items.length})
                      </span>
                    </button>
                    <button
                      onClick={() => downloadToiletPrimePdf(args)}
                      className="inline-flex items-center gap-1 bg-[#003165] hover:bg-[#14438b] text-white text-[11px] font-semibold rounded-md px-2 py-1"
                      title={`Download ${label}`}
                    >
                      <Download className="h-3.5 w-3.5" /> PDF
                    </button>
                    <button
                      onClick={() => printToiletPrimePdf(args)}
                      className="inline-flex items-center gap-1 border border-[#003165] text-[#003165] hover:bg-[#003165]/5 text-[11px] font-semibold rounded-md px-2 py-1"
                      title={`Print ${label}`}
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {open && (
                    <ul className="divide-y divide-slate-100">
                      {items.map((r) => (
                        <li
                          key={r.id}
                          className="px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-slate-600"
                        >
                          <span className="shrink-0 font-mono font-bold text-slate-800">
                            {r.aircraft || '—'}
                          </span>
                          {r.taskBarcode && (
                            <TrfxLink
                              value={r.taskBarcode}
                              className="shrink-0 font-mono text-[10px] font-bold text-sky-700"
                            />
                          )}
                          <span className="shrink-0 font-semibold text-slate-700 w-20">
                            {shortDate(r.date)}
                          </span>
                          <input
                            value={r.visitType || ''}
                            onChange={(e) =>
                              updateToiletPrime(r.id, { visitType: e.target.value })
                            }
                            placeholder="Visit type"
                            className="w-28 border border-slate-200 rounded px-1.5 py-0.5 text-[11px]"
                            title="Type de visite printed on the form"
                          />
                          <span
                            className="flex-1 min-w-[180px] truncate"
                            title={r.description}
                          >
                            {r.description}
                          </span>
                          <button
                            onClick={() => removeToiletPrime(r.id)}
                            className="text-slate-300 hover:text-red-600 shrink-0"
                            title="Remove request"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {primeForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="px-5 py-4 flex items-center justify-between bg-slate-900 text-white rounded-t-xl">
              <h2 className="font-bold">Manual toilet prime</h2>
              <button
                onClick={() => setPrimeForm(null)}
                className="text-slate-300 hover:text-white"
                title="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <label className="block text-xs text-slate-500">
                <span className="block mb-1 font-semibold">Date</span>
                <input
                  type="date"
                  value={primeForm.date}
                  onChange={(e) => setPrimeForm((f) => ({ ...f, date: e.target.value }))}
                  className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-slate-500">
                  <span className="block mb-1 font-semibold">Aircraft</span>
                  <input
                    value={primeForm.aircraft}
                    onChange={(e) =>
                      setPrimeForm((f) => ({ ...f, aircraft: e.target.value }))
                    }
                    placeholder="F-GZNO"
                    className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="block text-xs text-slate-500">
                  <span className="block mb-1 font-semibold">TRFX</span>
                  <input
                    value={primeForm.trfx}
                    onChange={(e) => setPrimeForm((f) => ({ ...f, trfx: e.target.value }))}
                    placeholder="optional"
                    className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                  />
                </label>
              </div>
              <label className="block text-xs text-slate-500">
                <span className="block mb-1 font-semibold">Visit type</span>
                <input
                  value={primeForm.visitType}
                  onChange={(e) =>
                    setPrimeForm((f) => ({ ...f, visitType: e.target.value }))
                  }
                  placeholder="optional"
                  className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs text-slate-500">
                <span className="block mb-1 font-semibold">Work performed</span>
                <textarea
                  rows={3}
                  value={primeForm.description}
                  onChange={(e) =>
                    setPrimeForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Toilet circuit intervention / work performed"
                  className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setPrimeForm(null)}
                  className="border border-slate-300 text-slate-600 hover:bg-slate-50 text-xs font-semibold rounded-md px-3 py-2"
                >
                  Cancel
                </button>
                <button
                  onClick={submitPrimeForm}
                  disabled={!String(primeForm.description || '').trim()}
                  className="bg-[#003165] hover:bg-[#14438b] disabled:opacity-40 text-white text-xs font-semibold rounded-md px-3 py-2"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  if (!charge) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">My workload</h1>
          <p className="text-slate-600 mt-1">Workload sent by your leader</p>
        </div>
        {tabBar}
        {tab === 'toilet' ? (
          toiletSection
        ) : (
          <>
            <div className="bg-white rounded-xl shadow p-10 text-center text-slate-500">
              <ClipboardList className="h-10 w-10 mx-auto text-slate-300 mb-3" />
              <p>No workload received yet.</p>
              <p className="text-sm text-slate-400 mt-1">
                Your leader will send you your workload (date, aircraft, tasks).
              </p>
            </div>
            {ataSection}
            {historySection}
          </>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">My workload</h1>
        <p className="text-slate-600 mt-1">
          Sent by {charge.leaderName || 'your leader'}
          {charge.teamName ? ` · team ${charge.teamName}` : ''}
        </p>
      </div>

      {tabBar}

      {tab === 'tasks' ? (
        <>
      {/* Bandeau : date · avion · équipe · progression */}
      <div className="bg-white rounded-xl shadow p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold text-slate-900 text-lg">
              {formatChargeDate(charge.date)}
            </p>
            <p className="text-sm text-slate-600">
              ✈ {charge.aircraft || activeProfile?.aircraft || '—'}
              {charge.teamName ? ` · ${charge.teamName}` : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold text-slate-700">
              {done} / {tasks.length} done
              {paused > 0 ? ` · ${paused} paused` : ''}
            </p>
            <p className="text-xs text-slate-400">
              {pct}% {charge.sentAt ? `· received on ${charge.sentAt.slice(0, 10)}` : ''}
            </p>
          </div>
        </div>
        <div className="mt-3 h-3 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {ataSection}

      {/* Consignes du jour reçues avec la charge */}
      {(charge.consignes || []).length > 0 && (
        <div className="bg-white rounded-xl shadow p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2 mb-3">
            <ClipboardList className="h-4 w-4 text-amber-500" /> Instructions of the day
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {(charge.consignes || []).map((c, i) => (
              <div key={i} className="border border-amber-200 bg-amber-50/40 rounded-lg p-3">
                <p className="text-xs font-bold text-amber-800">
                  {String(c.title || '').replace('[C] ', '')}
                </p>
                <div className="mt-1 space-y-0.5">
                  {String(c.content || '')
                    .split('\n')
                    .map((line, li) => (
                      <p
                        key={li}
                        className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap"
                      >
                        {line || '\u00A0'}
                      </p>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charge de travail */}
      {groups.map(({ block, zones }) => (
        <div key={block} className="bg-white rounded-xl shadow overflow-hidden">
          <div
            className="px-4 py-2 flex items-center justify-between gap-2 flex-wrap"
            style={{ backgroundColor: getCategoryColor(block) }}
          >
            <span className="font-bold text-white text-sm">
              {getCategoryLabel(block)}{' '}
              <span className="font-normal opacity-80">
                ({zones.reduce((n, z) => n + z.tasks.length, 0)})
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  const all = zones.flatMap((z) => z.tasks)
                  const allDone = all.every((t) => t.mtxStatus === 'COMPLETE')
                  applyStatus(all, allDone ? 'ACTV' : 'COMPLETE')
                }}
                className="bg-white/20 hover:bg-white/50 rounded-full pl-1 pr-1.5 py-0.5 text-white inline-flex items-center gap-0.5"
                title="Mark the whole block COMPLETE (or restore ACTV)"
              >
                <CheckCircle2 className="h-3 w-3" />
                <span className="text-[10px] font-bold whitespace-nowrap">COMPLETE</span>
              </button>
            </span>
          </div>
          {zones.map(({ zone, tasks: zoneTasks }) => {
            const zoneAllDone =
              zoneTasks.length > 0 && zoneTasks.every((t) => t.mtxStatus === 'COMPLETE')
            return (
              <div key={zone} className="border-b border-slate-100 last:border-b-0">
                <div
                  className="px-3 py-1.5 flex items-center justify-between gap-2"
                  style={{ backgroundColor: `${getZoneColor(zone)}14` }}
                >
                  <span className="text-xs font-bold" style={{ color: getZoneColor(zone) }}>
                    📍 {zone}{' '}
                    <span className="font-normal opacity-70">({zoneTasks.length})</span>
                  </span>
                  <button
                    onClick={() =>
                      applyStatus(zoneTasks, zoneAllDone ? 'ACTV' : 'COMPLETE')
                    }
                    className={`inline-flex items-center gap-0.5 text-[10px] font-bold border rounded-full px-1.5 py-0.5 ${
                      zoneAllDone
                        ? 'text-amber-700 border-amber-300 hover:bg-amber-50'
                        : 'text-green-700 border-green-300 hover:bg-green-50'
                    }`}
                    title={
                      zoneAllDone
                        ? 'Restore the whole sub-task to ACTV'
                        : 'Mark the whole sub-task COMPLETE'
                    }
                  >
                    {zoneAllDone ? (
                      <RotateCcw className="h-3 w-3" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    {zoneAllDone ? 'ACTV' : 'COMPLETE'}
                  </button>
                </div>
                <ul className="divide-y divide-slate-50">
                  {zoneTasks.map((t) => {
                    const tok = priorityToken(`${t.description || ''} ${t.taskBarcode || ''}`)
                    return (
                      <li key={t.id}>
                        <div className="flex items-center gap-2 px-3 py-2 text-sm">
                        <span className="w-10 shrink-0 font-mono font-bold text-slate-500">
                          {cleanShortValue(t.seq) || '—'}
                        </span>
                        {t.taskBarcode && (
                          <TrfxLink
                            value={t.taskBarcode}
                            className="shrink-0 font-mono text-[10px] font-bold text-sky-700 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5"
                          />
                        )}
                        <span
                          className={`flex-1 min-w-0 truncate text-slate-700 ${
                            t.taskDescription || t.taskSteps
                              ? 'cursor-pointer hover:underline decoration-dotted'
                              : ''
                          }`}
                          title={t.description}
                          onClick={() =>
                            (t.taskDescription || t.taskSteps) && setDescTask(t)
                          }
                        >
                          {t.description}
                        </span>
                        {t.note && (
                          <span
                            className="shrink-0 max-w-[35%] truncate font-bold text-slate-700"
                            title={t.note}
                          >
                            {t.note}
                          </span>
                        )}
                        {tok && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#ff0000]/10 text-[#ff0000] border border-[#ff0000]/40 whitespace-nowrap">
                            {tok}
                          </span>
                        )}
                        {(t.taskDescription || t.taskSteps) && (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                        )}
                        <button
                          onClick={() => requestPrime(t)}
                          disabled={primeKeys.has(primeKeyFor(charge, t))}
                          className={`shrink-0 inline-flex items-center justify-center border rounded-full p-1 ${
                            primeKeys.has(primeKeyFor(charge, t))
                              ? 'bg-sky-100 border-sky-300 text-sky-700'
                              : 'text-slate-300 border-transparent hover:text-sky-700'
                          }`}
                          title={
                            primeKeys.has(primeKeyFor(charge, t))
                              ? 'Toilet prime requested'
                              : 'Request toilet prime'
                          }
                        >
                          <Toilet className="h-3.5 w-3.5" />
                        </button>
                        {t.note ? (
                          <button
                            onClick={() => toggleNote(t)}
                            className={`shrink-0 inline-flex items-center gap-0.5 border rounded-full px-1.5 py-0.5 ${
                              openNoteId === t.id
                                ? 'bg-amber-200 border-amber-400 text-amber-900'
                                : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                            }`}
                            title="Saved note — show / hide the editor"
                          >
                            <StickyNote className="h-3.5 w-3.5 shrink-0" />
                            {openNoteId === t.id ? (
                              <ChevronDown className="h-3 w-3 shrink-0" />
                            ) : (
                              <ChevronRight className="h-3 w-3 shrink-0" />
                            )}
                          </button>
                        ) : (
                          <button
                            onClick={() => toggleNote(t)}
                            className={`shrink-0 inline-flex items-center justify-center border rounded-full p-1 ${
                              openNoteId === t.id
                                ? 'bg-amber-100 border-amber-300 text-amber-800'
                                : 'text-slate-300 border-transparent hover:text-amber-700'
                            }`}
                            title="Add a note"
                          >
                            <StickyNote className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <span className="shrink-0 flex items-center gap-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusPill(
                              t.mtxStatus
                            )}`}
                          >
                            {t.mtxStatus || '—'}
                          </span>
                          {t.mtxStatus !== 'COMPLETE' ? (
                            <button
                              onClick={() => updateChargeTask(t.id, { mtxStatus: 'COMPLETE' })}
                              className="text-slate-300 hover:text-green-600"
                              title="Mark COMPLETE"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <button
                              onClick={() => updateChargeTask(t.id, { mtxStatus: 'ACTV' })}
                              className="text-slate-300 hover:text-sky-600"
                              title="Restore ACTV"
                            >
                              <RotateCcw className="h-4 w-4" />
                            </button>
                          )}
                          {t.mtxStatus !== 'PAUSE' ? (
                            <button
                              onClick={() => updateChargeTask(t.id, { mtxStatus: 'PAUSE' })}
                              className="text-slate-300 hover:text-amber-600"
                              title="Set to PAUSE"
                            >
                              <Pause className="h-4 w-4" />
                            </button>
                          ) : (
                            <button
                              onClick={() => updateChargeTask(t.id, { mtxStatus: 'ACTV' })}
                              className="text-slate-300 hover:text-green-600"
                              title="Resume (ACTV)"
                            >
                              <Play className="h-4 w-4" />
                            </button>
                          )}
                        </span>
                        </div>
                        {openNoteId === t.id && (
                          <div className="px-3 pb-3">
                            <textarea
                              autoFocus
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              rows={3}
                              placeholder="Note for the leader (progress, missing part, remark…)"
                              className="w-full border border-amber-300 rounded-md px-3 py-2 text-sm resize-y"
                            />
                            <div className="flex items-center gap-2 mt-2">
                              <button
                                onClick={() => saveNote(t.id)}
                                className="bg-amber-500 text-white px-3 py-1.5 rounded-md hover:bg-amber-600 text-xs font-semibold"
                              >
                                Save
                              </button>
                              {t.note && (
                                <button
                                  onClick={() => removeNote(t.id)}
                                  className="text-red-600 border border-red-200 hover:bg-red-50 rounded-md px-3 py-1.5 text-xs"
                                  >
                                    Delete
                                  </button>
                              )}
                              <button
                                onClick={() => {
                                  setOpenNoteId(null)
                                  setNoteDraft('')
                                }}
                                className="text-slate-500 hover:text-slate-800 px-2 py-1.5 text-xs"
                                >
                                  Close
                                </button>
                            </div>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      ))}

      {historySection}
        </>
      ) : (
        toiletSection
      )}

      {/* Popup description / étapes */}
      {ataPopup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setAtaPopup(null)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 flex items-start justify-between gap-3 bg-slate-900 text-white rounded-t-xl">
              <div className="min-w-0">
                <h2 className="font-bold truncate">
                  {ataPopup.label} — {ataPopup.tasks.length} completed line(s)
                </h2>
                <p className="text-xs text-slate-300">
                  {statsYear}
                  {ataPopup.tasks.some((t) => !t.slot)
                    ? ' · no slot: type one below to classify these lines'
                    : ' · edit a slot below to reclassify a line'}
                </p>
              </div>
              <button
                onClick={() => setAtaPopup(null)}
                className="text-slate-300 hover:text-white shrink-0"
                title="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="p-3 overflow-y-auto divide-y divide-slate-100">
              {[...ataPopup.tasks]
                .sort(
                  (a, b) =>
                    String(b.date || '').localeCompare(String(a.date || '')) ||
                    String(a.seq || '').localeCompare(String(b.seq || ''))
                )
                .map((t) => {
                  const dk = draftKeyOf(t)
                  return (
                  <li
                    key={dk}
                    className="py-1.5 flex items-center gap-2 text-xs text-slate-600 min-w-0"
                  >
                    <span className="w-10 shrink-0 font-mono font-bold text-slate-400">
                      {cleanShortValue(t.seq) || '—'}
                    </span>
                    <span className="shrink-0 font-mono font-semibold text-[10px] text-slate-500">
                      {t.aircraft || '—'}
                    </span>
                    <span className="flex-1 min-w-0 truncate" title={t.description}>
                      {t.description}
                    </span>
                    {t.workArea && (
                      <span
                        className="hidden sm:inline shrink-0 text-slate-400 truncate max-w-[110px]"
                        title={t.workArea}
                      >
                        {t.workArea}
                      </span>
                    )}
                    {t.taskBarcode && (
                      <TrfxLink
                        value={t.taskBarcode}
                        className="shrink-0 font-mono text-[10px] font-bold text-sky-700"
                      />
                    )}
                    <span className="shrink-0 text-slate-400">{t.date || ''}</span>
                    <span className="shrink-0 flex items-center gap-1">
                      <input
                        value={slotDrafts[dk] ?? t.slot ?? ''}
                        onChange={(e) =>
                          setSlotDrafts((d) => ({ ...d, [dk]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter')
                            assignSlot(t, slotDrafts[dk] ?? t.slot ?? '')
                        }}
                        placeholder="Slot"
                        className="w-16 border border-slate-300 rounded px-1.5 py-0.5 text-[11px]"
                        title="Config Slot or label (e.g. 21-31-11, MPC)"
                      />
                      <button
                        onClick={() => assignSlot(t, slotDrafts[dk] ?? t.slot ?? '')}
                        className="text-[10px] font-bold text-sky-700 hover:underline"
                      >
                        Set
                      </button>
                    </span>
                    <button
                      onClick={() => removeStatLine(t)}
                      className="shrink-0 text-slate-300 hover:text-red-600"
                      title="Remove this line from the stats"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                  )
                })}
            </ul>
          </div>
        </div>
      )}

      {descTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setDescTask(null)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 flex items-start justify-between gap-3 bg-slate-900 text-white rounded-t-xl">
              <div className="min-w-0">
                <h2 className="font-bold truncate">
                  No. {cleanShortValue(descTask.seq) || '—'} · {descTask.description}
                </h2>
                <p className="text-xs text-slate-300 truncate">
                  {[
                    descTask.taskBarcode ? `TRFX ${descTask.taskBarcode}` : '',
                    descTask.registration || '',
                    descTask.workArea || '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                onClick={() => setDescTask(null)}
                className="text-slate-300 hover:text-white shrink-0"
                title="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 bg-slate-50">
              {descTask.taskDescription && (
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-sky-600" />
                    <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                      Detailed description
                    </p>
                  </div>
                  <p className="p-3 whitespace-pre-wrap text-sm text-slate-800 leading-relaxed">
                    {cleanTaskText(descTask.taskDescription)}
                  </p>
                </div>
              )}
              {descTask.taskSteps && (
                <div className="bg-white border border-emerald-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2">
                    <ListChecks className="h-4 w-4 text-emerald-600" />
                    <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
                      Steps (Task Steps)
                    </p>
                  </div>
                  <p className="p-3 whitespace-pre-wrap text-sm text-slate-800 leading-relaxed">
                    {cleanTaskText(descTask.taskSteps)}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
