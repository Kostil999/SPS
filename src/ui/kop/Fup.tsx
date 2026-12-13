// FUP (Funktionsplan) view of the same networks: series = & box, parallel = >=1 box,
// timers and counters as boxes, coils as = / S / R boxes. Editing uses the same selection and slots as KOP.
import { tr } from '../../i18n'
import type { ReactNode } from 'react'
import { type Elem, type Network, type Out, type Plc, slotKey } from '../../engine'
import { type EditCtx, flowOf, opLabel, readBit, value } from './Kop'

interface Ctx {
  plc: Plc
  online: boolean
  edit?: EditCtx
  net: string
}

interface Src {
  node: ReactNode
  on: boolean
}

const sel = (c: Ctx, id: string) => (c.edit?.selected === id ? ' sel' : '') + (c.edit?.errors.has(id) ? ' err' : '')
const click = (c: Ctx, id: string) => c.edit ? (e: React.MouseEvent) => { e.stopPropagation(); c.edit!.onSelect(id, c.net) } : undefined

function Operand({ c, e }: { c: Ctx; e: Extract<Elem, { k: 'NO' | 'NC' | 'P' | 'N' }> }): Src {
  const { name, addr, bad } = opLabel(c.plc, e.op)
  const v = c.online && readBit(c.plc, e.op)
  const on = c.online && v !== (e.k === 'NC')
  if (e.k === 'P' || e.k === 'N') {
    const mem = opLabel(c.plc, e.mem)
    return {
      on: flowOf(c, e.id).out,
      node: (
        <div className={`f-node${sel(c, e.id)}`} onClick={click(c, e.id)} data-id={e.id}>
          <div className="f-inputs"><div className="f-inrow"><span className={`f-opname${bad ? ' bad' : ''}`}>{name}</span><span className={`f-wire${v ? ' on' : ''}`} /></div></div>
          <div className="f-box small"><div className="f-box-title">{e.k}</div><div className="f-box-sub">{mem.name}</div></div>
        </div>
      )
    }
  }
  return {
    on,
    node: (
      <div className={`f-operand${sel(c, e.id)}`} onClick={click(c, e.id)} data-id={e.id}>
        <span className={`f-opname${bad ? ' bad' : ''}`}>{name}<small>{addr}</small></span>
      </div>
    )
  }
}

/** One input row of a box: content, wire, optional negation bubble at the pin. */
function InRow({ src, neg, pin }: { src: Src; neg?: boolean; pin?: string }) {
  return (
    <div className="f-inrow">
      {src.node}
      <span className={`f-wire${src.on !== !!neg ? '' : ''}${(neg ? !src.on : src.on) ? ' on' : ''}`} />
      {neg && <span className="f-neg" />}
      {pin && <span className="f-pin">{pin}</span>}
    </div>
  )
}

function Gate({ c, title, rows, on, id, extra }: { c: Ctx; title: string; rows: ReactNode[]; on: boolean; id?: string; extra?: ReactNode }) {
  return (
    <div className={`f-node${id ? sel(c, id) : ''}`} onClick={id ? click(c, id) : undefined} data-id={id}>
      <div className="f-inputs">{rows}{extra}</div>
      <div className={`f-box${on ? ' on' : ''}`}><div className="f-box-title">{title}</div></div>
    </div>
  )
}

function SlotRow({ c, k }: { c: Ctx; k: string }) {
  if (c.edit?.armed !== 'elem') return null
  return (
    <div className="f-inrow">
      <button className="k-slot" data-slot={k} onClick={e => { e.stopPropagation(); c.edit!.onSlot(k) }} aria-label={tr('Вставить сюда')}><span>+</span></button>
      <span className="f-wire" />
    </div>
  )
}

const isInput = (e: Elem) => e.k === 'NO' || e.k === 'NC' || e.k === 'P' || e.k === 'N' || e.k === 'CMP' || e.k === 'PAR' || e.k === 'SER'

function inputSrc(c: Ctx, e: Elem, rail: boolean): { src: Src; neg: boolean } {
  if (e.k === 'NC') return { src: Operand({ c, e }), neg: true }
  if (e.k === 'NO' || e.k === 'P' || e.k === 'N') return { src: Operand({ c, e }), neg: false }
  if (e.k === 'CMP') {
    const f = flowOf(c, e.id)
    return {
      neg: false,
      src: {
        on: f.out || (c.online && f.in === false && false),
        node: (
          <Gate c={c} id={e.id} title={`CMP ${e.cmp}`} on={f.out} rows={[
            <div key="a" className="f-inrow"><code className="f-param">{e.a || '<??>'}</code><em className="f-val">{value(c, e.a)}</em><span className="f-wire" /><span className="f-pin">IN1</span></div>,
            <div key="b" className="f-inrow"><code className="f-param">{e.b || '<??>'}</code><em className="f-val">{value(c, e.b)}</em><span className="f-wire" /><span className="f-pin">IN2</span></div>
          ]} />
        )
      }
    }
  }
  if (e.k === 'PAR') {
    const rows = e.branches.map(b => {
      const s = serSrc(c, b.k === 'SER' ? b : { k: 'SER', id: b.id, items: [b] }, rail)
      return <InRow key={b.id} src={s} />
    })
    return { neg: false, src: { on: flowOf(c, e.id).out, node: <Gate c={c} title="≥1" rows={rows} on={flowOf(c, e.id).out} /> } }
  }
  if (e.k === 'SER') return { neg: false, src: serSrc(c, e, rail) }
  return { neg: false, src: { on: false, node: null } }
}

