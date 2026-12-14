import { describe, it, expect, vi } from 'vitest'
import {
  makeId,
  dedupeAndMerge,
  normalizeHeader,
  detectColumns,
  parseExcelRows,
  getCategoryColor,
  getCategoryLabel,
  getFirstName,
  groupTasksByCategory,
  getZoneColor,
  hashCodeKey,
  taskContentKey,
  filterNewPrepTasks,
  priorityToken,
  priorityTokens,
  fixMojibake,
  cleanTaskText,
  cleanShortValue,
  consigneDay,
  logicalToday,
  findRowsWithoutSkill,
  findWrongSkillFoundFault,
  isMpcDossierTitle,
  decodeCsvBuffer,
} from './helpers'

describe('taskContentKey / filterNewPrepTasks', () => {
  it('ignore les lignes déjà présentes (même id ou même contenu importé)', () => {
    const existing = [
      { id: 'a1', seq: '10', description: 'Tâche A', taskType: 'JIC', workArea: 'ZL1' },
      { id: 'b1', seq: '11', description: 'Tâche B', taskType: 'CORR', workArea: 'ZL2' },
    ]
    const incoming = [
      { id: 'a1', seq: '10', description: 'Tâche A', taskType: 'JIC', workArea: 'ZL1' },
      { id: 'c9', seq: '10', description: 'tâche a', taskType: 'JIC', workArea: 'ZL1' },
      { id: 'd1', seq: '12', description: 'Tâche C', taskType: 'MPC', workArea: 'ZL3' },
    ]
    const fresh = filterNewPrepTasks(existing, incoming)
    expect(fresh).toHaveLength(1)
    expect(fresh[0].description).toBe('Tâche C')
    expect(taskContentKey(existing[0])).toBe(taskContentKey(incoming[1]))
  })
})

describe('makeId', () => {
  it('préfixe les identifiants', () => {
    expect(makeId('task')).toMatch(/^task-/)
    expect(makeId()).not.toMatch(/^task-/)
    expect(makeId()).toHaveLength(36)
  })

  it('produit des identifiants uniques', () => {
    const ids = new Set(Array.from({ length: 1000 }, (_, i) => makeId('x' + i)))
    expect(ids.size).toBe(1000)
  })

  it('retombe sur un id de secours si crypto.randomUUID est indisponible', () => {
    const original = crypto.randomUUID
    vi.stubGlobal('crypto', { randomUUID: undefined })
    const id = makeId('task')
    vi.unstubAllGlobals()
    expect(typeof original).toBe('function')
    expect(id).toMatch(/^task-/)
    expect(id.length).toBeGreaterThan(5)
  })
})

describe('dedupeAndMerge', () => {
  it('ajoute les nouvelles tâches et ignore les doublons par id', () => {
    const prev = [{ id: 'a', seq: '1', description: 'existant' }]
    const result = dedupeAndMerge(prev, [
      { id: 'a', seq: '99', description: 'doublon id' },
      { id: 'b', seq: '2', description: 'nouveau' },
    ])
    expect(result.map((t) => t.id)).toEqual(['a', 'b'])
    expect(result[0].description).toBe('existant')
  })

  it('ignore les doublons de même contenu et garde un n° réutilisé pour une autre tâche', () => {
    const result = dedupeAndMerge(
      [
        {
          id: 'old-1',
          seq: '5',
          description: 'déjà présent',
          taskType: 'JIC',
          workArea: 'ZL1',
        },
      ],
      [
        { seq: '5', description: 'déjà présent', taskType: 'JIC', workArea: 'ZL1' },
        {
          seq: '5',
          description: 'autre tâche même n°',
          taskType: 'CORR',
          workArea: 'Other',
        },
        { seq: '', description: 'sans seq' },
      ]
    )
    expect(result.map((t) => t.description)).toEqual([
      'déjà présent',
      'autre tâche même n°',
      'sans seq',
    ])
  })

  it('génère un id manquant', () => {
    const result = dedupeAndMerge([], [{ seq: '1', description: 'x' }])
    expect(result[0].id).toMatch(/^task-/)
  })
})

describe('normalizeHeader', () => {
  it('minuscules, sans accents, sans espaces', () => {
    expect(normalizeHeader('Task_Name')).toBe('task_name')
    expect(normalizeHeader('Équipage')).toBe('equipage')
    expect(normalizeHeader('  N°  ')).toBe('n°')
  })
})

