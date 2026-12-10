import { describe, expect, it } from 'vitest'
import { Plc, withInstances } from '../engine'
import { startProject } from '../game/projects'
import { Ausgang, Transferwagen, Zelle } from '../sim/halle'
import { Simulation } from '../sim/simulation'
import { HALLE_BEISPIEL_SCL, HALLE_MERKER } from './halleProgramm'
import { halleKop } from './halleKop'
import { makeMachine } from './machines'

describe('Halle', () => {
  it('wiring has unique addresses and tags', () => {
    const line = makeMachine('halle')
    const all = [...line.inputs, ...line.outputs]
    const addr = all.map(p => p.address)
    const tags = all.map(p => p.tag)
    expect(new Set(addr).size).toBe(addr.length)
    expect(new Set(tags).size).toBe(tags.length)
  })

  it('the example program palletises and ships pallets without a fault', () => {
    const line = makeMachine('halle')
    const project = withInstances(startProject(line, { lang: 'SCL', tags: HALLE_MERKER, startScl: HALLE_BEISPIEL_SCL }))
    const plc = new Plc(project)
    expect(plc.errors.map(e => e.message)).toEqual([])
    plc.cycleMs = 20
    plc.start()
    const sim = new Simulation(plc, line)
    line.panel.press('S1_Start', true)
    for (let i = 0; i < 5; i++) sim.cycle()
    line.panel.press('S1_Start', false)
    const minutes = 6
    for (let i = 0; i < (minutes * 60000) / 20; i++) {
      sim.cycle()
      if (line.faults.length) break
    }
    const out = line.devices.find(d => d instanceof Ausgang) as Ausgang
    const tc = line.devices.find(d => d instanceof Transferwagen) as Transferwagen
    const placed = line.devices.filter(d => d instanceof Zelle).map(d => (d as Zelle).placed)
    console.log({ t: line.timeMs / 1000, faults: line.faults, good: out.good, bad: out.bad, nio: out.nio, trips: tc.trips, placed, mode: plc.mode, diag: plc.diag[0]?.message })
    expect(line.faults).toEqual([])
    expect(plc.mode).toBe('RUN')
    expect(out.good).toBeGreaterThan(5)
    expect(Math.min(...placed)).toBeGreaterThan(10)
  })

  it('the KOP example does the same job', () => {
    const line = makeMachine('halle')
    const project = withInstances(startProject(line, { lang: 'KOP', tags: HALLE_MERKER, start: halleKop() }))
    const plc = new Plc(project)
    expect(plc.errors.map(e => e.message)).toEqual([])
    plc.cycleMs = 20
    plc.start()
    const sim = new Simulation(plc, line)
    line.panel.press('S1_Start', true)
    for (let i = 0; i < 5; i++) sim.cycle()
    line.panel.press('S1_Start', false)
    for (let i = 0; i < (6 * 60000) / 20; i++) {
      sim.cycle()
      if (line.faults.length) break
    }
    const out = line.devices.find(d => d instanceof Ausgang) as Ausgang
    const placed = line.devices.filter(d => d instanceof Zelle).map(d => (d as Zelle).placed)
    console.log('KOP', { t: line.timeMs / 1000, faults: line.faults, good: out.good, placed, diag: plc.diag[0]?.message })
    expect(line.faults).toEqual([])
    expect(plc.mode).toBe('RUN')
    expect(out.good).toBeGreaterThan(5)
    expect(Math.min(...placed)).toBeGreaterThan(10)
  })
})
