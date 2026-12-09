// Halle: the whole Zentrale Palettierung (CSi project 270077) as one machine, after the safety layout
// 270077_SafetyLayout_A2.1 and the manuals 270077-2000 (Karton- und Palettentransport) and 270077-4100 (LINEx).
// Case side: infeed 2111/2121, separation 2122/2123, identification 2131, sorter 2141 with pushers
// 2142..2147 (robots 1-3, lower level) and 2231 with pushers 2232..2234 (robots 4-6, upper level),
// reject line 2151/2152/2153 and 2241/2242.
// Pallet side: destackers 5013..5043 for four pallet types, transfer car 5111 (5112 leer, 5113 voll),
// endpoints 4116..4626, Strema wrappers 7100/7200, turntables 5211/5221/5241, Logopak labeller 5232,
// lift 5302 and the forklift area G1 (5303..5307), NOT OK place 5261.
// Robots, wrappers, destackers and the transfer car have their own controllers; our CPU is the CSi PLC
// that drives the conveyors and gives the commands.
import { Etikettierer } from '../sim/devices'
import type { Pt } from '../sim/geom'
import { Ausgang, Entstapler, type Sig, type TcStation, Tracking, type TrackPoint, Transferwagen, Wickler, Zelle, type ZelleLane } from '../sim/halle'
import type { ButtonDef, ConvDef, LampDef, LineDef, SensorDef } from '../sim/line'

// ---------- wiring plan: addresses are given out in order, like in the Stromlaufplan

let ibit = 8 // %I1.0
let qbit = 8 // %Q1.0
let iword = 40
const I = (tag: string, label?: string): Sig => { const a = `%I${ibit >> 3}.${ibit & 7}`; ibit++; return { address: a, tag, label } }
const Q = (tag: string, label?: string): Sig => { const a = `%Q${qbit >> 3}.${qbit & 7}`; qbit++; return { address: a, tag, label } }
const IW = (tag: string, label?: string): Sig => { const a = `%IW${iword}`; iword += 2; return { address: a, tag, label } }

const START: ButtonDef = { address: '%I0.0', tag: 'S1_Start', label: 'Start S1', kind: 'taster', color: 'green' }
const STOP: ButtonDef = { address: '%I0.1', tag: 'S2_Stop', label: 'Stop S2 (Öffner)', kind: 'taster', nc: true, color: 'red' }
const NOTHALT: ButtonDef = { address: '%I0.2', tag: 'S0_NotHalt', label: 'Not-Aus G2 (Öffner)', kind: 'schalter', nc: true, color: 'nothalt' }
const QUIT: ButtonDef = { address: '%I0.3', tag: 'S3_Quittieren', label: 'Quittieren / Reset', kind: 'taster', color: 'blue' }
const LAMPS: LampDef[] = [
  { address: '%Q0.0', tag: 'H1_Stoerung', label: 'Signalsäule rot: Störung', color: '#ff3b2f', name: 'H1', at: [2600, 40] },
  { address: '%Q0.1', tag: 'H2_Betrieb', label: 'Signalsäule grün: Automatik läuft', color: '#3ad45f', name: 'H2', at: [2540, 40] },
  { address: '%Q0.2', tag: 'H3_Warnung', label: 'Signalsäule orange: Handeingriff nötig', color: '#ff9f1a', name: 'H3', at: [2480, 40] }
]

const W = 44 // case conveyors
const PW = 70 // pallet conveyors

const conveyors: ConvDef[] = []
const sensors: SensorDef[] = []
const extra: { address: string; tag: string; label: string; kind: 'aktor' }[] = []

/** conveyor with its own motor output */
function band(id: string, label: string, path: Pt[], o: Partial<ConvDef> & { motorTag?: string; noMotor?: boolean } = {}): ConvDef {
  let motor: string | undefined
  let tag: string | undefined
  if (!o.noMotor) {
    tag = o.motorTag ?? `M_${id}`
    const known = conveyors.find(c => c.tag === tag)
    motor = known?.motor ?? Q(tag).address
  }
  const c: ConvDef = { id, num: id, label, path, speed: 300, width: W, motor, tag, ...o }
  delete (c as { motorTag?: string }).motorTag
  delete (c as { noMotor?: boolean }).noMotor
  conveyors.push(c)
  return c
}
function ls(conv: string, at: number, tag: string, label: string, name?: string) {
  const s = I(tag, label)
  sensors.push({ address: s.address, tag, label, conv, at, name })
}

// ---------- case side

const SORT_Y = 900
const TOP_Y = 1100
const PICK_Y = 560
const PICK_TOP = 440