describe('detectColumns', () => {
  it('détecte les colonnes typiques du Workpackage Report (noms soulignés)', () => {
    const headers = [
      'Seq._Nr.',
      'Task_Name',
      'Skills',
      'MTX_Status',
      'Task_Type',
      'Work_Area',
      'Phase',
      'Shift',
      'Scheduled_Start_Date',
      'Scheduled_End_Date',
      'Scheduled_Hours',
      'Aircraft_Registration',
      'Work_Package_Barcode',
    ]
    const detected = detectColumns(headers)
    expect(detected.description).toBe(1)
    expect(detected.seq).toBe(0)
    expect(detected.skills).toBe(2)
    expect(detected.mtxStatus).toBe(3)
    expect(detected.taskType).toBe(4)
    expect(detected.workArea).toBe(5)
    expect(detected.scheduledHours).toBe(10)
    expect(detected.registration).toBe(11)
    expect(detected.workBarcode).toBe(12)
  })
})

describe('filterRow / parseExcelRows', () => {
  const columns = detectColumns([
    'Seq._Nr.',
    'Task_Name',
    'Skills',
    'MTX_Status',
    'Task_Type',
    'Work_Area',
    'Scheduled_Hours',
    'Aircraft_Registration',
  ])

  it('garde les lignes dont un des skills multi commence par CABB (ACC_PNLS exclu)', () => {
    const kept = parseExcelRows(
      [
        ['1', 'Tâche A', 'B1B2/CABB1B2', 'ACTV', 'JIC', 'WING L', '2', 'F-GKXT'],
        ['2', 'Tâche B', 'CABB1', 'ACTV', 'JIC', 'WING L', '1', 'F-GKXT'],
        ['3', 'Tâche C', 'B1/CTRLB1B2', 'ACTV', 'JIC', 'ENG', '3', 'F-GKXT'],
        ['4', 'Tâche D', 'CABB3/ELEC', 'PAUSE', 'EO', 'LEG', '1.5', 'F-GKXT'],
        ['5', 'Tâche E', 'ELEC', 'ACTV', 'JIC', 'ENG', '2', 'F-GKXT'],
        ['6', 'Tâche F', 'B1/ACC_PNLS', 'ACTV', 'JIC', 'WING R', '1', 'F-GKXT'],
      ],
      columns
    )
    expect(kept.map((t) => t.seq)).toEqual(['1', '2', '4'])
  })

  it('garde les lignes CABB* avec statut ACTV, PAUSE ou IN WORK', () => {
    const kept = parseExcelRows(
      [
        ['1', 'Tâche A', 'CABB1', 'ACTV', 'JIC', 'WING L', '2', 'F-GKXT'],
        ['2', 'Tâche B', 'ELEC', 'ACTV', 'JIC', 'WING L', '1', 'F-GKXT'],
        ['3', 'Tâche C', 'CABB2', 'CLSD', 'MPC', 'ENG', '3', 'F-GKXT'],
        ['4', 'Tâche D', 'CABB3', 'PAUSE', 'EO', 'LEG', '1.5', 'F-GKXT'],
        ['5', 'Tâche E', 'CABB4', 'IN WORK', 'JIC', 'ENG', '2', 'F-GKXT'],
      ],
      columns
    )
    expect(kept.map((t) => t.seq)).toEqual(['1', '4', '5'])
  })

  it('ignore les lignes sans description ni barcode', () => {
    const kept = parseExcelRows([['5', '', 'CABB1', 'ACTV', 'JIC', 'WING L', '2', 'F-GKXT']], columns)
    expect(kept).toHaveLength(0)
  })

  it('utilise le barcode de tâche comme description de secours', () => {
    const kept = parseExcelRows(
      [['6', '', 'CABB1', 'ACTV', 'JIC', 'WING L', '2', 'F-GKXT', 'WP-1234']],
      { ...columns, taskBarcode: 8 }
    )
    expect(kept).toHaveLength(1)
    expect(kept[0].description).toBe('WP-1234')
  })
})

