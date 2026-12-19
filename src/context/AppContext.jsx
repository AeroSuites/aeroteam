import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import * as profileStore from '../lib/profileStore'
import { taskContentKey, fixMojibake, TEAM_COLORS, logicalToday, makeId } from '../utils/helpers'
import { taskActions } from './tasks'
import { teamActions } from './teams'
import { prepActions } from './preparation'
import { pocketActions } from './pockets'
import { noteActions } from './notes'

const AppContext = createContext(null)

const ACTIVE_CODE_KEY = 'maintenance-app-active-code'
const ACTIVE_IDENT_KEY = 'maintenance-app-active-ident'
const ACTIVE_AT_KEY = 'maintenance-app-active-at'
const SESSION_MAX_HOURS = 12

function loadActiveCode() {
  try {
    const code = localStorage.getItem(ACTIVE_CODE_KEY) || ''
    const at = localStorage.getItem(ACTIVE_AT_KEY)
    if (!code || !at) return ''
    const hours = (Date.now() - Number(at)) / (1000 * 60 * 60)
    if (hours > SESSION_MAX_HOURS) {
      localStorage.removeItem(ACTIVE_CODE_KEY)
      localStorage.removeItem(ACTIVE_AT_KEY)
      return ''
    }
    return code
  } catch {
    return ''
  }
}

function loadActiveIdent() {
  try {
    const ident = localStorage.getItem(ACTIVE_IDENT_KEY) || ''
    const at = localStorage.getItem(ACTIVE_AT_KEY)
    if (!ident || !at) return ''
    const hours = (Date.now() - Number(at)) / (1000 * 60 * 60)
    if (hours > SESSION_MAX_HOURS) return ''
    return ident
  } catch {
    return ''
  }
}

function dedupeTasks(tasks) {
  const seen = new Set()
  const out = []
  tasks.forEach((t) => {
    if (t.seq !== undefined && t.seq !== '') {
      if (seen.has(t.seq)) return
      seen.add(t.seq)
    }
    out.push(t)
  })
  return out
}

const DEFAULT_EMPTY = {
  tasks: [],
  teams: [],
  assignments: {},
  members: [],
  dayMembers: [],
  dayLeaders: [],
  prepTasks: [],
  notes: [],
  pockets: [],
  primeRequests: [],
  toiletPrimes: [],
  workSchedule: {},
  charge: null,
}

// ATA = 2 premiers chiffres du Config Slot ; une valeur texte (ex. MPC) est
// acceptée telle quelle comme groupe.
const ataOf = (slot) => {
  const s = String(slot || '').trim()
  if (!s) return ''
  const m = s.match(/^(\d{2})/)
  if (m) return m[1]
  return s.toUpperCase().replace(/\s+/g, ' ').slice(0, 12)
}

const yearOfDate = (d) => {
  const m = String(d || '').match(/^(\d{4})/)
  return m ? m[1] : String(new Date().getFullYear())
}

// Archive initiale : tâches COMPLETE de la charge courante + historique
const seedAtaStats = (charge, history) => {
  const out = {}
  const addList = (c) => {
    if (!c || !Array.isArray(c.tasks)) return
    const year = yearOfDate(c.date)
    c.tasks.forEach((t) => {
      if (t.mtxStatus !== 'COMPLETE') return
      const ata = ataOf(t.configSlot)
      if (!out[year]) out[year] = {}
      if (!out[year][ata]) out[year][ata] = []
      out[year][ata].push({
        seq: t.seq ?? '',
        description: t.description || '',
        workArea: t.workArea || '',
        taskBarcode: t.taskBarcode || '',
        taskType: t.taskType || '',
        slot: t.configSlot || '',
        aircraft: c.aircraft || '',
        teamName: c.teamName || '',
        date: c.date || '',
      })
    })
  }
  ;(history || []).forEach(addList)
  addList(charge)
  return out
}

