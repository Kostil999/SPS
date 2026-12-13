// KOP (Kontaktplan) view and editor. Online status like "Beobachten ein" in TIA Portal:
// green solid = power flows, blue dashed = no power. In edit mode elements can be selected
// and the + slots accept new elements from the palette.
import { tr } from '../../i18n'
import type { ReactNode } from 'react'
import { type Block, type Elem, type Flow, type Network, type Out, type Plc, formatAddress, formatValue, slotKey } from '../../engine'

export interface EditCtx {
  selected: string | null
  /** what kind of element is armed in the palette: shows the slots */
  armed: 'elem' | 'out' | null
  errors: Set<string>
  onSelect(id: string | null, net: string): void
  onSlot(key: string): void
}

interface Ctx {
  plc: Plc
  online: boolean
  edit?: EditCtx
  net: string
}

export const flowOf = (c: { plc: Plc; online: boolean }, id: string): Flow => (c.online ? c.plc.flow.get(id) : undefined) ?? { in: false, out: false }

export function opLabel(plc: Plc, op: string): { name: string; addr: string; bad: boolean } {
  if (!op) return { name: '<??.?>', addr: '', bad: true }
  try {
    const r = plc.syms.resolve(op)
    if (r.kind === 'mem') {
      return op.startsWith('%') ? { name: op, addr: '', bad: false } : { name: `"${op.replace(/^"|"$/g, '')}"`, addr: formatAddress(r), bad: false }
    }
    return { name: op, addr: '', bad: false }
  } catch {
    return { name: op, addr: '?', bad: true }
  }
}

export function value(c: { plc: Plc; online: boolean }, op: string | undefined): string {
  if (!c.online || !op) return ''
  try { return formatValue(c.plc.read(op), c.plc.typeOf(op)) } catch { return '' }
}

export const readBit = (plc: Plc, op: string) => { try { return Boolean(plc.read(op)) } catch { return false } }

const Wire = ({ on, grow }: { on: boolean; grow?: boolean }) => <span className={`k-wire${on ? ' on' : ''}${grow ? ' grow' : ''}`} />

function Slot({ c, k, kind }: { c: Ctx; k: string; kind: 'elem' | 'out' }) {
  if (!c.edit || c.edit.armed !== kind) return null
  return (
    <button className="k-slot" data-slot={k} onClick={e => { e.stopPropagation(); c.edit!.onSlot(k) }} aria-label={tr('Вставить сюда')}>
      <span>+</span>
    </button>
  )
}

function cellProps(c: Ctx, id: string, extra = '') {
  const sel = c.edit?.selected === id
  const err = c.edit?.errors.has(id)
  return {
    className: `k-cell${extra}${sel ? ' sel' : ''}${err ? ' err' : ''}`,
    'data-id': id,
    onClick: c.edit ? (e: React.MouseEvent) => { e.stopPropagation(); c.edit!.onSelect(id, c.net) } : undefined
  }
}

function Contact({ c, e }: { c: Ctx; e: Extract<Elem, { k: 'NO' | 'NC' | 'P' | 'N' }> }) {
  const f = flowOf(c, e.id)
  const { name, addr, bad } = opLabel(c.plc, e.op)
  const closed = c.online && readBit(c.plc, e.op) !== (e.k === 'NC')
  const mark = e.k === 'NC' ? '/' : e.k === 'P' ? 'P' : e.k === 'N' ? 'N' : ''
  const mem = e.k === 'P' || e.k === 'N' ? opLabel(c.plc, e.mem) : null
  return (
    <div {...cellProps(c, e.id, closed ? ' closed' : '')}>
      <div className={`k-op${bad ? ' bad' : ''}`}>{name}</div>
      <svg className="k-sym" viewBox="0 0 92 26" aria-hidden>
        <line x1="0" y1="13" x2="38" y2="13" className={f.in ? 'on' : ''} />
        <line x1="54" y1="13" x2="92" y2="13" className={f.out ? 'on' : ''} />
        <line x1="39" y1="1" x2="39" y2="25" className={`bar${closed ? ' on' : ''}`} />
        <line x1="53" y1="1" x2="53" y2="25" className={`bar${closed ? ' on' : ''}`} />
        {mark === '/' && <line x1="42" y1="24" x2="50" y2="2" className={`bar${closed ? ' on' : ''}`} />}
        {mark && mark !== '/' && <text x="46" y="18" textAnchor="middle" className="k-mark">{mark}</text>}
      </svg>
      <div className="k-addr">{mem ? <span className={mem.bad ? 'bad' : ''}>{mem.name}</span> : addr}</div>
    </div>
  )
}