describe('priorityToken — lignes MEL / EXMP / NSRE', () => {
  it('détecte les lignes prioritaires avec référence', () => {
    expect(priorityToken('MEL L206')).toBe('MEL')
    expect(priorityToken('L11 MEL VERROU GALLEY G0')).toBe('MEL')
    expect(priorityToken('INSP B/C L49 + EXMP L251')).toBe('EXMP')
    expect(priorityToken('EXMP_AF_33TX LAVATORY 12')).toBe('EXMP')
    expect(priorityToken('EXMP25x54')).toBe('EXMP')
    expect(priorityToken('MEL / EXMP : L222-223-224')).toBe('MEL')
    expect(priorityToken('NSRE L204')).toBe('NSRE')
    expect(priorityToken('NSRE RDY/IPR : L204 - L205')).toBe('NSRE')
  })

  it('ignore le simple libellé « MEL / EXMP : » et les autres lignes', () => {
    expect(priorityToken('MEL / EXMP :')).toBe('')
    expect(priorityToken('NSRE RDY/IPR :')).toBe('')
    expect(priorityToken('BMCC : AVEC DEFER / SANS DEFER')).toBe('')
    expect(priorityToken('EXMPL')).toBe('')
    expect(priorityToken('MELON')).toBe('')
    expect(priorityToken('Remplacement caramélisé')).toBe('')
  })
})

describe('cleanTaskText — textes du Workpackage', () => {
  it('convertit les <br> en sauts de ligne et nettoie les retours chariot', () => {
    expect(cleanTaskText('Ligne 1<br><br>Ligne 2')).toBe('Ligne 1\n\nLigne 2')
    expect(cleanTaskText('A\r\r\nB\r\r\nC')).toBe('A\nB\nC')
    expect(cleanTaskText('A&nbsp;B &amp; C')).toBe('A B & C')
    expect(cleanTaskText('<b>Gras</b> suite')).toBe('Gras suite')
    expect(cleanTaskText('  espaces  ')).toBe('espaces')
  })
})

describe('cleanShortValue — n° de ligne et valeurs courtes', () => {
  it('retire les caractères parasites et espaces insécables', () => {
    expect(cleanShortValue(' 332 ')).toBe('332')
    expect(cleanShortValue('332\u00A0')).toBe('332')
    expect(cleanShortValue('\u200B333')).toBe('333')
    expect(cleanShortValue('33\u00002')).toBe('33 2')
    expect(cleanShortValue('12/3')).toBe('12/3')
    expect(cleanShortValue('N°12')).toBe('N°12')
  })
})

describe('logicalToday — vacation de nuit', () => {
  it('avant 6 h la journée logique est la veille, après 6 h c’est le jour même', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-22T00:30:00'))
    expect(logicalToday().getDate()).toBe(21)
    vi.setSystemTime(new Date('2026-09-22T05:59:00'))
    expect(logicalToday().getDate()).toBe(21)
    vi.setSystemTime(new Date('2026-09-22T06:00:00'))
    expect(logicalToday().getDate()).toBe(22)
    vi.setSystemTime(new Date('2026-09-22T23:30:00'))
    expect(logicalToday().getDate()).toBe(22)
    vi.useRealTimers()
  })
})

describe('consigneDay', () => {  it('trouve le jour avec ou sans immatriculation dans le titre', () => {
    expect(consigneDay('[C] MERCREDI Matin')).toBe('MERCREDI')
    expect(consigneDay('[C] F-GZNO MERCREDI Matin')).toBe('MERCREDI')
    expect(consigneDay('[C] F-GSPA LUNDI Soir')).toBe('LUNDI')
    expect(consigneDay('[C] DIMANCHE Nuit')).toBe('DIMANCHE')
    expect(consigneDay('Note libre')).toBe('')
  })
})

describe('catégories', () => {
  it('colore les blocs connus et retombe sur AUTRE', () => {
    expect(getCategoryColor('JIC')).toBe('#003165')
    expect(getCategoryColor('INCONNU')).toBe('#767676')
  })

  it('traduit le label Found Fault', () => {
    expect(getCategoryLabel('CORR')).toBe('Found Fault')
    expect(getCategoryLabel('JIC')).toBe('JIC')
  })
})

describe('getFirstName', () => {
  it('extrait le prénom derrière la civilité', () => {
    expect(getFirstName('Mr Farid Ayad')).toBe('Farid')
    expect(getFirstName('Mme Lea Damagnez')).toBe('Lea')
    expect(getFirstName('Jean Dupont')).toBe('Jean')
    expect(getFirstName('')).toBe('')
  })
})

describe('hashCodeKey', () => {
  it('produit une empreinte déterministe et non réversible', async () => {
    const a = await hashCodeKey('CODE-123')
    const b = await hashCodeKey('CODE-123')
    const c = await hashCodeKey('CODE-124')
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(a).not.toContain('CODE-123')
    expect(a).toMatch(/^[0-9a-f]{16,64}$/)
  })
})

