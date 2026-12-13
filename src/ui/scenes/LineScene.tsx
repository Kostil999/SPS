// Top view of a machine, like the HMI screens on the line: conveyors, cartons, light barriers, devices.
import { tr } from '../../i18n'
import { type PointerEvent as RPointerEvent, useEffect, useRef, useState } from 'react'
import type { Plc } from '../../engine'
import { Etikettierer, Kamera, PalettenAuftrag, Palettenplatz, Roboter } from '../../sim/devices'
import { pointAt } from '../../sim/geom'
import type { ConvDef, Item, Line } from '../../sim/line'
import { Ausgang, Entstapler, Tracking, Transferwagen, Wickler, Zelle } from '../../sim/halle'
import { AusgangView, EntstaplerView, HalleDecor, TcView, TrackingView, WicklerView, ZelleView } from './HalleViews'

const BOX_COLOR = { S: '#c9955a', L: '#a8743a' }

function Carton({ it, w }: { it: Item; w: number }) {
  const h = it.kind === 'palette' ? w * 0.95 : Math.min(w * 0.86, it.len * 0.9)
  const fill = it.kind === 'palette' ? '#b98c55' : BOX_COLOR[it.size ?? 'S']
  return (
    <g className={`carton${it.bump > 0 ? ' bump' : ''}`}>
      <rect x={-it.len / 2} y={-h / 2} width={it.len} height={h} rx="3" fill={fill} stroke={it.bump > 0 ? '#ff4b3e' : '#6e4a1f'} strokeWidth={it.bump > 0 ? 4 : 1.5} />
      {it.kind === 'karton' && <rect x={-it.len / 2} y={-3} width={it.len} height={6} fill="#e3cf9f" opacity="0.8" />}
      {it.kind === 'palette' && (it.load ?? 0) > 0 && <rect x={-it.len / 2 + 6} y={-h / 2 + 6} width={it.len - 12} height={h - 12} fill="#c9955a" stroke="#6e4a1f" />}
      {it.wrap && <rect x={-it.len / 2 + 2} y={-h / 2 + 2} width={it.len - 4} height={h - 4} fill="#cfe9ff" opacity="0.45" stroke="#9cd2ff" strokeWidth="2" />}
      {it.label === 'ok' && <rect x={-it.len / 2 + 8} y={-h / 2 + 6} width={22} height={14} fill="#fbfaf5" stroke="#999" />}
      {it.label === 'bad' && <rect x={-it.len / 2 + 8} y={-h / 2 + 6} width={22} height={14} fill="#fbfaf5" stroke="#ff4b3e" strokeWidth="2" transform={`rotate(-25 ${-it.len / 2 + 19} ${-h / 2 + 13})`} />}
      {it.nio && <path d={`M${-12} ${-12} L12 12 M12 -12 L-12 12`} stroke="#d0201a" strokeWidth="4" />}
      {it.size === 'L' && it.kind === 'karton' && <text y="5" textAnchor="middle" className="sc-tiny">L</text>}
      {it.ptype && <text y="6" textAnchor="middle" className="sc-tiny dark">{it.ptype.replace('IND ', 'I-').replace('EURO ', 'E-')}</text>}
    </g>
  )
}

/** HMI status color as on the line: Grün = gestartet, Rot = Fehler, Dunkelgrün = gesperrt, grey = steht */
function hmiState(c: ConvDef, line: Line, plc: Plc): string {
  if (line.faults.some(f => f.includes(c.label))) return 'err'
  if (line.locked(c)) return 'locked'
  return line.running(plc, c) ? 'run' : 'idle'
}

