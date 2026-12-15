import { useMemo, useState } from 'react'
import { useApp } from '../context/AppContext'
import { downloadCalendarJpeg } from '../utils/calendarJpeg'
import { ChevronLeft, ChevronRight, Trash2, Download } from 'lucide-react'

const SCHEDULE_CODES = [
  {
    code: 'M',
    long: 'Morning',
    cls: 'bg-amber-100 text-amber-900 border-amber-300',
    chip: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  {
    code: 'S',
    long: 'Evening',
    cls: 'bg-blue-200 text-blue-900 border-blue-400',
    chip: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  {
    code: 'N',
    long: 'Night',
    cls: 'bg-indigo-900 text-white border-indigo-900',
    chip: 'bg-indigo-900 text-white border-indigo-900',
  },
  {
    code: 'CA',
    long: 'Annual leave',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    chip: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  },
  {
    code: 'RT',
    long: 'RTT',
    cls: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300',
    chip: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-300',
  },
  {
    code: 'R',
    long: 'Rest',
    cls: 'bg-slate-200 text-slate-500 border-slate-300',
    chip: 'bg-slate-100 text-slate-700 border-slate-300',
  },
]

const SCHED_CLS = Object.fromEntries(SCHEDULE_CODES.map((c) => [c.code, c.cls]))
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const WEEKDAY_LETTER = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
const isoDay = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

const isoWeek = (date) => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7)
}