describe('getZoneColor', () => {
  it('donne une couleur stable par zone (indépendante de la liste)', () => {
    expect(getZoneColor('WING L', ['WING L', 'ENG'])).toBe(getZoneColor('WING L', []))
    expect(getZoneColor('WING L')).toBeDefined()
    expect(getZoneColor('')).toBeDefined()
    // Même nom = même couleur dans tous les cas
    expect(getZoneColor('FUSELAGE', ['WING L', 'FUSELAGE'])).toBe(
      getZoneColor('FUSELAGE', ['FUSELAGE', 'WING L'])
    )
  })
})

describe('groupTasksByCategory', () => {
  it('groupe par type de tâche', () => {
    const tasks = [
      { id: '1', taskType: 'JIC' },
      { id: '2', taskType: 'JIC' },
      { id: '3', taskType: 'EO' },
      { id: '4' },
    ]
    const groups = groupTasksByCategory(tasks)
    expect(groups.JIC).toHaveLength(2)
    expect(groups.EO).toHaveLength(1)
    expect(groups.AUTRE).toHaveLength(1)
  })
})

describe('fixMojibake', () => {
  it('répare le double encodage Windows-1252 / UTF-8', () => {
    expect(fixMojibake('QP SEAT â€“ W â€“ PL3530')).toBe('QP SEAT – W – PL3530')
    expect(fixMojibake('Bob lâ€™Ã©ponge')).toBe('Bob l’éponge')
    expect(fixMojibake('Ã‰QUIPE')).toBe('ÉQUIPE')
  })

  it('ne touche pas un texte correct', () => {
    expect(fixMojibake('QP SEAT – W – PL3530')).toBe('QP SEAT – W – PL3530')
    expect(fixMojibake('Bob l’éponge')).toBe('Bob l’éponge')
    expect(fixMojibake('')).toBe('')
    expect(fixMojibake(undefined)).toBe('')
  })
})

describe('priorityTokens', () => {
  it('détecte MEL / EXMP / NSRE / TLI / IDT, y compris multiples', () => {
    expect(priorityTokens('EXMP25x54 remplacement')).toEqual(['EXMP'])
    expect(priorityTokens('*** IDT ***')).toEqual(['IDT'])
    expect(priorityTokens('TLI / NSRE 123')).toEqual(['TLI', 'NSRE'])
    expect(priorityTokens('remplacement standard')).toEqual([])
  })
})

describe('dossier MPC (MPC-160 / MPC-143 / MPC-170)', () => {
  it('détecte les références dans le titre', () => {
    expect(isMpcDossierTitle('MPC-160 CHECK FUSELAGE')).toBe(true)
    expect(isMpcDossierTitle('MPC 143 inspection')).toBe(true)
    expect(isMpcDossierTitle('MPC170 - galley')).toBe(true)
    expect(isMpcDossierTitle('MPC CHECK A-->C1/ WASTE')).toBe(true)
    expect(isMpcDossierTitle('MPC CHECK A-->C1/ WATER SYSTEM')).toBe(true)
    expect(isMpcDossierTitle('MPC CHECK A-->C1/ BULK CARGO COMPT')).toBe(false)
    expect(isMpcDossierTitle('MPC-1600')).toBe(false)
  })

  it('intègre ces lignes malgré un skill hors CABB et classe en MPC si le fichier n’a pas de bloc', () => {
    const columns = {
      seq: 0,
      description: 1,
      taskBarcode: 2,
      skills: 3,
      mtxStatus: 4,
      taskType: 5,
      workArea: 6,
      taskCode: 7,
    }
    const rows = [
      ['1', 'MPC-160 CHECK FUSELAGE', 'TRFX900AAA', 'ACC_PNLS', 'ACTV', '', 'DOCKING'],
      ['2', 'MPC-143 CHECK', 'TRFX900BBB', 'ACC_PNLS', 'ACTV', 'JIC', 'CABIN'],
      ['3', 'MPC-1600 task', 'TRFX900CCC', 'ACC_PNLS', 'ACTV', '', 'CABIN'],
      ['4', 'MPC CHECK A-->C1/ WASTE', 'TRFX900DDD', 'ACC_PNLS', 'ACTV', 'MPC', 'CAB WASTE'],
      ['5', 'MPC CHECK A-->C1/ BULK CARGO COMPT', 'TRFX900EEE', 'ACC_PNLS', 'ACTV', 'MPC', 'CAB WASTE'],
      ['6', 'BULK CARGO CMPT', 'TRFX900FFF', 'ACC_PNLS', 'ACTV', '', 'CABIN', 'MPC-160'],
      ['7', 'BULK CARGO CMPT', 'TRFX900GGG', 'ACC_PNLS', 'ACTV', 'JIC', 'CABIN', 'MPC-143'],
      ['8', 'AUTRE LIGNE', 'TRFX900HHH', 'ACC_PNLS', 'ACTV', '', 'CABIN', 'MPC-1600'],
    ]
    const parsed = parseExcelRows(rows, columns)
    expect(parsed.map((t) => t.seq)).toEqual(['1', '2', '4', '6', '7'])
    expect(parsed[0].taskType).toBe('MPC')
    expect(parsed[0].workArea).toBe('DOCKING')
    expect(parsed[1].taskType).toBe('JIC')
    expect(parsed[2].taskType).toBe('MPC')
    expect(parsed[2].workArea).toBe('CAB WASTE')
    // Référence dans le Task_Code (pas dans le titre)
    expect(parsed[3].taskType).toBe('MPC')
    expect(parsed[4].taskType).toBe('JIC')
  })
})

