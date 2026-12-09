// KOP (Kontaktplan) view of a block with online status, like "Beobachten ein" in TIA Portal:
// green solid = power flows, blue dashed = no power.
import type { ReactNode } from 'react'
import { type Block, type Elem, type Flow, type Network, type Out, type Plc, formatAddress, formatValue } from '../engine'

interface Ctx {
  plc: Plc
  online: boolean
}

const flowOf = (c: Ctx, id: string): Flow => (c.online ? c.plc.flow.get(id) : undefined) ?? { in: false, out: false }

/** "Tag" and the absolute address under it, as TIA shows operands. */
function opLabel(c: Ctx, op: string): { name: string; addr: string } {
  try {
    const r = c.plc.syms.resolve(op)
    if (r.kind === 'mem') return { name: op.startsWith('%') ? op : `"${op.replace(/^"|"$/g, '')}"`, addr: op.startsWith('%') ? '' : formatAddress(r) }
    return { name: op, addr: '' }
  } catch {
    return { name: op || '<??.?>', addr: '' }
  }
}

function value(c: Ctx, op: string): string {
  if (!c.online) return ''
  try { return formatValue(c.plc.read(op), c.plc.typeOf(op)) } catch { return '' }
}

const Wire = ({ on, grow }: { on: boolean; grow?: boolean }) => <span className={`k-wire${on ? ' on' : ''}${grow ? ' grow' : ''}`} />

function Contact({ c, e }: { c: Ctx; e: Extract<Elem, { k: 'NO' | 'NC' | 'P' | 'N' }> }) {
  const f = flowOf(c, e.id)
  const { name, addr } = opLabel(c, e.op)
  const closed = c.online && (() => { try { return Boolean(c.plc.read(e.op)) !== (e.k === 'NC') } catch { return false } })()
  const mark = e.k === 'NC' ? '/' : e.k === 'P' ? 'P' : e.k === 'N' ? 'N' : ''
  return (
    <div className={`k-cell${closed ? ' closed' : ''}`} data-id={e.id}>
      <div className="k-op">{name}</div>
      <svg className="k-sym" viewBox="0 0 64 24" aria-hidden>
        <line x1="0" y1="12" x2="24" y2="12" className={f.in ? 'on' : ''} />
        <line x1="40" y1="12" x2="64" y2="12" className={f.out ? 'on' : ''} />
        <line x1="25" y1="1" x2="25" y2="23" className={`bar${closed ? ' on' : ''}`} />
        <line x1="39" y1="1" x2="39" y2="23" className={`bar${closed ? ' on' : ''}`} />
        {mark === '/' && <line x1="28" y1="22" x2="36" y2="2" className={`bar${closed ? ' on' : ''}`} />}
        {mark && mark !== '/' && <text x="32" y="17" textAnchor="middle" className="k-mark">{mark}</text>}
      </svg>
      <div className="k-addr">{addr}{e.k === 'P' || e.k === 'N' ? ` · ${opLabel(c, e.mem).name}` : ''}</div>
    </div>
  )
}

function Box({ c, id, title, inst, pins, outPin }: { c: Ctx; id: string; title: string; inst?: string; pins: [string, string | undefined][]; outPin?: string }) {
  const f = flowOf(c, id)
  return (
    <div className="k-cell k-boxcell" data-id={id}>
      {inst && <div className="k-op">"{inst}"</div>}
      <div className="k-boxrow">
        <Wire on={f.in} />
        <div className={`k-box${f.out ? ' on' : ''}`}>
          <div className="k-box-title">{title}</div>
          {pins.filter(p => p[1] !== undefined).map(([pin, op]) => (
            <div key={pin} className="k-pin"><span>{pin}</span><code>{op}</code><em>{value(c, op!)}</em></div>
          ))}
          {outPin && <div className="k-pin out"><span>{outPin}</span></div>}
        </div>
        <Wire on={f.out} />
      </div>
    </div>
  )
}

