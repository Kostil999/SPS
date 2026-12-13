// The working place: machine with its operator panel, CPU controls, program editor, tags and I/O.
// Used by lessons, challenges and the sandbox.
import { tr } from '../i18n'
import { type PointerEvent as RPointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { type PaletteKind, Plc, type Project, withInstances } from '../engine'
import { makeMachine } from '../content/machines'
import { type Check, type CheckResult, runCheck } from '../game/check'
import { Simulation } from '../sim/simulation'
import { ButtonPanel } from './Controls'
import { IoPanel } from './IoPanel'
import { Editor } from './kop/Editor'
import { LineScene, stuckHint } from './scenes/LineScene'
import { SclEditor } from './SclEditor'
import { setProgress, useProgress } from './store'
import { TagTable } from './TagTable'
import { useSimLoop } from './useSim'

interface Props {
  machine: string
  project: Project
  onProject(p: Project): void
  palette?: PaletteKind[]
  check?: Check
  checkLabel?: string
  onCheck?(r: CheckResult): void
  /** text of the lesson or the task, shown above */
  top?: ReactNode
  fixedTags: Set<string>
  /** result banner of the last check, shown under the CPU bar */
  result?: CheckResult | null
  /** a big machine (the whole hall): the scene can be zoomed and scrolled */
  wide?: boolean
}

const CYCLES = [10, 20, 50]
const SHEET_KEY = 'sps-sheet-h'

/** phone layout: below the desktop breakpoint */
function usePhone() {
  const q = '(max-width: 999px)'
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}

export function Workbench({ machine, project, onProject, palette, check, checkLabel, onCheck, top, fixedTags, result, wide: wideProp }: Props) {
  const wide = wideProp ?? machine === 'halle'
  const settings = useProgress().settings
  const line = useMemo(() => makeMachine(machine), [machine])
  const runPlc = useMemo(() => new Plc({ tags: [], dbs: [], instances: [], blocks: [] }), [])
  const sim = useMemo(() => new Simulation(runPlc, line), [runPlc, line])
  const [loaded, setLoaded] = useState<Project | null>(null)
  const [tab, setTab] = useState<'prog' | 'tags' | 'io'>('prog')
  const [view, setView] = useState<'KOP' | 'FUP'>('KOP')
  const [runErrors, setRunErrors] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [fullView, setFull] = useState(false)
  const redraw = useSimLoop(sim)
  const block = project.blocks[0]
  const scl = block.lang === 'SCL'

  const full = useMemo(() => withInstances(project), [project])
  const labelPlc = useMemo(() => new Plc(full), [full])
  const errors = labelPlc.errors

  // editing stops the CPU, like changing the program offline: download again with Пуск
  useEffect(() => {
    if (loaded && loaded !== project && runPlc.mode === 'RUN') { runPlc.stop(); redraw() }
  }, [project, loaded, runPlc, redraw])

  useEffect(() => { runPlc.cycleMs = settings.cycleMs }, [settings.cycleMs, runPlc])

  const online = runPlc.mode === 'RUN' && loaded === project
  const paused = !sim.running

  const start = () => {
    runPlc.load(full)
    runPlc.cycleMs = settings.cycleMs
    if (runPlc.errors.length) { setRunErrors(runPlc.errors[0].message); redraw(); return }
    setRunErrors(null)
    line.reset()
    runPlc.start()
    sim.running = true
    setLoaded(project)
    redraw()
  }
  const stop = () => { runPlc.stop(); redraw() }

  const doCheck = () => {
    if (!check || !onCheck) return
    setChecking(true)
    setTimeout(() => {
      const r = runCheck(project, check, makeMachine)
      setChecking(false)
      onCheck(r)
    }, 30)
  }

  useEffect(() => {
    if (!fullView) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    window.addEventListener('keydown', onKey)
    document.body.classList.add('no-scroll')
    return () => { window.removeEventListener('keydown', onKey); document.body.classList.remove('no-scroll') }
  }, [fullView])
  const hint = stuckHint(line, runPlc)

  // phone: the work area is a sheet pinned to the bottom, its height is dragged by the handle
  const phone = usePhone()
  const [sheetH, setSheetH] = useState(() => Number(localStorage.getItem(SHEET_KEY)) || Math.round(window.innerHeight * 0.55))
  const drag = useRef<{ y: number; h: number; id: number; moved: boolean } | null>(null)
  const clampH = (h: number) => Math.max(240, Math.min(window.innerHeight - 90, h))
  // the whole top strip of the sheet (handle, buttons, tabs) drags it; a tap still presses the button
  const sheetDown = (e: RPointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, h: sheetH, id: e.pointerId, moved: false }
  }
  const sheetMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (!d.moved) {
      if (Math.abs(e.clientY - d.y) < 8) return
      d.moved = true
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    }
    setSheetH(clampH(d.h + d.y - e.clientY))
  }
  const sheetUp = () => {
    const d = drag.current
    if (!d) return
    if (d.moved) {
      localStorage.setItem(SHEET_KEY, String(sheetH))
      // swallow the click that follows a drag so no button fires
      const stopClick = (ev: MouseEvent) => { ev.stopPropagation(); ev.preventDefault() }
      window.addEventListener('click', stopClick, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', stopClick, { capture: true }), 50)
    }
    drag.current = null
  }
  const dragProps = phone ? { onPointerDown: sheetDown, onPointerMove: sheetMove, onPointerUp: sheetUp, onPointerCancel: sheetUp } : {}

  const values = online ? (name: string) => { try { return String(runPlc.read(name)) } catch { return '' } } : undefined

  return (
    <div className={`bench${wide ? ' wide' : ''}${phone ? ' sheet-mode' : ''}`} style={phone ? { paddingBottom: sheetH + 12 } : undefined}>
      <div className="bench-top">{top}</div>
      <div className={`bench-left${phone ? ' sheet' : ''}`} style={phone ? { height: sheetH } : undefined}>
        {phone && (
          <div className="sheet-head" {...dragProps}>
            <div className="sheet-grip"
              onDoubleClick={() => setSheetH(h => clampH(h > window.innerHeight * 0.6 ? window.innerHeight * 0.4 : window.innerHeight * 0.8))}
              aria-label={tr('Высота панели: тяни вверх или вниз')}><span /></div>
            <div className="sheet-bar">
              {runPlc.mode === 'RUN'
                ? <button className="cpu-btn stop" onClick={stop}>{tr('■ Стоп')}</button>
                : <button className="cpu-btn run" onClick={start}>{tr('▶ Пуск')}</button>}
              {check && onCheck && <button className="sheet-check" disabled={checking} onClick={doCheck}>{checking ? tr('Проверяю…') : (checkLabel ?? tr('Проверить'))}</button>}
              {result && <span className={`sheet-res ${result.ok ? 'ok' : 'bad'}`}>{result.ok ? tr('✓ Работает') : tr('✗ Пока нет')}</span>}
            </div>
          </div>
        )}
        <div className="tabs bench-tabs" {...dragProps}>
          <button className={tab === 'prog' ? 'on' : ''} onClick={() => setTab('prog')}>{tr('Программа')}</button>
          <button className={tab === 'tags' ? 'on' : ''} onClick={() => setTab('tags')}>{tr('Теги')}</button>
          <button className={`only-phone${tab === 'io' ? ' on' : ''}`} onClick={() => setTab('io')}>I/O</button>
        </div>
        {tab === 'prog' && (scl ? (
          <SclEditor project={project} source={block.source ?? ''} plc={online ? runPlc : labelPlc} online={online} errors={errors}
            onChange={src => onProject({ ...project, blocks: [{ ...block, source: src }, ...project.blocks.slice(1)] })} />
        ) : (
          <Editor project={project} onChange={onProject} plc={online ? runPlc : labelPlc} online={online} errors={errors}
            palette={palette} view={view} onView={setView} />
        ))}
        {tab === 'tags' && <TagTable project={project} fixed={fixedTags} onChange={onProject} values={values} />}
        {tab === 'io' && <IoPanel plant={line} plc={runPlc} />}
      </div>

      <div className="bench-right">
        <section className={`stage${fullView ? ' full' : ''}`}>
          <LineScene line={line} plc={runPlc} fit full={fullView} onFull={() => setFull(f => !f)} />
          {fullView && (
            <div className="full-bar">
              {runPlc.mode === 'RUN'
                ? <button className="cpu-btn stop" onClick={stop}>{tr('■ Стоп')}</button>
                : <button className="cpu-btn run" onClick={start}>{tr('▶ Пуск')}</button>}
              <button onClick={() => { sim.running = !sim.running; redraw() }}>{paused ? tr('▶ Дальше') : tr('❚❚ Пауза')}</button>
              <button onClick={() => { line.reset(); redraw() }}>{tr('Сброс машины')}</button>
              <button onClick={() => setFull(false)}>{tr('✕ Закрыть')}</button>
            </div>
          )}
          <ButtonPanel line={line} paused={paused} onChange={redraw} />
          {paused && <p className="hint">{tr('Пауза: кнопки фиксируются, нажми ещё раз, чтобы отпустить.')}</p>}
        </section>
        {hint && <p className="hint">{hint}</p>}

        <section className="cpu-bar">
          {runPlc.mode === 'RUN'
            ? <button className="cpu-btn stop" onClick={stop}>{tr('■ Стоп')}</button>
            : <button className="cpu-btn run" onClick={start}>{tr('▶ Пуск')}</button>}
          <button onClick={() => { sim.running = !sim.running; redraw() }}>{paused ? tr('▶ Дальше') : tr('❚❚ Пауза')}</button>
          <button disabled={!paused} onClick={() => { sim.cycle(); redraw() }}>{tr('Шаг')}</button>
          <button onClick={() => { sim.speed = sim.speed === 1 ? 0.25 : 1; redraw() }}>{sim.speed === 1 ? '1×' : '¼×'}</button>
          <select value={settings.cycleMs} onChange={e => setProgress(p => ({ ...p, settings: { ...p.settings, cycleMs: Number(e.target.value) } }))} aria-label={tr('Время цикла')}>
            {CYCLES.map(c => <option key={c} value={c}>{c} {tr('мс')}</option>)}
          </select>
          <button onClick={() => { line.reset(); redraw() }}>{tr('Сброс машины')}</button>
          <span className={`cpu ${runPlc.mode === 'RUN' ? 'run' : 'stop'}`}>{runPlc.mode}</span>
          <span className="cycle-info">№{runPlc.cycles} · {(runPlc.timeMs / 1000).toFixed(1)} {tr('с')}</span>
        </section>
        {runPlc.mode !== 'RUN' && loaded && loaded !== project && <p className="hint">{tr('Программа изменена. Нажми ▶ Пуск, чтобы загрузить её в CPU.')}</p>}
        {runErrors && <div className="diag">{tr('Не загружается:')} {runErrors}</div>}
        {runPlc.diag.length > 0 && runPlc.mode === 'STOP' && <div className="diag">{tr('Диагностический буфер:')} {runPlc.diag[0].message}</div>}

        {check && onCheck && (
          <button className="check-btn" disabled={checking} onClick={doCheck}>{checking ? tr('Проверяю…') : (checkLabel ?? tr('Проверить'))}</button>
        )}
        {result && (
          <div className={`result ${result.ok ? 'ok' : 'bad'}`}>
            <b>{result.ok ? tr('Работает!') : tr('Пока нет')}</b> {result.message}
          </div>
        )}
        <div className="only-desk"><IoPanel plant={line} plc={runPlc} /></div>
      </div>
    </div>
  )
}