function Box({ c, id, title, inst, pins, outPin, isOut }: { c: Ctx; id: string; title: string; inst?: string; pins: [string, string | undefined][]; outPin?: string; isOut?: boolean }) {
  const f = flowOf(c, id)
  const p = cellProps(c, id, ' k-boxcell')
  return (
    <div {...p}>
      <div className="k-op">{inst ? `"${inst}"` : ' '}</div>
      <div className="k-boxrow">
        <Wire on={f.in} />
        <div className={`k-box${(isOut ? f.in : f.out) ? ' on' : ''}`}>
          <div className="k-box-title">{title}</div>
          {pins.filter(x => x[1] !== undefined).map(([pin, op]) => (
            <div key={pin} className="k-pin">
              <span>{pin}</span>
              <code className={op ? '' : 'bad'}>{op || '<??>'}</code>
              <em>{value(c, op)}</em>
            </div>
          ))}
          {outPin && <div className="k-pin out"><span>{outPin}</span></div>}
        </div>
        {!isOut && <Wire on={f.out} />}
      </div>
    </div>
  )
}

function SerView({ c, e, pin }: { c: Ctx; e: Extract<Elem, { k: 'SER' }>; pin: boolean }) {
  if (e.items.length === 0) {
    return (
      <div className="k-ser empty">
        <Wire on={c.online && pin} />
        <Slot c={c} k={slotKey({ t: 'ser', ser: e.id, index: 0 })} kind="elem" />
        <Wire on={c.online && pin} />
      </div>
    )
  }
  const parts: ReactNode[] = []
  e.items.forEach((it, i) => {
    parts.push(<Slot key={`s${i}`} c={c} k={slotKey({ t: 'ser', ser: e.id, index: i })} kind="elem" />)
    parts.push(<ElemView key={it.id} c={c} e={it} pin={flowOf(c, it.id).in} />)
  })
  parts.push(<Slot key="end" c={c} k={slotKey({ t: 'ser', ser: e.id, index: e.items.length })} kind="elem" />)
  return <div className="k-ser">{parts}</div>
}

function ElemView({ c, e, pin }: { c: Ctx; e: Elem; pin: boolean }): ReactNode {
  switch (e.k) {
    case 'NO': case 'NC': case 'P': case 'N': return <Contact c={c} e={e} />
    case 'NOT': {
      const f = flowOf(c, e.id)
      return (
        <div {...cellProps(c, e.id)}>
          <div className="k-op">&nbsp;</div>
          <svg className="k-sym" viewBox="0 0 92 26" aria-hidden>
            <line x1="0" y1="13" x2="32" y2="13" className={f.in ? 'on' : ''} />
            <line x1="60" y1="13" x2="92" y2="13" className={f.out ? 'on' : ''} />
            <rect x="32" y="3" width="28" height="20" className="k-notbox" />
            <text x="46" y="17" textAnchor="middle" className="k-mark small">NOT</text>
          </svg>
          <div className="k-addr" />
        </div>
      )
    }
    case 'CMP': return <Box c={c} id={e.id} title={`CMP ${e.cmp}`} pins={[['IN1', e.a], ['IN2', e.b]]} />
    case 'TON': case 'TOF': case 'TP': return <Box c={c} id={e.id} title={e.k} inst={e.inst} pins={[['PT', e.pt], ['ET', e.et ?? `"${e.inst}".ET`]]} outPin="Q" />
    case 'CTU': return <Box c={c} id={e.id} title="CTU" inst={e.inst} pins={[['R', e.r ?? ''], ['PV', e.pv], ['CV', e.cv ?? `"${e.inst}".CV`]]} outPin="Q" />
    case 'CTD': return <Box c={c} id={e.id} title="CTD" inst={e.inst} pins={[['LD', e.ld ?? ''], ['PV', e.pv], ['CV', e.cv ?? `"${e.inst}".CV`]]} outPin="Q" />
    case 'SER': return <SerView c={c} e={e} pin={pin} />
    case 'PAR': {
      const f = flowOf(c, e.id)
      return (
        <div className="k-par">
          {e.branches.map((b, i) => {
            const bf = flowOf(c, b.id)
            const pos = e.branches.length === 1 ? 'only' : i === 0 ? 'first' : i === e.branches.length - 1 ? 'last' : 'mid'
            return (
              <div key={b.id} className={`k-br ${pos}${f.in ? ' lin' : ''}${bf.out ? ' lout' : ''}`}>
                <ElemView c={c} e={b} pin={f.in} />
                <Wire on={bf.out} grow />
              </div>
            )
          })}
        </div>
      )
    }
  }
}