function HmiConveyor({ c, line, plc }: { c: ConvDef; line: Line; plc: Plc }) {
  const w = c.width ?? 50
  const pts = c.path.map(p => p.join(',')).join(' ')
  const travel = line.travel.get(c.id) ?? 0
  const st = hmiState(c, line, plc)
  return (
    <g className={`hconv ${st}`}>
      <polyline points={pts} className="hconv-belt" strokeWidth={w} />
      <polyline points={pts} className="hconv-ribs" strokeWidth={w - 10} strokeDasharray={c.kind === 'rollen' ? '3 9' : '6 16'} strokeDashoffset={-travel} />
    </g>
  )
}

function HmiLabels({ c, line }: { c: ConvDef; line: Line }) {
  const w = c.width ?? 50
  const len = line.lengths.get(c.id) ?? 0
  const p = pointAt(c.path, Math.min(len * 0.5, 120))
  const vertical = Math.abs(Math.sin((p.angle * Math.PI) / 180)) > 0.7
  const x = vertical ? p.x + w / 2 + 6 : p.x - 30
  const y = vertical ? p.y - 10 : p.y + w / 2 + 6
  const end = c.path[c.path.length - 1]
  const locked = line.locked(c)
  const waiting = c.end === 'take' && (line.items.get(c.id) ?? []).some(it => it.pos >= len - 0.01)
  return (
    <g>
      {c.num && (
        <g transform={`translate(${x} ${y})`}>
          <rect width={c.num.length * 12.5 + 12} height="26" rx="4" className="hnum" />
          <text x="6" y="19" className="hnum-t">{c.num}</text>
        </g>
      )}
      {c.robot && (
        <g transform={`translate(${end[0]} ${end[1] - w / 2 - 34})`}>
          <circle r="26" className={`hrob${locked ? ' locked' : waiting ? ' busy' : ''}`} />
          <text y="7" textAnchor="middle" className="hrob-t">{c.robot === 'Handplatz' ? 'H' : c.robot === 'Stapler' ? 'FLT' : c.robot.replace('Roboter ', 'R')}</text>
          <text y="-34" textAnchor="middle" className="sc-small">{locked ? 'gesperrt' : c.robot === 'Handplatz' ? 'Handplatz' : c.robot === 'Stapler' ? 'Stapler' : ''}</text>
        </g>
      )}
    </g>
  )
}

function AuftragView({ d, line }: { d: PalettenAuftrag; line: Line }) {
  const c = line.conv(d.cfg.conv)
  const e = c.path[c.path.length - 1]
  return (
    <g transform={`translate(${e[0]} ${e[1] + 60})`}>
      <rect x="-10" y="-22" width="250" height="56" rx="6" fill="#161b20" stroke="#2f3944" />
      <text x="0" y="-4" className="sc-small">Anforderung Roboter:</text>
      <text x="0" y="22" className={`sc-chip ${d.active ? 'ok' : ''}`}>{d.active ? `${d.typ} = ${d.typName}` : tr('нет')}</text>
      <text x="230" y="22" textAnchor="end" className="sc-small">✓ {d.delivered}</text>
    </g>
  )
}

function Conveyor({ c, line, plc }: { c: ConvDef; line: Line; plc: Plc }) {
  if (line.def.hmi) return <HmiConveyor c={c} line={line} plc={plc} />
  const w = c.width ?? 50
  const pts = c.path.map(p => p.join(',')).join(' ')
  const dir = line.running(plc, c)
  const travel = line.travel.get(c.id) ?? 0
  const start = pointAt(c.path, 0)
  return (
    <g className={`conv${dir ? ' on' : ''}`}>
      <polyline points={pts} className="conv-frame" strokeWidth={w + 10} />
      <polyline points={pts} className="conv-belt" strokeWidth={w} />
      <polyline points={pts} className="conv-ribs" strokeWidth={w - 8} strokeDashoffset={-travel} />
      {c.motor && (
        <text x={start.x + 6} y={start.y - w / 2 - 10} className={`sc-conv${dir ? ' on' : ''}`}>{c.label}</text>
      )}
    </g>
  )
}

