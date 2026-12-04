// Monumenti lungo il percorso: miniature illustrate in prospettiva isometrica (SVG generati qui,
// nessuna immagine esterna) con una breve scheda. Le coordinate sono quelle pubbliche dei monumenti.

export interface Monumento {
  id: string
  nome: string
  citta: string
  lng: number
  lat: number
  /** epoca o anno, breve */
  epoca: string
  testo: string
  wiki: string
  svg: string
  /** patrimonio UNESCO: nome del sito e anno di iscrizione */
  unesco?: string
  /** compare solo da questo zoom in su (per non affollare l'Italia intera) */
  zoomMin?: number
}

// ── Piccola "geometria" isometrica ─────────────────────────────────────────────
// Origine (0,0) = centro della base, a terra. X va in basso a destra, Y in basso a sinistra, Z in alto.
const C = 0.866
const OUT = '#5B4A3A'
type Pt = [number, number]
const P = (x: number, y: number, z: number): Pt => [(x - y) * C, (x + y) * 0.5 - z]
const f = (n: number) => Math.round(n * 100) / 100
const pts = (a: Pt[]) => a.map(p => `${f(p[0])},${f(p[1])}`).join(' ')
const poly = (a: Pt[], fill: string, sw = 0.7) =>
  `<polygon points="${pts(a)}" fill="${fill}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="round"/>`

/** parallelepipedo: [top, faccia sinistra, faccia destra] */
function box(x0: number, y0: number, z0: number, w: number, d: number, h: number, col: [string, string, string]) {
  const x1 = x0 + w, y1 = y0 + d, z1 = z0 + h
  return (
    poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], col[1]) +
    poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], col[2]) +
    poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], col[0])
  )
}
/** piramide su base rettangolare */
function piramide(x0: number, y0: number, z0: number, w: number, d: number, h: number, col: [string, string]) {
  const x1 = x0 + w, y1 = y0 + d, apice = P(x0 + w / 2, y0 + d / 2, z0 + h)
  return poly([P(x0, y1, z0), P(x1, y1, z0), apice], col[0]) + poly([P(x1, y0, z0), P(x1, y1, z0), apice], col[1])
}
/** cilindro verticale in coordinate schermo (cx, base y), metà sinistra chiara e destra scura */
function cilindro(cx: number, b: number, rx: number, h: number, col: [string, string, string]) {
  const ry = rx * 0.38, t = b - h
  return (
    `<path d="M${f(cx - rx)} ${f(t)} L${f(cx - rx)} ${f(b)} A${f(rx)} ${f(ry)} 0 0 0 ${f(cx)} ${f(b + ry)} L${f(cx)} ${f(t + ry)} Z" fill="${col[1]}"/>` +
    `<path d="M${f(cx)} ${f(t + ry)} L${f(cx)} ${f(b + ry)} A${f(rx)} ${f(ry)} 0 0 0 ${f(cx + rx)} ${f(b)} L${f(cx + rx)} ${f(t)} Z" fill="${col[2]}"/>` +
    `<path d="M${f(cx - rx)} ${f(t)} L${f(cx - rx)} ${f(b)} A${f(rx)} ${f(ry)} 0 0 0 ${f(cx + rx)} ${f(b)} L${f(cx + rx)} ${f(t)}" fill="none" stroke="${OUT}" stroke-width="0.7"/>` +
    `<ellipse cx="${f(cx)}" cy="${f(t)}" rx="${f(rx)}" ry="${f(ry)}" fill="${col[0]}" stroke="${OUT}" stroke-width="0.7"/>`
  )
}
/** archetto scuro (finestra/arcata) */
const arco = (x: number, y: number, w: number, h: number, fill = '#6E5A44') =>
  `<path d="M${f(x - w / 2)} ${f(y)} L${f(x - w / 2)} ${f(y - h + w / 2)} A${f(w / 2)} ${f(w / 2)} 0 0 1 ${f(x + w / 2)} ${f(y - h + w / 2)} L${f(x + w / 2)} ${f(y)} Z" fill="${fill}"/>`
const ombra = (rx = 19) => `<ellipse cx="0" cy="2" rx="${rx}" ry="${f(rx * 0.3)}" fill="rgba(0,0,0,.22)"/>`
const svg = (body: string) => `<svg viewBox="-27 -58 54 63" aria-hidden="true" focusable="false">${body}</svg>`

