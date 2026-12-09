import { describe, expect, it } from 'vitest'
import { Plc, type Project, parseScl, withInstances } from './index'

const tags = [
  { name: 'Start', type: 'Bool' as const, address: '%I0.0' },
  { name: 'Stop', type: 'Bool' as const, address: '%I0.1' },
  { name: 'Motor', type: 'Bool' as const, address: '%Q0.0' },
  { name: 'Lampe', type: 'Bool' as const, address: '%Q0.1' },
  { name: 'Schritt', type: 'Int' as const, address: '%MW10' },
  { name: 'Summe', type: 'Int' as const, address: '%MW12' }
]
const scl = (source: string): Project => withInstances({ tags, dbs: [], instances: [], blocks: [{ name: 'Main', kind: 'OB', number: 1, lang: 'SCL', networks: [], source }] })
const run = (src: string) => {
  const plc = new Plc(scl(src))
  expect(plc.errors).toEqual([])
  plc.start()
  return plc
}

describe('SCL', () => {
  it('self-holding with IF', () => {
    const plc = run(`
      // Band
      IF "Start" THEN
        "Motor" := TRUE;
      ELSIF NOT "Stop" THEN
        "Motor" := FALSE;
      END_IF;
      "Lampe" := "Motor" AND NOT "Start";`)
    plc.setInput('%I0.1', true)
    plc.setInput('%I0.0', true); plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(true)
    plc.setInput('%I0.0', false); plc.scan()
    expect(plc.getOutput('%Q0.1')).toBe(true)
    plc.setInput('%I0.1', false); plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
  })

  it('CASE step chain, FOR loop and timer call', () => {
    const plc = run(`
      CASE "Schritt" OF
        0: IF "Start" THEN "Schritt" := 10; END_IF;
        10: "Motor" := TRUE;
            "T1".TON(IN := TRUE, PT := T#100ms);
            IF "T1".Q THEN "Schritt" := 20; END_IF;
        20: "Motor" := FALSE;
      ELSE
        "Schritt" := 0;
      END_CASE;
      "Summe" := 0;
      FOR #i := 1 TO 10 DO
        "Summe" := "Summe" + #i;
      END_FOR;`)
    plc.setInput('%I0.0', true); plc.scan()
    expect(plc.read('Schritt')).toBe(10)
    expect(plc.read('Summe')).toBe(55)
    for (let i = 0; i < 7; i++) plc.scan()
    expect(plc.read('Schritt')).toBe(20)
    plc.scan()
    expect(plc.getOutput('%Q0.0')).toBe(false)
    expect(plc.sclTrace.get('Main')?.size).toBeGreaterThan(0)
  })

  it('errors with line numbers in Russian', () => {
    expect(() => parseScl('"Motor" = TRUE;')).toThrow(/Строка 1: присваивание пишется :=/)
    expect(() => parseScl('IF "Start" THEN\n"Motor" := TRUE;\n')).toThrow(/END_IF/)
    const plc = new Plc(scl('"Start" := TRUE;\n"Gibtsnicht" := 1;'))
    expect(plc.errors.map(e => e.message).join()).toMatch(/Строка 1: .*вход/)
    expect(plc.errors.map(e => e.message).join()).toMatch(/Строка 2: Тег "Gibtsnicht" не найден/)
  })

  it('endless WHILE trips the cycle watchdog', () => {
    const plc = run('WHILE TRUE DO "Summe" := "Summe" + 1; END_WHILE;')
    plc.scan()
    expect(plc.mode).toBe('STOP')
    expect(plc.diag[0].message).toMatch(/Zykluszeit/)
  })
})