export default function WorkCalendar() {
  const { workSchedule, setWorkScheduleDay, clearWorkScheduleYear } = useApp()
  const [calYear, setCalYear] = useState(() => new Date().getFullYear())
  const [calCode, setCalCode] = useState('M')
  const nowDate = new Date()
  const todayIso = isoDay(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate())

  const scheduleYearCounts = useMemo(() => {
    const prefix = `${calYear}-`
    const counts = { M: 0, S: 0, N: 0, CA: 0, RT: 0, R: 0 }
    Object.entries(workSchedule || {}).forEach(([k, v]) => {
      if (String(k).startsWith(prefix) && counts[v] !== undefined) counts[v] += 1
    })
    return counts
  }, [workSchedule, calYear])

  const applyCalDay = (iso, current) => {
    if (!calCode) {
      if (current) setWorkScheduleDay(iso, '')
      return
    }
    setWorkScheduleDay(iso, current === calCode ? '' : calCode)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Work calendar</h1>
        <p className="text-slate-600 mt-1">
          Plan your shifts and leave for the year. Choose a code, then tap the days — tap
          the same code on a day to remove it (or use Clear). Week numbers are shown above
          each Monday (S…), and today is outlined in red. Your schedule is saved
          automatically in your profile.
        </p>
      </div>

      <div className="bg-white rounded-xl shadow overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {SCHEDULE_CODES.map((c) => (
              <button
                key={c.code}
                onClick={() => setCalCode(c.code)}
                className={`inline-flex items-center gap-1.5 border rounded-full px-2.5 py-1 text-xs font-semibold ${c.chip} ${
                  calCode === c.code ? 'ring-2 ring-[#003165] ring-offset-1' : ''
                }`}
                title={`${c.code} — ${c.long}`}
              >
                <span className="font-bold">{c.code}</span>
                <span className="font-normal">{c.long}</span>
                <span className="opacity-70">({scheduleYearCounts[c.code] || 0})</span>
              </button>
            ))}
            <button
              onClick={() => setCalCode('')}
              className={`inline-flex items-center gap-1.5 border rounded-full px-2.5 py-1 text-xs font-semibold bg-slate-50 text-slate-600 border-slate-300 ${
                calCode === '' ? 'ring-2 ring-[#003165] ring-offset-1' : ''
              }`}
              title="Clear a day"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCalYear((y) => y - 1)}
              className="border border-slate-300 rounded-md p-1.5 hover:bg-slate-50"
              title="Previous year"
            >
              <ChevronLeft className="h-4 w-4 text-slate-600" />
            </button>
            <span className="text-sm font-bold text-slate-800 w-12 text-center tabular-nums">
              {calYear}
            </span>
            <button
              onClick={() => setCalYear((y) => y + 1)}
              className="border border-slate-300 rounded-md p-1.5 hover:bg-slate-50"
              title="Next year"
            >
              <ChevronRight className="h-4 w-4 text-slate-600" />
            </button>
            <button
              onClick={() => downloadCalendarJpeg({ year: calYear, schedule: workSchedule })}
              className="inline-flex items-center gap-1 border border-[#003165] text-[#003165] hover:bg-[#003165]/5 text-xs font-semibold rounded-md px-2 py-1.5"
              title={`Download the ${calYear} calendar as JPEG`}
            >
              <Download className="h-3.5 w-3.5" /> JPEG
            </button>
            <button
              onClick={() => {
                if (
                  !window.confirm(
                    `Clear all the working days recorded for ${calYear}? The other years are kept.`
                  )
                )
                  return
                if (
                  !window.confirm(
                    `Second confirmation: permanently delete all ${calYear} entries? This cannot be undone.`
                  )
                )
                  return
                clearWorkScheduleYear(calYear)
              }}
              className="inline-flex items-center gap-1 border border-slate-300 text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-300 text-xs font-semibold rounded-md px-2 py-1.5"
              title={`Clear ${calYear}`}
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear year
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="overflow-x-auto">
            <div className="min-w-max space-y-2">
              {MONTH_NAMES.map((monthName, m) => {
                const days = new Date(calYear, m + 1, 0).getDate()
                return (
                  <div key={monthName} className="flex items-stretch gap-0.5">
                    <span className="w-9 shrink-0 flex items-center text-[11px] font-bold text-slate-600 uppercase">
                      {monthName.slice(0, 3)}
                    </span>
                    <div className="space-y-0.5">
                      <div className="flex gap-0.5">
                        {Array.from({ length: 31 }).map((_, idx) => {
                          const day = idx + 1
                          if (day > days) {
                            return <span key={`wk-${idx}`} className="w-7 h-4 shrink-0" />
                          }
                          const d = new Date(calYear, m, day)
                          const showWeek = day === 1 || d.getDay() === 1
                          return (
                            <span
                              key={`wk-${idx}`}
                              className="w-7 h-4 shrink-0 text-center text-[9px] font-bold text-slate-600 leading-none"
                            >
                              {showWeek ? `S${isoWeek(d)}` : ''}
                            </span>
                          )
                        })}
                      </div>
                      <div className="flex gap-0.5">
                        {Array.from({ length: 31 }).map((_, idx) => {
                          const day = idx + 1
                          if (day > days) {
                            return <span key={`wd-${idx}`} className="w-7 h-3 shrink-0" />
                          }
                          const dow = new Date(calYear, m, day).getDay()
                          return (
                            <span
                              key={`wd-${idx}`}
                              className="w-7 h-3 shrink-0 text-center text-[8px] font-semibold text-slate-400 uppercase leading-none"
                            >
                              {WEEKDAY_LETTER[dow]}
                            </span>
                          )
                        })}
                      </div>
                      <div className="flex gap-0.5">
                        {Array.from({ length: 31 }).map((_, idx) => {
                          const day = idx + 1
                          if (day > days) {
                            return <span key={`empty-${idx}`} className="w-7 h-8 shrink-0" />
                          }
                          const iso = isoDay(calYear, m, day)
                          const code = workSchedule[iso] || ''
                          const weekend = [0, 6].includes(new Date(calYear, m, day).getDay())
                          const isToday = iso === todayIso
                          return (
                            <button
                              key={iso}
                              onClick={() => applyCalDay(iso, code)}
                              style={isToday ? { boxShadow: 'inset 0 0 0 2px #ff0000' } : undefined}
                              className={`w-7 h-8 shrink-0 rounded border flex flex-col items-center justify-center leading-none ${
                                code
                                  ? SCHED_CLS[code]
                                  : weekend
                                  ? 'bg-slate-200 text-slate-400 border-slate-200 hover:bg-slate-300/70'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                              title={`${iso}${code ? ` · ${code}` : ''}${
                                isToday ? ' · today' : ''
                              }`}
                            >
                              <span
                                className={`text-[9px] font-semibold ${
                                  isToday ? 'text-[#ff0000] font-bold' : ''
                                }`}
                              >
                                {day}
                              </span>
                              <span className="text-[8px] font-bold">
                                {code && code !== 'R' ? code : '\u00A0'}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
