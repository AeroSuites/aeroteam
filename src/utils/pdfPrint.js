// Export PDF → JPEG (fiable) : rend chaque page via pdf.js puis assemble
// les pages en une image unique téléchargeable.
import * as pdfjsLib from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc

export async function downloadPdfAsJpeg(doc, filename) {
  try {
    const blob = doc.output('blob')
    const buf = await blob.arrayBuffer()
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise
    const canvases = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const vp1 = page.getViewport({ scale: 1 })
      const scale = Math.min(2, 2800 / vp1.width)
      const vp = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(vp.width)
      canvas.height = Math.floor(vp.height)
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise
      canvases.push(canvas)
    }
    const width = Math.max(...canvases.map((c) => c.width))
    const height = canvases.reduce((acc, c) => acc + c.height, 0)
    const out = document.createElement('canvas')
    out.width = width
    out.height = height
    const ctx = out.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    let y = 0
    canvases.forEach((c) => {
      ctx.drawImage(c, 0, y)
      y += c.height
    })
    const a = document.createElement('a')
    a.href = out.toDataURL('image/jpeg', 0.92)
    a.download = (filename || 'document.pdf').replace(/\.pdf$/i, '') + '.jpg'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  } catch {
    alert('JPEG export unavailable in this browser — use the PDF export.')
  }
}

// Dessine une case à cocher vide dans la 1ère colonne d'une ligne autoTable
// (case à cocher en début de ligne pour l'impression).
// Alignée sur la PREMIÈRE ligne de texte (autoTable aligne le texte en haut).
export function drawCheckboxCell(doc, data) {
  if (data.section !== 'body' || data.column.index !== 0) return
  const size = 4.2
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.25)
  doc.rect(
    data.cell.x + (data.cell.width - size) / 2,
    data.cell.y + (data.cell.height - size) / 2,
    size,
    size
  )
}

// Dessine une pastille rouge arrondie (même look que l'appli) pour le badge
// MEL / EXMP dans une colonne « Priorité » d'autoTable (le texte de la cellule
// est masqué via didParseCell : data.cell.text = []).
// Alignée sur la première ligne de texte, comme la case à cocher et le N°.
export function drawPriorityBadge(doc, data, token, columnIndex = 2) {
  if (data.section !== 'body' || data.column.index !== columnIndex) return
  if (!token) return
  const h = 4.6
  const w = Math.min(data.cell.width - 1.5, token.length * 2.2 + 5)
  const x = data.cell.x + (data.cell.width - w) / 2
  const y = data.cell.y + (data.cell.height - h) / 2
  doc.setFillColor(220, 38, 38)
  doc.roundedRect(x, y, w, h, 1.4, 1.4, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  doc.text(token, x + w / 2, y + h / 2 + 0.9, { align: 'center' })
  doc.setTextColor(0, 0, 0)
}

// Masque le texte d'une cellule (utile quand on dessine un badge à la place)
export function hidePriorityCellText(data, columnIndex = 2) {
  if (data.section === 'body' && data.column.index === columnIndex) {
    data.cell.text = []
  }
}

// Imprime un PDF généré (jsPDF) : chaque page est rendue en image puis
// imprimée depuis une iframe HTML (pagination maîtrisée). Évite le bug des
// navigateurs qui n'impriment que la 1ère page d'un PDF en iframe.
export async function openPdfPrint(doc) {
  const blob = doc.output('blob')
  let html = ''
  try {
    const buf = await blob.arrayBuffer()
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise
    let pageW = 0
    let pageH = 0
    const imgs = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const vp1 = page.getViewport({ scale: 1 })
      if (!pageW) {
        pageW = vp1.width
        pageH = vp1.height
      }
      const scale = Math.min(3, 2400 / vp1.width)
      const vp = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(vp.width)
      canvas.height = Math.floor(vp.height)
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise
      imgs.push(canvas.toDataURL('image/jpeg', 0.93))
    }
    const wPt = `${pageW.toFixed(2)}pt`
    const hPt = `${pageH.toFixed(2)}pt`
    // Une « page » = un bloc de la taille exacte de la page PDF (légèrement
    // réduit en hauteur pour absorber les arrondis) avec l'image dedans :
    // pas de débordement, donc aucune page blanche intercalée.
    html =
      '<!doctype html><html><head><meta charset="utf-8"><title>Print</title><style>' +
      `@page { size: ${wPt} ${hPt}; margin: 0; }` +
      'html, body { margin: 0; padding: 0; background: #fff; }' +
      `.page { width: ${wPt}; height: calc(${hPt} - 0.4pt); overflow: hidden;` +
      ' break-after: page; page-break-after: always; }' +
      '.page:last-child { break-after: auto; page-break-after: auto; }' +
      '.page img { display: block; width: 100%; height: 100%; object-fit: contain; }' +
      `</style></head><body>${imgs
        .map((src) => `<div class="page"><img src="${src}"></div>`)
        .join('')}</body></html>`
  } catch {
    html = ''
  }

  if (!html) {
    // Repli : le PDF s'ouvre dans un nouvel onglet (impression depuis le lecteur)
    const url = URL.createObjectURL(blob)
    const win = window.open(url, '_blank')
    if (!win) doc.save('document.pdf')
    setTimeout(() => URL.revokeObjectURL(url), 120000)
    return
  }

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.left = '-10000px'
  iframe.style.top = '0'
  iframe.style.width = '800px'
  iframe.style.height = '600px'
  iframe.style.border = '0'
  let printed = false
  const doPrint = () => {
    if (printed) return
    printed = true
    try {
      iframe.contentWindow.focus()
      iframe.contentWindow.print()
    } catch {
      // silencieux
    }
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
    }, 120000)
  }
  iframe.onload = doPrint
  iframe.srcdoc = html
  document.body.appendChild(iframe)
  // Filet de sécurité si l'événement load ne se déclenche pas
  setTimeout(doPrint, 15000)
}