interface LaneSpec { acc: string; pick: string; pal: string; x: number; article: number; ptype: string; pusher: string }
interface CellSpec { id: string; name: string; lanes: LaneSpec[] }

const CELLS: CellSpec[] = [
  { id: '4100', name: 'Roboter 1', lanes: [
    { acc: '4112', pick: '4114', pal: '4116', x: 1460, article: 1, ptype: 'EURO EPAL', pusher: '2142' },
    { acc: '4122', pick: '4124', pal: '4126', x: 1560, article: 2, ptype: 'EURO EPAL', pusher: '2143' }] },
  { id: '4200', name: 'Roboter 2', lanes: [
    { acc: '4212', pick: '4214', pal: '4216', x: 1700, article: 3, ptype: 'EURO CHEP', pusher: '2144' },
    { acc: '4222', pick: '4224', pal: '4226', x: 1800, article: 4, ptype: 'EURO CHEP', pusher: '2145' }] },
  { id: '4300', name: 'Roboter 3', lanes: [
    { acc: '4312', pick: '4314', pal: '4316', x: 1940, article: 5, ptype: 'IND EPAL', pusher: '2146' },
    { acc: '4322', pick: '4324', pal: '4326', x: 2040, article: 6, ptype: 'IND EPAL', pusher: '2147' }] },
  { id: '4400', name: 'Roboter 4', lanes: [{ acc: '4422', pick: '4424', pal: '4426', x: 2200, article: 7, ptype: 'IND CHEP', pusher: '2232' }] },
  { id: '4500', name: 'Roboter 5', lanes: [{ acc: '4522', pick: '4524', pal: '4526', x: 2340, article: 8, ptype: 'EURO EPAL', pusher: '2233' }] },
  { id: '4600', name: 'Roboter 6', lanes: [{ acc: '4622', pick: '4624', pal: '4626', x: 2480, article: 9, ptype: 'EURO CHEP', pusher: '2234' }] }
]
const LANES = CELLS.flatMap(c => c.lanes)
export const HALLE_LANES = LANES.map(l => ({ acc: l.acc, pick: l.pick, pal: l.pal, article: l.article, ptype: l.ptype, pusher: l.pusher }))

// infeed, separation, identification
band('2111', 'Übergabe 2111', [[1180, 30], [1330, 30], [1330, 60]], { noMotor: true, next: '2121' })
band('2121', 'Band 2121', [[1330, 60], [1330, 420]], { jam: true, next: '2122' })
band('2122', 'Band 2122', [[1330, 420], [1330, 560]], { jam: true, next: '2123' })
band('2123', 'Band 2123 (Lücke ziehen)', [[1330, 560], [1330, 690]], { speed: 420, jam: true, next: '2131' })
band('2131', 'Band 2131 (Identifikation)', [[1330, 690], [1330, 820]], { speed: 420, jam: true, next: '2132' })
band('2132', 'Kurve 2132', [[1330, 820], [1330, SORT_Y], [1400, SORT_Y]], { motorTag: 'M_2141', speed: 420, jam: true, next: '2141-1' })
ls('2121', 40, 'B2121_Einlauf', 'Lichtschranke 2121 Einlauf (Karton von der Verpackungslinie)', 'B2121')
ls('2131', 70, 'B2131_ID', 'Lichtschranke 2131 Identifikation (Scanner liest)', 'B2131')

const track: TrackPoint[] = []
const pushers: Record<string, Sig> = {}

/** sorter: segments end at each lane, the pusher at the segment end sends the carton into the lane */
function sorter(prefix: string, y: number, x0: number, lanes: LaneSpec[], xEnd: number, after: string, motorTag: string) {
  let x = x0
  lanes.forEach((l, i) => {
    const id = `${prefix}-${i + 1}`
    const nextSeg = i + 1 < lanes.length ? `${prefix}-${i + 2}` : `${prefix}-end`
    const p = Q(`Y_Pusher_${l.pusher}`, `Pusher ${l.pusher}: Karton in die Staustrecke ${l.acc} schieben`)
    pushers[l.pusher] = p
    extra.push({ address: p.address, tag: p.tag, label: p.label!, kind: 'aktor' })
    band(id, `Sorter ${prefix} (Pusher ${l.pusher})`, [[x, y], [l.x, y]], { motorTag, speed: 360, jam: true, next: { sel: p.address, off: nextSeg, on: l.acc } })
    if (i === 0) conveyors[conveyors.length - 1].num = prefix
    else delete conveyors[conveyors.length - 1].num
    track.push({ conv: id, num: l.pusher, word: IW(`Art_${l.pusher}`, `Artikel vor Pusher ${l.pusher} aus dem Tracking (Int, 0 = kein Karton oder NIO)`) })
    x = l.x
  })
  band(`${prefix}-end`, `Sorter ${prefix} Ende`, [[x, y], [xEnd, y]], { motorTag, speed: 360, jam: true, next: after })
  delete conveyors[conveyors.length - 1].num
}

