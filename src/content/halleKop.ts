// The same example program for the hall as HALLE_BEISPIEL_SCL, but in KOP: contacts, coils, CMP and MOVE.
// The step chains are written like in a TIA project in KOP: first the actions (coils from the step number),
// then the transitions (step number and condition -> MOVE next step). The order of the transition networks
// is the priority, because a network that already moved the step makes the next ones false.
import { CMP, COIL, MOVE, NC, NO, PAR, SER, TON, rung, type Elem, type Network, type Out } from '../engine'

const lanes: [string, string, string, number][] = [
  ['2142', '4112', '4114', 1], ['2143', '4122', '4124', 2], ['2144', '4212', '4214', 3],
  ['2145', '4222', '4224', 4], ['2146', '4312', '4314', 5], ['2147', '4322', '4324', 6],
  ['2232', '4422', '4424', 7], ['2233', '4522', '4524', 8], ['2234', '4622', '4624', 9]
]
const endpoints: [string, number][] = [
  ['4116', 5034], ['4126', 5034], ['4216', 5044], ['4226', 5044], ['4316', 5024],
  ['4326', 5024], ['4426', 5014], ['4526', 5034], ['4626', 5044]
]

const B = NO('Betrieb')
const tc = (n: number) => CMP('==', 'TC_Schritt', String(n))
const et = (n: number) => CMP('==', 'Etikett_Schritt', String(n))
const anyOf = (...e: Elem[]) => (e.length === 1 ? e[0] : PAR(...e))
const at = () => SER(NO('TC_in_Position'), CMP('==', 'TC_Position', 'TC_Ziel'))
/** transition of the Transferwagen chain: Betrieb, step n and the condition -> step to, plus extra outputs */
const tcGo = (n: number, cond: Elem[], to: number, title?: string, extra: Out[] = []) =>
  ({ n, net: rung(SER(B, tc(n), ...cond), [...extra, MOVE(String(to), 'TC_Schritt')], title ?? `TC Schritt ${n} -> ${to}`) })

