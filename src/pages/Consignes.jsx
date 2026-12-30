import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import * as profileStore from '../lib/profileStore'
import { supabase } from '../lib/supabase'
import { useApp } from '../context/AppContext'
import { hashCodeKey, currentWeekLabel, isAssignedTo, logicalToday } from '../utils/helpers'
import RichEditor from '../components/RichEditor'
import ConsignesAvions from '../components/ConsignesAvions'
import {
  Plus,
  X,
  Check,
  Trash2,
  Pencil,
  MessageSquare,
  ImagePlus,
  Send,
  FolderOpen,
  Folder,
  FolderPlus,
  Plane,
  ChevronDown,
  ChevronRight,
  Users,
} from 'lucide-react'

const utf8ToBase64 = (s) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

const base64ToUtf8 = (b64) => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

const parsePocketsFromHtml = (html) => {
  try {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html')
    const el = doc.querySelector('[data-aeroteam-pockets]')
    if (!el) return null
    const data = JSON.parse(base64ToUtf8(el.getAttribute('data-aeroteam-pockets') || ''))
    return Array.isArray(data?.pockets) ? data.pockets : null
  } catch {
    return null
  }
}

// Charte Air France — bleus identitaires (+ rouge en touche)
const PALETTE = [
  '#051039',
  '#003165',
  '#14438b',
  '#0045b6',
  '#27395d',
  '#315882',
  '#00659d',
  '#0070c4',
  '#0e95d3',
  '#62728e',
  '#3d82bd',
  '#ff0000',
]

// Numéro de semaine d'un nom de dossier (tolérant : « Semaine 38 », « S38 », « 38 »…)
function parseWeekNumber(name) {
  const s = String(name || '')
  const m = s.match(/(?:semaine|sem\.?|s)\s*\.?\s*[n°]*\s*(\d{1,2})\b/i)
  if (m) return parseInt(m[1], 10) || 0
  const nums = s.match(/\d{1,2}/g) || []
  for (const n of nums) {
    const v = parseInt(n, 10)
    if (v >= 1 && v <= 53) return v
  }
  return 0
}

function currentWeekNumNow() {
  return parseWeekNumber(currentWeekLabel())
}