/** anfiteatro ellittico (Colosseo, Arena): file di arcate sulla facciata curva */
function anfiteatro(o: { rx: number; h: number; file: number; muro: string; muroScuro: string; cima: string; arena: string; arco: string; rotto?: boolean }) {
  const { rx, h } = o, ry = rx * 0.42, b = 0
  const fronte = (z: (x: number) => number) => {
    const a: Pt[] = []
    for (let i = 0; i <= 40; i++) { const x = -rx + (2 * rx * i) / 40; a.push([x, b - z(x) + ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2))]) }
    return a
  }
  const altezza = (x: number) => (o.rotto && x > rx * 0.18 ? h - h / o.file - (x > rx * 0.5 ? 1.5 : 0) : h)
  let s = ombra(rx + 2)
  // interno: anello delle gradinate e arena
  s += `<ellipse cx="0" cy="${f(b - h)}" rx="${rx}" ry="${f(ry)}" fill="${o.cima}" stroke="${OUT}" stroke-width="0.7"/>`
  s += `<ellipse cx="0" cy="${f(b - h + ry * 0.28)}" rx="${f(rx * 0.6)}" ry="${f(ry * 0.55)}" fill="${o.arena}" stroke="${OUT}" stroke-width="0.5"/>`
  // facciata curva: dal fondo alla cima (eventualmente "spezzata" a destra)
  const basso = fronte(() => 0), alto = fronte(altezza).reverse()
  // dove l'anello esterno è crollato si vede l'anello interno, più scuro
  if (o.rotto) s += `<polygon points="${pts([...basso, ...fronte(() => h).reverse()])}" fill="${o.muroScuro}" stroke="${OUT}" stroke-width="0.7" stroke-linejoin="round"/>`
  s += `<polygon points="${pts([...basso, ...alto])}" fill="${o.muro}" stroke="${OUT}" stroke-width="0.7" stroke-linejoin="round"/>`
  // ombreggiatura sul lato destro della curva
  const bd = basso.filter(p => p[0] >= rx * 0.35), ad = fronte(altezza).filter(p => p[0] >= rx * 0.35).reverse()
  s += `<polygon points="${pts([...bd, ...ad])}" fill="${o.muroScuro}" opacity="0.55"/>`
  // arcate
  const passo = rx / 6.2
  for (let r = 0; r < o.file; r++) {
    const z0 = (h / o.file) * r + 1
    for (let x = -rx + passo * 0.8; x < rx - passo * 0.5; x += passo) {
      const k = Math.sqrt(Math.max(0, 1 - (x / rx) ** 2))
      if (k < 0.3 || z0 + h / o.file - 1.2 > altezza(x) + 0.01) continue
      s += arco(x, b - z0 + ry * k, passo * 0.5 * (0.45 + k * 0.55), h / o.file - 2.2, o.arco)
    }
  }
  return s
}

/** prisma con base poligonale (punti nel piano XY): facce laterali visibili, dal fondo al davanti, poi il tetto */
function prisma(base: [number, number][], z0: number, h: number, top: string, lati: [string, string]) {
  let s = ''
  const facce = base.map((a, i) => {
    const b = base[(i + 1) % base.length]
    const nx = b[1] - a[1], ny = -(b[0] - a[0]) // normale esterna (base in senso orario sullo schermo)
    return { a, b, nx, ny, prof: a[0] + a[1] + b[0] + b[1] }
  }).filter(q => q.nx + q.ny > 0).sort((p, q) => p.prof - q.prof)
  for (const q of facce) s += poly([P(q.a[0], q.a[1], z0), P(q.b[0], q.b[1], z0), P(q.b[0], q.b[1], z0 + h), P(q.a[0], q.a[1], z0 + h)], q.nx > q.ny ? lati[1] : lati[0], 0.6)
  return s + poly(base.map(([x, y]) => P(x, y, z0 + h)), top, 0.6)
}
/** colonna: piccolo cilindro in un punto XY */
const colonna = (x: number, y: number, z: number, h: number, r = 1.5, col: [string, string, string] = ['#F1E8D8', '#E4D6BD', '#BCA582']) => {
  const [sx, sy] = P(x, y, z)
  return cilindro(sx, sy, r, h, col)
}
/** cipresso */
const cipresso = (x: number, y: number, z: number, h = 9) => {
  const [sx, sy] = P(x, y, z)
  return `<path d="M${f(sx)} ${f(sy - h)} Q${f(sx + 2)} ${f(sy - h * 0.45)} ${f(sx + 0.9)} ${f(sy)} L${f(sx - 0.9)} ${f(sy)} Q${f(sx - 2)} ${f(sy - h * 0.45)} ${f(sx)} ${f(sy - h)} Z" fill="#3F6B3A" stroke="${OUT}" stroke-width="0.5"/>`
}

// ── Le illustrazioni ───────────────────────────────────────────────────────────
const PIETRA: [string, string, string] = ['#F4EBDD', '#E2D1B3', '#C6AC86']
const MARMO: [string, string, string] = ['#FBF8F3', '#ECE5DA', '#D5CBBB']
const MATTONE: [string, string, string] = ['#E8B08A', '#D08A62', '#AE6A45']

const colosseo = svg(anfiteatro({ rx: 22, h: 21, file: 4, muro: '#E6D3B1', muroScuro: '#B99A6E', cima: '#D9C29B', arena: '#C9A878', arco: '#7A6248', rotto: true }))

const arena = svg((() => {
  const rx = 23, ry = rx * 0.42, h = 12
  // l'"Ala": il frammento dell'anello esterno, sul retro a destra
  const yBack = (x: number) => -h - ry * Math.sqrt(1 - (x / rx) ** 2)
  let ala = `<polygon points="${pts([[7, yBack(7) + 2], [15, yBack(15) + 2], [15, yBack(15) - 11], [7, yBack(7) - 11]])}" fill="#E9B89A" stroke="${OUT}" stroke-width="0.7"/>`
  for (const x of [9, 13]) for (const z of [0, 5]) ala += arco(x, yBack(x) - z, 2, 4, '#8A5340')
  return ombra(rx + 2) + ala + anfiteatro({ rx, h, file: 2, muro: '#EDBFA2', muroScuro: '#C27E5E', cima: '#E3B394', arena: '#D9B98E', arco: '#8A5340' })
})())

const pisa = svg((() => {
  let t = ''
  const rx = 6.2, piani = 6, hp = 6.2
  t += cilindro(0, 0, rx, piani * hp, MARMO)
  for (let i = 1; i < piani; i++) {
    const y = -i * hp
    t += `<path d="M${-rx} ${f(y)} A${rx} ${f(rx * 0.38)} 0 0 0 ${rx} ${f(y)}" fill="none" stroke="${OUT}" stroke-width="0.45"/>`
    for (const x of [-4.2, -1.4, 1.4, 4.2]) t += arco(x, y + rx * 0.38 * Math.sqrt(1 - (x / rx) ** 2) - 0.6, 1.5, 4, x > 0 ? '#9C8F7C' : '#B3A895')
  }
  t += cilindro(0, -piani * hp, rx * 0.72, 5, MARMO)
  t += arco(-1.6, -piani * hp + 1.2, 1.4, 3.2, '#9C8F7C') + arco(1.6, -piani * hp + 1.2, 1.4, 3.2, '#8C7F6C')
  return ombra(13) + `<g transform="rotate(6)">${t}</g>`
})())