function Sensor({ x, y, angle, w, on, name }: { x: number; y: number; angle: number; w: number; on: boolean; name?: string }) {
  const d = w / 2 + 12
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} className={`ls${on ? ' blocked' : ''}`}>
      <line x1="0" y1={-d} x2="0" y2={d} className="ls-beam" />
      <rect x="-7" y={-d - 12} width="14" height="14" rx="3" className="ls-head" />
      <rect x="-7" y={d - 2} width="14" height="14" rx="3" className="ls-head" />
      <circle cx="0" cy={-d - 5} r="4" className="ls-led" />
      {name && <text x="12" y={-d - 4} className="sc-label" transform={`rotate(${-angle} 12 ${-d - 4})`}>{name}</text>}
    </g>
  )
}

function Lamp({ x, y, on, color, name }: { x: number; y: number; on: boolean; color: string; name?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {on && <circle r="34" fill={color} opacity="0.28" className="pulse" />}
      <circle r="20" fill="#2b3138" stroke="#8a96a3" strokeWidth="4" />
      <circle r="14" fill={on ? color : '#33302c'} />
      {on && <circle r="5" cx="-4" cy="-4" fill="#fff" opacity="0.7" />}
      {name && <text y="38" textAnchor="middle" className="sc-label">{name}</text>}
    </g>
  )
}

function EtikettiererView({ d, line }: { d: Etikettierer; line: Line }) {
  const c = line.conv(d.cfg.conv)
  const p = pointAt(c.path, d.cfg.at)
  const w = c.width ?? 50
  const s = 0.75 + d.pos * 0.35
  return (
    <g transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`}>
      <rect x="-40" y={-w / 2 - 34} width="80" height="22" rx="4" fill="#d9dde2" stroke="#7b858f" />
      <text y={-w / 2 - 18} textAnchor="middle" className="sc-tiny dark">Etikettierer</text>
      <rect x="-8" y={-w / 2 - 12} width="16" height={w / 2 + 12} fill="#9aa5b0" />
      <g transform={`scale(${s})`} opacity={0.65 + d.pos * 0.35}>
        <rect x="-18" y="-18" width="36" height="36" rx="4" fill={d.pos > 0.9 ? '#ffd23f' : '#e9edf1'} stroke="#3c4650" strokeWidth="2" />
        <rect x="-10" y="-8" width="20" height="14" fill="#fff" stroke="#aaa" />
      </g>
    </g>
  )
}

function KameraView({ d, line }: { d: Kamera; line: Line }) {
  const c = line.conv(d.cfg.conv)
  const p = pointAt(c.path, d.cfg.at)
  const w = c.width ?? 50
  return (
    <g transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`}>
      <path d={`M-10 ${-w / 2 - 40} L-34 ${w / 2} L34 ${w / 2} L10 ${-w / 2 - 40} Z`} fill={d.flash > 0 ? '#fff6b0' : '#7fd3ff'} opacity={d.flash > 0 ? 0.55 : d.busy > 0 ? 0.3 : 0.12} />
      <rect x="-22" y={-w / 2 - 62} width="44" height="26" rx="5" fill="#1d232a" stroke="#9fb4c8" />
      <circle cx="0" cy={-w / 2 - 49} r="8" fill="#0c3a57" stroke="#7fd3ff" strokeWidth="2" />
      <text x="30" y={-w / 2 - 44} className="sc-label">K1</text>
      {d.done && <text x="30" y={-w / 2 - 24} className={`sc-chip ${d.nio ? 'bad' : 'ok'}`}>{d.nio ? 'NIO' : d.gross ? 'groß' : 'klein'}</text>}
    </g>
  )
}