/** accumulation lane and pickpoint of one robot lane */
function lane(l: LaneSpec, from: number) {
  band(l.acc, `Staustrecke ${l.acc}`, [[l.x, from], [l.x, PICK_Y]], { speed: 260, kind: 'rollen', next: l.pick })
  band(l.pick, `Pickpoint ${l.pick}`, [[l.x, PICK_Y], [l.x, PICK_TOP]], { speed: 200, kind: 'rollen', end: 'hold' })
  ls(l.acc, 34, `B${l.acc}_Stau`, `Staumelder ${l.acc}: Staustrecke voll`, `B${l.acc}`)
  ls(l.pick, (PICK_Y - PICK_TOP) - 6, `B${l.pick}_Pick`, `Lichtschranke ${l.pick}: Karton auf dem Pickpoint`, `B${l.pick}`)
}

// lower level: robots 1-3
sorter('2141', SORT_Y, 1400, LANES.slice(0, 6), 2110, '2151', 'M_2141')
LANES.slice(0, 6).forEach(l => lane(l, SORT_Y))
band('2151', 'Band 2151', [[2110, SORT_Y], [2150, SORT_Y], [2150, 1000], [2110, 1000]], { motorTag: 'M_2141', speed: 360, jam: true, next: '2152' })
band('2152', 'Überlauf 2152 (Veekonn)', [[2110, 1000], [1700, 1000]], { noMotor: true, speed: 300, next: '2153' })
band('2153', 'Ausschleusung 2153', [[1700, 1000], [1460, 1000]], { noMotor: true, speed: 240, kind: 'rollen', end: 'take', takeMs: 1500, robot: 'Handplatz' })

// upper level: robots 4-6
band('2211', 'Zulauf 2211 (Ebene oben)', [[1180, TOP_Y], [1500, TOP_Y]], { motorTag: 'M_2211', jam: true, next: '2212' })
band('2212', 'Band 2212', [[1500, TOP_Y], [1680, TOP_Y]], { motorTag: 'M_2211', jam: true, next: '2213' })
band('2213', 'Band 2213', [[1680, TOP_Y], [1860, TOP_Y]], { motorTag: 'M_2211', jam: true, next: '2221' })
band('2221', 'Band 2221', [[1860, TOP_Y], [2120, TOP_Y]], { motorTag: 'M_2211', jam: true, next: '2231-1' })
ls('2211', 40, 'B2211_Einlauf', 'Lichtschranke 2211 Einlauf Ebene oben', 'B2211')
sorter('2231', TOP_Y, 2120, LANES.slice(6), 2560, '2241', 'M_2231')
LANES.slice(6).forEach(l => lane(l, TOP_Y))
band('2241', 'Band 2241', [[2560, TOP_Y], [2610, TOP_Y], [2610, 1200], [2560, 1200]], { motorTag: 'M_2231', speed: 360, jam: true, next: '2242' })
band('2242', 'Handplatz 2242', [[2560, 1200], [2240, 1200]], { noMotor: true, speed: 240, kind: 'rollen', end: 'take', takeMs: 1500, robot: 'Handplatz' })

// ---------- pallet side

const RAIL_Y = 90
const EP_TOP = 140
const EP_BOTTOM = 280

// endpoints (pallet places in the robot cells): no own motor, the cell drives them
for (const l of LANES) band(l.pal, `Endpunkt ${l.pal}`, [[l.x, EP_TOP], [l.x, EP_BOTTOM]], { noMotor: true, speed: 240, width: PW, kind: 'rollen', end: 'hold' })