const mole = svg(
  ombra(15) +
  box(-8, -8, 0, 16, 16, 12, ['#EFE3CC', '#E0CDAA', '#C4AA80']) +
  // colonnato in facciata
  [-6, -3, 0, 3, 6].map(x => arco(...P(x, 8, 0.6) as [number, number], 1.6, 7, '#9A7F5C')).join('') +
  box(-6.5, -6.5, 12, 13, 13, 3, ['#E6D6BA', '#D2BC96', '#B59A70']) +
  piramide(-6.5, -6.5, 15, 13, 13, 24, ['#C9C2B6', '#A59D90']) +
  box(-1.2, -1.2, 35, 2.4, 2.4, 3, ['#EEE9E0', '#D8D1C4', '#BBB2A3']) +
  `<line x1="0" y1="${f(P(0, 0, 38)[1])}" x2="0" y2="${f(P(0, 0, 49)[1])}" stroke="${OUT}" stroke-width="0.9"/>` +
  `<circle cx="0" cy="${f(P(0, 0, 50)[1])}" r="1.6" fill="#E8B23A" stroke="${OUT}" stroke-width="0.5"/>`
)

const duomoMilano = svg((() => {
  let s = ombra(19) + box(-10, -12, 0, 20, 22, 13, MARMO)
  // facciata a capanna con guglie
  const g = (x: number, y: number, z: number, h: number) => {
    const [sx, sy] = P(x, y, z)
    return `<polygon points="${f(sx - 0.9)},${f(sy)} ${f(sx + 0.9)},${f(sy)} ${f(sx)},${f(sy - h)}" fill="#F4EEE6" stroke="${OUT}" stroke-width="0.5"/>`
  }
  s += poly([P(-10, 10, 13), P(10, 10, 13), P(0, 10, 21)], '#F1EBE2')
  for (const x of [-10, -5, 5, 10]) s += g(x, 10, 13, 7)
  for (const y of [-12, -6, 0, 6]) s += g(10, y, 13, 6)
  for (const x of [-7, -2, 3, 8]) s += arco(...P(x, 10, 0.5) as [number, number], 2, 7, '#B9AE9E')
  // tiburio e guglia maggiore con la Madonnina
  s += box(-3, -4, 13, 6, 6, 6, MARMO) + piramide(-3, -4, 19, 6, 6, 9, ['#F4EEE6', '#DDD4C6'])
  const [mx, my] = P(0, -1, 28)
  s += `<line x1="${f(mx)}" y1="${f(my)}" x2="${f(mx)}" y2="${f(my - 10)}" stroke="${OUT}" stroke-width="1"/>`
  s += `<circle cx="${f(mx)}" cy="${f(my - 11)}" r="1.8" fill="#E8B23A" stroke="${OUT}" stroke-width="0.5"/>`
  return s
})())

const orvieto = svg((() => {
  let s = ombra(19) + box(-11, -10, 0, 22, 18, 14, ['#E9E2D6', '#EDE6DA', '#BFB6A8'])
  // fianco a fasce bianche e scure (basalto e travertino)
  for (let z = 1.5; z < 14; z += 3) s += poly([P(11, -10, z), P(11, 8, z), P(11, 8, z + 1.3), P(11, -10, z + 1.3)], '#55504A', 0)
  // facciata: tre cuspidi, mosaici dorati, rosone
  const fr = (x: number, z: number): Pt => P(x, 8, z)
  s += poly([fr(-11, 0), fr(-11, 22), fr(-7, 30), fr(-3.5, 23), fr(0, 36), fr(3.5, 23), fr(7, 30), fr(11, 22), fr(11, 0)], '#F3ECDF')
  s += poly([fr(-2.2, 24), fr(0, 32), fr(2.2, 24)], '#E8B23A', 0.4)
  s += poly([fr(-8.5, 21), fr(-7, 26.5), fr(-5.5, 21)], '#E8B23A', 0.4) + poly([fr(5.5, 21), fr(7, 26.5), fr(8.5, 21)], '#E8B23A', 0.4)
  const [rx, ry] = fr(0, 17)
  s += `<circle cx="${f(rx)}" cy="${f(ry)}" r="3" fill="#C8553A" stroke="${OUT}" stroke-width="0.5"/><circle cx="${f(rx)}" cy="${f(ry)}" r="1.2" fill="#E8B23A"/>`
  for (const x of [-6, 0, 6]) s += arco(...fr(x, 0.4), x ? 2.6 : 3.2, x ? 8 : 10, '#8E7A62')
  for (const x of [-11, -3.6, 3.6, 11]) { const [px, py] = fr(x, 0); s += `<rect x="${f(px - 0.7)}" y="${f(py - 25)}" width="1.4" height="25" fill="#E2D6C2" stroke="${OUT}" stroke-width="0.4"/>` }
  return s
})())

const mangia = svg(
  ombra(18) +
  // Palazzo Pubblico, basso, con merli
  box(-4, 2, 0, 18, 7, 9, MATTONE) +
  [0, 3, 6, 9, 12].map(x => box(x - 4, 8, 9, 1.6, 1, 1.5, MATTONE)).join('') +
  [-1, 4, 9].map(x => arco(...P(x, 9, 2) as [number, number], 1.6, 3.4, '#7A4A33')).join('') +
  // la torre: fusto in mattoni, coronamento in pietra, cella campanaria
  box(-11, -2, 0, 5, 5, 34, MATTONE) +
  box(-11.8, -2.8, 34, 6.6, 6.6, 4, PIETRA) +
  box(-10.6, -1.6, 38, 4.2, 4.2, 4.5, PIETRA) +
  arco(...P(-8.5, 2.6, 38.6) as [number, number], 1.6, 3.4, '#7A6248') +
  piramide(-10.6, -1.6, 42.5, 4.2, 4.2, 3.5, ['#D9C9AA', '#B99E74'])
)