function PalettenplatzView({ d, line }: { d: Palettenplatz; line: Line }) {
  const c = line.conv(d.cfg.conv)
  const end = c.path[c.path.length - 1]
  const x = end[0] + 30
  const y = end[1] - 70
  const cells = Array.from({ length: d.cfg.cap }, (_, i) => i)
  const cols = 3
  return (
    <g>
      <rect x={x - 10} y={y - 30} width="180" height="200" rx="6" fill="#161b20" stroke="#2f3944" />
      <text x={x} y={y - 12} className="sc-small">Palettenplatz</text>
      {d.present ? (
        <g transform={`translate(${x} ${y})`}>
          <rect width="160" height="140" fill="#b98c55" stroke="#6e4a1f" />
          {[0, 1, 2, 3, 4].map(i => <rect key={i} x="0" y={i * 32} width="160" height="10" fill="#9c7342" />)}
          {cells.map(i => i < d.load && (
            <rect key={i} x={8 + (i % cols) * 50} y={10 + Math.floor(i / cols) * 62} width="44" height="56" rx="3" fill="#c9955a" stroke="#6e4a1f" />
          ))}
          <text x="80" y="160" textAnchor="middle" className="sc-small">{d.load} / {d.cfg.cap}</text>
        </g>
      ) : (
        <text x={x + 80} y={y + 70} textAnchor="middle" className="sc-small">Palettenwechsel…</text>
      )}
    </g>
  )
}

function RoboterView({ d, line }: { d: Roboter; line: Line }) {
  const c = line.conv(d.cfg.conv)
  const pick = pointAt(c.path, d.cfg.at - 40)
  const [bx, by] = d.cfg.base ?? [pick.x + 120, pick.y - 120]
  const [px, py] = d.cfg.pallet ?? [bx + 180, by]
  const [cols, rows] = d.cfg.grid ?? [3, 2]
  const cw = 54
  const ch = 64
  const slotPos = (n: number) => {
    const i = n - 1
    return { x: px - (cols * cw) / 2 + (i % cols) * cw + cw / 2, y: py - (rows * ch) / 2 + Math.floor(i / cols) * ch + ch / 2 }
  }
  const home = { x: bx, y: by - 70 }
  let target = home
  const T = Roboter.T
  if (d.phase === 'toPick') target = lerp(home, pick, d.t / T.toPick)
  else if (d.phase === 'toPlace') target = lerp(pick, slotPos(d.target), d.t / T.toPlace)
  else if (d.phase === 'back') target = lerp(slotPos(d.target), home, d.t / T.back)
  const elbow = { x: (bx + target.x) / 2 + (target.y - by) * 0.25, y: (by + target.y) / 2 - 40 }
  return (
    <g>
      <rect x={px - (cols * cw) / 2 - 10} y={py - (rows * ch) / 2 - 10} width={cols * cw + 20} height={rows * ch + 20} fill={d.present ? '#b98c55' : '#161b20'} stroke="#6e4a1f" strokeDasharray={d.present ? '' : '6 6'} />
      {d.present && Array.from({ length: d.cfg.slots }, (_, i) => {
        const s = slotPos(i + 1)
        return (
          <g key={i}>
            <rect x={s.x - cw / 2 + 4} y={s.y - ch / 2 + 4} width={cw - 8} height={ch - 8} fill={d.slots[i] ? '#c9955a' : 'none'} stroke={d.slots[i] ? '#6e4a1f' : '#8a6a40'} strokeDasharray={d.slots[i] ? '' : '4 4'} />
            <text x={s.x} y={s.y + 5} textAnchor="middle" className="sc-tiny dark">{i + 1}</text>
          </g>
        )
      })}
      {!d.present && <text x={px} y={py} textAnchor="middle" className="sc-small">Palettenwechsel…</text>}
      <circle cx={bx} cy={by} r="34" fill="#ff8a1f" stroke="#7a3d00" strokeWidth="3" />
      <polyline points={`${bx},${by} ${elbow.x},${elbow.y} ${target.x},${target.y}`} fill="none" stroke="#ffa64d" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={`${bx},${by} ${elbow.x},${elbow.y} ${target.x},${target.y}`} fill="none" stroke="#7a3d00" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {d.holding && <g transform={`translate(${target.x} ${target.y})`}><rect x="-26" y="-30" width="52" height="60" rx="3" fill="#c9955a" stroke="#6e4a1f" /></g>}
      <rect x={target.x - 14} y={target.y - 14} width="28" height="28" rx="4" fill="#3c4650" stroke="#ffa64d" strokeWidth="2" />
      <text x={bx} y={by + 5} textAnchor="middle" className="sc-tiny dark">R1</text>
      <text x={bx} y={by + 56} textAnchor="middle" className={`sc-chip ${d.phase === 'error' ? 'bad' : 'ok'}`}>
        {d.phase === 'idle' ? 'bereit' : d.phase === 'done' ? 'fertig' : d.phase === 'error' ? 'Fehler' : 'arbeitet'}
      </text>
    </g>
  )
}