export default function Consignes() {
  const { activeProfile, code, isAdmin, pockets, prepTasks, tasks, teams, assignments, createTeamsFromPockets } = useApp()
  const [pocketImportFor, setPocketImportFor] = useState(null)
  const [pocketImportMsg, setPocketImportMsg] = useState('')
  const [folders, setFolders] = useState(null)
  const [error, setError] = useState('')
  const [selectedDossierId, setSelectedDossierId] = useState(null)
  const [messages, setMessages] = useState(null)
  const [messagesError, setMessagesError] = useState('')
  const [expanded, setExpanded] = useState([])

  const [currentWeekNum, setCurrentWeekNum] = useState(currentWeekNumNow)
  const autoWeekRef = useRef('')

  useEffect(() => {
    const update = () => setCurrentWeekNum(currentWeekNumNow())
    const timer = setInterval(update, 60 * 60 * 1000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  const [folderModal, setFolderModal] = useState(null)
  const [folderName, setFolderName] = useState('')
  const [folderCouleur, setFolderCouleur] = useState(PALETTE[0])
  const [folderSaving, setFolderSaving] = useState(false)
  const [folderError, setFolderError] = useState('')

  const [myKey, setMyKey] = useState('')

  const [replyText, setReplyText] = useState('')
  const [replyHtml, setReplyHtml] = useState('')
  const [replyFiles, setReplyFiles] = useState([])
  const [replyPreviews, setReplyPreviews] = useState([])
  const [sending, setSending] = useState(false)
  const [replyError, setReplyError] = useState('')
  // Insertion de pochettes virtuelles dans la consigne
  const [pocketPickerOpen, setPocketPickerOpen] = useState(false)
  const [pocketPick, setPocketPick] = useState([])
  // Insertion de l'état des tâches par équipe (Fait / Fait partiellement)
  const [teamPickerOpen, setTeamPickerOpen] = useState(false)
  const [teamPick, setTeamPick] = useState({})
  // Modification d'un message envoyé
  const [editMsgId, setEditMsgId] = useState(null)
  const [editMsgHtml, setEditMsgHtml] = useState('')
  const [editMsgText, setEditMsgText] = useState('')
  const [editMsgBusy, setEditMsgBusy] = useState(false)
  const [editMsgError, setEditMsgError] = useState('')

  const saveEditedMessage = async () => {
    if (!editMsgId) return
    setEditMsgBusy(true)
    setEditMsgError('')
    try {
      const res = await profileStore.updateMessage(
        editMsgId,
        editMsgText,
        editMsgHtml,
        myKey,
        activeProfile?.code
      )
      if (res?.error === 'not_allowed') setEditMsgError('You can only edit your own messages.')
      else if (res?.error) setEditMsgError('Failed to update.')
      else {
        setEditMsgId(null)
        setEditMsgHtml('')
        setEditMsgText('')
        await loadMessages(selectedDossierId)
      }
    } catch {
      setEditMsgError('Failed to update (offline?).')
    }
    setEditMsgBusy(false)
  }

  // Lignes d'une pochette (les tâches référencées, préparation puis tâches)
  const pocketLines = (pocket) => {
    const ids = Array.isArray(pocket?.taskIds) ? pocket.taskIds : []
    return ids
      .map((id) => prepTasks.find((t) => t.id === id) || tasks.find((t) => t.id === id))
      .filter(Boolean)
  }

  const escapeHtml = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

  const insertPockets = () => {
    const chosen = pocketPick
      .map((id) => (pockets || []).find((p) => p.id === id))
      .filter(Boolean)
    if (!chosen.length) return
    const payload = {
      v: 1,
      createdAt: new Date().toISOString(),
      pockets: chosen.map((p) => ({
        name: p.name,
        tasks: pocketLines(p).map((t) => ({
          seq: t.seq ?? '',
          description: t.description || '',
          taskType: t.taskType || '',
          workArea: t.workArea || '',
          taskBarcode: t.taskBarcode || '',
          configSlot: t.configSlot || '',
          skills: t.skills || '',
          registration: t.registration || '',
          scheduledHours: t.scheduledHours || '',
          taskDescription: t.taskDescription || '',
          taskSteps: t.taskSteps || '',
        })),
      })),
    }
    const marker = `<span data-aeroteam-pockets="${utf8ToBase64(
      JSON.stringify(payload)
    )}" style="display:none"></span>`
    const html =
      '<p>&nbsp;</p><p><strong>À suivre :</strong></p><p>&nbsp;</p>' +
      chosen
      .map((p) => {
        const lines = pocketLines(p)
        // Simplicité : le titre de la pochette puis uniquement les numéros de
        // lignes (Lxxx), tous sur une seule ligne (sans libellé de bloc).
        const nums = lines
          .filter((t) => t.seq !== undefined && t.seq !== '')
          .map((t) => `L${escapeHtml(t.seq)}`)
          .join(', ')
        return (
          `<p><strong>📁 ${escapeHtml(p.name)}</strong></p>` +
          '<p>&nbsp;</p>' +
          `<p>${nums}</p>` +
          '<p>&nbsp;</p>'
        )
      })
      .join('') +
      marker
    setReplyHtml((prev) => `${prev || ''}${html}`)
    // Met aussi à jour le texte brut (sert au bouton Envoyer) — le marqueur
    // caché est exclu du texte brut.
    const plain = html.replace(/<span data-aeroteam-pockets[^>]*><\/span>/i, '')
    setReplyText((prev) =>
      `${prev || ''} ${plain.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}`.trim()
    )
    setPocketPickerOpen(false)
    setPocketPick([])
  }

  // Toutes les équipes (même sans tâche : l'état inséré est le titre de la
  // consigne, « Fait » ou « Fait partiellement »)
  const teamsForStatus = useMemo(
    () =>
      (teams || [])
        .map((team) => ({
          team,
          count: (tasks || []).filter((t) => isAssignedTo(assignments, t.id, team.id)).length,
        }))
        .sort((a, b) => String(a.team.name).localeCompare(String(b.team.name))),
    [teams, tasks, assignments]
  )

  const insertTeamStatus = () => {
    const picked = teamsForStatus.filter((x) => teamPick[x.team.id])
    if (!picked.length) return
    const raw = logicalToday().toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    const dateLabel = raw.charAt(0).toUpperCase() + raw.slice(1)
    const done = picked
      .map(
        ({ team }) =>
          `<p><strong>${escapeHtml(team.name)}</strong> : ${escapeHtml(teamPick[team.id])}</p>`
      )
      .join('')
    const remaining = teamsForStatus
      .filter((x) => !teamPick[x.team.id])
      .map(({ team }) => `<li>${escapeHtml(team.name)}</li>`)
      .join('')
    const html =
      `<p><strong>${escapeHtml(dateLabel)}</strong></p><p>&nbsp;</p>` +
      done +
      (remaining ? `<p><strong>Restant :</strong></p><ul>${remaining}</ul>` : '')
    setReplyHtml((prev) => `${prev || ''}${html}`)
    setReplyText((prev) =>
      `${prev || ''} ${html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}`.trim()
    )
    setTeamPickerOpen(false)
    setTeamPick({})
  }

  useEffect(() => {
    let cancelled = false
    hashCodeKey(code).then((key) => {
      if (!cancelled) setMyKey(key)
    })
    return () => {
      cancelled = true
    }
  }, [code])

  const loadFolders = useCallback(
    async (skipIfEditing) => {
      if (skipIfEditing && folderModal) return
      try {
        const res = await profileStore.getFolders()
        setError('')
        setFolders(res?.folders || [])
      } catch {
        setError('Unable to load instructions (offline?).')
      }
    },
    [folderModal]
  )

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- chargement initial
    loadFolders(false)
    const timer = setInterval(() => loadFolders(true), 15000)
    return () => clearInterval(timer)
  }, [loadFolders])

  // Création automatique du dossier de la semaine en cours (ex. « SEMAINE 52 »)
  // s'il n'existe pas encore — évite de le créer à la main chaque semaine.
  useEffect(() => {
    if (!folders || currentWeekNum <= 0) return
    const key = String(currentWeekNum)
    const hasWeek = folders.some(
      (f) => !f.parent_id && parseWeekNumber(f.name) === currentWeekNum
    )
    if (hasWeek) {
      autoWeekRef.current = key
      return
    }
    if (autoWeekRef.current === key) return
    autoWeekRef.current = key
    ;(async () => {
      try {
        const weekCount = folders.filter((f) => !f.parent_id).length
        const couleur = PALETTE[weekCount % PALETTE.length] || PALETTE[0]
        await profileStore.addFolder(
          null,
          `SEMAINE ${currentWeekNum}`,
          couleur,
          activeProfile?.name || ''
        )
      } catch {
        autoWeekRef.current = ''
      }
      await loadFolders(false)
    })()
  }, [folders, currentWeekNum, activeProfile, loadFolders])

  const loadMessages = useCallback(async (dossierId) => {
    try {
      const res = await profileStore.getMessages(dossierId)
      setMessagesError('')
      setMessages(res?.messages || [])
    } catch {
      setMessagesError('Unable to load the conversation (offline?).')
      setMessages([])
    }
  }, [])

  useEffect(() => {
    if (!selectedDossierId) {
      // eslint-disable-next-line react/set-state-in-effect -- fermeture de la conversation
      setMessages(null)
      setMessagesError('')
      return
    }
    // eslint-disable-next-line react/set-state-in-effect -- ouverture de la conversation
    setMessages(null)
    loadMessages(selectedDossierId)
    const timer = setInterval(() => loadMessages(selectedDossierId), 15000)
    return () => clearInterval(timer)
  }, [selectedDossierId, loadMessages])

  const folderMap = useMemo(() => new Map((folders || []).map((f) => [f.id, f])), [folders])

  // Arborescence : semaines -> avions (conversations)
  const tree = useMemo(() => {
    const byParent = {}
    ;(folders || []).forEach((f) => {
      const key = f.parent_id || 'root'
      if (!byParent[key]) byParent[key] = []
      byParent[key].push(f)
    })
    const weeks = (byParent.root || [])
      .map((wf) => ({
        folder: wf,
        weekNum: parseWeekNumber(wf.name),
        children: (byParent[wf.id] || []).sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .sort((a, b) => {
        const aCur = currentWeekNum > 0 && a.weekNum === currentWeekNum
        const bCur = currentWeekNum > 0 && b.weekNum === currentWeekNum
        if (aCur !== bCur) return aCur ? -1 : 1
        return b.weekNum - a.weekNum
      })
    const orphanMessages = selectedDossierId === '__none__' || messages?.length
    if (orphanMessages && !weeks.some((w) => w.folder.id === '__sans_dossier__')) {
      // dossier virtuel : messages orphelins éventuels visibles au besoin
    }
    return weeks
  }, [folders, selectedDossierId, messages, currentWeekNum])

  const currentFolder = useMemo(
    () => tree.find((w) => currentWeekNum > 0 && w.weekNum === currentWeekNum)?.folder || null,
    [tree, currentWeekNum]
  )

  const totalAvions = useMemo(
    () => (folders || []).filter((f) => f.parent_id).length,
    [folders]
  )

  const toggleWeek = (id) => {
    setExpanded((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]))
  }

  const openFolderModal = (mode, folder) => {
    setFolderModal({ mode, folder: folder || null, parentId: folder ? folder.id : null })
    setFolderName(mode === 'rename' && folder ? folder.name : '')
    setFolderCouleur(folder ? folder.couleur || PALETTE[0] : PALETTE[0])
    setFolderError('')
  }

  const saveFolder = async () => {
    const name = folderName.trim()
    if (!name) {
      setFolderError('The folder name is required.')
      return
    }
    setFolderSaving(true)
    setFolderError('')
    try {
      if (folderModal.mode === 'new') {
        const res = await profileStore.addFolder(
          folderModal.parentId,
          name,
          folderCouleur,
          activeProfile?.name || ''
        )
        await loadFolders(false)
        if (res?.id && folderModal.parentId) {
          setExpanded((prev) => (prev.includes(folderModal.parentId) ? prev : [...prev, folderModal.parentId]))
        }
      } else if (folderModal.folder) {
        await profileStore.renameFolder(folderModal.folder.id, name)
        await loadFolders(false)
      }
      setFolderModal(null)
    } catch {
      setFolderError('Failed to save (offline?).')
    }
    setFolderSaving(false)
  }

  const removeFolder = async (folder) => {
    const isWeek = !folder.parent_id
    if (
      !window.confirm(
        `Delete folder « ${folder.name} »?` +
          (isWeek
            ? '\n\nAll its subfolders and their conversations will be deleted.'
            : '\n\nIts entire conversation will be deleted.') +
          '\nThis action is irreversible.'
      )
    ) {
      return
    }
    if (isWeek) {
      const confirmedTwice = window.confirm(
        `LAST CHECK — week « ${folder.name} »\n\n` +
          'Click OK to PERMANENTLY delete this week, all its aircraft folders ' +
          'and all their conversations.\n\n' +
          'This deletion is IRREVERSIBLE. If in doubt, click Cancel.'
      )
      if (!confirmedTwice) return
    }
    try {
      await profileStore.deleteFolder(folder.id, code)
      if (selectedDossierId === folder.id) setSelectedDossierId(null)
      setExpanded((prev) => prev.filter((f) => f !== folder.id))
      await loadFolders(false)
    } catch {
      setError("Unable to delete the folder (offline?).")
    }
  }

  const removeReply = async (m) => {
    if (!window.confirm('Delete this reply? This action is irreversible.')) return
    try {
      const res = await profileStore.deleteMessage(m.id, myKey, code)
      if (res?.error === 'not_authorized') {
        setMessagesError('You can only delete your own replies.')
        return
      }
      if (selectedDossierId) await loadMessages(selectedDossierId)
    } catch {
      setMessagesError("Unable to delete the reply (offline?).")
    }
  }

  const onPickFiles = (fileList) => {
    const files = Array.from(fileList || []).slice(0, 5 - replyFiles.length)
    if (!files.length) return
    setReplyFiles((prev) => [...prev, ...files])
    setReplyPreviews((prev) => [...prev, ...files.map((f) => URL.createObjectURL(f))])
  }

  const removePendingFile = (idx) => {
    setReplyFiles((prev) => prev.filter((_, i) => i !== idx))
    setReplyPreviews((prev) => {
      URL.revokeObjectURL(prev[idx])
      return prev.filter((_, i) => i !== idx)
    })
  }

  const sendReply = async () => {
    if (!replyText && replyFiles.length === 0) return
    if (!selectedDossierId) return
    setSending(true)
    setReplyError('')
    try {
      const urls = []
      for (let i = 0; i < replyFiles.length; i++) {
        const file = replyFiles[i]
        const path = `msg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`
        const { error: uploadError } = await supabase.storage
          .from('consignes-images')
          .upload(path, file, { contentType: file.type })
        if (uploadError) throw uploadError
        const { data } = supabase.storage.from('consignes-images').getPublicUrl(path)
        urls.push(data.publicUrl)
      }
      await profileStore.addMessage(
        selectedDossierId,
        replyText,
        replyHtml,
        urls,
        activeProfile?.name || '',
        myKey
      )
      setReplyText('')
      setReplyHtml('')
      replyPreviews.forEach((p) => URL.revokeObjectURL(p))
      setReplyFiles([])
      setReplyPreviews([])
      await loadMessages(selectedDossierId)
      await loadFolders(false)
    } catch (err) {
      setReplyError(
        `Failed to send: ${err?.message || 'offline? photo too large?'}`
      )
    }
    setSending(false)
  }

  const selectedFolder =
    selectedDossierId === '__none__'
      ? null
      : folderMap.get(selectedDossierId) || null

  const selectedPath = useMemo(() => {
    if (selectedDossierId === '__none__') return 'No folder'
    if (!selectedFolder) return ''
    const wf = selectedFolder.parent_id
      ? folderMap.get(selectedFolder.parent_id)
      : null
    return wf ? `${wf.name} / ${selectedFolder.name}` : selectedFolder.name
  }, [selectedDossierId, selectedFolder, folderMap])

  const canSend = !sending && (replyText !== '' || replyFiles.length > 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Instructions</h1>
        <p className="text-slate-600 mt-1">
          Folders shared between all profiles — open an aircraft to access its
          conversation directly.
        </p>
      </div>

      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</p>}

      {/* Consignes des avions (jour × shift) — consultables aussi depuis la page Consignes */}
      <ConsignesAvions scope="consignes" />

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        {/* Arborescence des dossiers */}
        <div className="min-w-0 space-y-3">
          <button
            onClick={() => openFolderModal('new', null)}
            className="w-full flex items-center justify-center gap-2 bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 text-sm font-semibold"
            title="Create a week folder (e.g. Week 37)"
          >
            <FolderPlus className="h-4 w-4" /> Week folder
          </button>
          <div className="bg-white rounded-xl shadow overflow-hidden">
            {folders === null && !error && <p className="text-sm text-slate-400 p-4">Loading…</p>}
            {folders && folders.length === 0 && (
              <p className="text-sm text-slate-500 p-4">
                No folder. Create a week folder (e.g. « Week 37 »), then add a
                subfolder per aircraft registration.
              </p>
            )}
            {tree.map(({ folder: wf, weekNum, children }) => {
              const weekOpen = expanded.includes(wf.id)
              const isCurrent = weekNum === currentWeekNum && currentWeekNum > 0
              return (
                <div key={wf.id}>
                  <div
                    className={`flex items-center gap-1.5 px-3 py-2.5 text-sm border-b border-slate-100 transition-colors ${
                      isCurrent
                        ? 'bg-amber-50 border-l-4 border-l-amber-500'
                        : weekOpen
                        ? 'bg-slate-100'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      onClick={() => toggleWeek(wf.id)}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left"
                      title={weekOpen ? `Collapse « ${wf.name} »` : `Open « ${wf.name} »`}
                    >
                      {weekOpen ? (
                        <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                      )}
                      {weekOpen ? (
                        <FolderOpen className="h-4 w-4 text-amber-500 shrink-0" />
                      ) : (
                        <Folder className="h-4 w-4 text-amber-500 shrink-0" />
                      )}
                      <span
                        className={`min-w-0 truncate ${
                          isCurrent
                            ? 'font-bold text-amber-900'
                            : weekOpen
                            ? 'font-semibold text-slate-900'
                            : 'text-slate-700'
                        }`}
                      >
                        {wf.name}
                      </span>
                      {isCurrent && (
                        <span
                          className="ml-1 shrink-0 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-semibold leading-none"
                          title="Current week"
                        >
                          current
                        </span>
                      )}
                      <span className="ml-auto text-[11px] text-slate-400 shrink-0 pl-1">
                        {children.length} aircraft
                      </span>
                    </button>
                    {!wf.id.startsWith('__') && (
                      <>
                        <button
                          onClick={() => openFolderModal('new', wf)}
                          className="text-slate-400 hover:text-sky-600 p-0.5 shrink-0"
                          title={`Add an aircraft in « ${wf.name} »`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => openFolderModal('rename', wf)}
                          className="text-slate-400 hover:text-sky-600 p-0.5 shrink-0"
                          title={`Rename « ${wf.name} »`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => removeFolder(wf)}
                            className="text-slate-400 hover:text-red-600 p-0.5 shrink-0"
                            title={`Delete « ${wf.name} » (administrator only)`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {weekOpen &&
                    children.map((af) => {
                      const active = af.id === selectedDossierId
                      return (
                        <div
                          key={af.id}
                          className={`pl-9 pr-2 flex items-center gap-2 border-b border-slate-50 transition-colors ${
                            active ? 'bg-sky-50' : 'bg-slate-50/60 hover:bg-slate-100'
                          }`}
                        >
                          <button
                            onClick={() => setSelectedDossierId(af.id)}
                            className="flex items-center gap-2 flex-1 min-w-0 text-left py-2.5"
                            title={`Open the conversation for « ${af.name} »`}
                          >
                            <Plane className="h-4 w-4 text-sky-500 shrink-0" />
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: af.couleur || '#003165' }}
                            />
                            <span
                              className={`truncate text-sm ${
                                active ? 'font-semibold text-sky-900' : 'text-slate-700'
                              }`}
                            >
                              {af.name}
                            </span>
                          </button>
                          {!af.id.startsWith('__') && (
                            <>
                              <button
                                onClick={() => openFolderModal('rename', af)}
                                className="text-slate-400 hover:text-sky-600 p-0.5 shrink-0"
                                title={`Rename « ${af.name} »`}
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              {isAdmin && (
                                <button
                                  onClick={() => removeFolder(af)}
                                  className="text-slate-400 hover:text-red-600 p-0.5 shrink-0"
                                  title={`Delete « ${af.name} » (administrator only)`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )
                    })}
                </div>
              )
            })}
            <p className="text-[11px] text-slate-400 px-4 py-2">
              {totalAvions} aircraft in total
              {' · '}current week:{' '}
              {currentWeekNum > 0 ? `S${currentWeekNum}` : 'not detected'}
              {currentWeekNum > 0 &&
                (currentFolder
                  ? ` — folder « ${currentFolder.name} »`
                  : ' — no matching folder')}
            </p>
          </div>
        </div>

        {/* Conversation */}
        <div className="min-w-0 bg-white rounded-xl shadow flex flex-col min-h-[420px]">
          {!selectedDossierId && (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400">
              <MessageSquare className="h-12 w-12 text-slate-300 mb-3" />
              <p className="text-sm">
                {totalAvions > 0
                  ? 'Open a week, then click an aircraft to read its conversation.'
                  : 'Create a week folder, then a subfolder per aircraft.'}
              </p>
            </div>
          )}

          {selectedDossierId && (
            <>
              <div
                className="px-5 py-3 flex items-center justify-between gap-3"
                style={{ backgroundColor: selectedFolder?.couleur || '#003165' }}
              >
                <div className="min-w-0">
                  <h2 className="font-bold text-white text-lg truncate">
                    {selectedFolder?.name || 'No folder'}
                  </h2>
                  <p className="text-white/90 text-xs">
                    <span className="font-semibold">{selectedPath}</span>
                    {' · '}
                    {selectedFolder?.updated_by
                      ? `last activity by ${selectedFolder.updated_by}`
                      : 'last activity'}{' '}
                    ·{' '}
                    {selectedFolder?.updated_at
                      ? new Date(selectedFolder.updated_at).toLocaleString('en-GB')
                      : ''}
                  </p>
                </div>
                {selectedFolder && !selectedFolder.id.startsWith('__') && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => openFolderModal('rename', selectedFolder)}
                      className="bg-white/20 hover:bg-white/30 text-white px-3 py-1.5 rounded-md text-sm font-semibold flex items-center gap-1.5"
                      title={`Rename « ${selectedFolder.name} »`}
                    >
                      <Pencil className="h-4 w-4" /> Rename
                    </button>
                    <button
                      onClick={() => removeFolder(selectedFolder)}
                      className="text-white/80 hover:text-white p-2"
                      title={`Delete « ${selectedFolder.name} » and its conversation`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {messagesError && (
                <p className="m-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                  {messagesError}
                </p>
              )}

              <div className="flex-1 overflow-y-auto max-h-[50vh] p-4 space-y-3">
                {messages === null && <p className="text-sm text-slate-400 p-2">Loading…</p>}
                {messages && messages.length === 0 && (
                  <p className="text-sm text-slate-400 p-2">
                    No replies yet. Write the first one.
                  </p>
                )}
                {messages &&
                  messages.map((m) => {
                    const mine = m.auteur_key && m.auteur_key === myKey
                    const canDelete = mine || isAdmin
                    const pendingPockets = parsePocketsFromHtml(m.contenu_html)
                    return (
                      <div
                        key={m.id}
                        className={`border rounded-lg overflow-hidden ${
                          mine ? 'border-sky-200 bg-sky-50/40' : 'border-slate-200'
                        }`}
                      >
                        <div
                          className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 ${
                            mine ? 'bg-sky-100/60 border-sky-100' : 'bg-slate-50 border-slate-100'
                          }`}
                        >
                          <span className="text-xs font-semibold text-slate-700">
                            {m.auteur || '—'}{' '}
                            <span className="font-normal text-slate-400">
                              · {new Date(m.created_at).toLocaleString('en-GB')}
                              {m.edited_at ? ' · edited' : ''}
                            </span>
                          </span>
                          {(mine || isAdmin) && (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setEditMsgId(m.id)
                                  setEditMsgHtml(m.contenu_html || '')
                                  setEditMsgText(m.contenu || '')
                                  setEditMsgError('')
                                }}
                                className="text-slate-400 hover:text-sky-600"
                                title="Edit this message"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  onClick={() => removeReply(m)}
                                  className="text-slate-400 hover:text-red-600"
                                  title={
                                    mine
                                      ? 'Delete your reply'
                                      : 'Delete this reply (administrator)'
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="p-3">
                          {editMsgId === m.id ? (
                            <div>
                              <RichEditor
                                value={editMsgHtml}
                                onChange={(html, text) => {
                                  setEditMsgHtml(html)
                                  setEditMsgText(text)
                                }}
                                placeholder="Edit the message…"
                                minHeight={70}
                              />
                              {editMsgError && (
                                <p className="text-sm text-red-600 mt-2">{editMsgError}</p>
                              )}
                              <div className="flex items-center gap-2 mt-2">
                                <button
                                  onClick={saveEditedMessage}
                                  disabled={editMsgBusy || (!editMsgText && !editMsgHtml)}
                                  className="bg-sky-600 text-white px-3 py-1.5 rounded-md hover:bg-sky-700 disabled:opacity-50 text-xs font-semibold"
                                >
                                  {editMsgBusy ? 'Saving…' : 'Save'}
                                </button>
                                <button
                                  onClick={() => {
                                    setEditMsgId(null)
                                    setEditMsgError('')
                                  }}
                                  className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1.5"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : m.contenu_html ? (
                            <div
                              className="message-html text-sm text-slate-800"
                              dangerouslySetInnerHTML={{
                                __html: DOMPurify.sanitize(m.contenu_html),
                              }}
                            />
                          ) : m.contenu ? (
                            <p className="whitespace-pre-wrap text-sm text-slate-800">{m.contenu}</p>
                          ) : null}
                          {(m.images || []).length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-2">
                              {(m.images || []).map((url, i) => (
                                <a key={i} href={url} target="_blank" rel="noreferrer" title="Open the photo full size">
                                  <img
                                    src={url}
                                    alt={m.contenu ? m.contenu.slice(0, 40) : 'photo'}
                                    className="h-28 w-28 object-cover rounded-md border border-slate-200 bg-slate-100"
                                  />
                                </a>
                              ))}
                            </div>
                          )}
                          {pendingPockets && pendingPockets.length > 0 && (
                            <div className="mt-2">
                              <button
                                onClick={() => {
                                  const res = createTeamsFromPockets(pendingPockets)
                                  setPocketImportFor(m.id)
                                  setPocketImportMsg(
                                    `Équipes créées : ${res.created}${
                                      res.reused ? ` · réutilisées : ${res.reused}` : ''
                                    } · tâches affectées : ${res.assigned}. Ajoute les agents dans Teams & Assignment.`
                                  )
                                }}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003165] border border-[#003165]/40 hover:bg-[#003165]/5 rounded-full px-3 py-1"
                                title="Crée automatiquement une équipe par pochette avec ses tâches dans Teams & Assignment"
                              >
                                <Users className="h-3.5 w-3.5" /> Créer les équipes depuis les pochettes (
                                {pendingPockets.length})
                              </button>
                              {pocketImportFor === m.id && pocketImportMsg && (
                                <p className="text-xs text-emerald-700 mt-1">{pocketImportMsg}</p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
              </div>

              {/* Saisie d'une réponse */}
              <div className="border-t p-4 bg-slate-50">
                {teamsForStatus.length > 0 && (
                  <div className="mb-2">
                    <button
                      onClick={() => {
                        setTeamPickerOpen((v) => !v)
                        setTeamPick({})
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 border border-emerald-200 hover:bg-emerald-50 rounded-full px-3 py-1"
                      title="Insert the teams' task status (Done / Partially done + remaining)"
                    >
                      ✅ Insert the task status ({teamsForStatus.length})
                    </button>
                    {teamPickerOpen && (
                      <div className="mt-2 bg-white border border-slate-200 rounded-lg p-3 max-w-xl">
                        <p className="text-xs text-slate-500 mb-2">
                          Check the teams and choose their status — the others will be listed under
                          « Restant »:
                        </p>
                        <div className="space-y-1 max-h-52 overflow-y-auto mb-2">
                          {teamsForStatus.map(({ team, count }) => {
                            const checked = !!teamPick[team.id]
                            return (
                              <div
                                key={team.id}
                                className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 text-sm"
                              >
                                <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setTeamPick((prev) => {
                                        const next = { ...prev }
                                        if (next[team.id]) delete next[team.id]
                                        else next[team.id] = 'Fait'
                                        return next
                                      })
                                    }
                                    className="h-4 w-4 accent-emerald-600 shrink-0"
                                  />
                                  <span className="truncate" title={team.name}>
                                    {team.name}
                                  </span>
                                  <span className="text-xs text-slate-400 shrink-0">
                                    {count} task(s)
                                  </span>
                                </label>
                                {checked && (
                                  <select
                                    value={teamPick[team.id]}
                                    onChange={(e) =>
                                      setTeamPick((prev) => ({
                                        ...prev,
                                        [team.id]: e.target.value,
                                      }))
                                    }
                                    className="border border-slate-300 rounded-md px-2 py-1 text-xs bg-white shrink-0"
                                  >
                                    <option value="Fait">Fait</option>
                                    <option value="Partiellement fait">Partiellement fait</option>
                                  </select>
                                )}
                              </div>
                            )
                          })}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={insertTeamStatus}
                            disabled={Object.keys(teamPick).length === 0}
                            className="bg-emerald-600 text-white px-3 py-1.5 rounded-md hover:bg-emerald-700 disabled:opacity-50 text-xs font-semibold"
                          >
                            Insert ({Object.keys(teamPick).length})
                          </button>
                          <button
                            onClick={() => setTeamPickerOpen(false)}
                            className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1.5"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {(pockets || []).length > 0 && (
                  <div className="mb-2">
                    <button
                      onClick={() => {
                        setPocketPickerOpen((v) => !v)
                        setPocketPick([])
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 border border-sky-200 hover:bg-sky-50 rounded-full px-3 py-1"
                      title="Insert the content of one or more virtual pockets into the instruction"
                    >
                      📁 Insert pockets ({(pockets || []).length})
                    </button>
                    {pocketPickerOpen && (
                      <div className="mt-2 bg-white border border-slate-200 rounded-lg p-3 max-w-xl">
                        <p className="text-xs text-slate-500 mb-2">
                          Check the pockets to include in the instruction:
                        </p>
                        <div className="space-y-1 max-h-52 overflow-y-auto mb-2">
                          {(pockets || []).map((p) => {
                            const checked = pocketPick.includes(p.id)
                            const n = pocketLines(p).length
                            return (
                              <label
                                key={p.id}
                                className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 cursor-pointer text-sm"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setPocketPick((prev) =>
                                      prev.includes(p.id)
                                        ? prev.filter((x) => x !== p.id)
                                        : [...prev, p.id]
                                    )
                                  }
                                  className="h-4 w-4 accent-sky-600"
                                />
                                <span className="flex-1">{p.name}</span>
                                <span className="text-xs text-slate-400">{n} line(s)</span>
                              </label>
                            )
                          })}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={insertPockets}
                            disabled={pocketPick.length === 0}
                            className="bg-sky-600 text-white px-3 py-1.5 rounded-md hover:bg-sky-700 disabled:opacity-50 text-xs font-semibold"
                          >
                            Insert ({pocketPick.length})
                          </button>
                          <button
                            onClick={() => setPocketPickerOpen(false)}
                            className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1.5"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <RichEditor
                  value={replyHtml}
                  onChange={(html, text) => {
                    setReplyHtml(html)
                    setReplyText(text)
                  }}
                  placeholder={`Reply in ${selectedFolder?.name || 'this folder'}…`}
                  minHeight={70}
                />
                {replyPreviews.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {replyPreviews.map((preview, i) => (
                      <div key={i} className="relative">
                        <img
                          src={preview}
                          alt="To send"
                          className="h-16 w-16 object-cover rounded-md border border-slate-300"
                        />
                        <button
                          onClick={() => removePendingFile(i)}
                          className="absolute -top-1.5 -right-1.5 bg-red-600 text-white rounded-full p-0.5"
                          title="Remove the photo"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {replyError && <p className="text-sm text-red-600 mt-2">{replyError}</p>}
                <div className="flex items-center justify-between gap-2 mt-2">
                  <label
                    className="inline-flex items-center gap-1.5 bg-slate-200 text-slate-700 px-3 py-2 rounded-md hover:bg-slate-300 text-sm cursor-pointer"
                    title={`Add photos (${replyFiles.length}/5)`}
                  >
                    <ImagePlus className="h-4 w-4" />
                    {replyFiles.length > 0 ? `Photos (${replyFiles.length})` : 'Add photos'}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        onPickFiles(e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </label>
                  <button
                    onClick={sendReply}
                    disabled={!canSend}
                    className="flex items-center gap-1.5 bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 disabled:opacity-50 text-sm font-semibold"
                  >
                    <Send className="h-4 w-4" /> {sending ? 'Sending…' : 'Send'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modale dossier */}
      {folderModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setFolderModal(null)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b flex items-center justify-between bg-slate-900 text-white rounded-t-xl">
              <h2 className="font-bold">
                {folderModal.mode === 'new'
                  ? folderModal.parentId
                    ? 'New aircraft folder'
                    : 'New week folder'
                  : 'Rename the folder'}
              </h2>
              <button
                onClick={() => setFolderModal(null)}
                className="text-slate-400 hover:text-white p-1"
                title="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  {folderModal.parentId ? 'Aircraft registration' : 'Week name'}
                </label>
                <input
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder={folderModal.parentId ? 'e.g. F-GKXT' : 'e.g. Week 37'}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                  autoFocus
                />
              </div>
              {folderModal.mode === 'new' && folderModal.parentId && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Conversation colour
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {PALETTE.map((color) => (
                      <button
                        key={color}
                        onClick={() => setFolderCouleur(color)}
                        className={`h-8 w-8 rounded-full transition-transform ${
                          folderCouleur === color ? 'ring-2 ring-slate-800 ring-offset-2 scale-110' : ''
                        }`}
                        style={{ backgroundColor: color }}
                        title={color}
                      />
                    ))}
                  </div>
                </div>
              )}
              {folderError && <p className="text-sm text-red-600">{folderError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setFolderModal(null)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-sm hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={saveFolder}
                  disabled={folderSaving}
                  className="flex items-center gap-1.5 bg-sky-600 text-white px-4 py-2 rounded-md hover:bg-sky-700 disabled:opacity-50 text-sm font-semibold"
                >
                  <Check className="h-4 w-4" />
                  {folderSaving ? 'Saving…' : folderModal.mode === 'rename' ? 'Rename' : 'Create'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}