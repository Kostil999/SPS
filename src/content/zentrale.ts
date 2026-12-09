// World 10: the line Zentrale Palettierung after the HMI screens in docs/zentrale-palettierung-hmi.jpeg.
// Simplified, but with the real conveyor numbers: Bereich Roboter 1-3 (right part), Roboter 4-5 (middle)
// and the empty pallet supply (left part). Robots are outside our program: they take a box
// from the end of their lane (Staustrecke) when they are not locked (gesperrt).
import { PALETTEN_TYPEN, PalettenAuftrag } from '../sim/devices'
import type { Pt } from '../sim/geom'
import type { ButtonDef, ConvDef, LampDef, LineDef, SensorDef } from '../sim/line'
import type { IoPoint } from '../sim/plant'

const START: ButtonDef = { address: '%I0.0', tag: 'S1_Start', label: 'Start S1', kind: 'taster', color: 'green' }
const STOP: ButtonDef = { address: '%I0.1', tag: 'S2_Stop', label: 'Stop S2 (Öffner)', kind: 'taster', nc: true, color: 'red' }
const NOTHALT: ButtonDef = { address: '%I0.2', tag: 'S0_NotHalt', label: 'Not-Halt S0 (Öffner)', kind: 'schalter', nc: true, color: 'nothalt' }
const QUIT: ButtonDef = { address: '%I0.3', tag: 'S3_Quittieren', label: 'Quittieren S3', kind: 'taster', color: 'blue' }
const STOERUNG: LampDef = { address: '%Q0.1', tag: 'H1_Stoerung', label: 'Störung H1', color: '#ff3b2f', name: 'H1' }
const BETRIEB: LampDef = { address: '%Q0.2', tag: 'H2_Betrieb', label: 'Betrieb H2', color: '#3ad45f', name: 'H2' }

const karton = () => ({ size: 'S' as const, len: 56 })
const W = 44

interface LaneSpec {
  /** lane number on the HMI, like 4112 */
  num: string
  robot: string
  x: number
  takeMs: number
  motor: string
  weiche: string
  voll: string
  ende: string
  lock?: ButtonDef
}

interface AreaSpec {
  /** HMI numbers of the main conveyor segments: first one, between lanes, after the last lane */
  segs: string[]
  y: number
  top: number
  x0: number
  x1: number
  motor: string
  motorTag: string
  lanes: LaneSpec[]
  /** where the main conveyor goes after the last lane */
  after: string
}

/** Main conveyor along y with lanes going up to the robots. */
function area(a: AreaSpec) {
  const conveyors: ConvDef[] = []
  const sensors: SensorDef[] = []
  const extraOutputs: IoPoint[] = []
  let x = a.x0
  a.lanes.forEach((l, i) => {
    const seg = a.segs[i]
    const next = i + 1 < a.lanes.length ? a.segs[i + 1] : a.segs[a.lanes.length]
    conveyors.push({
      id: seg, num: seg, label: `Band ${seg}`, tag: a.motorTag, motor: a.motor, path: [[x, a.y], [l.x, a.y]], speed: 300, width: W, jam: true,
      next: { sel: l.weiche, off: next, on: l.num }
    })
    conveyors.push({
      id: l.num, num: l.num, label: `Staustrecke ${l.num}`, tag: `M_${l.num}`, motor: l.motor, path: [[l.x, a.y], [l.x, a.top]], speed: 240, width: W,
      end: 'take', takeMs: l.takeMs, takeLock: l.lock?.tag, robot: l.robot, kind: 'rollen'
    })
    const len = a.y - a.top
    const n = l.num.slice(0, 2)
    sensors.push({ address: l.voll, tag: `B${n}_Voll`, label: `Staumelder ${l.num} (Staustrecke voll)`, conv: l.num, at: 30, name: `B${n}V` })
    sensors.push({ address: l.ende, tag: `B${n}_Ende`, label: `Lichtschranke ${l.num} (Pickplatz ${l.robot})`, conv: l.num, at: len - 12, name: `B${n}E` })
    extraOutputs.push({ address: l.weiche, tag: `Y_Weiche_${l.num}`, label: `Weiche zur Staustrecke ${l.num}`, kind: 'aktor' })
    x = l.x
  })
  const last = a.segs[a.lanes.length]
  conveyors.push({ id: last, num: last, label: `Band ${last}`, tag: a.motorTag, motor: a.motor, path: [[x, a.y], [a.x1, a.y]], speed: 300, width: W, jam: true, next: a.after })
  return { conveyors, sensors, extraOutputs }
}

const lock = (address: string, n: number): ButtonDef => ({ address, tag: `S${n}_R${n - 3}_gesperrt`, label: `Roboter ${n - 3} gesperrt (Schalter)`, kind: 'schalter', color: 'switch' })