const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => {
  const k = Math.max(0, Math.min(1, t))
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
}

type View = [number, number, number, number]
const MAX_ZOOM = 6

/**
 * Zoom and pan of the scene by changing the SVG viewBox: two fingers pinch, one finger drags
 * when zoomed in, double tap zooms in or back, Ctrl + wheel on the PC. Not zoomed, one finger
 * scrolls the page as usual.
 */
function useZoom(base: View) {
  const [view, setView] = useState<View>(base)
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const last = useRef<{ dist: number; mx: number; my: number } | null>(null)
  const tap = useRef(0)
  const key = base.join(',')
  useEffect(() => { setView(base) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const clamp = (v: View): View => {
    const w = Math.max(base[2] / MAX_ZOOM, Math.min(base[2], v[2]))
    const h = (w * base[3]) / base[2]
    const x = Math.max(base[0], Math.min(base[0] + base[2] - w, v[0]))
    const y = Math.max(base[1], Math.min(base[1] + base[3] - h, v[1]))
    return [x, y, w, h]
  }
  /** zoom by factor k around the point (fx, fy) given as 0..1 of the element */
  const zoomAt = (k: number, fx = 0.5, fy = 0.5) => setView(v => {
    const w = v[2] / k
    const h = v[3] / k
    return clamp([v[0] + (v[2] - w) * fx, v[1] + (v[3] - h) * fy, w, h])
  })
  const zoomed = view[2] < base[2] - 0.5

  const rel = (el: Element, x: number, y: number) => {
    const r = el.getBoundingClientRect()
    return { fx: (x - r.left) / r.width, fy: (y - r.top) / r.height, r }
  }
  const handlers = {
    onPointerDown(e: RPointerEvent<SVGSVGElement>) {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pts.current.size === 1) {
        const now = Date.now()
        if (now - tap.current < 300) {
          const { fx, fy } = rel(e.currentTarget, e.clientX, e.clientY)
          if (zoomed) setView(base)
          else zoomAt(2.5, fx, fy)
          tap.current = 0
        } else tap.current = now
      }
      if (pts.current.size === 2 || zoomed) { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ } }
      last.current = null
    },
    onPointerMove(e: RPointerEvent<SVGSVGElement>) {
      const p = pts.current.get(e.pointerId)
      if (!p) return
      const before = [...pts.current.values()].map(q => ({ ...q }))
      p.x = e.clientX
      p.y = e.clientY
      const after = [...pts.current.values()]
      const r = e.currentTarget.getBoundingClientRect()
      if (after.length === 2) {
        const d = (a: typeof p, b: typeof p) => Math.hypot(a.x - b.x, a.y - b.y)
        const d0 = d(before[0], before[1])
        const d1 = d(after[0], after[1])
        if (d0 < 1) return
        const mx0 = (before[0].x + before[1].x) / 2
        const my0 = (before[0].y + before[1].y) / 2
        const mx1 = (after[0].x + after[1].x) / 2
        const my1 = (after[0].y + after[1].y) / 2
        setView(v => {
          const k = d1 / d0
          const w = v[2] / k
          const h = v[3] / k
          // the point under the fingers stays under the fingers
          const sx = v[0] + ((mx0 - r.left) / r.width) * v[2]
          const sy = v[1] + ((my0 - r.top) / r.height) * v[3]
          return clamp([sx - ((mx1 - r.left) / r.width) * w, sy - ((my1 - r.top) / r.height) * h, w, h])
        })
      } else if (after.length === 1 && zoomed) {
        const dx = p.x - before[0].x
        const dy = p.y - before[0].y
        setView(v => clamp([v[0] - (dx * v[2]) / r.width, v[1] - (dy * v[3]) / r.height, v[2], v[3]]))
      }
    },
    onPointerUp(e: RPointerEvent<SVGSVGElement>) { pts.current.delete(e.pointerId) },
    onPointerCancel(e: RPointerEvent<SVGSVGElement>) { pts.current.delete(e.pointerId) },
  }
  // wheel needs a non-passive listener to keep the page from scrolling
  const svg = useRef<SVGSVGElement | null>(null)
  const zoomedRef = useRef(zoomed)
  zoomedRef.current = zoomed
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !zoomedRef.current) return
      e.preventDefault()
      const { fx, fy } = rel(el, e.clientX, e.clientY)
      zoomAt(Math.exp(-e.deltaY / 300), fx, fy)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return { view, zoomed, handlers, zoomAt, svg, reset: () => setView(base) }
}