const faroLeuca = svg(
  `<ellipse cx="0" cy="2" rx="21" ry="6" fill="#9CC3D8" opacity="0.6"/>` +
  `<path d="M-15 2 Q-14 -5 -6 -6 L7 -6 Q15 -5 16 2 Q0 6 -15 2 Z" fill="#B7A68A" stroke="${OUT}" stroke-width="0.7"/>` +
  `<path d="M-6 -6 L7 -6 Q12 -5 13 -1 Q0 1 -9 -2 Z" fill="#CDBE9F"/>` +
  `<path d="M-4.6 -6 L-3 -40 L3 -40 L4.6 -6 Z" fill="#FBF8F3" stroke="${OUT}" stroke-width="0.7" stroke-linejoin="round"/>` +
  `<path d="M0 -40 L3 -40 L4.6 -6 L0.6 -5 Z" fill="#DDD5C8"/>` +
  `<rect x="-5" y="-42" width="10" height="2.2" rx="0.6" fill="#E9E3D8" stroke="${OUT}" stroke-width="0.6"/>` +
  `<rect x="-2.6" y="-47.5" width="5.2" height="5.5" fill="#FFD27A" stroke="${OUT}" stroke-width="0.6"/>` +
  `<path d="M-3.4 -47.5 Q0 -53 3.4 -47.5 Z" fill="#6F6A63" stroke="${OUT}" stroke-width="0.6"/>` +
  `<circle cx="0" cy="-44.7" r="5.5" fill="#FFD27A" opacity="0.35"/>` +
  [-30, -22, -14].map(y => `<rect x="-0.9" y="${y}" width="1.8" height="2.6" rx="0.4" fill="#8E8576"/>`).join('')
)

const lanterna = svg(
  `<path d="M-14 2 Q-13 -6 -5 -7 L6 -7 Q14 -6 15 2 Q0 6 -14 2 Z" fill="#A99B85" stroke="${OUT}" stroke-width="0.7"/>` +
  box(-4.5, -4.5, 6, 9, 9, 18, PIETRA) +
  box(-5.2, -5.2, 24, 10.4, 10.4, 1.6, PIETRA) +
  box(-3.8, -3.8, 25.6, 7.6, 7.6, 15, PIETRA) +
  box(-4.4, -4.4, 40.6, 8.8, 8.8, 1.4, PIETRA) +
  box(-2, -2, 42, 4, 4, 4.5, ['#FFD27A', '#FFD27A', '#F0B94F']) +
  piramide(-2.4, -2.4, 46.5, 4.8, 4.8, 3.2, ['#6F6A63', '#57524C']) +
  `<circle cx="0" cy="${f(P(0, 0, 44)[1])}" r="5" fill="#FFD27A" opacity="0.35"/>` +
  [12, 18, 31, 36].map(z => arco(...P(-1, 4.5, z) as [number, number], 1.3, 2.6, '#7A6248')).join('')
)

const sassi = svg((() => {
  const T: [string, string, string] = ['#EEDDB5', '#DCC493', '#BC9F6C']
  const T2: [string, string, string] = ['#E6D2A3', '#D0B57F', '#AF915C']
  let s = ombra(20)
  // casette di tufo accatastate sul pendio (dal fondo al davanti)
  const case_: [number, number, number, number, number, number, [string, string, string]][] = [
    [-12, -12, 10, 7, 7, 6, T2], [-4, -13, 12, 7, 6, 6, T], [4, -12, 9, 7, 7, 6, T2],
    [-13, -4, 5, 7, 7, 6, T], [-5, -5, 6, 8, 6, 6, T2], [4, -4, 4, 7, 6, 6, T],
    [-12, 4, 0, 7, 7, 6, T2], [-4, 3, 0, 7, 7, 6, T], [4, 3, 0, 8, 6, 5, T2],
  ]
  for (const [x, y, z, w, d, h, c] of case_) {
    if (z > 0) s += box(x, y, 0, w, d, z, ['#C9B07E', '#BFA470', '#A2875A'])
    s += box(x, y, z, w, d, h, c)
    s += arco(...P(x + w / 2, y + d, z + 0.3) as [number, number], 1.6, 3.4, '#6E5A44')
  }
  // campanile
  s += box(-1, -14, 18, 3.4, 3.4, 9, T) + piramide(-1, -14, 27, 3.4, 3.4, 3.5, ['#C8553A', '#A6432C'])
  return s
})())