// destackers: magazine 50x1, buffer 50x2, destacker 50x3, output 50x4 up to the rail
const DST = [
  { n: '50', x: 860, ptype: 'IND CHEP' },
  { n: '50', x: 980, ptype: 'IND EPAL' },
  { n: '50', x: 1100, ptype: 'EURO EPAL' },
  { n: '50', x: 1220, ptype: 'EURO CHEP' }
].map((d, i) => ({ ...d, base: `5${i + 1}`, out: `50${i + 1}4`, dst: `50${i + 1}3` }))
const entstapler: Entstapler[] = []
const dstDefs = DST.map(d => {
  band(d.out, `Rollenbahn ${d.out}`, [[d.x, 400], [d.x, EP_TOP]], { speed: 220, width: PW, kind: 'rollen', end: 'hold' })
  ls(d.out, 260 - 8, `B${d.out}_Ende`, `Lichtschranke ${d.out}: Leerpalette an der Übergabe zum Transferwagen`, `B${d.out}`)
  const v = Q(`Y_${d.dst}_Vereinzeln`)
  const e = I(`B${d.dst}_Stapel_leer`)
  return () => {
    const x = new Entstapler({ id: `dst${d.dst}`, num: d.dst, conv: d.out, ptype: d.ptype, at: [d.x, 470], vereinzeln: v, leer: e })
    entstapler.push(x)
    return x
  }
})

// wrappers: from the rail down to the turntables
const WR = [{ num: '7200', x: 500, into: '5221' }, { num: '7100', x: 700, into: '5211' }]
const wDefs = WR.map(w => {
  band(w.num, `Wickler ${w.num} (Strema)`, [[w.x, EP_TOP], [w.x, 720]], { speed: 220, width: PW, kind: 'rollen', next: w.into })
  ls(w.num, 290, `B${w.num}_Wickelpos`, `Lichtschranke ${w.num}: Palette in der Wickelposition`, `B${w.num}`)
  ls(w.num, 580 - 8, `B${w.num}_Auslauf`, `Lichtschranke ${w.num} Auslauf: Palette wartet auf den Drehtisch`, `B${w.num}A`)
  const s = Q(`W${w.num}_Start`)
  const b = I(`W${w.num}_Bereit`)
  const f = I(`W${w.num}_Fertig`)
  return () => new Wickler({ id: `w${w.num}`, num: w.num, conv: w.num, at: 290, start: s, bereit: b, fertig: f })
})

// pallet exit line, from right to left: turntables, labeller, NOT OK, lift, forklift area G1
const EX_Y = 760
band('5211', 'Drehtisch 5211', [[750, EX_Y], [650, EX_Y]], { speed: 220, width: PW, kind: 'rollen', next: '5212' })
band('5212', 'Rollenbahn 5212', [[650, EX_Y], [550, EX_Y]], { speed: 220, width: PW, kind: 'rollen', next: '5221' })
band('5221', 'Drehtisch 5221', [[550, EX_Y], [450, EX_Y]], { speed: 220, width: PW, kind: 'rollen', next: '5231' })
band('5231', 'Etikettierplatz 5231', [[450, EX_Y], [250, EX_Y]], { speed: 220, width: PW, kind: 'rollen', next: '5241' })
const dreh = Q('Y_5241_Drehen', 'Drehtisch 5241: 90° drehen, Palette geht zum Lift 5251 (sonst NOT OK 5261)')
extra.push({ address: dreh.address, tag: dreh.tag, label: dreh.label!, kind: 'aktor' })
band('5241', 'Drehtisch 5241', [[250, EX_Y], [160, EX_Y]], { speed: 220, width: PW, kind: 'rollen', next: { sel: dreh.address, off: '5261', on: '5251' } })
band('5261', 'NOT OK 5261', [[160, EX_Y], [70, EX_Y]], { noMotor: true, speed: 200, width: PW, kind: 'rollen', end: 'take', takeMs: 4000, robot: 'Handplatz' })
band('5251', 'Rollenbahn 5251', [[200, EX_Y - 40], [200, 600]], { motorTag: 'M_5251', speed: 220, width: PW, kind: 'rollen', next: '5252' })
band('5252', 'Rollenbahn 5252', [[200, 600], [200, 470]], { motorTag: 'M_5251', speed: 220, width: PW, kind: 'rollen', next: '5301' })
band('5301', 'Rollenbahn 5301', [[200, 470], [200, 340]], { motorTag: 'M_5251', speed: 220, width: PW, kind: 'rollen', next: '5302' })
band('5302', 'Palettenlift 5302', [[200, 340], [200, 190]], { speed: 160, width: PW, kind: 'kette', next: '5303' })
band('5303', 'Rollenbahn 5303 (G1)', [[200, 190], [70, 190]], { motorTag: 'M_G1', speed: 220, width: PW, kind: 'rollen', next: '5304' })
band('5304', 'Rollenbahn 5304', [[70, 190], [70, 320]], { motorTag: 'M_G1', speed: 220, width: PW, kind: 'rollen', next: '5305' })
band('5305', 'Rollenbahn 5305', [[70, 320], [70, 440]], { motorTag: 'M_G1', speed: 220, width: PW, kind: 'rollen', next: '5306' })
band('5306', 'Rollenbahn 5306', [[70, 440], [70, 560]], { motorTag: 'M_G1', speed: 220, width: PW, kind: 'rollen', next: '5307' })
band('5307', 'Abholplatz 5307', [[70, 560], [70, 680]], { noMotor: true, speed: 200, width: PW, kind: 'rollen', end: 'take', takeMs: 3000, robot: 'Stapler' })
ls('5231', 100, 'B5231_Etikettierpos', 'Lichtschranke 5231: Palette unter dem Logopak-Etikettierer', 'B5231')
ls('5241', 82, 'B5241_Drehtisch', 'Lichtschranke 5241: Palette auf dem Drehtisch', 'B5241')
ls('5302', 142, 'B5302_Lift_oben', 'Lichtschranke 5302: Palette im Lift oben', 'B5302')
ls('5307', 112, 'B5307_Abholplatz', 'Lichtschranke 5307: Palette am Abholplatz für den Stapler', 'B5307')
const stempel = Q('Y_5232_Etikett_ab', 'Logopak 5232: Etikett andrücken')
const eOben = I('B5232_Stempel_oben')
const eUnten = I('B5232_Stempel_unten')