const rechtsLanes = (slow: number): LaneSpec[] => [
  { num: '4112', robot: 'Roboter 1', x: 400, takeMs: 2200 + slow, motor: '%Q0.4', weiche: '%Q1.0', voll: '%I1.0', ende: '%I1.4', lock: lock('%I0.4', 4) },
  { num: '4212', robot: 'Roboter 2', x: 660, takeMs: 2400 + slow, motor: '%Q0.5', weiche: '%Q1.1', voll: '%I1.1', ende: '%I1.5', lock: lock('%I0.5', 5) },
  { num: '4312', robot: 'Roboter 3', x: 920, takeMs: 2300 + slow, motor: '%Q0.6', weiche: '%Q1.2', voll: '%I1.2', ende: '%I1.6', lock: lock('%I0.6', 6) }
]

function rechts(slow: number, after: string, tail: Pt[]): Pick<LineDef, 'conveyors' | 'sensors' | 'extraOutputs'> {
  const a = area({ segs: ['2142', '2144', '2146', '2141'], y: 660, top: 180, x0: 240, x1: 1060, motor: '%Q0.0', motorTag: 'M_Hauptband', lanes: rechtsLanes(slow), after: '2151' })
  return {
    conveyors: [
      { id: '2111', num: '2111', label: 'Zulauf 2111', path: [[40, 80], [240, 80]], speed: 300, width: W, next: '2121' },
      { id: '2121', num: '2121', label: 'Band 2121', tag: 'M_Hauptband', motor: '%Q0.0', path: [[240, 80], [240, 660]], speed: 300, width: W, jam: true, next: '2142' },
      ...a.conveyors,
      { id: '2151', num: '2151', label: after === 'sink' ? 'Band 2151 zu Roboter 4-5' : 'Band 2151/2152', path: [[1060, 660], ...tail], speed: 300, width: W, ...(after === 'sink' ? { end: 'sink' as const } : { next: after }) }
    ],
    sensors: a.sensors,
    extraOutputs: a.extraOutputs
  }
}

const zRechts: LineDef = {
  id: 'z-rechts',
  title: 'Zentrale Palettierung: Bereich Roboter 1-3',
  view: [0, 0, 1200, 800],
  hmi: true,
  ...rechts(0, 'sink', [[1130, 660], [1130, 750], [960, 750]]),
  buttons: [START, STOP, NOTHALT, QUIT, ...rechtsLanes(0).map(l => l.lock!)],
  lamps: [{ ...STOERUNG, at: [1150, 40] }, { ...BETRIEB, at: [1090, 40] }],
  sources: [{ conv: '2111', every: 700, first: 300, make: karton }]
}

// ---------- Bereich Roboter 4-5 (middle screen)

function mitte(y: number, entry: Pt[], entryNum: string) {
  const top = y - 460
  const a = area({
    segs: ['2212', '2213', '2221', '2231'], y, top, x0: entry[entry.length - 1][0], x1: 1000, motor: '%Q2.0', motorTag: 'M_Hauptband_Mitte', after: '2241',
    lanes: [
      { num: '4422', robot: 'Roboter 4', x: 460, takeMs: 2600, motor: '%Q2.4', weiche: '%Q3.0', voll: '%I2.0', ende: '%I2.4' },
      { num: '4522', robot: 'Roboter 4', x: 680, takeMs: 2600, motor: '%Q2.5', weiche: '%Q3.1', voll: '%I2.1', ende: '%I2.5' },
      { num: '4622', robot: 'Roboter 5', x: 880, takeMs: 2200, motor: '%Q2.6', weiche: '%Q3.2', voll: '%I2.2', ende: '%I2.6' }
    ]
  })
  return {
    conveyors: [
      { id: '2211', num: entryNum, label: `Band ${entryNum}`, tag: 'M_Hauptband_Mitte', motor: '%Q2.0', path: entry, speed: 300, width: W, jam: true, next: '2212' } as ConvDef,
      ...a.conveyors,
      { id: '2241', num: '2241', label: 'Band 2241', tag: 'M_Hauptband_Mitte', motor: '%Q2.0', path: [[1000, y], [1100, y], [1100, y + 90], [1000, y + 90]], speed: 300, width: W, jam: true, next: '2242' } as ConvDef,
      { id: '2242', num: '2242', label: 'Handplatz 2242', path: [[1000, y + 90], [760, y + 90]], speed: 240, width: W, end: 'take', takeMs: 1800, robot: 'Handplatz', kind: 'rollen' } as ConvDef
    ],
    sensors: [...a.sensors, { address: '%I3.0', tag: 'B2242_Handplatz', label: 'Lichtschranke 2242 (Handplatz belegt)', conv: '2242', at: 228, name: 'B2242' }],
    extraOutputs: a.extraOutputs
  }
}

const zMitte: LineDef = {
  id: 'z-mitte',
  title: 'Zentrale Palettierung: Bereich Roboter 4-5',
  view: [0, 0, 1200, 860],
  hmi: true,
  ...mitte(660, [[40, 660], [240, 660]], '2211'),
  buttons: [START, STOP, NOTHALT, QUIT],
  lamps: [{ ...STOERUNG, at: [1150, 40] }, { ...BETRIEB, at: [1090, 40] }, { address: '%Q0.4', tag: 'H4_Handplatz', label: 'Handplatz belegt H4', color: '#38c5ff', at: [1030, 40], name: 'H4' }],
  sources: [{ conv: '2211', every: 900, first: 300, make: karton, onlyWhenRunning: true }]
}