function processor(c: Ctx, e: Elem, input: Src): Src {
  const f = flowOf(c, e.id)
  const inRow = (pin: string) => <InRow key="in" src={input} pin={pin} />
  const param = (pin: string, op: string | undefined) => op === undefined ? null : (
    <div key={pin} className="f-inrow"><code className={`f-param${op ? '' : ' bad'}`}>{op || '<??>'}</code><em className="f-val">{value(c, op)}</em><span className="f-wire" /><span className="f-pin">{pin}</span></div>
  )
  switch (e.k) {
    case 'NOT': return { on: f.out, node: <Gate c={c} id={e.id} title="NOT" on={f.out} rows={[inRow('')]} /> }
    case 'TON': case 'TOF': case 'TP':
      return { on: f.out, node: <Gate c={c} id={e.id} title={`"${e.inst}" ${e.k}`} on={f.out} rows={[inRow('IN'), param('PT', e.pt)]} /> }
    case 'CTU':
      return { on: f.out, node: <Gate c={c} id={e.id} title={`"${e.inst}" CTU`} on={f.out} rows={[inRow('CU'), param('R', e.r ?? ''), param('PV', e.pv)]} /> }
    case 'CTD':
      return { on: f.out, node: <Gate c={c} id={e.id} title={`"${e.inst}" CTD`} on={f.out} rows={[inRow('CD'), param('LD', e.ld ?? ''), param('PV', e.pv)]} /> }
    default: return input
  }
}

function serSrc(c: Ctx, ser: Extract<Elem, { k: 'SER' }>, rail: boolean): Src {
  let rows: { src: Src; neg: boolean; key: string }[] = []
  let lastOn = c.online && rail
  const andOf = (extra: ReactNode): Src => {
    if (rows.length === 0 && !extra) return { on: c.online && rail, node: <span className="f-one">1</span> }
    if (rows.length === 1 && !rows[0].neg && !extra) return rows[0].src
    return { on: lastOn, node: <Gate c={c} title="&" on={lastOn} rows={rows.map(r => <InRow key={r.key} src={r.src} neg={r.neg} />)} extra={extra} /> }
  }
  for (const it of ser.items) {
    if (isInput(it)) {
      const { src, neg } = inputSrc(c, it, rail)
      rows.push({ src, neg, key: it.id })
      lastOn = flowOf(c, it.id).out
    } else {
      const cur = andOf(null)
      rows = [{ src: processor(c, it, cur), neg: false, key: it.id }]
      lastOn = flowOf(c, it.id).out
    }
  }
  return andOf(<SlotRow c={c} k={slotKey({ t: 'ser', ser: ser.id, index: ser.items.length })} />)
}

function OutBox({ c, o, input }: { c: Ctx; o: Out; input: boolean }) {
  const f = flowOf(c, o.id)
  const on = c.online && input
  const head = (title: string, op?: string) => {
    const l = op !== undefined ? opLabel(c.plc, op) : null
    return (
      <div className={`f-node out${sel(c, o.id)}`} onClick={click(c, o.id)} data-id={o.id}>
        <span className={`f-wire${on ? ' on' : ''}`} />
        <div className={`f-box${f.in && c.online ? ' on' : ''}`}>
          {l && <div className={`f-box-op${l.bad ? ' bad' : ''}`}>{l.name}</div>}
          <div className="f-box-title">{title}</div>
        </div>
      </div>
    )
  }
  switch (o.k) {
    case 'COIL': return head('=', o.op)
    case 'NCOIL': return head('/=', o.op)
    case 'S': return head('S', o.op)
    case 'R': return head('R', o.op)
    case 'MOVE': return head(`MOVE ${o.in || '<??>'} → ${o.out || '<??>'}`)
    case 'MATH': return head(`${o.fn} ${o.a || '<??>'}, ${o.b || '<??>'} → ${o.out || '<??>'}`)
    case 'CALL': return head(`"${o.block}"`)
  }
}

export function FupNetwork({ plc, online, edit, n }: { plc: Plc; online: boolean; edit?: EditCtx; n: Network }) {
  const c: Ctx = { plc, online, edit, net: n.id }
  const logic = n.logic.k === 'SER' ? serSrc(c, n.logic, true) : inputSrc(c, n.logic, true).src
  const on = flowOf(c, n.id).out
  return (
    <div className="f-net">
      <div className="f-logic">{logic.node}</div>
      <div className="f-outs">
        {n.outputs.map(o => <OutBox key={o.id} c={c} o={o} input={on} />)}
        {edit?.armed === 'out' && (
          <div className="f-node out">
            <span className="f-wire" />
            <button className="k-slot" data-slot={slotKey({ t: 'out', net: n.id, index: n.outputs.length })} onClick={e => { e.stopPropagation(); edit.onSlot(slotKey({ t: 'out', net: n.id, index: n.outputs.length })) }}><span>+</span></button>
          </div>
        )}
        {n.outputs.length === 0 && edit?.armed !== 'out' && <div className="f-node out"><span className="f-wire" /><div className="f-box missing"><div className="f-box-title">=</div></div></div>}
      </div>
    </div>
  )
}
