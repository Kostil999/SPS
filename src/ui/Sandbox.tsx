import { useMemo, useState } from 'react'
import { Plc } from '../engine'
import { DEMOS } from '../content/demos'
import type { Plant } from '../sim/plant'
import { BandPlant } from '../sim/plants/band'
import { LampePlant } from '../sim/plants/lampe'
import { Simulation } from '../sim/simulation'
import { go } from './App'
import { PushButton } from './Controls'
import { IoPanel } from './IoPanel'
import { KopView } from './Kop'
import { BandScene } from './scenes/BandScene'
import { LampeScene } from './scenes/LampeScene'
import { useSimLoop } from './useSim'

const PLANTS: Record<string, { title: string; make: () => Plant }> = {
  band: { title: 'Band', make: () => new BandPlant() },
  lampe: { title: 'Лампа', make: () => new LampePlant() }
}

const CYCLES = [10, 20, 50]

export function Sandbox({ plantId }: { plantId: string }) {
  const pid = PLANTS[plantId] ? plantId : 'band'
  const demos = DEMOS[pid]
  const [demoId, setDemoId] = useState(demos[0].id)
  const demo = demos.find(d => d.id === demoId) ?? demos[0]

  const sim = useMemo(() => {
    const plant = PLANTS[pid].make()
    const plc = new Plc(demo.build(plant))
    plc.start()
    return new Simulation(plc, plant)
  }, [pid, demo])

  const redraw = useSimLoop(sim)
  const { plc, plant } = sim
  const panel = (plant as BandPlant | LampePlant).panel
  const paused = !sim.running
  const run = plc.mode === 'RUN'
  const ob1 = plc.project.blocks.find(b => b.kind === 'OB' && b.number === 1)!

  const act = (f: () => void) => () => { f(); redraw() }

  return (
    <div className="sandbox theme-band">
      <header className="topbar">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label="Назад">‹</button>
        <div className="topbar-title">Песочница</div>
        <span className={`cpu ${run ? 'run' : 'stop'}`}>{run ? 'RUN' : 'STOP'}</span>
      </header>

      <div className="tabs">
        {Object.entries(PLANTS).map(([id, p]) => (
          <button key={id} className={id === pid ? 'on' : ''} onClick={() => go({ name: 'sandbox', plant: id })}>{p.title}</button>
        ))}
        {demos.length > 1 && (
          <select value={demo.id} onChange={e => setDemoId(e.target.value)} aria-label="Программа">
            {demos.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        )}
      </div>
      <p className="demo-note">{demo.note}</p>

      <section className="stage">
        {plant instanceof BandPlant ? <BandScene plant={plant} plc={plc} /> : <LampeScene plant={plant as LampePlant} plc={plc} />}
        <div className="hw-panel">
          {plant.inputs.filter(p => p.kind !== 'sensor').map(p => (
            <PushButton
              key={p.tag}
              panel={panel}
              tag={p.tag}
              label={p.label}
              momentary={p.kind === 'taster'}
              paused={paused}
              className={p.tag.includes('NotHalt') ? 'nothalt' : p.tag.includes('Stop') ? 'red' : p.tag.includes('Start') ? 'green' : p.kind === 'schalter' ? 'switch' : 'black'}
              onChange={redraw}
            />
          ))}
        </div>
        {paused && <p className="hint">Пауза: кнопки фиксируются, нажми ещё раз, чтобы отпустить.</p>}
      </section>

      <section className="cpu-bar">
        <button className={`cpu-btn ${run ? 'stop' : 'run'}`} onClick={act(() => (run ? plc.stop() : plc.start()))}>
          {run ? 'STOP' : 'RUN'}
        </button>
        <button onClick={act(() => { sim.running = !sim.running })}>{paused ? '▶ Дальше' : '❚❚ Пауза'}</button>
        <button disabled={!paused} onClick={act(() => sim.cycle())}>Шаг: 1 цикл</button>
        <button onClick={act(() => { sim.speed = sim.speed === 1 ? 0.25 : 1 })}>{sim.speed === 1 ? 'Скорость 1×' : 'Скорость ¼×'}</button>
        <label className="cycle-sel">
          Zyklus
          <select value={plc.cycleMs} onChange={e => { plc.cycleMs = Number(e.target.value); redraw() }}>
            {CYCLES.map(c => <option key={c} value={c}>{c} мс</option>)}
          </select>
        </label>
        <button onClick={act(() => { sim.reset(); plc.load(plc.project); plc.start() })}>Сброс</button>
        <span className="cycle-info">цикл №{plc.cycles} · {(plc.timeMs / 1000).toFixed(2)} с</span>
      </section>

      {plc.diag.length > 0 && (
        <section className="diag">
          <b>Диагностический буфер</b>
          {plc.diag.slice(0, 3).map((d, i) => <div key={i}>цикл {d.cycle}: {d.message}</div>)}
        </section>
      )}

      <div className="split">
        <KopView block={ob1} plc={plc} online={run} />
        <IoPanel plant={plant} plc={plc} />
      </div>
    </div>
  )
}