// ---------- Gesamtlinie: right part feeds the middle part

const r = rechts(2400, '2211', [[1140, 660], [1140, 790], [40, 790], [40, 1340]])
const m = mitte(1340, [[40, 1340], [240, 1340]], '2211')
const zGesamt: LineDef = {
  id: 'z-gesamt',
  title: 'Zentrale Palettierung: Roboter 1-5',
  view: [0, 0, 1200, 1520],
  hmi: true,
  conveyors: [...r.conveyors!, ...m.conveyors],
  sensors: [...r.sensors!, ...m.sensors],
  extraOutputs: [...r.extraOutputs!, ...m.extraOutputs],
  buttons: [START, STOP, NOTHALT, QUIT, ...rechtsLanes(0).map(l => l.lock!)],
  lamps: [{ ...STOERUNG, at: [1150, 40] }, { ...BETRIEB, at: [1090, 40] }],
  sources: [{ conv: '2111', every: 600, first: 300, make: karton }]
}

// ---------- Leerpaletten (left part, bottom screen): four magazines by pallet type

const MAG = [
  { num: '5011', x: 560 },
  { num: '5021', x: 720 },
  { num: '5031', x: 880 },
  { num: '5041', x: 1040 }
]
const zLinks: LineDef = {
  id: 'z-links',
  title: 'Zentrale Palettierung: Leerpaletten',
  view: [0, 0, 1200, 760],
  hmi: true,
  conveyors: [
    ...MAG.map((g, i): ConvDef => ({
      id: g.num, num: `${g.num} ${PALETTEN_TYPEN[i]}`, label: `Magazin ${PALETTEN_TYPEN[i]}`, tag: `M_${g.num}`, motor: `%Q0.${4 + i}`,
      path: [[g.x, 120], [g.x, 600]], speed: 200, width: 70, kind: 'rollen', next: ['5261', '5241', '5221', '5211'][i]
    })),
    { id: '5211', num: '5211', label: 'Rollenbahn 5211', tag: 'M_Sammelbahn', motor: '%Q0.0', path: [[1040, 600], [880, 600]], speed: 240, width: 70, kind: 'rollen', next: '5221' },
    { id: '5221', num: '5221', label: 'Rollenbahn 5221', tag: 'M_Sammelbahn', motor: '%Q0.0', path: [[880, 600], [720, 600]], speed: 240, width: 70, kind: 'rollen', next: '5241' },
    { id: '5241', num: '5241', label: 'Rollenbahn 5241', tag: 'M_Sammelbahn', motor: '%Q0.0', path: [[720, 600], [560, 600]], speed: 240, width: 70, kind: 'rollen', next: '5261' },
    { id: '5261', num: '5261', label: 'Rollenbahn 5261', tag: 'M_Sammelbahn', motor: '%Q0.0', path: [[560, 600], [300, 600]], speed: 240, width: 70, kind: 'rollen', next: '5251' },
    { id: '5251', num: '5251-5302', label: 'Heber 5251-5302', tag: 'M_Sammelbahn', motor: '%Q0.0', path: [[300, 600], [300, 90]], speed: 240, width: 70, kind: 'rollen', next: '5111' },
    { id: '5111', num: '5111 Schiene', label: 'Schiene 5111 zu den Robotern', path: [[300, 90], [80, 90]], speed: 240, width: 70, kind: 'rollen', end: 'sink' }
  ],
  sensors: MAG.map((g, i) => ({ address: `%I1.${i}`, tag: `B${g.num}_Ausgang`, label: `Lichtschranke Ausgang Magazin ${PALETTEN_TYPEN[i]}`, conv: g.num, at: 466, name: `B${g.num}` })),
  buttons: [START, STOP, NOTHALT, QUIT],
  lamps: [{ ...STOERUNG, at: [1150, 40] }, { ...BETRIEB, at: [1090, 40] }],
  sources: MAG.map((g, i) => ({ conv: g.num, every: 2500, onlyWhenRunning: true, prefill: 4, make: () => ({ kind: 'palette' as const, len: 100, ptype: PALETTEN_TYPEN[i] }) })),
  devices: [() => new PalettenAuftrag({
    conv: '5111', order: [4, 1, 3, 4, 2, 3], pause: 800,
    anf: { address: '%I0.4', tag: 'Anforderung_Palette' },
    typ: { address: '%IW4', tag: 'Palettentyp', label: 'Palettentyp 1..4 (Int)' }
  })]
}

export const ZENTRALE: Record<string, LineDef> = { 'z-rechts': zRechts, 'z-mitte': zMitte, 'z-links': zLinks, 'z-gesamt': zGesamt }
