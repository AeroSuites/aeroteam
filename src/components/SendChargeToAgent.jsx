import { useCallback, useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import * as profileStore from '../lib/profileStore'
import { isAssignedTo, makeId, namesMatch, logicalToday } from '../utils/helpers'

const DAY_NAMES = ['DIMANCHE', 'LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI']

// Envoi de la charge d'une équipe à un profil agent (date + avion + consignes).
// Utilisé dans les pages Équipes et Affectation.
export default function SendChargeToAgent({ team, onClose }) {
  const { tasks, assignments, notes, activeProfile } = useApp()
  const [agents, setAgents] = useState(null)
  const [progress, setProgress] = useState([])
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadProgress = useCallback(() => {
    profileStore
      .leaderGetAgentsProgress(activeProfile?.code)
      .then((res) => {
        if (res?.ok) setProgress(res.agents || [])
      })
      .catch(() => {})
  }, [activeProfile?.code])

  useEffect(() => {
    let alive = true
    profileStore
      .leaderListAgents(activeProfile?.code)
      .then((res) => {
        if (alive) setAgents(res?.ok ? res.agents || [] : [])
      })
      .catch(() => {
        if (alive) setAgents([])
      })
    loadProgress()
    return () => {
      alive = false
    }
  }, [activeProfile?.code, loadProgress])

  const teamTasks = useMemo(
    () => (tasks || []).filter((t) => isAssignedTo(assignments, t.id, team.id)),
    [tasks, assignments, team.id]
  )

  const aircraft = useMemo(() => {
    const regs = [
      ...new Set(teamTasks.map((t) => t.registration || t.aircraftType).filter(Boolean)),
    ]
    const any = [
      ...new Set((tasks || []).map((t) => t.registration || t.aircraftType).filter(Boolean)),
    ][0]
    return regs[0] || any || activeProfile?.aircraft || ''
  }, [teamTasks, tasks, activeProfile])

  // Charge existante de l'agent sélectionné pour cette équipe (mise à jour possible)
  const existing = (progress || []).find(
    (a) => a.id === pick && a.teamName === team.name
  )

  // Construit la charge envoyée (date du jour, avion, consignes, lignes)
  const buildCharge = () => {
    const d = logicalToday()
    const dayName = DAY_NAMES[d.getDay()]
    const dateIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`
    const chargeTasks = teamTasks.map((t) => ({
      id: makeId('charge'),
      seq: t.seq,
      description: t.description,
      taskDescription: t.taskDescription,
      taskSteps: t.taskSteps,
      taskType: t.taskType,
      workArea: t.workArea,
      skills: t.skills,
      configSlot: t.configSlot,
      taskBarcode: t.taskBarcode,
      registration: t.registration,
      scheduledHours: t.scheduledHours,
      note: t.note,
      mtxStatus: 'ACTV',
    }))
    const consignes = (notes || [])
      .filter(
        (n) =>
          String(n.title || '').startsWith('[C] ') &&
          String(n.title || '').toUpperCase().includes(dayName)
      )
      .map((n) => ({ title: n.title, content: n.content }))
    return { dateIso, chargeTasks, consignes }
  }

  const send = async () => {
    const agent = (agents || []).find((a) => a.id === pick)
    if (!agent) return
    setBusy(true)
    setError('')
    setMsg('')
    try {
      const { dateIso, chargeTasks, consignes } = buildCharge()
      const res = await profileStore.leaderSendCharge(activeProfile?.code, agent.id, {
        date: dateIso,
        aircraft,
        teamName: team.name,
        consignes,
        tasks: chargeTasks,
      })
      if (res?.error === 'pas_un_agent')
        setError(
          'This profile cannot receive a workload (Agent or Leader role required).'
        )
      else if (res?.error === 'agent_introuvable')
        setError('Agent profile not found (SQL migration executed?).')
      else if (res?.error) setError('Failed to send.')
      else {
        setMsg(
          `Workload sent to ${agent.name}: ${chargeTasks.length} line(s) + ${consignes.length} instruction(s).`
        )
        setPick('')
        loadProgress()
      }
    } catch {
      setError('Failed to send (SQL migration executed? offline?).')
    }
    setBusy(false)
  }

  // Met à jour la charge existante : ajoute les nouvelles lignes, retire les
  // lignes supprimées, et conserve les statuts déjà saisis par l'agent.
  const updateExisting = async () => {
    const agent = (agents || []).find((a) => a.id === pick)
    if (!agent || !existing) return
    setBusy(true)
    setError('')
    setMsg('')
    try {
      const { dateIso, chargeTasks, consignes } = buildCharge()
      const res = await profileStore.leaderUpdateCharge(activeProfile?.code, agent.id, {
        date: dateIso,
        aircraft,
        teamName: team.name,
        consignes,
        tasks: chargeTasks,
      })
      if (res?.error === 'charge_absente')
        setError('No existing charge for this agent/team: use "Send workload".')
      else if (res?.error === 'pas_un_agent')
        setError(
          'This profile cannot receive a workload (Agent or Leader role required).'
        )
      else if (res?.error) setError('Failed to update.')
      else {
        setMsg(
          `Charge updated for ${agent.name}: ${res.added} added, ${res.removed} removed, ${res.kept} kept (statuses preserved).`
        )
        loadProgress()
      }
    } catch {
      setError('Failed to update (SQL migration executed? offline?).')
    }
    setBusy(false)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-start justify-between gap-3 bg-slate-900 text-white rounded-t-xl">
          <div className="min-w-0">
            <h2 className="font-bold truncate">Send workload · {team.name}</h2>
            <p className="text-xs text-slate-300">
              {teamTasks.length} task(s) ·{' '}
              {logicalToday().toLocaleDateString('en-GB', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}{' '}
              · ✈ {aircraft || 'no aircraft'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-300 hover:text-white shrink-0"
            title="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto space-y-2">
          {!aircraft && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              No registration found (neither in the tasks' Aircraft column nor on your
              profile): the workload will be sent without an aircraft.
            </p>
          )}
          {agents === null && (
            <p className="text-sm text-slate-400">Loading agents…</p>
          )}
          {agents && agents.length === 0 && (
            <p className="text-sm text-slate-500">
              No profile available. The administrator must create or validate the profiles
              (Agent or Leader role).
            </p>
          )}
          {agents && agents.length > 0 && team.members.length === 0 && (
            <p className="text-sm text-slate-500">
              This team has no members: add members and try again.
            </p>
          )}
          {agents &&
            agents.length > 0 &&
            team.members.map((member) => {
              const agent = agents.find((a) => namesMatch(a.name, member))
              const selected = agent && pick === agent.id
              return (
                <button
                  key={member}
                  onClick={() => agent && setPick(agent.id)}
                  disabled={!agent}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-sm text-left ${
                    selected
                      ? 'border-sky-500 bg-sky-50'
                      : agent
                      ? 'border-slate-200 hover:bg-slate-50'
                      : 'border-slate-100 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <span className="font-medium">{member}</span>
                  <span className="text-xs text-slate-500">
                    {agent ? `profile: ${agent.name}` : 'no matching profile'}
                  </span>
                </button>
              )
            })}
          {existing && (
            <p className="text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded-md px-3 py-2">
              <strong>{existing.name}</strong> already has a workload for this team:{' '}
              <strong>Update existing workload</strong> adds/removes lines while keeping the
              statuses already entered (no reset).
            </p>
          )}
        </div>
        <div className="px-4 pb-4 flex items-center gap-2 flex-wrap">
          <button
            onClick={send}
            disabled={!pick || busy}
            className="bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 disabled:opacity-50 text-sm font-semibold"
          >
            {busy ? 'Sending…' : 'Send workload'}
          </button>
          {existing && (
            <button
              onClick={updateExisting}
              disabled={!pick || busy}
              className="bg-white text-sky-700 border border-sky-300 px-4 py-2 rounded-md hover:bg-sky-50 disabled:opacity-50 text-sm font-semibold"
              title="Add the new lines and remove the ones no longer in the team, keeping the statuses already entered"
            >
              {busy ? 'Updating…' : 'Update existing workload'}
            </button>
          )}
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-800 px-3 py-2 text-sm"
          >
            Close
          </button>
          {msg && <span className="text-xs text-emerald-700">{msg}</span>}
          {error && <span className="text-xs text-red-600">{error}</span>}
        </div>
      </div>
    </div>
  )
}