function ElemView({ c, e, pin }: { c: Ctx; e: Elem; pin: boolean }): ReactNode {
  switch (e.k) {
    case 'NO': case 'NC': case 'P': case 'N': return <Contact c={c} e={e} />
    case 'NOT': {
      const f = flowOf(c, e.id)
      return (
        <div className="k-cell" data-id={e.id}>
          <div className="k-op">&nbsp;</div>
          <svg className="k-sym" viewBox="0 0 64 24" aria-hidden>
            <line x1="0" y1="12" x2="20" y2="12" className={f.in ? 'on' : ''} />
            <line x1="44" y1="12" x2="64" y2="12" className={f.out ? 'on' : ''} />
            <rect x="20" y="3" width="24" height="18" className="k-notbox" />
            <text x="32" y="16" textAnchor="middle" className="k-mark small">NOT</text>
          </svg>
          <div className="k-addr" />
        </div>
      )
    }
    case 'CMP': return <Box c={c} id={e.id} title={`CMP ${e.cmp}`} pins={[['IN1', e.a], ['IN2', e.b]]} />
    case 'TON': case 'TOF': case 'TP': return <Box c={c} id={e.id} title={e.k} inst={e.inst} pins={[['PT', e.pt], ['ET', e.et ?? `${e.inst}.ET`]]} outPin="Q" />
    case 'CTU': return <Box c={c} id={e.id} title="CTU" inst={e.inst} pins={[['R', e.r], ['PV', e.pv], ['CV', e.cv ?? `${e.inst}.CV`]]} outPin="Q" />
    case 'CTD': return <Box c={c} id={e.id} title="CTD" inst={e.inst} pins={[['LD', e.ld], ['PV', e.pv], ['CV', e.cv ?? `${e.inst}.CV`]]} outPin="Q" />
    case 'SER':
      if (e.items.length === 0) return <Wire on={c.online && pin} />
      return (
        <div className="k-ser">
          {e.items.map(it => <ElemView key={it.id} c={c} e={it} pin={flowOf(c, it.id).in} />)}
        </div>
      )
    case 'PAR': {
      const f = flowOf(c, e.id)
      return (
        <div className="k-par">
          {e.branches.map((b, i) => {
            const bf = flowOf(c, b.id)
            const pos = e.branches.length === 1 ? 'only' : i === 0 ? 'first' : i === e.branches.length - 1 ? 'last' : 'mid'
            return (
              <div key={b.id} className={`k-br ${pos}${f.in ? ' lin' : ''}${f.out ? ' lout' : ''}`}>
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
  const { name, addr } = opLabel(c, o.op)
  const mark = o.k === 'NCOIL' ? '/' : o.k === 'S' ? 'S' : o.k === 'R' ? 'R' : ''
  const on = c.online && (() => { try { return Boolean(c.plc.read(o.op)) } catch { return false } })()
  return (
    <div className={`k-cell${on ? ' closed' : ''}`} data-id={o.id}>
      <div className="k-op">{name}</div>
      <svg className="k-sym" viewBox="0 0 64 24" aria-hidden>
        <line x1="0" y1="12" x2="22" y2="12" className={f.in ? 'on' : ''} />
        <path d="M27 2 Q20 12 27 22" className={`arc${on ? ' on' : ''}`} />
        <path d="M37 2 Q44 12 37 22" className={`arc${on ? ' on' : ''}`} />
        {mark === '/' && <line x1="28" y1="20" x2="36" y2="4" className={`bar${on ? ' on' : ''}`} />}
        {mark && mark !== '/' && <text x="32" y="17" textAnchor="middle" className="k-mark">{mark}</text>}
      </svg>
      <div className="k-addr">{addr}</div>
    </div>
  )
}

function OutView({ c, o }: { c: Ctx; o: Out }) {
  switch (o.k) {
    case 'COIL': case 'NCOIL': case 'S': case 'R': return <Coil c={c} o={o} />
    case 'MOVE': return <Box c={c} id={o.id} title="MOVE" pins={[['IN', o.in], ['OUT1', o.out]]} outPin="ENO" />
    case 'MATH': return <Box c={c} id={o.id} title={o.fn} pins={[['IN1', o.a], ['IN2', o.b], ['OUT', o.out]]} outPin="ENO" />
    case 'CALL': return <Box c={c} id={o.id} title={`"${o.block}"`} pins={[]} outPin="ENO" />
  }
}

function NetworkView({ c, n, index }: { c: Ctx; n: Network; index: number }) {
  const f = flowOf(c, n.id)
  const outs = n.outputs
  return (
    <div className="k-net">
      <div className="k-net-head">
        <b>Сеть {index + 1}:</b> {n.title}
      </div>
      <div className="k-rung-scroll">
        <div className="k-rung">
          <span className={`k-rail${c.online ? ' on' : ''}`} />
          <ElemView c={c} e={n.logic} pin={c.online} />
          <Wire on={f.out} grow />
          {outs.length === 1 ? <OutView c={c} o={outs[0]} /> : (
            <div className="k-par">
              {outs.map((o, i) => (
                <div key={o.id} className={`k-br ${i === 0 ? 'first' : i === outs.length - 1 ? 'last' : 'mid'}${f.out ? ' lin' : ''}`}>
                  <OutView c={c} o={o} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function KopView({ block, plc, online }: { block: Block; plc: Plc; online: boolean }) {
  const c: Ctx = { plc, online }
  return (
    <div className={`kop${online ? ' online' : ''}`}>
      <div className="kop-head">
        <span>{block.kind}{block.number} "{block.name}"</span>
        <span className="kop-lang">{block.lang}</span>
      </div>
      {block.networks.map((n, i) => <NetworkView key={n.id} c={c} n={n} index={i} />)}
    </div>
  )
}
