// All machines of the game as Line layouts. Addresses and tag names are fixed per machine,
// like the wiring plan (Stromlaufplan) on the shop floor.
import { Etikettierer, Kamera, Palettenplatz, Roboter } from '../sim/devices'
import { HALLE } from './halle'
import { ZENTRALE } from './zentrale'
import { Line, type ButtonDef, type LampDef, type LineDef } from '../sim/line'

const START: ButtonDef = { address: '%I0.0', tag: 'S1_Start', label: 'Start S1', kind: 'taster', color: 'green' }
const STOP: ButtonDef = { address: '%I0.1', tag: 'S2_Stop', label: 'Stop S2 (Öffner)', kind: 'taster', nc: true, color: 'red' }
const NOTHALT: ButtonDef = { address: '%I0.2', tag: 'S0_NotHalt', label: 'Not-Halt S0 (Öffner)', kind: 'schalter', nc: true, color: 'nothalt' }
const QUIT: ButtonDef = { address: '%I0.3', tag: 'S3_Quittieren', label: 'Quittieren S3', kind: 'taster', color: 'blue' }
const STOERUNG: LampDef = { address: '%Q0.1', tag: 'H1_Stoerung', label: 'Störung H1', color: '#ff3b2f', name: 'H1' }
const BETRIEB: LampDef = { address: '%Q0.2', tag: 'H2_Betrieb', label: 'Betrieb H2', color: '#3ad45f', name: 'H2' }

const karton = () => ({ size: "S" as const, len: 120 })