export function halleKop(): Network[] {
  const nets: Network[] = []

  // ---------- Betriebsart
  nets.push(rung(SER(PAR(NO('S1_Start'), NO('Betrieb')), NO('S2_Stop'), NO('S0_NotHalt')), [COIL('Betrieb'), COIL('H2_Betrieb')], 'Betriebsart: Selbsthaltung Start / Stop / Not-Aus'))
  nets.push(rung(NC('S0_NotHalt'), [COIL('H1_Stoerung')], 'Not-Aus gedrückt: Störlampe'))
  nets.push(rung(PAR(...['5013', '5023', '5033', '5043'].map(d => NO(`B${d}_Stapel_leer`))), [COIL('H3_Warnung')], 'Entstapler leer: Warnung'))

  // ---------- Kartontransport
  nets.push(rung(B, ['2121', '2122', '2123', '2131', '2141', '2211', '2231'].map(m => COIL(`M_${m}`)), 'Kartontransport: Zulauf, Vereinzelung, Sorter'))
  for (const [p, acc, , art] of lanes) {
    nets.push(rung(SER(CMP('==', `Art_${p}`, String(art)), NC(`B${acc}_Stau`)), [COIL(`Y_Pusher_${p}`)], `Pusher ${p}: Artikel ${art} in Staustrecke ${acc}`))
  }
  nets.push(rung(B, lanes.map(([, acc]) => COIL(`M_${acc}`)), 'Staustrecken laufen'))
  for (const [, , pick] of lanes) {
    nets.push(rung(SER(B, NC(`B${pick}_Pick`)), [COIL(`M_${pick}`)], `Pickpoint ${pick} hält, wenn ein Karton bereit liegt`))
  }

  // ---------- Leerpaletten
  for (const d of ['5013', '5023', '5033', '5043']) {
    const out = d.slice(0, 3) + '4'
    nets.push(rung(B, [COIL(`M_${out}`)], `Übergabe ${out}`))
    nets.push(rung(SER(B, NC(`B${out}_Ende`)), [COIL(`Y_${d}_Vereinzeln`)], `Entstapler ${d} vereinzelt, wenn ${out} frei ist`))
  }

  // ---------- Transferwagen 5111: Aktionen
  nets.push(rung(SER(B, anyOf(tc(10), tc(20), tc(51))), [COIL('TC_Fahren')], 'TC: fahren in Schritt 10, 20, 51'))
  nets.push(rung(SER(B, anyOf(tc(11), tc(21))), [COIL('TC_Aufnehmen')], 'TC: Palette aufnehmen (Schritt 11, 21)'))
  nets.push(rung(SER(B, anyOf(tc(25), tc(52))), [COIL('TC_Abgeben')], 'TC: Palette abgeben (Schritt 25, 52)'))
  nets.push(rung(tc(10), [MOVE('TC_Quelle', 'TC_Ziel')], 'TC Schritt 10: Ziel = Entstapler'))
  nets.push(rung(tc(20), [MOVE('TC_Auftrag', 'TC_Ziel')], 'TC Schritt 20: Ziel = Endpunkt'))
  nets.push(rung(SER(tc(27), TON('T_TC', 'T#1s')), [], 'TC Schritt 27: 1 s warten'))

  // ---------- Transferwagen: Weiterschaltbedingungen. Highest step first, so a step moves at most once per cycle.
  const go: { n: number; net: Network }[] = []
  go.push(tcGo(0, [NO('TC_5113_belegt')], 50, 'TC Schritt 0: volle Palette auf dem Wagen, zum Wickler'))
  for (const [e, q] of endpoints) {
    go.push(tcGo(0, [PAR(NO(`P${e}_voll`), NC(`P${e}_belegt`))], 10, `TC Schritt 0: Endpunkt ${e} braucht Palette`,
      [MOVE(e, 'TC_Auftrag'), MOVE(String(q), 'TC_Quelle')]))
  }
  const quelleBereit = PAR(...['5014', '5024', '5034', '5044'].map(o => SER(CMP('==', 'TC_Quelle', o), NO(`B${o}_Ende`))))
  go.push(tcGo(10, [at(), quelleBereit], 11, 'TC Schritt 10: am Entstapler, Palette liegt bereit'))
  go.push(tcGo(11, [], 12))
  go.push(tcGo(12, [NO('TC_Bereit'), NO('TC_5112_belegt')], 20, 'TC Schritt 12: Leerpalette auf 5112'))
  const endpunktBelegt = () => PAR(...endpoints.map(([e]) => SER(CMP('==', 'TC_Auftrag', e), NO(`P${e}_belegt`))))
  go.push(tcGo(20, [at(), endpunktBelegt()], 21, 'TC Schritt 20: am Endpunkt, volle Palette steht da'))
  // the network above already moved to 21 when a full pallet stands there, so here the place is empty
  go.push(tcGo(20, [at()], 25, 'TC Schritt 20: am Endpunkt, Platz ist leer'))
  go.push(tcGo(21, [], 22))
  go.push(tcGo(22, [NO('TC_Bereit'), NO('TC_5113_belegt')], 25, 'TC Schritt 22: volle Palette auf 5113'))
  go.push(tcGo(25, [], 26))
  go.push(tcGo(26, [NO('TC_Bereit'), NC('TC_5112_belegt')], 27, 'TC Schritt 26: Leerpalette abgegeben'))
  go.push(tcGo(27, [NO('"T_TC".Q'), NO('TC_5113_belegt')], 50, 'TC Schritt 27: mit voller Palette zum Wickler'))
  go.push(tcGo(27, [NO('"T_TC".Q'), NC('TC_5113_belegt')], 0, 'TC Schritt 27: fertig'))
  go.push(tcGo(50, [NC('B7100_Wickelpos')], 51, 'TC Schritt 50: Wickler 7100 frei', [MOVE('7100', 'TC_Ziel')]))
  go.push(tcGo(50, [NC('B7200_Wickelpos')], 51, 'TC Schritt 50: Wickler 7200 frei', [MOVE('7200', 'TC_Ziel')]))
  go.push(tcGo(51, [at()], 52, 'TC Schritt 51: am Wickler'))
  go.push(tcGo(52, [], 53))
  go.push(tcGo(53, [NO('TC_Bereit'), NC('TC_5113_belegt')], 0, 'TC Schritt 53: Palette abgegeben'))
  // stable sort: inside one step the order above is the priority
  nets.push(...go.map((g, i) => ({ ...g, i })).sort((x, y) => y.n - x.n || x.i - y.i).map(g => g.net))

  // ---------- Strema-Wickler
  for (const w of ['7100', '7200']) {
    nets.push(rung(SER(B, PAR(NC(`B${w}_Wickelpos`), NO(`W${w}_Fertig`))), [COIL(`M_${w}`)], `Wickler ${w}: Band`))
    nets.push(rung(SER(B, NO(`B${w}_Wickelpos`), NC(`W${w}_Fertig`), NO(`W${w}_Bereit`)), [COIL(`W${w}_Start`)], `Wickler ${w}: wickeln`))
  }

  // ---------- Drehtische und Logopak 5232
  nets.push(rung(B, [COIL('M_5211'), COIL('M_5212'), COIL('M_5221'), COIL('M_5241'), COIL('M_5251'), COIL('M_5302'), COIL('M_G1')], 'Drehtische, Lift 5302 und Bereich G1'))
  nets.push(rung(NO('TRUE'), [COIL('Y_5241_Drehen')], 'Drehtisch 5241 immer zum Lift'))
  nets.push(rung(SER(B, PAR(et(0), et(30))), [COIL('M_5231')], 'Logopak: Band 5231 in Schritt 0 und 30'))
  nets.push(rung(et(10), [COIL('Y_5232_Etikett_ab')], 'Logopak: Etikett andrücken in Schritt 10'))
  nets.push(rung(SER(et(30), NC('B5231_Etikettierpos')), [MOVE('0', 'Etikett_Schritt')], 'Logopak Schritt 30: Palette weg'))
  nets.push(rung(SER(et(20), NO('B5232_Stempel_oben')), [MOVE('30', 'Etikett_Schritt')], 'Logopak Schritt 20: Stempel oben'))
  nets.push(rung(SER(et(10), NO('B5232_Stempel_unten')), [MOVE('20', 'Etikett_Schritt')], 'Logopak Schritt 10: Stempel unten'))
  nets.push(rung(SER(et(0), NO('B5231_Etikettierpos')), [MOVE('10', 'Etikett_Schritt')], 'Logopak Schritt 0: Palette steht'))
  return nets
}