describe('decodeCsvBuffer', () => {
  it('décode l’UTF-8 sans BOM (tiret et accents corrects)', () => {
    const text = 'ADDITIONAL WORK – COAXIAL\nDÉCALCIFICATION'
    const bytes = new TextEncoder().encode(text)
    expect(decodeCsvBuffer(bytes)).toBe(text)
  })

  it('retire le BOM UTF-8', () => {
    const body = new TextEncoder().encode('Tâche')
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...body])
    expect(decodeCsvBuffer(bytes)).toBe('Tâche')
  })

  it('bascule en Windows-1252 quand l’UTF-8 est invalide', () => {
    const bytes = new Uint8Array([0x44, 0xe9, 0x63, 0x61, 0x6c]) // D é c a l
    expect(decodeCsvBuffer(bytes)).toBe('Décal')
  })
})

describe('findWrongSkillFoundFault', () => {
  it('détecte les Found Fault des slots ATA ciblés sans CABB1B2', () => {
    const columns = {
      seq: 0,
      description: 1,
      taskBarcode: 2,
      taskType: 3,
      configSlot: 4,
      skills: 5,
    }
    const rows = [
      ['1', 'NSRE door', 'TRFX900A', 'CORR', '25-21-00', 'B1B2'],
      ['2', 'JIC cabin', 'TRFX900B', 'JIC', '25-21-00', 'B1B2'],
      ['3', 'FF ok', 'TRFX900C', 'CORR', '25-00-00', 'CABB1B2'],
      ['4', 'FF slot 52', 'TRFX900D', 'CORR', '52-00-00', 'B1B2'],
      ['5', 'FF sans skill', 'TRFX900E', 'CORR', '25-00-00', ''],
      ['6', 'FF 33', 'TRFX900F', 'CORR', '33-42-03', 'B1/B2'],
    ]
    const result = findWrongSkillFoundFault(rows, columns)
    expect(result.map((r) => r.seq)).toEqual(['1', '6'])
  })
})

describe('findRowsWithoutSkill', () => {
  it('liste les lignes du fichier Victory sans skill (n°, titre, TRFX)', () => {
    const columns = { seq: 0, description: 1, taskBarcode: 2, skills: 3 }
    const rows = [
      ['1', 'Task A', 'TRFX900AAA', 'B1'],
      ['2', 'Task B', 'TRFX900BBB', ''],
      ['', '', '', ''],
      ['3', 'Task C', '', 'CABB'],
    ]
    const result = findRowsWithoutSkill(rows, columns)
    expect(result).toHaveLength(1)
    expect(result[0].seq).toBe('2')
    expect(result[0].description).toBe('Task B')
    expect(result[0].taskBarcode).toBe('TRFX900BBB')
    expect(result[0].row).toBe(rows[1])
  })

  it('parseExcelRows peut contourner le filtre Skills pour l’intégration manuelle', () => {
    const columns = {
      seq: 0,
      description: 1,
      taskBarcode: 2,
      skills: 3,
      mtxStatus: 4,
      taskType: 5,
    }
    const rows = [['7', 'Task D', 'TRFX900DDD', 'B1', 'ACTV', 'JIC']]
    expect(parseExcelRows(rows, columns)).toHaveLength(0)
    const parsed = parseExcelRows(rows, columns, { skipSkillFilter: true })
    expect(parsed).toHaveLength(1)
    expect(parsed[0].skills).toBe('B1')
    expect(parsed[0].seq).toBe('7')
  })
})