function Coil({ c, o }: { c: Ctx; o: Extract<Out, { k: 'COIL' | 'NCOIL' | 'S' | 'R' }> }) {
  const f = flowOf(c, o.id)
  const { name, addr, bad } = opLabel(c.plc, o.op)
  const mark = o.k === 'NCOIL' ? '/' : o.k === 'S' ? 'S' : o.k === 'R' ? 'R' : ''
  const on = c.online && readBit(c.plc, o.op)
  return (
    <div {...cellProps(c, o.id, on ? ' closed' : '')}>
      <div className={`k-op${bad ? ' bad' : ''}`}>{name}</div>
      <svg className="k-sym" viewBox="0 0 92 26" aria-hidden>
        <line x1="0" y1="13" x2="36" y2="13" className={f.in ? 'on' : ''} />
        <path d="M41 2 Q34 13 41 24" className={`arc${on ? ' on' : ''}`} />
        <path d="M51 2 Q58 13 51 24" className={`arc${on ? ' on' : ''}`} />
        {mark === '/' && <line x1="42" y1="21" x2="50" y2="5" className={`bar${on ? ' on' : ''}`} />}
        {mark && mark !== '/' && <text x="46" y="18" textAnchor="middle" className="k-mark">{mark}</text>}
      </svg>
      <div className="k-addr">{addr}</div>
    </div>
  )
}

function OutView({ c, o }: { c: Ctx; o: Out }) {
  switch (o.k) {
    case 'COIL': case 'NCOIL': case 'S': case 'R': return <Coil c={c} o={o} />
    case 'MOVE': return <Box c={c} id={o.id} title="MOVE" pins={[['IN', o.in], ['OUT1', o.out]]} outPin="ENO" isOut />
    case 'MATH': return <Box c={c} id={o.id} title={o.fn} pins={[['IN1', o.a], ['IN2', o.b], ['OUT', o.out]]} outPin="ENO" isOut />
    case 'CALL': return <Box c={c} id={o.id} title={`"${o.block}"`} pins={[]} outPin="ENO" isOut />
  }
}

export function NetworkView({ plc, online, edit, n }: { plc: Plc; online: boolean; edit?: EditCtx; n: Network }) {
  const c: Ctx = { plc, online, edit, net: n.id }
  const f = flowOf(c, n.id)
  const outs = n.outputs
  const outSlots = c.edit?.armed === 'out'
  const rows: ReactNode[] = outs.map(o => <OutView key={o.id} c={c} o={o} />)
  if (outSlots) rows.push(<Slot key="slot" c={c} k={slotKey({ t: 'out', net: n.id, index: outs.length })} kind="out" />)
  else if (outs.length === 0) {
    rows.push(
      <div key="empty" className="k-cell k-missing">
        <div className="k-op">&nbsp;</div>
        <svg className="k-sym" viewBox="0 0 92 26"><path d="M41 2 Q34 13 41 24" className="arc" /><path d="M51 2 Q58 13 51 24" className="arc" /></svg>
        <div className="k-addr">{tr('катушка')}</div>
      </div>
    )
  }
  return (
    <div className="k-rung">
      <span className={`k-rail${online ? ' on' : ''}`} />
      <ElemView c={c} e={n.logic} pin={online} />
      <Wire on={f.out} grow />
      {rows.length === 1 ? rows[0] : (
        <div className="k-par">
          {rows.map((r, i) => (
            <div key={i} className={`k-br ${i === 0 ? 'first' : i === rows.length - 1 ? 'last' : 'mid'}${f.out ? ' lin' : ''} outs`}>
              <Wire on={f.out} />
              {r}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Read-only view of a block (examples in lessons). */
export function KopView({ block, plc, online, title }: { block: Block; plc: Plc; online: boolean; title?: string }) {
  return (
    <div className={`kop${online ? ' online' : ''}`}>
      {title !== '' && (
        <div className="kop-head">
          <span>{title ?? `${block.kind}${block.number} "${block.name}"`}</span>
          <span className="kop-lang">KOP</span>
        </div>
      )}
      {block.networks.map((n, i) => (
        <div className="k-net" key={n.id}>
          <div className="k-net-head"><b>{tr('Сеть {n}:', { n: i + 1 })}</b> {n.title}</div>
          <div className="k-rung-scroll"><NetworkView plc={plc} online={online} n={n} /></div>
        </div>
      ))}
    </div>
  )
}
