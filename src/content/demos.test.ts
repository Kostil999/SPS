import { describe, expect, it } from 'vitest'
import { Plc } from '../engine'
import { Simulation } from '../sim/simulation'
import { BandPlant } from '../sim/plants/band'
import { LampePlant } from '../sim/plants/lampe'
import { DEMOS } from './demos'

describe('sandbox demos', () => {
  it('every demo loads without errors', () => {
    for (const [plantId, demos] of Object.entries(DEMOS)) {
      const plant = plantId === 'band' ? new BandPlant() : new LampePlant()
      for (const d of demos) expect(new Plc(d.build(plant)).errors, d.id).toEqual([])
    }
  })

  it('band runs boxes through the light barrier and Not-Halt stops it', () => {
    const plant = new BandPlant()
    const plc = new Plc(DEMOS.band[0].build(plant))
    plc.start()
    const sim = new Simulation(plc, plant)
    plant.panel.press('S1_Start', true)
    sim.cycle(); sim.cycle()
    plant.panel.press('S1_Start', false)
    let sawBeam = false
    for (let i = 0; i < 400; i++) { sim.cycle(); if (plc.getInput('%I0.3')) sawBeam = true }
    expect(plant.running).toBe(true)
    expect(sawBeam).toBe(true)
    expect(plant.done).toBeGreaterThan(0)
    plant.panel.press('S0_NotHalt', true)
    sim.cycle(); sim.cycle()
    expect(plant.running).toBe(false)
    expect(plc.getOutput('%Q0.1')).toBe(true)
    expect(plant.faults).toEqual([])
  })

  it('the buggy band shows a fault on Not-Halt', () => {
    const plant = new BandPlant()
    const plc = new Plc(DEMOS.band[1].build(plant))
    plc.start()
    const sim = new Simulation(plc, plant)
    plant.panel.press('S1_Start', true); sim.cycle(); sim.cycle()
    plant.panel.press('S0_NotHalt', true); sim.cycle(); sim.cycle()
    expect(plant.faults.length).toBe(1)
  })
})