export const MACHINE_DEFS: Record<string, LineDef> = {
  lampe: {
    id: 'lampe',
    title: 'Schaltschrank: Taster und Lampen',
    view: [0, 0, 600, 260],
    conveyors: [],
    buttons: [
      { address: '%I0.0', tag: 'S1_Taster', label: 'Taster S1', kind: 'taster', color: 'black' },
      { address: '%I0.1', tag: 'S2_Taster', label: 'Taster S2', kind: 'taster', color: 'black' },
      { address: '%I0.2', tag: 'S3_Schalter', label: 'Schalter S3', kind: 'schalter', color: 'switch' }
    ],
    lamps: [
      { address: '%Q0.0', tag: 'H1_Lampe', label: 'Lampe H1', color: '#ffcc33', at: [150, 140], name: 'H1' },
      { address: '%Q0.1', tag: 'H2_Lampe', label: 'Lampe H2', color: '#3ad45f', at: [300, 140], name: 'H2' },
      { address: '%Q0.2', tag: 'H3_Lampe', label: 'Lampe H3', color: '#ff4b3e', at: [450, 140], name: 'H3' }
    ]
  },

  band: {
    id: 'band',
    title: 'Band mit Lichtschranke',
    view: [0, 0, 1160, 320],
    conveyors: [{ id: 'band', label: 'Band 1', tag: 'M1_Band', path: [[60, 183], [1060, 183]], speed: 250, motor: '%Q0.0', end: 'sink', width: 56 }],
    sensors: [{ address: '%I0.4', tag: 'B1_Ende', label: 'Lichtschranke B1 (Bandende)', conv: 'band', at: 860, name: 'B1' }],
    buttons: [START, STOP, NOTHALT, QUIT],
    lamps: [{ ...STOERUNG, at: [1110, 60] }, { ...BETRIEB, at: [1110, 120] }],
    sources: [{ conv: 'band', every: 2200, onlyWhenRunning: true, make: karton }]
  },

  band2: {
    id: 'band2',
    title: 'Band mit zwei Lichtschranken und Hupe',
    view: [0, 0, 1160, 320],
    conveyors: [{ id: 'band', label: 'Band 1', tag: 'M1_Band', path: [[60, 183], [1060, 183]], speed: 250, motor: '%Q0.0', end: 'sink', width: 56 }],
    sensors: [
      { address: '%I0.4', tag: 'B1_Anfang', label: 'Lichtschranke B1 (Bandanfang)', conv: 'band', at: 100, name: 'B1' },
      { address: '%I0.5', tag: 'B2_Ende', label: 'Lichtschranke B2 (Bandende)', conv: 'band', at: 900, name: 'B2' }
    ],
    buttons: [START, STOP, NOTHALT, QUIT],
    lamps: [
      { ...STOERUNG, at: [1110, 60] },
      { ...BETRIEB, at: [1110, 120] },
      { address: '%Q0.3', tag: 'H3_Hupe', label: 'Hupe H3', color: '#ffcc33', at: [30, 60], name: 'H3' }
    ],
    sources: [{ conv: 'band', every: 7000, first: 1500, make: karton }]
  },

  palette: {
    id: 'palette',
    title: 'Band und Palettenplatz',
    view: [0, 0, 1160, 320],
    conveyors: [
      { id: 'band', label: 'Band 1', tag: 'M1_Band', path: [[60, 183], [840, 183]], speed: 300, motor: '%Q0.0', next: 'ueb', width: 56 },
      { id: 'ueb', label: 'Übergabe', path: [[840, 183], [970, 183]], speed: 300, end: 'sink', width: 56 }
    ],
    sensors: [{ address: '%I0.4', tag: 'B1_Ende', label: 'Lichtschranke B1 (Übergabe)', conv: 'ueb', at: 60, name: 'B1' }],
    buttons: [START, STOP, NOTHALT, QUIT],
    lamps: [{ ...STOERUNG, at: [30, 60] }, { ...BETRIEB, at: [30, 120] }, { address: '%Q0.4', tag: 'H4_Palette_voll', label: 'Palette voll H4', color: '#38c5ff', at: [780, 60], name: 'H4' }],
    sources: [{ conv: 'band', every: 1600, onlyWhenRunning: true, make: karton }],
    devices: [() => new Palettenplatz({
      conv: 'ueb', cap: 6,
      wechsel: { address: '%Q0.5', tag: 'Y1_Palettenwechsel' },
      palDa: { address: '%I0.5', tag: 'B2_Palette_da' }
    })]
  },

  etikett: {
    id: 'etikett',
    title: 'Etikettierer am Band',
    view: [0, 0, 1160, 320],
    conveyors: [{ id: 'band', label: 'Band 1', tag: 'M1_Band', path: [[60, 183], [1060, 183]], speed: 250, motor: '%Q0.0', end: 'sink', width: 56 }],
    sensors: [{ address: '%I0.4', tag: 'B2_Etikettierplatz', label: 'Lichtschranke B2 (unter dem Etikettierer)', conv: 'band', at: 600, name: 'B2' }],
    buttons: [START, STOP, NOTHALT, QUIT],
    lamps: [{ ...STOERUNG, at: [1110, 60] }, { ...BETRIEB, at: [1110, 120] }],
    sources: [{ conv: 'band', every: 2600, onlyWhenRunning: true, make: karton }],
    devices: [() => new Etikettierer({
      conv: 'band', at: 560,
      stempel: { address: '%Q0.4', tag: 'Y1_Stempel_ab' },
      oben: { address: '%I0.5', tag: 'S4_Stempel_oben' },
      unten: { address: '%I0.6', tag: 'S5_Stempel_unten' }
    })]
  },

  kamera: {
    id: 'kamera',
    title: 'Kamera und Weichen',
    view: [0, 0, 1160, 420],
    conveyors: [
      { id: 'band', label: 'Band 1', tag: 'M1_Band', path: [[40, 160], [640, 160]], speed: 250, motor: '%Q0.0', width: 56, next: { sel: '%Q0.6', off: 'sort', on: 'nio' } },
      { id: 'sort', label: 'Sortierband', path: [[640, 160], [820, 160]], speed: 250, width: 56, next: { sel: '%Q0.5', off: 'klein', on: 'gross' } },
      { id: 'nio', label: 'Ausschleusung NIO', path: [[640, 160], [700, 260], [700, 400]], speed: 250, end: 'sink', width: 56 },
      { id: 'klein', label: 'Bahn klein', path: [[820, 160], [1120, 160]], speed: 250, end: 'sink', width: 56 },
      { id: 'gross', label: 'Bahn groß', path: [[820, 160], [900, 280], [1120, 280]], speed: 250, end: 'sink', width: 56 }
    ],
    sensors: [
      { address: '%I1.0', tag: 'B2_Kamera', label: 'Lichtschranke B2 (unter der Kamera)', conv: 'band', at: 400, name: 'B2' },
      { address: '%I1.1', tag: 'B3_NIO', label: 'Lichtschranke B3 (Ausschleusung NIO)', conv: 'nio', at: 120, name: 'B3' }
    ],
    buttons: [START, STOP, NOTHALT, QUIT],
    lamps: [{ ...STOERUNG, at: [1110, 50] }, { ...BETRIEB, at: [1060, 50] }],
    extraOutputs: [
      { address: '%Q0.5', tag: 'Y2_Weiche_gross', label: 'Weiche: Bahn groß', kind: 'aktor' },
      { address: '%Q0.6', tag: 'Y3_Ausschleusen', label: 'Weiche: NIO ausschleusen', kind: 'aktor' }
    ],
    sources: [{
      conv: 'band', every: 2400, onlyWhenRunning: true,
      make: (n, rnd) => {
        const big = rnd() < 0.45
        return { size: big ? 'L' : 'S', len: big ? 130 : 80, nio: n % 5 === 3 }
      }
    }],
    devices: [() => new Kamera({
      conv: 'band', at: 360,
      trigger: { address: '%Q0.4', tag: 'K1_Trigger' },
      bereit: { address: '%I0.4', tag: 'K1_Bereit' },
      fertig: { address: '%I0.5', tag: 'K1_Ergebnis_gueltig' },
      gross: { address: '%I0.6', tag: 'K1_Gross' },
      nio: { address: '%I0.7', tag: 'K1_NIO' }
    })]
  },

  roboter: {
    id: 'roboter',
    title: 'Palettierroboter',
    view: [0, 0, 1160, 420],
    conveyors: [{ id: 'band', label: 'Band 1', tag: 'M1_Band', path: [[40, 300], [700, 300]], speed: 250, motor: '%Q0.0', end: 'hold', width: 56 }],
    sensors: [{ address: '%I1.0', tag: 'B3_Pickplatz', label: 'Lichtschranke B3 (Pickplatz)', conv: 'band', at: 645, name: 'B3' }],
    buttons: [START, STOP, NOTHALT, QUIT],
    lamps: [{ ...STOERUNG, at: [30, 50] }, { ...BETRIEB, at: [80, 50] }],
    sources: [{ conv: 'band', every: 2000, onlyWhenRunning: true, make: karton }],
    devices: [() => new Roboter({
      conv: 'band', at: 600, slots: 6, grid: [3, 2], name: 'Roboter', base: [800, 200], pallet: [980, 220],
      start: { address: '%Q0.4', tag: 'R1_Start' },
      quit: { address: '%Q0.5', tag: 'R1_Quittieren' },
      wechsel: { address: '%Q0.6', tag: 'Y1_Palettenwechsel' },
      platz: { address: '%QW2', tag: 'R1_Platz', label: 'Platz auf der Palette (Int)' },
      bereit: { address: '%I0.4', tag: 'R1_Bereit' },
      fertig: { address: '%I0.5', tag: 'R1_Fertig' },
      fehler: { address: '%I0.6', tag: 'R1_Fehler' },
      palDa: { address: '%I0.7', tag: 'B4_Palette_da' }
    })]
  },

  ...ZENTRALE,
  halle: HALLE
}

export function makeMachine(id: string): Line {
  const def = MACHINE_DEFS[id]
  if (!def) throw new Error(`unknown machine ${id}`)
  return new Line(def)
}
