import { describe, expect, it } from 'vitest'
import {
  CALL, CMP, COIL, CTU, MATH, MOVE, NC, NO, NOT, P, PAR, Plc, RESET, SER, SET, TOF, TON, TP,
  formatTime, parseAddress, parseConstant, rung, type Project
} from './index'

const tags = [
  { name: 'Start', type: 'Bool' as const, address: '%I0.0' },
  { name: 'Stop', type: 'Bool' as const, address: '%I0.1' },
  { name: 'Sensor', type: 'Bool' as const, address: '%I0.3' },
  { name: 'Motor', type: 'Bool' as const, address: '%Q0.0' },
  { name: 'Lampe', type: 'Bool' as const, address: '%Q0.1' },
  { name: 'Flanke', type: 'Bool' as const, address: '%M0.0' },
  { name: 'Zaehler', type: 'Int' as const, address: '%MW10' }
]

const proj = (networks: ReturnType<typeof rung>[], extra: Partial<Project> = {}): Project => ({
  tags, dbs: [], instances: [], ...extra,
  blocks: [{ name: 'Main', kind: 'OB', number: 1, lang: 'KOP', networks }, ...(extra.blocks ?? [])]
})

const run = (p: Project) => {
  const plc = new Plc(p)
  expect(plc.errors).toEqual([])
  expect(plc.start()).toBe(true)
  return plc
}

describe('addresses', () => {
  it('parses Siemens addresses', () => {
    expect(parseAddress('%I0.0')).toMatchObject({ area: 'I', byte: 0, bit: 0, type: 'Bool' })
    expect(parseAddress('%QW4')).toMatchObject({ area: 'Q', byte: 4, type: 'Word' })
    expect(parseAddress('%MD20')).toMatchObject({ area: 'M', byte: 20, type: 'DWord' })
    expect(parseAddress('%DB3.DBX2.7')).toMatchObject({ area: 'DB', db: 3, byte: 2, bit: 7 })
    expect(parseAddress('Motor')).toBeNull()
    expect(() => parseAddress('%I0.8')).toThrow(/0..7/)
    expect(() => parseAddress('%Q1')).toThrow(/номера бита/)
  })
  it('parses constants', () => {
    expect(parseConstant('T#1m30s')).toMatchObject({ value: 90000, type: 'Time' })
    expect(parseConstant('T#500ms')?.value).toBe(500)
    expect(parseConstant('16#FF')?.value).toBe(255)
    expect(parseConstant('TRUE')?.value).toBe(true)
    expect(parseConstant('-12')).toMatchObject({ value: -12, type: 'Int' })
    expect(formatTime(90500)).toBe('T#1m30s500ms')
  })
})

describe('scan cycle', () => {
  it('reads inputs only at the start of the cycle and writes outputs only at the end', () => {
    const plc = run(proj([rung(NO('Start'), [COIL('Motor')])]))
    plc.setInput('%I0.0', true)
    expect(plc.getOutput('%Q0.0')).toBe(false)
    plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(true)
    plc.setInput('%I0.0', false)
    expect(plc.getOutput('%Q0.0')).toBe(true)
    plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
    expect(plc.cycles).toBe(2)
    expect(plc.timeMs).toBe(40)
  })

  it('self-holding circuit (Selbsthaltung) with stop as normally closed', () => {
    const plc = run(proj([rung(SER(PAR(NO('Start'), NO('Motor')), NO('Stop')), [COIL('Motor')])]))
    plc.setInput('%I0.1', true) // Öffner: 1 while not pressed
    plc.setInput('%I0.0', true); plc.scan()
    plc.setInput('%I0.0', false); plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(true)
    plc.setInput('%I0.1', false); plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
  })

  it('records power flow for the online view', () => {
    const c1 = NO('Start')
    const c2 = NC('Stop')
    const coil = COIL('Motor')
    const plc = run(proj([rung(SER(c1, c2), [coil])]))
    plc.setInput('%I0.0', true)
    plc.setInput('%I0.1', true)
    plc.scan()
    expect(plc.flow.get(c1.id)).toEqual({ in: true, out: true })
    expect(plc.flow.get(c2.id)).toEqual({ in: true, out: false })
    expect(plc.flow.get(coil.id)).toEqual({ in: false, out: false })
  })

  it('last write wins inside one cycle', () => {
    const plc = run(proj([rung(NO('Start'), [COIL('Motor')]), rung(NOT(), [COIL('Motor')])]))
    plc.setInput('%I0.0', true)
    plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
  })

  it('set and reset, positive edge', () => {
    const plc = run(proj([
      rung(P('Start', 'Flanke'), [MATH('ADD', 'Zaehler', '1', 'Zaehler')]),
      rung(NO('Start'), [SET('Lampe')]),
      rung(NO('Stop'), [RESET('Lampe')])
    ]))
    plc.setInput('%I0.0', true)
    for (let i = 0; i < 5; i++) plc.scan()
    expect(plc.read('Zaehler')).toBe(1)
    expect(plc.getOutput('%Q0.1')).toBe(true)
    plc.setInput('%I0.0', false); plc.scan()
    expect(plc.getOutput('%Q0.1')).toBe(true)
    plc.setInput('%I0.0', true); plc.scan()
    expect(plc.read('Zaehler')).toBe(2)
    plc.setInput('%I0.1', true); plc.scan()
    expect(plc.getOutput('%Q0.1')).toBe(false)
  })

  it('outputs go off in STOP', () => {
    const plc = run(proj([rung(SER(), [COIL('Motor')])]))
    plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(true)
    plc.stop()
    expect(plc.getOutput('%Q0.0')).toBe(false)
  })
})

