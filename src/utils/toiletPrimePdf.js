import { jsPDF } from 'jspdf'

const fmtDate = (iso) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '')
}

const MAX_ROWS = 15

const fitText = (doc, text, maxW) => {
  const s = String(text ?? '')
  if (doc.getTextWidth(s) <= maxW) return s
  let cut = s
  while (cut.length > 1 && doc.getTextWidth(`${cut}…`) > maxW) cut = cut.slice(0, -1)
  return `${cut}…`
}

export function generateToiletPrimePdf({ agentName, matricule, requests, period }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const M = 12
  const W = 210 - M * 2
  const list = [...(requests || [])].sort(
    (a, b) =>
      String(a.date || '').localeCompare(String(b.date || '')) ||
      Number(a.seq || 0) - Number(b.seq || 0)
  )
  const pages = Math.max(1, Math.ceil(list.length / MAX_ROWS))
  const colW = [24, 26, 24, 18, W - 118, 26]
  const rowH = 8.4
  const headerH = 10

  for (let page = 0; page < pages; page += 1) {
    if (page > 0) doc.addPage()
    let y = M
    doc.setTextColor(0)
    doc.setDrawColor(0)
    doc.setLineWidth(0.3)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(20)
    doc.text('MTCC', M + W, y + 6, { align: 'right' })
    doc.setFontSize(10.5)
    doc.text('PRIME TOILETTE "ACTIVITE HANGAR"', M + W, y + 14, { align: 'right' })
    if (period) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.text(String(period), M + W, y + 18.5, { align: 'right' })
    }
    y += 22

    const infoH = 14
    const widths = [W * 0.38, W * 0.32, W * 0.3]
    const labels = ['NOM AGENT', 'MATRICULE', 'SIGNATURE']
    const values = [agentName || '', matricule || '', '']
    let x = M
    labels.forEach((label, i) => {
      doc.rect(x, y, widths[i], infoH)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(6.5)
      doc.text(label, x + 2, y + 4.5)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(10)
      doc.text(String(values[i]), x + 2, y + 10.5)
      x += widths[i]
    })
    y += infoH

    const headers = [
      'MATRICULE AVION',
      'TRFX',
      'TYPE DE VISITE',
      'DATE',
      'INTERVENTION SUR CIRCUIT TOILETTE',
      'MANAGER',
    ]
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.8)
    x = M
    headers.forEach((h, i) => {
      doc.rect(x, y, colW[i], headerH)
      const lines = Array.isArray(h) ? h : [h]
      const startY = y + (headerH - lines.length * 3.6) / 2 + 2.8
      lines.forEach((line, li) => {
        doc.text(fitText(doc, line, colW[i] - 2), x + colW[i] / 2, startY + li * 3.6, {
          align: 'center',
        })
      })
      x += colW[i]
    })
    y += headerH

    doc.setFont('helvetica', 'normal')
    const chunk = list.slice(page * MAX_ROWS, (page + 1) * MAX_ROWS)
    for (let r = 0; r < MAX_ROWS; r += 1) {
      const item = chunk[r]
      x = M
      colW.forEach((w, i) => {
        doc.rect(x, y, w, rowH)
        if (item) {
          if (i === 4) {
            const lines = doc.splitTextToSize(String(item.description || ''), w - 4)
            const shown = lines.slice(0, 2)
            if (lines.length > 2) shown[1] = `${shown[1].slice(0, Math.max(0, shown[1].length - 2))}…`
            doc.setFontSize(6.4)
            const lineH = 3.1
            const startY = y + (rowH - (shown.length - 1) * lineH) / 2 + 1
            shown.forEach((line, li) => {
              doc.text(line, x + w / 2, startY + li * lineH, { align: 'center' })
            })
          } else if (i < 5) {
            const value =
              i === 0
                ? item.aircraft || ''
                : i === 1
                ? item.taskBarcode || ''
                : i === 2
                ? item.visitType || ''
                : fmtDate(item.date)
            doc.setFontSize(i === 1 || i === 3 ? 7 : 8)
            doc.text(fitText(doc, value, w - 3), x + 1.5, y + rowH / 2 + 1)
          }
        }
        x += w
      })
      y += rowH
    }

    y += 7
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.text(`TOTAL INTERVENTION: ${list.length}`, M, y)
    if (pages > 1) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7)
      doc.text(`Page ${page + 1}/${pages}`, M + W / 2, 288, { align: 'center' })
    }
  }
  return doc
}

export function downloadToiletPrimePdf(args) {
  const doc = generateToiletPrimePdf(args)
  const safe = String(args.agentName || 'agent').replace(/[^a-z0-9]+/gi, '-')
  const suffix = args.period
    ? String(args.period).replace(/[^a-z0-9]+/gi, '-')
    : args.year || ''
  doc.save(`MTCC-Prime-Toilette-${safe}-${suffix}.pdf`)
}

export function printToiletPrimePdf(args) {
  const doc = generateToiletPrimePdf(args)
  const url = doc.output('bloburl')
  const win = window.open(url, '_blank')
  if (!win) {
    const safe = String(args.agentName || 'agent').replace(/[^a-z0-9]+/gi, '-')
    const suffix = args.period
      ? String(args.period).replace(/[^a-z0-9]+/gi, '-')
      : args.year || ''
    doc.save(`MTCC-Prime-Toilette-${safe}-${suffix}.pdf`)
    return
  }
  try {
    win.focus()
  } catch {
    // la fenêtre d'impression reste ouverte
  }
}