/** What stops the boxes, in words: a conveyor of our program stands while boxes wait in front of it. */
export function stuckHint(line: Line, plc: Plc): string | null {
  if (plc.mode !== 'RUN') {
    const waiting = [...line.items.values()].some(l => l.length > 0) || [...line.waiting.values()].some(n => n > 0)
    return waiting ? tr('CPU в STOP: выходы выключены, все Band с мотором стоят. Нажми ▶ Пуск.') : null
  }
  for (const c of line.def.conveyors) {
    if (c.motor || typeof c.next !== 'string') continue
    const next = line.conv(c.next)
    if (!next.motor || line.running(plc, next)) continue
    const len = line.lengths.get(c.id) ?? 0
    if ((line.items.get(c.id) ?? []).some(it => it.pos >= len - 1)) {
      return tr('Коробки ждут на {a}: дальше {b} стоит. Его мотор {tag} ({m}) включает твоя программа.', { a: c.num ?? c.label, b: next.label, tag: next.tag ?? '', m: next.motor })
    }
  }
  return null
}

export function LineScene({ line, plc, fit, full, onFull }: { line: Line; plc: Plc; fit?: boolean; full?: boolean; onFull?(): void }) {
  const def = line.def
  const z = useZoom(def.view)
  const [vx, vy, vw, vh] = def.view
  const cabinet = def.conveyors.length === 0
  const sinkCount = (id: string) => line.sunk.filter(s => s.conv === id).length
  return (
    <div className={`scene-wrap${fit ? ' fit' : ''}`}>
    <svg className={`scene${def.hmi ? ' hmi' : ''}${z.zoomed ? ' zoomed' : ''}`} viewBox={z.view.join(' ')} role="img" aria-label={def.title} ref={z.svg} {...z.handlers}>
      <defs>
        <pattern id="floor" width="40" height="40" patternUnits="userSpaceOnUse">
          <rect width="40" height="40" fill="#11161b" />
          <path d="M40 0H0V40" fill="none" stroke="#18212a" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x={vx} y={vy} width={vw} height={vh} fill={def.hmi ? '#d4d8dc' : 'url(#floor)'} />
      {cabinet && (
        <g>
          <rect x={vx + 30} y={vy + 30} width={vw - 60} height={vh - 60} rx="14" fill="#c9ced3" stroke="#8f979f" strokeWidth="4" />
          <rect x={vx + 46} y={vy + 46} width={vw - 92} height={vh - 92} rx="8" fill="#b8bec4" />
          <text x={vx + vw / 2} y={vy + 74} textAnchor="middle" className="sc-plate">Schaltschrank =A1</text>
        </g>
      )}
      {def.id === 'halle' && <HalleDecor />}
      {def.conveyors.map(c => <Conveyor key={c.id} c={c} line={line} plc={plc} />)}
      {def.conveyors.map(c => (line.items.get(c.id) ?? []).map(it => {
        const p = pointAt(c.path, it.pos - it.len / 2)
        return <g key={it.id} transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`}><Carton it={it} w={c.width ?? 50} /></g>
      }))}
      {def.hmi && def.conveyors.map(c => <HmiLabels key={`l${c.id}`} c={c} line={line} />)}
      {def.conveyors.filter(c => c.end === 'sink' && !line.devices.some(d => d instanceof Palettenplatz && d.cfg.conv === c.id)).map(c => {
        const e = c.path[c.path.length - 1]
        return <text key={c.id} x={e[0] + 8} y={e[1] + 5} className="sc-small">→ {sinkCount(c.id)}</text>
      })}
      {[...line.waiting.entries()].filter(([, n]) => n > 0).map(([id, n]) => {
        const s = line.conv(id).path[0]
        return <text key={id} x={s[0] - 4} y={s[1] - 38} textAnchor="end" className="sc-small">+{n}</text>
      })}
      {(def.sensors ?? []).map(s => {
        const c = line.conv(s.conv)
        const p = pointAt(c.path, s.at)
        return <Sensor key={s.address} x={p.x} y={p.y} angle={p.angle} w={c.width ?? 50} on={plc.getInput(s.address)} name={s.name} />
      })}
      {line.devices.map(d =>
        d instanceof Etikettierer ? <EtikettiererView key={d.id} d={d} line={line} />
          : d instanceof Kamera ? <KameraView key={d.id} d={d} line={line} />
            : d instanceof Palettenplatz ? <PalettenplatzView key={d.id} d={d} line={line} />
              : d instanceof Roboter ? <RoboterView key={d.id} d={d} line={line} />
                : d instanceof PalettenAuftrag ? <AuftragView key={d.id} d={d} line={line} />
                : d instanceof Zelle ? <ZelleView key={d.id} d={d} line={line} />
                : d instanceof Transferwagen ? <TcView key={d.id} d={d} />
                : d instanceof Entstapler ? <EntstaplerView key={d.id} d={d} />
                : d instanceof Wickler ? <WicklerView key={d.id} d={d} line={line} />
                : d instanceof Tracking ? <TrackingView key={d.id} d={d} line={line} />
                : d instanceof Ausgang ? <AusgangView key={d.id} d={d} line={line} />
                : null
      )}
      {(def.lamps ?? []).filter(l => l.at).map(l => (
        <Lamp key={l.address} x={l.at![0]} y={l.at![1]} on={plc.getOutput(l.address)} color={l.color} name={cabinet ? `${l.name} ${l.address}` : l.name} />
      ))}
    </svg>
    {line.faults.length > 0 && <div className="fault-banner">Störung: {line.faults[line.faults.length - 1]}</div>}
    {plc.mode !== 'RUN' && <div className="cpu-stop-tag">CPU STOP</div>}
    <div className="zoom-btns">
      <button onClick={() => z.zoomAt(1.6)} aria-label={tr('Приблизить')}>+</button>
      <button onClick={() => z.zoomAt(1 / 1.6)} disabled={!z.zoomed} aria-label={tr('Отдалить')}>−</button>
      {z.zoomed && <button onClick={z.reset} aria-label={tr('Весь цех')}>⤢</button>}
      {onFull && <button onClick={onFull} aria-label={full ? tr('Свернуть') : tr('На весь экран')}>{full ? '✕' : '⛶'}</button>}
    </div>
    </div>
  )
}