const vesuvio = svg(
  ombra(20) +
  // cono principale, con il Monte Somma più basso a sinistra
  `<path d="M-21 2 Q-17 -9 -12 -14 Q-9 -19 -6 -17 L-3 -31 Q0 -33.5 3 -31 Q10 -12 21 2 Q0 7 -21 2 Z" fill="#C9AE8D" stroke="${OUT}" stroke-width="0.8" stroke-linejoin="round"/>` +
  `<path d="M0 -32.6 Q1.6 -33 3 -31 Q10 -12 21 2 Q12 4.5 5 5 Q8 -12 0 -32.6 Z" fill="#A08367"/>` +
  `<path d="M-21 2 Q-17 -9 -12 -14 Q-9 -19 -6 -17 Q-10 -8 -11 3.5 Q-17 3.3 -21 2 Z" fill="#B39878"/>` +
  // boschi alle pendici
  `<path d="M-21 2 Q-16 -4 -10 -5 Q-3 -2 4 -5 Q12 -6 17 -2 Q19 0 21 2 Q0 7 -21 2 Z" fill="#9DB574" stroke="${OUT}" stroke-width="0.6"/>` +
  // cratere che brilla e due colate
  `<path d="M-3 -31 Q0 -33.5 3 -31 Q0 -29.6 -3 -31 Z" fill="#F05022" stroke="${OUT}" stroke-width="0.6"/>` +
  `<path d="M-0.6 -30.4 Q-2.2 -24 -1.2 -18 Q-0.4 -21 0.4 -24 Z" fill="#F07A3A"/>` +
  `<path d="M1.6 -30.2 Q4 -24.5 4.2 -19.5 Q2.8 -22 1.2 -25 Z" fill="#F07A3A"/>` +
  `<ellipse cx="0" cy="-31.6" rx="5.5" ry="2.6" fill="#F05022" opacity="0.25"/>` +
  // pennacchio di fumo
  `<path d="M-1 -35 Q-5 -38 -2.5 -41.5 Q-3 -46.5 2 -46.5 Q4 -51 9 -49 Q14 -50.5 15 -46 Q19.5 -45 17.5 -41 Q17.5 -37 12.5 -37.5 Q9 -34.5 5 -36.5 Q2 -33.5 -1 -35 Z" fill="#E6E2DC" stroke="#6F6A63" stroke-width="0.8"/>`
)


const pompei = svg((() => {
  let s = ombra(20) + box(-14, -7, 0, 28, 14, 3, ['#E4D6BD', '#D2C0A0', '#B49C78'])
  // colonnato del tempio, alcune colonne spezzate
  const alt = [16, 16, 10, 16, 6, 13]
  alt.forEach((h, i) => { s += colonna(-11 + i * 4.4, 4, 3, h) })
  s += box(-12.5, 2.5, 19, 7.4, 3, 2, ['#EFE5D3', '#DCCBAE', '#BCA582'])
  // capitello e colonna caduti
  const [cx, cy] = P(8, -3, 3)
  s += `<rect x="${f(cx - 6)}" y="${f(cy - 2.6)}" width="10" height="2.8" rx="1.3" fill="#E4D6BD" stroke="${OUT}" stroke-width="0.5" transform="rotate(-12 ${f(cx)} ${f(cy)})"/>`
  return s
})())

const appia = svg((() => {
  let s = ombra(21)
  // la strada basolata che si allontana
  s += poly([P(-16, 3, 0), P(16, 3, 0), P(16, -3, 0), P(-16, -3, 0)], '#8E877D')
  for (let x = -14; x <= 14; x += 3.4) s += `<polyline points="${pts([P(x, -3, 0), P(x + 0.6, 0, 0), P(x - 0.4, 3, 0)])}" fill="none" stroke="#5E5850" stroke-width="0.5"/>`
  s += `<polyline points="${pts([P(-16, 0.2, 0), P(16, -0.2, 0)])}" fill="none" stroke="#5E5850" stroke-width="0.4"/>`
  // pino domestico
  const [tx, ty] = P(-4, -9, 0)
  s += `<path d="M${f(tx - 0.9)} ${f(ty)} L${f(tx - 0.5)} ${f(ty - 24)} L${f(tx + 0.9)} ${f(ty - 24)} L${f(tx + 1.1)} ${f(ty)} Z" fill="#7A5A3E" stroke="${OUT}" stroke-width="0.5"/>`
  s += `<path d="M${f(tx - 13)} ${f(ty - 24)} Q${f(tx - 12)} ${f(ty - 33)} ${f(tx)} ${f(ty - 33)} Q${f(tx + 12)} ${f(ty - 33)} ${f(tx + 13)} ${f(ty - 24)} Q${f(tx)} ${f(ty - 21)} ${f(tx - 13)} ${f(ty - 24)} Z" fill="#4F7A3E" stroke="${OUT}" stroke-width="0.6"/>`
  s += cipresso(9, -8, 0, 14)
  // pietra miliare
  s += colonna(6, 7, 0, 6, 1.6, ['#EDE4D3', '#D9C9AC', '#B59D79'])
  return s
})())

const valdorcia = svg((() => {
  // coordinate a schermo: collina, campi, la strada bianca, la cappellina e la fila di cipressi
  const cip = (x: number, y: number, h: number) =>
    `<path d="M${x} ${y - h} Q${x + 2.2} ${f(y - h * 0.45)} ${x + 1} ${y} L${x - 1} ${y} Q${x - 2.2} ${f(y - h * 0.45)} ${x} ${y - h} Z" fill="#3F6B3A" stroke="${OUT}" stroke-width="0.5"/>`
  let s = ombra(21)
  s += `<path d="M-22 2 Q-15 -16 -1 -15 Q12 -19 22 2 Q0 7 -22 2 Z" fill="#B7C46A" stroke="${OUT}" stroke-width="0.7"/>`
  s += `<path d="M-22 2 Q-12 -5 0 -4 Q12 -8 22 2 Q0 7 -22 2 Z" fill="#E3C46A" stroke="${OUT}" stroke-width="0.6"/>`
  s += `<path d="M-15 1 Q-8 -5 -1 -9 Q4 -12 6 -15" fill="none" stroke="#F1E3C4" stroke-width="1.6" stroke-linecap="round"/>`
  s += `<rect x="3" y="-21.5" width="6" height="5" fill="#F1E6D2" stroke="${OUT}" stroke-width="0.6"/><path d="M2.4 -21.5 L6 -24.5 L9.6 -21.5 Z" fill="#C8553A" stroke="${OUT}" stroke-width="0.6"/>`
  for (const [x, y, h] of [[-12, -3, 9], [-8.5, -6, 10], [-5, -8.6, 10.5], [-1.5, -11, 11], [12, -14, 10], [15, -11, 9]]) s += cip(x, y, h)
  return s
})())

