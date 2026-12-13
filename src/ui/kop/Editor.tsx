// Program editor for KOP and FUP: networks, palette with drag and drop (or tap, then tap a + slot),
// property sheet for the selected element, undo.
import { tr } from '../../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type Block, type CompileError, type Elem, type Network, type Out, type PaletteKind, type Plc, type Project,
  addBranch, emptyNetwork, findElem, findOut, insertAt, isOutKind, makeElem, parseSlot, remove, replace, slotKey, updateBlock
} from '../../engine'
import { FupNetwork } from './Fup'
import { type EditCtx, NetworkView } from './Kop'
import { PaletteIcon } from './icons'
import { TagField } from './TagField'

export const ALL_KINDS: PaletteKind[] = ['NO', 'NC', 'P', 'N', 'NOT', 'COIL', 'NCOIL', 'S', 'R', 'TON', 'TOF', 'TP', 'CTU', 'CTD', 'CMP', 'MOVE', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD']

const KIND_NAME: Record<PaletteKind, string> = {
  NO: tr('Контакт НО'), NC: tr('Контакт НЗ'), P: tr('Фронт P'), N: tr('Фронт N'), NOT: 'NOT', COIL: tr('Катушка'), NCOIL: tr('Катушка /'),
  S: 'Set', R: 'Reset', TON: 'TON', TOF: 'TOF', TP: 'TP', CTU: 'CTU', CTD: 'CTD', CMP: tr('Сравнение'), MOVE: 'MOVE',
  ADD: 'ADD', SUB: 'SUB', MUL: 'MUL', DIV: 'DIV', MOD: 'MOD'
}

interface Props {
  project: Project
  onChange(p: Project): void
  /** CPU with the current program loaded for labels; with online the one in RUN */
  plc: Plc
  online: boolean
  errors: CompileError[]
  palette?: PaletteKind[]
  view: 'KOP' | 'FUP'
  onView(v: 'KOP' | 'FUP'): void
  blockName?: string
}

interface Drag { kind: PaletteKind; x: number; y: number; sx: number; sy: number; active: boolean; mouse: boolean }

export function Editor({ project, onChange, plc, online, errors, palette = ALL_KINDS, view, onView, blockName = 'Main' }: Props) {
  const block = project.blocks.find(b => b.name === blockName) ?? project.blocks[0]
  const [selected, setSelected] = useState<{ net: string; id: string | null } | null>(null)
  const [armed, setArmed] = useState<PaletteKind | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [hoverSlot, setHoverSlot] = useState<string | null>(null)
  const undo = useRef<Project[]>([])

  const commit = (p: Project) => {
    undo.current.push(project)
    if (undo.current.length > 60) undo.current.shift()
    onChange(p)
  }
  const setBlock = (f: (b: Block) => Block) => commit(updateBlock(project, block.name, f))
  const setNet = (netId: string, f: (n: Network) => Network) => setBlock(b => ({ ...b, networks: b.networks.map(n => (n.id === netId ? f(n) : n)) }))

  const errIds = useMemo(() => new Set(errors.filter(e => e.elem).map(e => e.elem!)), [errors])

  const insert = (key: string, kind: PaletteKind) => {
    const slot = parseSlot(key)
    if (!slot) return
    const item = makeElem(kind, project)
    const net = slot.t === 'out' ? block.networks.find(n => n.id === slot.net) : block.networks.find(n => findElem(n, slot.ser))
    if (!net) return
    setNet(net.id, n => insertAt(n, slot, item))
    setSelected({ net: net.id, id: item.id })
    setArmed(null)
  }

  const edit: EditCtx = {
    selected: selected?.id ?? null,
    armed: drag?.active ? (isOutKind(drag.kind) ? 'out' : 'elem') : armed ? (isOutKind(armed) ? 'out' : 'elem') : null,
    errors: errIds,
    onSelect: (id, net) => { setSelected({ net, id }); setArmed(null) },
    onSlot: key => { if (armed) insert(key, armed) }
  }

  // drag from the palette with a finger or the mouse
  useEffect(() => {
    if (!drag) return
    const move = (e: PointerEvent) => {
      const dx = e.clientX - drag.sx
      const dy = e.clientY - drag.sy
      let active = drag.active
      if (!active && (drag.mouse ? Math.hypot(dx, dy) > 6 : dy < -12 && Math.abs(dy) > Math.abs(dx))) active = true
      if (active) {
        e.preventDefault()
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]') as HTMLElement | null
        setHoverSlot(el?.dataset.slot ?? null)
      }
      setDrag({ ...drag, x: e.clientX, y: e.clientY, active })
    }
    const up = (e: PointerEvent) => {
      if (drag.active) {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]') as HTMLElement | null
        if (el?.dataset.slot) insert(el.dataset.slot, drag.kind)
      } else {
        setArmed(a => (a === drag.kind ? null : drag.kind))
        setSelected(null)
      }
      setDrag(null)
      setHoverSlot(null)
    }
    const cancel = () => { setDrag(null); setHoverSlot(null) }
    addEventListener('pointermove', move, { passive: false })
    addEventListener('pointerup', up)
    addEventListener('pointercancel', cancel)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', cancel)
    }
  })

  useEffect(() => {
    document.querySelectorAll('.k-slot.hover').forEach(x => x.classList.remove('hover'))
    if (hoverSlot) document.querySelector(`[data-slot="${hoverSlot}"]`)?.classList.add('hover')
  }, [hoverSlot])

  const selNet = selected ? block.networks.find(n => n.id === selected.net) : undefined
  const selItem: Elem | Out | undefined = selNet && selected?.id ? (findOut(selNet, selected.id) ?? findElem(selNet, selected.id)?.elem) : undefined

  return (
    <div className={`editor${online ? ' online' : ''}`} onClick={() => setSelected(null)}>
      <div className="ed-head" onClick={e => e.stopPropagation()}>
        <div className="seg">
          <button className={view === 'KOP' ? 'on' : ''} onClick={() => onView('KOP')}>KOP</button>
          <button className={view === 'FUP' ? 'on' : ''} onClick={() => onView('FUP')}>FUP</button>
        </div>
        <span className="ed-block">{block.kind}{block.number} "{block.name}"</span>
        <button className="ed-btn" disabled={!undo.current.length} onClick={() => { const p = undo.current.pop(); if (p) onChange(p) }} aria-label={tr('Отменить')}>↶</button>
      </div>

      {block.networks.map((n, i) => {
        const netErr = errors.filter(e => e.network === n.id)
        const isSel = selected?.net === n.id
        return (
          <div key={n.id} className={`k-net${isSel ? ' sel' : ''}`}>
            <div className="k-net-head" onClick={e => { e.stopPropagation(); setSelected({ net: n.id, id: null }) }}>
              <b>{tr('Сеть {n}:', { n: i + 1 })}</b>
              {isSel && !selected?.id ? (
                <input className="net-title" value={n.title ?? ''} placeholder={tr('Комментарий к сети')} onClick={e => e.stopPropagation()}
                  onChange={e => setNet(n.id, x => ({ ...x, title: e.target.value }))} />
              ) : <span className="net-title-text">{n.title}</span>}
              {isSel && !selected?.id && (
                <button className="ed-btn danger" onClick={e => { e.stopPropagation(); setBlock(b => ({ ...b, networks: b.networks.filter(x => x.id !== n.id) })); setSelected(null) }}>{tr('Удалить сеть')}</button>
              )}
            </div>
            <div className="k-rung-scroll">
              {view === 'KOP' ? <NetworkView plc={plc} online={online} edit={edit} n={n} /> : <FupNetwork plc={plc} online={online} edit={edit} n={n} />}
            </div>
            {netErr.length > 0 && !online && <div className="net-err">{netErr[0].message}</div>}
          </div>
        )
      })}
      <button className="add-net" onClick={e => { e.stopPropagation(); const n = emptyNetwork(); setBlock(b => ({ ...b, networks: [...b.networks, n] })); setSelected({ net: n.id, id: null }) }}>{tr('+ Сеть')}</button>

      {selItem && selNet && (
        <Props_ item={selItem} project={project} plc={plc}
          onChange={x => setNet(selNet.id, n => replace(n, selItem.id, x))}
          onDelete={() => { setNet(selNet.id, n => remove(n, selItem.id)); setSelected({ net: selNet.id, id: null }) }}
          onBranch={selItem.k !== 'SER' && selItem.k !== 'PAR' && !isOutItem(selItem) ? () => {
            const r = addBranch(selNet, selItem.id)
            setNet(selNet.id, () => r.net)
            setSelected(null)
            setArmed('NO')
            // show the new empty branch: on a phone it can sit below the visible part of the panel
            const key = slotKey({ t: 'ser', ser: r.newSer, index: 0 })
            setTimeout(() => document.querySelector(`[data-slot="${key}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
          } : undefined}
          onClose={() => setSelected(null)}
        />
      )}

      <div className="palette" onClick={e => e.stopPropagation()}>
        <div className="palette-hint">{armed ? `${KIND_NAME[armed]}: ${tr('нажми на + в ступени')}` : tr('Перетащи вверх на ступень или нажми и выбери +')}</div>
        <div className="palette-strip">
          {palette.map(k => (
            <button key={k} className={`pal-item${armed === k ? ' on' : ''}${isOutKind(k) ? ' out' : ''}`}
              onPointerDown={e => { if (e.button === 0) setDrag({ kind: k, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, active: false, mouse: e.pointerType === 'mouse' }) }}
              onContextMenu={e => e.preventDefault()}
              aria-label={KIND_NAME[k]}>
              <PaletteIcon kind={k} />
              <span>{KIND_NAME[k]}</span>
            </button>
          ))}
        </div>
      </div>
      {drag?.active && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <PaletteIcon kind={drag.kind} />
        </div>
      )}
    </div>
  )
}

const isOutItem = (x: Elem | Out): x is Out => ['COIL', 'NCOIL', 'S', 'R', 'MOVE', 'MATH', 'CALL'].includes(x.k)

function Props_({ item, project, plc, onChange, onDelete, onBranch, onClose }: {
  item: Elem | Out
  project: Project
  plc: Plc
  onChange(x: Elem | Out): void
  onDelete(): void
  onBranch?: () => void
  onClose(): void
}) {
  const f = (label: string, key: string, kind: 'bool' | 'num' | 'time' | 'any', write = false) => (
    <TagField key={key} label={label} value={String((item as unknown as Record<string, string>)[key] ?? '')} kind={kind} write={write}
      project={project} plc={plc} onChange={v => onChange({ ...item, [key]: v } as Elem | Out)} />
  )
  const kindSwitch = (kinds: string[]) => (
    <div className="seg small">
      {kinds.map(k => (
        <button key={k} className={item.k === k ? 'on' : ''} onClick={() => {
          const base = { ...item, k } as Record<string, unknown>
          if ((k === 'P' || k === 'N') && !('mem' in base)) base.mem = ''
          onChange(base as unknown as Elem | Out)
        }}>{k === 'NO' ? '| |' : k === 'NC' ? '|/|' : k === 'COIL' ? '( )' : k === 'NCOIL' ? '(/)' : k}</button>
      ))}
    </div>
  )
  let body: React.ReactNode = null
  switch (item.k) {
    case 'NO': case 'NC': body = <>{kindSwitch(['NO', 'NC', 'P', 'N'])}{f(tr('Операнд'), 'op', 'bool')}</>; break
    case 'P': case 'N': body = <>{kindSwitch(['NO', 'NC', 'P', 'N'])}{f(tr('Операнд'), 'op', 'bool')}{f(tr('Память фронта (меркер)'), 'mem', 'bool', true)}</>; break
    case 'COIL': case 'NCOIL': case 'S': case 'R': body = <>{kindSwitch(['COIL', 'NCOIL', 'S', 'R'])}{f(tr('Операнд'), 'op', 'bool', true)}</>; break
    case 'CMP': body = (
      <>
        <div className="seg small">{(['==', '<>', '>', '<', '>=', '<='] as const).map(o => <button key={o} className={item.cmp === o ? 'on' : ''} onClick={() => onChange({ ...item, cmp: o })}>{o}</button>)}</div>
        {f('IN1', 'a', 'num')}{f('IN2', 'b', 'num')}
      </>
    ); break
    case 'TON': case 'TOF': case 'TP': body = (
      <>
        {kindSwitch(['TON', 'TOF', 'TP'])}
        <label className="field"><span>{tr('Экземпляр (IEC_TIMER)')}</span><input value={item.inst} onChange={e => onChange({ ...item, inst: e.target.value.replace(/"/g, '') })} /></label>
        {f(tr('PT: время'), 'pt', 'time')}
      </>
    ); break
    case 'CTU': body = (
      <>
        <label className="field"><span>{tr('Экземпляр (IEC_COUNTER)')}</span><input value={item.inst} onChange={e => onChange({ ...item, inst: e.target.value.replace(/"/g, '') })} /></label>
        {f(tr('PV: сколько считать'), 'pv', 'num')}{f(tr('R: сброс (необязательно)'), 'r', 'bool')}{f(tr('CV: куда писать счёт (необязательно)'), 'cv', 'num', true)}
      </>
    ); break
    case 'CTD': body = (
      <>
        <label className="field"><span>{tr('Экземпляр (IEC_COUNTER)')}</span><input value={item.inst} onChange={e => onChange({ ...item, inst: e.target.value.replace(/"/g, '') })} /></label>
        {f(tr('PV: начальное значение'), 'pv', 'num')}{f(tr('LD: загрузить PV (необязательно)'), 'ld', 'bool')}{f(tr('CV: куда писать счёт (необязательно)'), 'cv', 'num', true)}
      </>
    ); break
    case 'MOVE': body = <>{f(tr('IN: что'), 'in', 'any')}{f(tr('OUT1: куда'), 'out', 'any', true)}</>; break
    case 'MATH': body = (
      <>
        <div className="seg small">{(['ADD', 'SUB', 'MUL', 'DIV', 'MOD'] as const).map(o => <button key={o} className={item.fn === o ? 'on' : ''} onClick={() => onChange({ ...item, fn: o })}>{o}</button>)}</div>
        {f('IN1', 'a', 'num')}{f('IN2', 'b', 'num')}{f(tr('OUT: результат'), 'out', 'num', true)}
      </>
    ); break
    default: body = null
  }
  return (
    <div className="props" onClick={e => e.stopPropagation()}>
      <div className="props-head">
        <b>{item.k === 'COIL' ? tr('Катушка') : item.k === 'NO' ? tr('Контакт НО') : item.k === 'NC' ? tr('Контакт НЗ') : item.k === 'MATH' ? item.fn : item.k}</b>
        <button className="ed-btn" onClick={onClose} aria-label={tr('Закрыть')}>✕</button>
      </div>
      {body}
      <div className="props-actions">
        {onBranch && <button className="ed-btn" onClick={onBranch}>{tr('Ветвь ИЛИ')}</button>}
        <button className="ed-btn danger" onClick={onDelete}>{tr('Удалить')}</button>
      </div>
    </div>
  )
}