export function AppProvider({ children }) {
  const [code, setCode] = useState(loadActiveCode)
  const [identifiant, setIdentifiant] = useState(loadActiveIdent)
  const [activeProfile, setActiveProfile] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [tasks, setTasks] = useState([])
  const [teams, setTeams] = useState([])
  const [assignments, setAssignments] = useState({})
  const [members, setMembers] = useState([])
  const [dayMembers, setDayMembers] = useState([])
  const [dayLeaders, setDayLeaders] = useState([])
  const [primeRequests, setPrimeRequests] = useState([])
  const [prepTasks, setPrepTasks] = useState([])
  const [pockets, setPockets] = useState([])
  const [notes, setNotes] = useState([])
  const [charge, setCharge] = useState(null)
  const [chargeHistory, setChargeHistory] = useState([])
  const [ataStats, setAtaStats] = useState({})
  const [toiletPrimes, setToiletPrimes] = useState([])
  const [workSchedule, setWorkSchedule] = useState({})
  const [agentsProgress, setAgentsProgress] = useState([])
  const [loaded, setLoaded] = useState(false)

  const saveTimer = useRef(null)
  const pendingPayload = useRef(null)
  const codeRef = useRef('')
  const identRef = useRef('')
  const revRef = useRef(0)
  const lastSavedJsonRef = useRef('')

  const CACHE_PREFIX = 'maintenance-app-cache-'
  const cacheKeyFor = (code) => `${CACHE_PREFIX}${code}`

  useEffect(() => {
    codeRef.current = code
  }, [code])

  useEffect(() => {
    identRef.current = identifiant
  }, [identifiant])

  const isConnected = !!code && !!identifiant && !!activeProfile
  const [saveState, setSaveState] = useState('saved')
  const [isAdmin, setIsAdmin] = useState(null)

  // Applique un profil servi par Supabase (ou du cache) aux états locaux
  const applyProfileData = useCallback((profile) => {
    const toArray = (v) => (Array.isArray(v) ? v : [])
    const toObject = (v) =>
      v && typeof v === 'object' && !Array.isArray(v) ? v : {}
    const data = profile.data || DEFAULT_EMPTY
    const rawAssignments = toObject(data.assignments)
    const normalizedAssignments = {}
    Object.keys(rawAssignments).forEach((k) => {
      const v = rawAssignments[k]
      normalizedAssignments[k] = Array.isArray(v) ? v : v ? [v] : []
    })
    const cleaned = {
      tasks: toArray(data.tasks),
      teams: toArray(data.teams),
      assignments: normalizedAssignments,
      members: toArray(data.members),
      dayMembers: toArray(data.dayMembers),
      dayLeaders: toArray(data.dayLeaders),
      prepTasks: toArray(data.prepTasks),
      notes: toArray(data.notes),
      pockets: toArray(data.pockets),
      primeRequests: toArray(data.primeRequests),
      toiletPrimes: toArray(data.toiletPrimes),
      workSchedule: toObject(data.workSchedule),
      charge: data.charge && typeof data.charge === 'object' ? data.charge : null,
      chargeHistory: toArray(data.chargeHistory).filter(
        (h) => h && typeof h === 'object'
      ),
    }
    // Réparation des textes doublement encodés (« Ã© » → « é ») — y compris
    // les données déjà importées ; la correction est enregistrée à la
    // prochaine sauvegarde du profil.
    const fixTaskTexts = (t) => ({
      ...t,
      description: fixMojibake(t.description),
      ...(t.taskDescription ? { taskDescription: fixMojibake(t.taskDescription) } : {}),
      ...(t.taskSteps ? { taskSteps: fixMojibake(t.taskSteps) } : {}),
      ...(t.note ? { note: fixMojibake(t.note) } : {}),
    })
    cleaned.tasks = dedupeTasks(cleaned.tasks).map(fixTaskTexts)
    cleaned.prepTasks = cleaned.prepTasks.map(fixTaskTexts)
    // Conformité charte Air France : couleurs d'équipe hors charte remplacées
    cleaned.teams = cleaned.teams.map((t, i) => ({
      ...t,
      color: TEAM_COLORS.includes(String(t.color || '').toLowerCase())
        ? t.color
        : TEAM_COLORS[i % TEAM_COLORS.length],
    }))
    if (cleaned.charge && Array.isArray(cleaned.charge.tasks)) {
      cleaned.charge = { ...cleaned.charge, tasks: cleaned.charge.tasks.map(fixTaskTexts) }
    }
    cleaned.notes = cleaned.notes.map((n) => ({
      ...n,
      title: fixMojibake(n.title),
      ...(n.content ? { content: fixMojibake(n.content) } : {}),
    }))
    // Cumul annuel par ATA (archive des tâches effectuées) : conservé tel quel
    // s'il existe, sinon initialisé avec la charge courante + l'historique.
    cleaned.ataStats =
      data.ataStats &&
      typeof data.ataStats === 'object' &&
      !Array.isArray(data.ataStats)
        ? data.ataStats
        : seedAtaStats(cleaned.charge, cleaned.chargeHistory)
    setTasks(cleaned.tasks)
    setTeams(cleaned.teams)
    setAssignments(cleaned.assignments)
    setMembers(cleaned.members)
    setDayMembers(cleaned.dayMembers)
      setDayLeaders(cleaned.dayLeaders)
    setPrepTasks(cleaned.prepTasks)
    setPockets(cleaned.pockets)
    setNotes(cleaned.notes)
    setPrimeRequests(cleaned.primeRequests)
    setCharge(cleaned.charge)
    setChargeHistory(cleaned.chargeHistory)
    setAtaStats(cleaned.ataStats)
    setToiletPrimes(cleaned.toiletPrimes)
    setWorkSchedule(cleaned.workSchedule)
    revRef.current = profile.rev ?? 0
    lastSavedJsonRef.current = JSON.stringify(cleaned)
    setActiveProfile({
      id: profile.id,
      code: profile.code ?? codeRef.current,
      identifiant: profile.identifiant ?? identRef.current,
      name: profile.name,
      aircraft: profile.aircraft,
      type: profile.type || 'leader',
    })
    try {
      localStorage.setItem(
        cacheKeyFor(codeRef.current),
        JSON.stringify({
          profile: {
            id: profile.id,
            identifiant: profile.identifiant ?? identRef.current,
            name: profile.name,
            aircraft: profile.aircraft,
            type: profile.type || 'leader',
          },
          data,
          rev: profile.rev ?? 0,
        })
      )
    } catch {
      // stockage indisponible : pas bloquant
    }
  }, [])

  const totalPayload = useCallback(
    () => ({
      tasks,
      teams,
      assignments,
      members,
      dayMembers,
      dayLeaders,
      prepTasks,
      notes,
      pockets,
      primeRequests,
      toiletPrimes,
      workSchedule,
      charge,
      chargeHistory,
      ataStats,
    }),
    [tasks, teams, assignments, members, dayMembers, dayLeaders, prepTasks, notes, pockets, primeRequests, toiletPrimes, workSchedule, charge, chargeHistory, ataStats]
  )

  const performSave = useCallback(
    async (payload, force) => {
      setSaveState('saving')
      try {
        const res = await profileStore.saveProfileData(codeRef.current, payload, revRef.current, force)
        if (res?.error === 'conflict') {
          pendingPayload.current = null
          setSaveState('conflict')
          return
        }
        if (res?.error === 'not_found') {
          pendingPayload.current = payload
          setSaveState('offline')
          return
        }
        revRef.current = res?.rev ?? revRef.current
        pendingPayload.current = null
        lastSavedJsonRef.current = JSON.stringify(payload)
        try {
          localStorage.setItem(
            cacheKeyFor(codeRef.current),
            JSON.stringify({
              profile: {
                id: activeProfile?.id,
                name: activeProfile?.name,
                aircraft: activeProfile?.aircraft,
                type: activeProfile?.type || 'leader',
              },
              data: payload,
              rev: revRef.current,
            })
          )
        } catch {
          // stockage indisponible : pas bloquant
        }
        setSaveState('saved')
      } catch {
        pendingPayload.current = payload
        setSaveState('offline')
      }
    },
    [activeProfile]
  )

  // Synchronisation entre appareils : si un autre appareil a sauvegardé,
  // on adopte sa version (sauf si des modifications locales sont en cours)
  const pollProfile = useCallback(async () => {
    if (pendingPayload.current) return
    const payloadJson = JSON.stringify(totalPayload())
    try {
      const profile = await profileStore.getProfile(identRef.current, codeRef.current)
      if (!profile || profile.error === 'not_found') return
      if (profile.rev === revRef.current) return
      if (payloadJson !== lastSavedJsonRef.current) {
        // Le serveur a changé pendant qu'on avait des modifications locales
        // non sauvegardées : conflit détecté, l'utilisateur décide
        setSaveState('conflict')
        return
      }
      if (saveState === 'offline' || saveState === 'conflict') setSaveState('saved')
      applyProfileData(profile)
    } catch {
      // hors ligne temporaire : silencieux, la prochaine passe s'en charge
    }
  }, [totalPayload, applyProfileData, saveState])

  // Veille de synchronisation (toutes les 15 s) tant qu'un profil est chargé
  useEffect(() => {
    if (!isConnected || !loaded) return
    const timer = setInterval(() => pollProfile(), 15000)
    return () => clearInterval(timer)
  }, [isConnected, loaded, pollProfile])

  // Veille de reprise : tant qu'un payload est en attente et qu'on
  // n'est ni hors ligne effectif ni en conflit, on retente toutes les 30 s
  useEffect(() => {
    if (!isConnected || !loaded) return
    const timer = setInterval(() => {
      const payload = pendingPayload.current
      if (payload && saveState === 'offline') {
        performSave(payload, false)
      }
    }, 30000)
    return () => clearInterval(timer)
  }, [isConnected, loaded, saveState, performSave])

  // Charger le profil + ses données depuis Supabase quand le code change
  useEffect(() => {
    if (!code || !identifiant) {
      // eslint-disable-next-line react/set-state-in-effect -- réinitialisation volontaire à la déconnexion
      setActiveProfile(null)
      setTasks([])
      setTeams([])
      setAssignments({})
      setMembers([])
      setDayMembers([])
      setPrimeRequests([])
      setPrepTasks([])
      setPockets([])
      setNotes([])
      setLoaded(false)
      setSaveState('saved')
      revRef.current = 0
      return
    }

    let cancelled = false
    setLoading(true)
    setError('')

    profileStore
      .getProfile(identifiant, code)
      .then((profile) => {
        if (cancelled) return
        if (profile?.locked) {
          // Verrouillage anti force brute : on refuse l'accès sans utiliser le cache
          setError('Too many sign-in attempts: try again in 15 minutes.')
          setLoaded(false)
          setIsAdmin(false)
          return
        }
        if (profile?.pending) {
          setError('Your account is awaiting validation by an administrator. Try again later.')
          setLoaded(false)
          setIsAdmin(false)
          return
        }
        if (!profile) {
          // Le couple identifiant + code n'existe pas : on déconnecte
          localStorage.removeItem(ACTIVE_CODE_KEY)
          localStorage.removeItem(ACTIVE_IDENT_KEY)
          localStorage.removeItem(ACTIVE_AT_KEY)
          setCode('')
          setIdentifiant('')
          setActiveProfile(null)
          setLoaded(false)
          return
        }
        applyProfileData(profile)
        // Session déjà active (rechargement de page) : on re-vérifie le statut admin
        profileStore
          .checkAdmin(code)
          .then((admin) => {
            if (!cancelled) setIsAdmin(admin?.ok === true && !admin?.locked)
          })
          .catch(() => {
            if (!cancelled) setIsAdmin(false)
          })
        setLoaded(true)
      })
      .catch((err) => {
        if (cancelled) return
        // Repli hors ligne : on utilise la dernière version connue de ce profil
        let cached = null
        try {
          cached = JSON.parse(localStorage.getItem(cacheKeyFor(code)) || 'null')
        } catch {
          cached = null
        }
        if (cached?.data) {
          applyProfileData({
            id: cached.profile?.id,
            name: cached.profile?.name,
            aircraft: cached.profile?.aircraft,
            type: cached.profile?.type || 'leader',
            rev: cached.rev ?? 0,
            data: cached.data,
          })
          setIsAdmin(false)
          setLoaded(true)
          setSaveState('offline')
        } else {
          setError('Unable to sign in: ' + (err.message || 'network error'))
          setIsAdmin(false)
          setLoaded(false)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [code, identifiant, applyProfileData])

  // Sauvegarde des données dans Supabase (debounce) une fois chargées
  useEffect(() => {
    if (!isConnected || !loaded) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const payload = totalPayload()
      if (JSON.stringify(payload) === lastSavedJsonRef.current) return
      performSave(payload, false)
    }, 600)
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [isConnected, loaded, code, tasks, teams, assignments, members, prepTasks, notes, pockets, performSave, totalPayload])

  // Archive automatiquement la charge quand son jour est passé (jour logique :
  // bascule à 6 h). La charge du jour reste active ; les précédentes passent
  // dans « Previous workloads » (10 dernières), comme le fait le serveur.
  useEffect(() => {
    if (!isConnected || !loaded || !charge) return
    const archiveIfStale = () => {
      if (!charge.date) return
      const d = logicalToday()
      const todayIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`
      if (String(charge.date) >= todayIso) return
      const entry = charge
      const key = (c) => [c?.date, c?.aircraft, c?.sentAt, c?.leaderName].join('|')
      setCharge(null)
      setChargeHistory((prev) => {
        const list = Array.isArray(prev) ? prev : []
        if (list.some((h) => key(h) === key(entry))) return list
        return [entry, ...list].slice(0, 10)
      })
    }
    archiveIfStale()
    const timer = setInterval(archiveIfStale, 5 * 60 * 1000)
    document.addEventListener('visibilitychange', archiveIfStale)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', archiveIfStale)
    }
  }, [isConnected, loaded, charge])

  const resolveConflict = useCallback(
    async (mode) => {
      if (mode === 'reload') {
        try {
          const profile = await profileStore.getProfile(identRef.current, codeRef.current)
          if (!profile || profile.error === 'not_found') {
            setSaveState('offline')
            return
          }
          applyProfileData(profile)
          pendingPayload.current = null
          setSaveState('saved')
        } catch {
          setSaveState('offline')
        }
      } else {
        const payload = totalPayload()
        await performSave(payload, true)
      }
    },
    [applyProfileData, totalPayload, performSave]
  )

  const connectProfile = useCallback(async (profileIdentifiant, profileCode) => {
    const ident = String(profileIdentifiant || '').trim().toLowerCase()
    const c = String(profileCode || '').trim()
    if (!ident || !c) return { ok: false, error: 'Enter your username and your code.' }
    const exists = await profileStore.profileExists(ident, c)
    if (exists?.locked) return { ok: false, error: 'Too many sign-in attempts: try again in 15 minutes.' }
    if (exists?.pending) return { ok: false, error: 'This account is awaiting validation by an administrator.' }
    if (!exists?.ok) return { ok: false, error: 'Incorrect username or code.' }
    localStorage.setItem(ACTIVE_CODE_KEY, c)
    localStorage.setItem(ACTIVE_IDENT_KEY, ident)
    localStorage.setItem(ACTIVE_AT_KEY, String(Date.now()))
    setIdentifiant(ident)
    setCode(c)
    try {
      const admin = await profileStore.checkAdmin(c)
      setIsAdmin(admin?.ok === true && !admin?.locked)
    } catch {
      setIsAdmin(false)
    }
    return { ok: true }
  }, [])

  const createProfile = useCallback(
    async ({ identifiant: profileIdentifiant, code: profileCode, name, aircraft, type }) => {
      const ident = String(profileIdentifiant || '').trim().toLowerCase()
      const c = String(profileCode || '').trim()
      if (!c) return { ok: false, error: 'The code is required.' }
      if (!name || !String(name).trim()) return { ok: false, error: 'The profile name is required.' }
      try {
        const res = await profileStore.createProfile(
          ident,
          c,
          String(name).trim(),
          String(aircraft || '').trim(),
          type || 'leader'
        )
        const finalIdent = res?.identifiant || ident
        localStorage.setItem(ACTIVE_CODE_KEY, c)
        localStorage.setItem(ACTIVE_IDENT_KEY, finalIdent)
        localStorage.setItem(ACTIVE_AT_KEY, String(Date.now()))
        setIdentifiant(finalIdent)
        setCode(c)
        return { ok: true, identifiant: finalIdent }
      } catch (err) {
        if (err.message === 'code_exists') {
          return { ok: false, error: 'This code is already in use. Choose another code.' }
        }
        if (err.message === 'code_too_short') {
          return { ok: false, error: 'The code must contain at least 8 characters.' }
        }
        if (err.message === 'identifiant_indisponible') {
          return { ok: false, error: 'This username is already in use. Choose another one.' }
        }
        return { ok: false, error: 'Failed to create: ' + (err.message || 'network error') }
      }
    },
    []
  )

  const requestProfile = useCallback(async (profileIdentifiant, profileCode, name, managerId) => {
    try {
      const res = await profileStore.requestProfile(
        String(profileIdentifiant || '').trim().toLowerCase(),
        String(profileCode || '').trim(),
        String(name || '').trim(),
        managerId || null
      )
      if (
        res?.error === 'code_exists' ||
        res?.error === 'code_reserve' ||
        res?.error === 'code_indisponible'
      )
        return { ok: false, error: 'This code is already in use. Choose another one.' }
      if (res?.error === 'identifiant_indisponible')
        return { ok: false, error: 'This username is already in use. Choose another one.' }
      if (res?.error === 'identifiant_court')
        return { ok: false, error: 'The username must contain at least 3 characters.' }
      if (res?.error === 'trop_de_tentatives')
        return {
          ok: false,
          error: 'Too many sign-up attempts. Try again in 15 minutes.',
        }
      if (res?.error === 'code_too_short')
        return { ok: false, error: 'The code must contain at least 8 characters.' }
      if (res?.error === 'nom_requis')
        return { ok: false, error: 'The name is required.' }
      if (res?.error === 'manager_requis')
        return { ok: false, error: 'Select your manager from the list.' }
      if (res?.ok) return { ok: true }
      return { ok: false, error: 'Failed to send the request: ' + (res?.error || 'error') }
    } catch (err) {
      return { ok: false, error: 'Failed to send the request: ' + (err.message || 'network error') }
    }
  }, [])

  const changeAdminCode = useCallback(async (oldCode, newCode) => {
    try {
      const res = await profileStore.setAdminCode(oldCode, newCode)
      if (res?.error === 'bad_old') return { ok: false, error: 'The old administrator code is incorrect.' }
      if (res?.error === 'code_too_short') return { ok: false, error: 'The new code must contain at least 8 characters.' }
      if (res?.error === 'locked') return { ok: false, error: 'Too many attempts: try again in 15 minutes.' }
      if (res?.ok !== true) return { ok: false, error: 'Failed to change the code.' }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: 'Failed to change the code: ' + (err.message || 'network error') }
    }
  }, [])

  const updateOwnProfile = useCallback(async ({ name, aircraft }) => {
    try {
      const res = await profileStore.updateProfileMeta(codeRef.current, name, aircraft)
      if (res?.error === 'not_found') return { ok: false, error: 'Profile not found.' }
      setActiveProfile((prev) => (prev ? { ...prev, name, aircraft } : prev))
      return { ok: true }
    } catch (err) {
      return { ok: false, error: 'Failed to update: ' + (err.message || 'network error') }
    }
  }, [])

  const disconnect = useCallback(() => {
    localStorage.removeItem(ACTIVE_CODE_KEY)
    localStorage.removeItem(ACTIVE_IDENT_KEY)
    localStorage.removeItem(ACTIVE_AT_KEY)
    setCode('')
    setIdentifiant('')
    setActiveProfile(null)
    setTasks([])
    setTeams([])
    setAssignments({})
    setMembers([])
    setDayMembers([])
    setPrimeRequests([])
    setPrepTasks([])
    setPockets([])
    setNotes([])
    setLoaded(false)
    setIsAdmin(false)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    pendingPayload.current = null
    revRef.current = 0
    lastSavedJsonRef.current = ''
    setSaveState('saved')
  }, [])

  const deleteProfile = useCallback(
    async (profileCode) => {
      const target = profileCode || code
      if (!target) return { ok: false }
      try {
        await profileStore.deleteProfile(target)
        localStorage.removeItem(cacheKeyFor(target))
        if (isConnected && target === code) {
          disconnect()
        }
        return { ok: true }
      } catch (err) {
        return { ok: false, error: err.message }
      }
    },
    [code, isConnected, disconnect]
  )

  const { addTasks, assignTask, unassignTask, removeTask, removeTasksByBlock, removeTasksByZone, removeTasksByIds, updateTask, updateTasks } = taskActions({
    tasks,
    setTasks,
    setAssignments,
  })
  const { addTeam, updateTeam, removeTeam, addMember, addMembers, addDayMember, addDayMembers, removeMember } = teamActions({
    setTeams,
    setAssignments,
    setMembers,
    setDayMembers,
  })
  const clearDayMembers = useCallback(() => {
    setTeams((ts) =>
      ts.map((t) => ({
        ...t,
        members: t.members.filter((m) => !dayMembers.includes(m)),
      }))
    )
    setDayMembers([])
  }, [dayMembers])
  const { addPrepTasks, removePrepTask, removePrepTasksByBlock, removePrepTasksByZone, removePrepTasksByIds, updatePrepTask, updatePrepTasks, clearPrepTasks } = prepActions({
    setPrepTasks,
    setPockets,
  })
  const { addPocket, renamePocket, addTasksToPocket, removeTasksFromPocket, removePocket } =
    pocketActions({ setPockets })
  const { addNote, updateNote, removeNote } = noteActions({ setNotes })

  // Partage des statuts entre agents d'un même binôme (même charge envoyée)
  const shareChargeStatus = useCallback(async (entries) => {
    if (!entries?.length) return
    try {
      await profileStore.agentShareChargeStatus(codeRef.current, entries)
    } catch {
      // hors ligne : le statut reste local, le prochain changement réessaiera
    }
  }, [])

  // Archive annuelle : ajoute/retire une tâche effectuée du cumul par ATA
  const archiveChargeStatus = useCallback(
    (task, newStatus) => {
      if (!task || !newStatus) return
      const old = String(task.mtxStatus || '')
      const next = String(newStatus)
      if (old === next) return
      const ata = ataOf(task.configSlot)
      const year = String(new Date().getFullYear())
      setAtaStats((prev) => {
        const nextStats = { ...(prev || {}) }
        const y = { ...(nextStats[year] || {}) }
        const list = Array.isArray(y[ata]) ? [...y[ata]] : []
        if (next === 'COMPLETE' && old !== 'COMPLETE') {
          list.push({
            seq: task.seq ?? '',
            description: task.description || '',
            workArea: task.workArea || '',
            taskBarcode: task.taskBarcode || '',
            taskType: task.taskType || '',
            slot: task.configSlot || '',
            aircraft: charge?.aircraft || '',
            teamName: charge?.teamName || '',
            date: charge?.date || new Date().toISOString().slice(0, 10),
          })
        } else if (old === 'COMPLETE' && next !== 'COMPLETE') {
          const key = (s) => `${s.seq}|${s.description}|${s.workArea}`
          const k = key(task)
          for (let i = list.length - 1; i >= 0; i -= 1) {
            if (key(list[i]) === k) {
              list.splice(i, 1)
              break
            }
          }
        }
        y[ata] = list
        nextStats[year] = y
        return nextStats
      })
    },
    [charge]
  )

  // Classe manuellement une tâche archivée dans une ATA (slot saisi par l'utilisateur)
  const reclassifyAtaTask = useCallback((year, fromAta, task, slot) => {
    const cleanSlot = String(slot || '').trim()
    const toAta = ataOf(cleanSlot)
    if (!task || !toAta) return
    const same = (s) =>
      String(s.seq ?? '') === String(task.seq ?? '') &&
      String(s.description || '') === String(task.description || '') &&
      String(s.workArea || '') === String(task.workArea || '')
    setAtaStats((prev) => {
      const nextStats = { ...(prev || {}) }
      const y = { ...(nextStats[year] || {}) }
      const from = Array.isArray(y[fromAta]) ? [...y[fromAta]] : []
      const idx = from.findIndex(same)
      if (idx < 0) return prev
      const entry = { ...from[idx], slot: cleanSlot }
      if (String(fromAta) === toAta) {
        from[idx] = entry
        y[fromAta] = from
      } else {
        from.splice(idx, 1)
        const to = Array.isArray(y[toAta]) ? [...y[toAta]] : []
        to.push(entry)
        if (from.length) y[fromAta] = from
        else delete y[fromAta]
        y[toAta] = to
      }
      nextStats[year] = y
      return nextStats
    })
    setCharge((prev) =>
      prev && Array.isArray(prev.tasks)
        ? {
            ...prev,
            tasks: prev.tasks.map((t) =>
              !ataOf(t.configSlot) &&
              String(t.seq ?? '') === String(task.seq ?? '') &&
              String(t.description || '') === String(task.description || '') &&
              String(t.workArea || '') === String(task.workArea || '')
                ? { ...t, configSlot: cleanSlot }
                : t
            ),
          }
        : prev
    )
  }, [])

  // Mise à jour d'une ligne de la charge agent (statut / note) — sauvegardée avec le profil.
  // Un changement de statut est partagé avec les autres agents du même binôme.
  const updateChargeTask = useCallback(
    (taskId, updates) => {
      const target =
        charge && Array.isArray(charge.tasks)
          ? charge.tasks.find((t) => t.id === taskId)
          : null
      setCharge((prev) =>
        prev && Array.isArray(prev.tasks)
          ? {
              ...prev,
              tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...updates } : t)),
            }
          : prev
      )
      if (
        target &&
        updates?.mtxStatus &&
        String(updates.mtxStatus) !== String(target.mtxStatus || '')
      ) {
        archiveChargeStatus(target, updates.mtxStatus)
        shareChargeStatus([
          {
            key: taskContentKey({ ...target, ...updates }),
            mtxStatus: updates.mtxStatus,
          },
        ])
      }
    },
    [charge, shareChargeStatus, archiveChargeStatus]
  )

  const updateChargeTasks = useCallback(
    (ids, updates) => {
      const set = new Set(ids || [])
      if (!set.size) return
      const targets = (charge?.tasks || []).filter((t) => set.has(t.id))
      setCharge((prev) =>
        prev && Array.isArray(prev.tasks)
          ? {
              ...prev,
              tasks: prev.tasks.map((t) => (set.has(t.id) ? { ...t, ...updates } : t)),
            }
          : prev
      )
      if (updates?.mtxStatus) {
        const entries = targets
          .filter((t) => String(t.mtxStatus || '') !== String(updates.mtxStatus))
          .map((t) => ({
            key: taskContentKey({ ...t, ...updates }),
            mtxStatus: updates.mtxStatus,
          }))
        if (entries.length) shareChargeStatus(entries)
        targets
          .filter((t) => String(t.mtxStatus || '') !== String(updates.mtxStatus))
          .forEach((t) => archiveChargeStatus(t, updates.mtxStatus))
      }
    },
    [charge, shareChargeStatus, archiveChargeStatus]
  )

  // Suivi (leader) : avancement des agents qui ont reçu une charge
  const refreshAgentsProgress = useCallback(async () => {
    if (!isConnected || !loaded) return
    if (activeProfile?.type === 'agent') return
    try {
      const res = await profileStore.leaderGetAgentsProgress(codeRef.current)
      if (res?.ok) setAgentsProgress(res.agents || [])
    } catch {
      // silencieux
    }
  }, [isConnected, loaded, activeProfile?.type])

  useEffect(() => {
    if (!isConnected || !loaded) return
    if (activeProfile?.type === 'agent') return
    refreshAgentsProgress()
    const timer = setInterval(refreshAgentsProgress, 60000)
    return () => clearInterval(timer)
  }, [isConnected, loaded, activeProfile?.type, activeProfile?.code, refreshAgentsProgress])

  // Retirer la charge d'un agent (l'agent ne la voit plus)
  const clearAgentCharge = useCallback(async (agentId) => {
    try {
      const res = await profileStore.leaderClearCharge(codeRef.current, agentId)
      if (res?.ok) setAgentsProgress((prev) => prev.filter((a) => a.id !== agentId))
      return res
    } catch {
      return { error: 'reseau' }
    }
  }, [])

  // Retirer les charges envoyées pour une équipe (vider la charge / supprimer l'équipe)
  const clearAgentChargesByTeam = useCallback(
    async (teamName) => {
      const targets = (agentsProgress || []).filter((a) => a.teamName === teamName)
      for (const a of targets) {
        try {
          await profileStore.leaderClearCharge(codeRef.current, a.id)
        } catch {
          // silencieux : le retrait manuel reste possible depuis le tableau de bord
        }
      }
      if (targets.length) {
        setAgentsProgress((prev) => prev.filter((a) => a.teamName !== teamName))
      }
    },
    [agentsProgress]
  )

  // Report automatique : les statuts posés par les agents s'appliquent aux Tâches du leader
  useEffect(() => {
    if (!agentsProgress.length) return
    const statusByKey = {}
    agentsProgress.forEach((a) => {
      ;(a.tasks || []).forEach((t) => {
        if (!t.mtxStatus) return
        const key = taskContentKey(t)
        const cur = statusByKey[key]
        // Binômes : le COMPLETE est prioritaire (si un agent a terminé la
        // ligne, le leader la voit COMPLETE) ; sinon le dernier rapport gagne.
        if (cur === 'COMPLETE' && t.mtxStatus !== 'COMPLETE') return
        statusByKey[key] = t.mtxStatus
      })
    })
    if (!Object.keys(statusByKey).length) return
    // eslint-disable-next-line react/set-state-in-effect -- report automatique des statuts des agents
    setTasks((prev) => {
      let changed = false
      const next = prev.map((t) => {
        const s = statusByKey[taskContentKey(t)]
        if (s && s !== t.mtxStatus) {
          // Une ligne passée en COMPLETE par le leader n'est jamais rétrogradée
          // par le rapport de l'agent (le leader peut toujours surpasser).
          if (t.mtxStatus === 'COMPLETE' && s !== 'COMPLETE') return t
          changed = true
          return { ...t, mtxStatus: s }
        }
        return t
      })
      return changed ? next : prev
    })
  }, [agentsProgress])

  const addPrimeRequest = useCallback((req) => {
    setPrimeRequests((prev) => [...prev, req])
  }, [])

  const updatePrimeRequest = useCallback((id, updates) => {
    setPrimeRequests((prev) => prev.map((r) => (r.id === id ? { ...r, ...updates } : r)))
  }, [])

  const removePrimeRequest = useCallback((id) => {
    setPrimeRequests((prev) => prev.filter((r) => r.id !== id))
  }, [])

  const clearPrimeRequests = useCallback(() => setPrimeRequests([]), [])

  const addToiletPrime = useCallback((req) => {
    setToiletPrimes((prev) => [...prev, req])
  }, [])

  const updateToiletPrime = useCallback((id, updates) => {
    setToiletPrimes((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...updates } : r))
    )
  }, [])

  const removeToiletPrime = useCallback((id) => {
    setToiletPrimes((prev) => prev.filter((r) => r.id !== id))
  }, [])

  const setWorkScheduleDay = useCallback((date, code) => {
    if (!date) return
    setWorkSchedule((prev) => {
      const next = { ...(prev || {}) }
      if (!code) delete next[date]
      else next[date] = code
      return next
    })
  }, [])

  const clearWorkScheduleYear = useCallback((year) => {
    const prefix = `${year}-`
    setWorkSchedule((prev) => {
      const next = {}
      Object.entries(prev || {}).forEach(([k, v]) => {
        if (!String(k).startsWith(prefix)) next[k] = v
      })
      return next
    })
  }, [])

  // Récupération d'une insertion « pochette » depuis une consigne : crée une
  // équipe par pochette avec ses lignes affectées (tâches retrouvées par
  // contenu ou recréées), prêtes à recevoir les agents.
  const createTeamsFromPockets = useCallback(
    (pocketList) => {
      let nextTasks = [...(tasks || [])]
      const byKey = new Map(nextTasks.map((t) => [taskContentKey(t), t]))
      let nextTeams = [...(teams || [])]
      const nextAssignments = { ...(assignments || {}) }
      let created = 0
      let reused = 0
      let assigned = 0
      ;(pocketList || []).forEach((p) => {
        const name = String(p?.name || '').trim()
        if (!name) return
        const taskIds = []
        ;(p.tasks || []).forEach((t) => {
          if (!t || !t.description) return
          const key = taskContentKey(t)
          let found = byKey.get(key)
          if (!found) {
            found = { ...t, id: makeId('task') }
            nextTasks.push(found)
            byKey.set(key, found)
          }
          taskIds.push(found.id)
        })
        let team = nextTeams.find(
          (tm) => String(tm.name || '').trim().toLowerCase() === name.toLowerCase()
        )
        if (team) {
          reused += 1
        } else {
          team = {
            id: makeId('team'),
            name,
            members: [],
            color: TEAM_COLORS[nextTeams.length % TEAM_COLORS.length],
            locked: false,
          }
          nextTeams.push(team)
          created += 1
        }
        taskIds.forEach((id) => {
          const cur = Array.isArray(nextAssignments[id])
            ? nextAssignments[id]
            : nextAssignments[id]
            ? [nextAssignments[id]]
            : []
          if (!cur.includes(team.id)) {
            nextAssignments[id] = [...cur, team.id]
            assigned += 1
          }
        })
      })
      setTasks(nextTasks)
      setTeams(nextTeams)
      setAssignments(nextAssignments)
      return { created, reused, assigned }
    },
    [tasks, teams, assignments]
  )

  const removeChargeHistoryEntry = useCallback(
    (index) => {
      const entry = Array.isArray(chargeHistory) ? chargeHistory[index] : null
      setChargeHistory((prev) =>
        Array.isArray(prev) ? prev.filter((_, i) => i !== index) : prev
      )
      if (!entry || !Array.isArray(entry.tasks)) return
      const completed = entry.tasks.filter((t) => t.mtxStatus === 'COMPLETE')
      if (!completed.length) return
      const targetYear =
        String(entry.date || '').slice(0, 4) || String(new Date().getFullYear())
      const exactKey = (s) =>
        [
          s.seq ?? '',
          s.description || '',
          s.workArea || '',
          s.date || '',
          s.aircraft || '',
        ].join('|')
      const contentKey = (s) =>
        [s.seq ?? '', s.description || '', s.workArea || ''].join('|')
      setAtaStats((prev) => {
        const stats = { ...(prev || {}) }
        const groups = []
        Object.keys(stats).forEach((yr) => {
          const y = stats[yr] || {}
          Object.keys(y).forEach((ata) => {
            if (Array.isArray(y[ata])) groups.push({ yr, ata, list: [...y[ata]] })
          })
        })
        groups.sort(
          (a, b) => (a.yr === targetYear ? 0 : 1) - (b.yr === targetYear ? 0 : 1)
        )
        completed.forEach((t) => {
          const target = {
            seq: t.seq,
            description: t.description,
            workArea: t.workArea,
            date: entry.date,
            aircraft: entry.aircraft,
          }
          const ek = exactKey(target)
          const ck = contentKey(target)
          let hit = null
          for (const g of groups) {
            const idx = g.list.findIndex((s) => exactKey(s) === ek)
            if (idx >= 0) {
              hit = { g, idx }
              break
            }
          }
          if (!hit) {
            for (const g of groups) {
              const idx = g.list.findIndex((s) => contentKey(s) === ck)
              if (idx >= 0) {
                hit = { g, idx }
                break
              }
            }
          }
          if (hit) hit.g.list.splice(hit.idx, 1)
        })
        groups.forEach(({ yr, ata, list }) => {
          const y = { ...(stats[yr] || {}) }
          if (list.length) y[ata] = list
          else delete y[ata]
          stats[yr] = y
        })
        return stats
      })
    },
    [chargeHistory]
  )

  const removeAtaTask = useCallback((year, ata, task) => {
    if (!task) return
    const keyOf = (s) =>
      [
        s.seq ?? '',
        s.description || '',
        s.workArea || '',
        s.taskBarcode || '',
        s.date || '',
        s.aircraft || '',
      ].join('|')
    const k = keyOf(task)
    setAtaStats((prev) => {
      const stats = { ...(prev || {}) }
      const y = { ...(stats[year] || {}) }
      const list = Array.isArray(y[ata]) ? [...y[ata]] : []
      const idx = list.findIndex((s) => keyOf(s) === k)
      if (idx < 0) return prev
      list.splice(idx, 1)
      if (list.length) y[ata] = list
      else delete y[ata]
      stats[year] = y
      return stats
    })
  }, [])

  const resetData = useCallback(() => {
    setTasks([])
    setTeams([])
    setAssignments({})
    setPrepTasks([])
    setPockets([])
    setDayMembers([])
    setDayLeaders([])
    // Seules les consignes [C] sont effacées : les notes du Bloc-notes sont conservées
    setNotes((prev) => prev.filter((n) => !String(n.title || '').startsWith('[C] ')))
  }, [])

  // Restaure une session locale sauvegardée (snapshot). La sauvegarde
  // automatique la persiste ensuite dans le profil (cloud + cache local).
  const restoreSession = useCallback((data) => {
    const toArray = (v) => (Array.isArray(v) ? v : [])
    const toObject = (v) =>
      v && typeof v === 'object' && !Array.isArray(v) ? v : {}
    const rawAssignments = toObject(data?.assignments)
    const normalized = {}
    Object.keys(rawAssignments).forEach((k) => {
      const v = rawAssignments[k]
      normalized[k] = Array.isArray(v) ? v : v ? [v] : []
    })
    setTasks(toArray(data?.tasks))
    setTeams(toArray(data?.teams))
    setAssignments(normalized)
    setMembers(toArray(data?.members))
    setDayMembers(toArray(data?.dayMembers))
    setDayLeaders(toArray(data?.dayLeaders))
    setPrimeRequests(toArray(data?.primeRequests))
    setPrepTasks(toArray(data?.prepTasks))
    setPockets(toArray(data?.pockets))
    setNotes(toArray(data?.notes))
    setCharge(data?.charge && typeof data.charge === 'object' ? data.charge : null)
    setChargeHistory(
      toArray(data?.chargeHistory).filter((h) => h && typeof h === 'object')
    )
    setAtaStats(
      data?.ataStats &&
        typeof data.ataStats === 'object' &&
        !Array.isArray(data.ataStats)
        ? data.ataStats
        : {}
    )
    setToiletPrimes(toArray(data?.toiletPrimes))
    setWorkSchedule(
      data?.workSchedule && typeof data.workSchedule === 'object' && !Array.isArray(data.workSchedule)
        ? data.workSchedule
        : {}
    )
  }, [])

const value = {
    tasks, teams, assignments, members, dayMembers, dayLeaders, prepTasks, notes, pockets,
    primeRequests,
    charge, chargeHistory, ataStats, updateChargeTask, updateChargeTasks, reclassifyAtaTask, removeChargeHistoryEntry, removeAtaTask, agentsProgress, refreshAgentsProgress, clearAgentCharge, clearAgentChargesByTeam,
    toiletPrimes, addToiletPrime, updateToiletPrime, removeToiletPrime,
    workSchedule, setWorkScheduleDay, clearWorkScheduleYear,
    activeProfile, code, isAdmin,
    loading, error, saveState, resolveConflict,
    connectProfile, createProfile, requestProfile, disconnect, deleteProfile,
    changeAdminCode, updateOwnProfile,
    addTasks, addTeam, updateTeam, removeTeam, assignTask, unassignTask,
      removeTask, removeTasksByBlock, removeTasksByZone, removeTasksByIds, updateTask, updateTasks, addMember, addMembers, addDayMember, addDayMembers,
    clearDayMembers, removeMember, resetData, restoreSession,
      addPrepTasks, removePrepTask, removePrepTasksByBlock, removePrepTasksByZone, removePrepTasksByIds, updatePrepTask, updatePrepTasks, clearPrepTasks,
    addPocket, renamePocket, addTasksToPocket, removeTasksFromPocket, removePocket,
    createTeamsFromPockets,
    addNote, updateNote, removeNote,
    addPrimeRequest, updatePrimeRequest, removePrimeRequest, clearPrimeRequests,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