const sanGimignano = svg((() => {
  let s = ombra(19) + `<path d="M-20 2 Q-12 -6 0 -6 Q12 -6 20 2 Q0 7 -20 2 Z" fill="#B7B56E" stroke="${OUT}" stroke-width="0.6"/>`
  s += box(-12, -6, 0, 24, 12, 5, PIETRA)
  const torri: [number, number, number][] = [[-10, -4, 26], [-4, -5, 34], [2, -3, 22], [6, -6, 30], [-6, 1, 18], [5, 1, 15]]
  for (const [x, y, h] of torri) {
    s += box(x, y, 5, 4, 4, h, ['#EADBC0', '#D9C39E', '#B8A07A'])
    for (let z = 9; z < 5 + h - 3; z += 6) s += `<rect x="${f(P(x + 2, y + 4, z)[0] - 0.5)}" y="${f(P(x + 2, y + 4, z)[1] - 2)}" width="1" height="2" fill="#6E5A44"/>`
  }
  return s
})())

const cinqueTerre = svg((() => {
  let s = `<ellipse cx="0" cy="2" rx="22" ry="7" fill="#5DA9CF" stroke="${OUT}" stroke-width="0.6"/>`
  s += `<path d="M-19 2 Q-20 -12 -12 -20 Q-2 -28 10 -24 Q18 -18 18 -6 Q19 0 15 3 Q0 5 -19 2 Z" fill="#9C8B6E" stroke="${OUT}" stroke-width="0.7"/>`
  s += `<path d="M10 -24 Q18 -18 18 -6 Q19 0 15 3 Q9 4 6 4 Q12 -8 10 -24 Z" fill="#7F6F55"/>`
  // terrazze di vigneti in cima
  for (const y of [-21, -18, -15]) s += `<path d="M${-10 + (y + 21)} ${y} Q0 ${y - 3} 9 ${y + 1}" fill="none" stroke="#6E9A45" stroke-width="1.3"/>`
  // case colorate a grappolo
  const colori: [string, string, string][] = [['#F2C14E', '#E5A92E', '#C48A1E'], ['#E98A6B', '#D96E4E', '#B85538'], ['#F4D9C6', '#E8BFA2', '#C99C7C'], ['#E46A4E', '#CF5136', '#AC3E27'], ['#F2D46E', '#E2BC4A', '#C29C2E']]
  const casa: [number, number, number, number][] = [[-9, -1, 0, 7], [-4, -2, 0, 9], [1, -1, 0, 7], [-7, -6, 6, 7], [-2, -7, 8, 7], [3, -6, 6, 6]]
  casa.forEach(([x, y, z, h], i) => { s += box(x, y, z, 4.4, 4, h, colori[i % colori.length]); s += arco(...P(x + 2.2, y + 4, z + 0.6) as [number, number], 1.2, 2.4, '#5B4A3A') })
  s += box(6, -3, 0, 3, 3, 13, ['#EDE4D3', '#D9C9AC', '#B59D79']) + piramide(6, -3, 13, 3, 3, 3, ['#C8553A', '#A6432C'])
  return s
})())

const monferrato = svg((() => {
  let s = ombra(21)
  s += `<clipPath id="mon-collina"><path d="M-22 2 Q-16 -15 -2 -17 Q12 -17 22 2 Q0 7 -22 2 Z"/></clipPath>`
  s += `<path d="M-22 2 Q-16 -15 -2 -17 Q12 -17 22 2 Q0 7 -22 2 Z" fill="#A8C466" stroke="${OUT}" stroke-width="0.7"/>`
  // filari di vite che seguono il pendio
  s += `<g clip-path="url(#mon-collina)">`
  for (let i = 0; i < 9; i++) { const x = -26 + i * 6; s += `<path d="M${x} 6 Q${x + 6} -6 ${x + 16} -18" fill="none" stroke="#557F36" stroke-width="1.1" stroke-dasharray="1.8 1.1"/>` }
  s += `<path d="M-2 -17 Q12 -17 22 2 Q12 5 6 5 Q10 -6 -2 -17 Z" fill="#000" opacity="0.12"/></g>`
  // castello in cima alla collina
  s += `<rect x="-8" y="-24" width="10" height="7.5" fill="#D08A62" stroke="${OUT}" stroke-width="0.6"/><rect x="2" y="-24" width="3.5" height="7.5" fill="#AE6A45" stroke="${OUT}" stroke-width="0.6"/>`
  s += `<rect x="-6.5" y="-31" width="4.5" height="7.5" fill="#D08A62" stroke="${OUT}" stroke-width="0.6"/>`
  for (const x of [-7, -5, -3]) s += `<rect x="${x}" y="-32.6" width="1.2" height="1.6" fill="#D08A62" stroke="${OUT}" stroke-width="0.4"/>`
  s += arco(-3, -17, 2, 3.6, '#7A4A33')
  return s
})())

const brescia = svg((() => {
  let s = ombra(19) + box(-12, -8, 0, 24, 14, 5, ['#E9DFCC', '#D8C8A9', '#B9A27E'])
  // pronao del Capitolium: colonne e frontone
  for (let i = 0; i < 6; i++) s += colonna(-10 + i * 4, 4, 5, 15, 1.3)
  s += box(-12, 2, 20, 24, 4, 2.2, ['#F1E8D8', '#E4D6BD', '#BCA582'])
  s += poly([P(-12, 6, 22.2), P(12, 6, 22.2), P(0, 6, 29)], '#EFE5D3')
  s += poly([P(12, 6, 22.2), P(12, 2, 22.2), P(0, 2, 29), P(0, 6, 29)], '#C9B48F')
  return s
})())