describe('timers and counters', () => {
  const inst = (name: string, type: 'TON' | 'TOF' | 'TP' | 'CTU') => ({ instances: [{ name, type }] })

  it('TON switches on after PT', () => {
    const plc = run(proj([rung(SER(NO('Start'), TON('T1', 'T#100ms')), [COIL('Motor')])], inst('T1', 'TON')))
    plc.setInput('%I0.0', true)
    for (let i = 0; i < 5; i++) plc.scan() // 0..80 ms
    expect(plc.getOutput('%Q0.0')).toBe(false)
    plc.scan() // 100 ms
    expect(plc.getOutput('%Q0.0')).toBe(true)
    expect(plc.read('"T1".ET')).toBe(100)
    plc.setInput('%I0.0', false); plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
    expect(plc.read('T1.ET')).toBe(0)
  })

  it('TOF keeps the output for PT after the input drops', () => {
    const plc = run(proj([rung(SER(NO('Start'), TOF('T1', 'T#60ms')), [COIL('Motor')])], inst('T1', 'TOF')))
    plc.setInput('%I0.0', true); plc.scan()
    plc.setInput('%I0.0', false)
    plc.scan(); plc.scan(); plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(true)
    plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
  })

  it('TP gives a pulse of fixed length', () => {
    const plc = run(proj([rung(SER(NO('Start'), TP('T1', 'T#40ms')), [COIL('Motor')])], inst('T1', 'TP')))
    plc.setInput('%I0.0', true); plc.scan()
    plc.setInput('%I0.0', false); plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(true)
    plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
  })

  it('CTU counts boxes and resets', () => {
    const plc = run(proj([rung(SER(NO('Sensor'), CTU('C1', '3', 'Stop', 'Zaehler')), [COIL('Lampe')])], inst('C1', 'CTU')))
    for (let i = 0; i < 3; i++) {
      plc.setInput('%I0.3', true); plc.scan()
      plc.setInput('%I0.3', false); plc.scan()
    }
    expect(plc.read('Zaehler')).toBe(3)
    expect(plc.getOutput('%Q0.1')).toBe(true)
    plc.setInput('%I0.1', true); plc.scan()
    expect(plc.read('C1.CV')).toBe(0)
  })
})

describe('data and blocks', () => {
  it('DB fields, compare, MOVE, CALL of an FC', () => {
    const fc = { name: 'Band_FC', kind: 'FC' as const, number: 1, lang: 'KOP' as const, networks: [rung(CMP('>=', '"Daten".Anzahl', '2'), [COIL('Lampe')])] }
    const plc = run(proj(
      [rung(SER(), [MOVE('5', '"Daten".Anzahl'), CALL('Band_FC')])],
      { dbs: [{ name: 'Daten', number: 1, fields: [{ name: 'Laeuft', type: 'Bool' }, { name: 'Anzahl', type: 'Int', initial: 0 }] }], blocks: [fc] }
    ))
    plc.scan()
    expect(plc.read('%DB1.DBW2')).toBe(5)
    expect(plc.getOutput('%Q0.1')).toBe(true)
  })

  it('Int wraps around and DIV by zero does not write', () => {
    const plc = run(proj([
      rung(SER(), [MOVE('32767', 'Zaehler'), MATH('ADD', 'Zaehler', '1', 'Zaehler')]),
      rung(SER(), [MATH('DIV', '10', '0', '%MW20')])
    ]))
    plc.scan()
    expect(plc.read('Zaehler')).toBe(-32768)
    expect(plc.read('%MW20')).toBe(0)
  })

  it('reports errors in Russian before RUN', () => {
    const plc = new Plc(proj([rung(NO('Knopf'), [COIL('Start')]), rung(TON('T9', '5'), [COIL('%Q0.0')])]))
    const text = plc.errors.map(e => e.message).join('\n')
    expect(text).toMatch(/"Knopf" не найден/)
    expect(text).toMatch(/это вход/)
    expect(text).toMatch(/"T9" не объявлен/)
    expect(plc.start()).toBe(false)
  })

  it('endless recursion stops the CPU with a diagnostic entry', () => {
    const fc = { name: 'Loop', kind: 'FC' as const, number: 1, lang: 'KOP' as const, networks: [rung(SER(), [CALL('Loop')])] }
    const plc = run(proj([rung(SER(), [CALL('Loop')])], { blocks: [fc] }))
    plc.scan()
    expect(plc.mode).toBe('STOP')
    expect(plc.diag[0].message).toMatch(/вложенность/)
  })
})

describe('editor: Ветвь ИЛИ', () => {
  it('wraps a contact into a branch group with an empty lower branch', async () => {
    const { addBranch, insertAt } = await import('./edit')
    const n = rung(SER(NO('Start'), NO('Stop')), [COIL('Motor')])
    const id = (n.logic as Extract<typeof n.logic, { k: 'SER' }>).items[0].id
    const r = addBranch(n, id)
    const top = r.net.logic as Extract<typeof n.logic, { k: 'SER' }>
    expect(top.items[0].k).toBe('PAR')
    const par = top.items[0] as Extract<typeof n.logic, { k: 'PAR' }>
    expect(par.branches).toHaveLength(2)
    const filled = insertAt(r.net, { t: 'ser', ser: r.newSer, index: 0 }, NO('Sensor'))
    const p2 = (filled.logic as Extract<typeof n.logic, { k: 'SER' }>).items[0] as Extract<typeof n.logic, { k: 'PAR' }>
    expect(p2.branches[1]).toMatchObject({ k: 'SER', items: [{ k: 'NO', op: 'Sensor' }] })
  })
})