// transfer car 5111 on the rail with stations
const stations: TcStation[] = [
  ...WR.map(w => ({ num: Number(w.num), x: w.x, conv: w.num, kind: 'wickler' as const })),
  ...DST.map(d => ({ num: Number(d.out), x: d.x, conv: d.out, kind: 'quelle' as const, ptype: d.ptype })),
  ...LANES.map(l => ({ num: Number(l.pal), x: l.x, conv: l.pal, kind: 'ziel' as const, ptype: l.ptype }))
]
export const HALLE_STATIONS = stations
const tcSig = {
  ziel: { address: '%QW60', tag: 'TC_Ziel' },
  fahren: Q('TC_Fahren'),
  aufnehmen: Q('TC_Aufnehmen'),
  abgeben: Q('TC_Abgeben'),
  inPos: I('TC_in_Position'),
  pos: IW('TC_Position'),
  leer: I('TC_5112_belegt'),
  voll: I('TC_5113_belegt'),
  bereit: I('TC_Bereit')
}

const zellen = CELLS.map(c => {
  const lanes: ZelleLane[] = c.lanes.map(l => ({
    pick: l.pick, pal: l.pal, article: l.article, ptype: l.ptype,
    voll: I(`P${l.pal}_voll`), belegt: I(`P${l.pal}_belegt`)
  }))
  const x = c.lanes.reduce((s, l) => s + l.x, 0) / c.lanes.length
  return () => new Zelle({ id: `z${c.id}`, name: c.name, base: [x + (c.lanes.length === 1 ? 60 : 0), 360], lanes, cap: 16 })
})

const ARTICLES_LOW = [1, 2, 3, 4, 5, 6]
const ARTICLES_TOP = [7, 8, 9]

export const HALLE: LineDef = {
  id: 'halle',
  title: 'Halle: Zentrale Palettierung 270077',
  view: [0, 0, 2660, 1260],
  hmi: true,
  conveyors,
  sensors,
  buttons: [START, STOP, NOTHALT, QUIT],
  lamps: LAMPS,
  extraOutputs: extra,
  sources: [
    { conv: '2111', every: 750, first: 400, make: (n, rnd) => ({ len: 56, size: 'S', article: ARTICLES_LOW[Math.floor(rnd() * 6)], nio: n % 17 === 9 }) },
    { conv: '2211', every: 1300, first: 900, onlyWhenRunning: true, make: (n, rnd) => ({ len: 56, size: 'S', article: ARTICLES_TOP[Math.floor(rnd() * 3)], nio: n % 19 === 11 }) },
    // every robot cell starts with an empty pallet on each endpoint
    ...LANES.map(l => ({ conv: l.pal, every: 1e9, prefill: 1, max: 1, make: () => ({ kind: 'palette' as const, len: 80, ptype: l.ptype, load: 0 }) }))
  ],
  devices: [
    () => new Tracking({ scanConv: '2131', scanAt: 70, points: track }),
    ...zellen,
    () => new Transferwagen({ y: RAIL_Y, x0: 330, x1: 2560, stations, ...tcSig }),
    ...dstDefs,
    ...wDefs,
    () => new Etikettierer({ id: 'logopak', conv: '5231', at: 100, stempel, oben: eOben, unten: eUnten, stroke: 350 }),
    () => new Ausgang({ conv: '5307', nio: '5261', quit: QUIT.tag })
  ]
}