const peschiera = svg((() => {
  let s = `<ellipse cx="0" cy="-3" rx="23" ry="8.5" fill="#5DA9CF" stroke="${OUT}" stroke-width="0.6"/>`
  // pianta a stella a cinque punte, mura basse
  const punte: [number, number][] = []
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 4 + (i * Math.PI) / 5, r = i % 2 ? 6.5 : 13
    punte.push([Math.cos(a) * r - 5, Math.sin(a) * r - 5])
  }
  s += prisma(punte.reverse(), 0, 4, '#9CB66A', ['#D9C39E', '#B8A07A'])
  s += box(-8, -8, 4, 5, 4.5, 4, PIETRA) + piramide(-8, -8, 8, 5, 4.5, 2.6, ['#C8553A', '#A6432C'])
  s += box(-1, -4, 4, 3, 3, 9, PIETRA)
  return s
})())

export const MONUMENTI: Monumento[] = [
  {
    id: 'faro-leuca', nome: 'Faro di Santa Maria di Leuca', citta: 'Castrignano del Capo', lng: 18.3586, lat: 39.7962, epoca: '1866',
    testo: 'Alto 47 metri, è uno dei fari più importanti d\'Italia e segna il punto in cui si incontrano lo Ionio e l\'Adriatico. Qui, alla fine della terra, comincia il viaggio.',
    wiki: 'https://it.wikipedia.org/wiki/Faro_di_Santa_Maria_di_Leuca', svg: faroLeuca,
  },
  {
    id: 'sassi-matera', nome: 'Sassi di Matera', citta: 'Matera', lng: 16.6110, lat: 40.6664, epoca: 'dalla preistoria',
    testo: 'Case, chiese e botteghe scavate nel tufo e abitate da migliaia di anni. Patrimonio dell\'UNESCO dal 1993, Capitale europea della cultura nel 2019.',
    wiki: 'https://it.wikipedia.org/wiki/Sassi_di_Matera', unesco: 'I Sassi e il parco delle chiese rupestri di Matera, 1993', svg: sassi,
  },
  {
    id: 'vesuvio', nome: 'Vesuvio', citta: 'tra Napoli e Pompei', lng: 14.4260, lat: 40.8213, epoca: 'eruzione del 79 d.C.',
    testo: 'L\'unico vulcano attivo dell\'Europa continentale. L\'eruzione del 79 d.C. seppellì Pompei ed Ercolano: il cammino passa proprio ai suoi piedi.',
    wiki: 'https://it.wikipedia.org/wiki/Vesuvio', svg: vesuvio,
  },
  {
    id: 'colosseo', nome: 'Colosseo', citta: 'Roma', lng: 12.4922, lat: 41.8902, epoca: '72–80 d.C.',
    testo: 'L\'Anfiteatro Flavio, il più grande mai costruito dai Romani: ospitava tra 50.000 e 70.000 spettatori. È il simbolo di Roma e una delle sette meraviglie del mondo moderno.',
    wiki: 'https://it.wikipedia.org/wiki/Colosseo', unesco: 'Centro storico di Roma, 1980', svg: colosseo,
  },
  {
    id: 'duomo-orvieto', nome: 'Duomo di Orvieto', citta: 'Orvieto', lng: 12.1136, lat: 42.7173, epoca: 'dal 1290',
    testo: 'La facciata gotica brilla di mosaici dorati; i fianchi alternano fasce di basalto scuro e travertino chiaro. Domina la rupe di tufo su cui sorge la città.',
    wiki: 'https://it.wikipedia.org/wiki/Duomo_di_Orvieto', svg: orvieto,
  },
  {
    id: 'torre-mangia', nome: 'Torre del Mangia', citta: 'Siena', lng: 11.3319, lat: 43.3183, epoca: '1338–1348',
    testo: 'Svetta per 88 metri accanto al Palazzo Pubblico, su Piazza del Campo, dove si corre il Palio. Il nome viene dal suo primo campanaro, detto "Mangiaguadagni".',
    wiki: 'https://it.wikipedia.org/wiki/Torre_del_Mangia', unesco: 'Centro storico di Siena, 1995', svg: mangia,
  },
  {
    id: 'torre-pisa', nome: 'Torre di Pisa', citta: 'Pisa', lng: 10.3966, lat: 43.7230, epoca: '1173–1372',
    testo: 'Il campanile del Duomo cominciò a pendere già durante la costruzione, per il terreno cedevole. Oggi è inclinata di circa 4 gradi ed è stata messa in sicurezza.',
    wiki: 'https://it.wikipedia.org/wiki/Torre_di_Pisa', unesco: 'Piazza del Duomo di Pisa, 1987', svg: pisa,
  },
  {
    id: 'lanterna', nome: 'Lanterna di Genova', citta: 'Genova', lng: 8.9047, lat: 44.4042, epoca: '1543',
    testo: 'Il simbolo di Genova: con 77 metri (117 contando lo scoglio) è il faro tradizionale più alto del Mediterraneo, e ancora oggi guida le navi nel porto.',
    wiki: 'https://it.wikipedia.org/wiki/Lanterna_di_Genova', svg: lanterna,
  },
  {
    id: 'mole', nome: 'Mole Antonelliana', citta: 'Torino', lng: 7.6932, lat: 45.0690, epoca: '1863–1889',
    testo: 'Nata come sinagoga, con i suoi 167 metri è stata a lungo l\'edificio in muratura più alto d\'Europa. Oggi ospita il Museo nazionale del cinema.',
    wiki: 'https://it.wikipedia.org/wiki/Mole_Antonelliana', svg: mole,
  },
  {
    id: 'duomo-milano', nome: 'Duomo di Milano', citta: 'Milano', lng: 9.1919, lat: 45.4642, epoca: 'dal 1386',
    testo: 'Quasi sei secoli di cantiere, marmo di Candoglia e 135 guglie. Sulla più alta brilla la Madonnina dorata, il simbolo della città.',
    wiki: 'https://it.wikipedia.org/wiki/Duomo_di_Milano', svg: duomoMilano,
  },
  {
    id: 'arena', nome: 'Arena di Verona', citta: 'Verona', lng: 10.9942, lat: 45.4390, epoca: 'I secolo d.C.',
    testo: 'Uno degli anfiteatri romani meglio conservati, in pietra rosa della Valpolicella: d\'estate ospita la stagione lirica. Qui, a Verona, il viaggio arriva.',
    wiki: 'https://it.wikipedia.org/wiki/Arena_di_Verona', unesco: 'Città di Verona, 2000', svg: arena,
  },
  {
    id: 'pompei', nome: 'Scavi di Pompei', citta: 'Pompei', lng: 14.4848, lat: 40.7490, epoca: 'sepolta nel 79 d.C.', zoomMin: 6.2,
    testo: 'Sepolta dall\'eruzione del Vesuvio e riportata alla luce dal Settecento: strade, case, botteghe e affreschi di una città romana fermata nel tempo.',
    unesco: 'Aree archeologiche di Pompei, Ercolano e Torre Annunziata, 1997',
    wiki: 'https://it.wikipedia.org/wiki/Scavi_archeologici_di_Pompei', svg: pompei,
  },
  {
    id: 'via-appia', nome: 'Via Appia', citta: 'Terracina', lng: 13.2486, lat: 41.2913, epoca: 'dal 312 a.C.', zoomMin: 6.2,
    testo: 'La "regina delle strade" voluta da Appio Claudio: da Roma arrivava fino a Brindisi. A Terracina attraversa ancora il foro romano, con il suo lastricato originale.',
    unesco: 'Via Appia. Regina Viarum, 2024',
    wiki: 'https://it.wikipedia.org/wiki/Via_Appia', svg: appia,
  },
  {
    id: 'val-orcia', nome: 'Val d\'Orcia', citta: 'San Quirico d\'Orcia', lng: 11.6236, lat: 43.0436, epoca: 'paesaggio rinascimentale', zoomMin: 6.2,
    testo: 'Colline dolci, filari di cipressi, campi di grano e borghi medievali: un paesaggio disegnato nel Rinascimento e dipinto dai pittori senesi.',
    unesco: 'Val d\'Orcia, 2004',
    wiki: 'https://it.wikipedia.org/wiki/Val_d%27Orcia', svg: valdorcia,
  },
  {
    id: 'san-gimignano', nome: 'San Gimignano', citta: 'San Gimignano', lng: 11.0432, lat: 43.4677, epoca: 'XII–XIV secolo', zoomMin: 6.2,
    testo: 'La "Manhattan del Medioevo": le famiglie più ricche facevano a gara a costruire la torre più alta. Delle oltre settanta di un tempo ne restano quattordici.',
    unesco: 'Centro storico di San Gimignano, 1990',
    wiki: 'https://it.wikipedia.org/wiki/San_Gimignano', svg: sanGimignano,
  },
  {
    id: 'cinque-terre', nome: 'Cinque Terre', citta: 'Vernazza', lng: 9.6835, lat: 44.1350, epoca: 'borghi medievali', zoomMin: 6.2,
    testo: 'Cinque borghi colorati aggrappati alla scogliera, uniti da sentieri tra i vigneti a terrazze sorretti da chilometri di muretti a secco.',
    unesco: 'Portovenere, Cinque Terre e Isole, 1997',
    wiki: 'https://it.wikipedia.org/wiki/Cinque_Terre', svg: cinqueTerre,
  },
  {
    id: 'monferrato', nome: 'Colline del Monferrato', citta: 'Nizza Monferrato', lng: 8.3560, lat: 44.7740, epoca: 'vigneti secolari', zoomMin: 6.2,
    testo: 'Colline coperte di vigneti, castelli e cantine scavate nella roccia: Nizza Monferrato è una delle patrie della Barbera.',
    unesco: 'Paesaggi vitivinicoli del Piemonte: Langhe-Roero e Monferrato, 2014',
    wiki: 'https://it.wikipedia.org/wiki/Paesaggi_vitivinicoli_del_Piemonte:_Langhe-Roero_e_Monferrato', svg: monferrato,
  },
  {
    id: 'brescia', nome: 'Capitolium e Santa Giulia', citta: 'Brescia', lng: 10.2255, lat: 45.5404, epoca: '73 d.C. · VIII secolo', zoomMin: 6.2,
    testo: 'Il tempio romano del Capitolium e il monastero longobardo di San Salvatore–Santa Giulia raccontano duemila anni di storia della città.',
    unesco: 'Longobardi in Italia. I luoghi del potere, 2011',
    wiki: 'https://it.wikipedia.org/wiki/Capitolium_(Brescia)', svg: brescia,
  },
  {
    id: 'peschiera', nome: 'Fortezza di Peschiera', citta: 'Peschiera del Garda', lng: 10.6917, lat: 45.4389, epoca: 'XVI secolo', zoomMin: 6.2,
    testo: 'Una fortezza veneziana a pianta pentagonale, circondata dalle acque proprio dove il Mincio esce dal lago di Garda.',
    unesco: 'Opere di difesa veneziane tra il XVI e il XVII secolo, 2017',
    wiki: 'https://it.wikipedia.org/wiki/Peschiera_del_Garda', svg: peschiera,
  },
]
