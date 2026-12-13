// TIA Portal simulation: the hall project opened the way it is on the shop floor PC.
// Portalansicht (start view) and Projektansicht with project tree, editors, task cards, inspector window,
// and the real workflow: Übersetzen, Simulation starten (PLCSIM), Laden in Gerät, Online verbinden, Beobachten.
// Same project as the Halle sandbox, so the program is shared between both views.
import { tr } from '../i18n'
import { useEffect, useMemo, useState } from 'react'
import { Plc, type Project, withInstances } from '../engine'
import { HALLE_LANES, HALLE_STATIONS } from '../content/halle'
import { makeMachine } from '../content/machines'
import { startProject } from '../game/projects'
import { Simulation } from '../sim/simulation'
import { ButtonPanel } from './Controls'
import { HALLE_KEY, HalleInfo, halleStart } from './HalleScreen'
import { IoPanel } from './IoPanel'
import { Editor } from './kop/Editor'
import { go } from './nav'
import { LineScene } from './scenes/LineScene'
import { SclEditor } from './SclEditor'
import { setProgress, useProgress } from './store'
import { TagTable } from './TagTable'
import { useSimLoop } from './useSim'
import { ZoomScene } from './ZoomScene'

type Tab = 'main' | 'tags' | 'watch' | 'hw' | 'diag' | 'hmi' | 'net'
type Pane = 'tree' | 'work' | 'cards' | 'insp'
type Lang = 'KOP' | 'SCL'

const TAB_TITLE: Record<Tab, string> = {
  main: 'Main [OB1]',
  tags: 'Standard-Variablentabelle',
  watch: 'Beobachtungstabelle_1',
  hw: 'PLC_1 Gerätekonfiguration',
  diag: 'PLC_1 Online & Diagnose',
  hmi: 'HMI_1 Übersicht Halle',
  net: 'Geräte & Netze'
}

interface Msg { t: string; kind: 'ok' | 'warn' | 'err' | 'info'; text: string }

const now = () => new Date().toLocaleTimeString('de-DE')

export function TiaScreen() {
  const p = useProgress()
  const [view, setView] = useState<'portal' | 'project'>('portal')
  const [lang, setLang] = useState<Lang>(() => (p.code[HALLE_KEY('KOP')] && !p.code[HALLE_KEY('SCL')] ? 'KOP' : 'SCL'))
  const key = HALLE_KEY(lang)
  const project: Project = p.code[key] ?? halleStart(lang)
  const save = (x: Project) => setProgress(q => ({ ...q, code: { ...q.code, [key]: x } }))
  const fixed = useMemo(() => new Set(startProject(makeMachine('halle'), {}).tags.map(t => t.name)), [])

  const line = useMemo(() => makeMachine('halle'), [])
  const runPlc = useMemo(() => new Plc({ tags: [], dbs: [], instances: [], blocks: [] }), [])
  const sim = useMemo(() => { const s = new Simulation(runPlc, line); s.running = false; return s }, [runPlc, line])
  const redraw = useSimLoop(sim)

  const [tabs, setTabs] = useState<Tab[]>(['main'])
  const [tab, setTab] = useState<Tab>('main')
  const [pane, setPane] = useState<Pane>('work')
  const [plcsim, setPlcsim] = useState(false)
  const [online, setOnline] = useState(false)
  const [monitor, setMonitor] = useState(false)
  const [compiled, setCompiled] = useState<Project | null>(null)
  const [loaded, setLoaded] = useState<Project | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [insp, setInsp] = useState<'props' | 'info' | 'diag'>('info')
  const [kopView, setKopView] = useState<'KOP' | 'FUP'>('KOP')
  const [menu, setMenu] = useState<string | null>(null)
  const [watch, setWatch] = useState<string[]>(['Betrieb', 'TC_Schritt', 'TC_Ziel', 'TC_Position', 'TC_in_Position', 'Art_2142', 'Y_Pusher_2142', 'P4116_voll'])
  const [cardTab, setCardTab] = useState<'test' | 'instr' | 'help'>('test')

  const full = useMemo(() => withInstances(project), [project])
  const labelPlc = useMemo(() => new Plc(full), [full])
  const same = loaded === project
  const watching = online && monitor && runPlc.mode === 'RUN'
  const log = (kind: Msg['kind'], text: string) => setMsgs(m => [{ t: now(), kind, text }, ...m].slice(0, 80))

  useEffect(() => { runPlc.cycleMs = p.settings.cycleMs }, [p.settings.cycleMs, runPlc])

  const open = (t: Tab) => {
    setTabs(ts => (ts.includes(t) ? ts : [...ts, t]))
    setTab(t)
    setPane('work')
    setView('project')
  }
  const close = (t: Tab) => {
    const rest = tabs.filter(x => x !== t)
    setTabs(rest)
    if (tab === t) setTab(rest[rest.length - 1] ?? 'main')
  }

  // ---------- workflow
  const compile = (): boolean => {
    const errs = labelPlc.errors
    setInsp('info')
    if (errs.length) {
      errs.forEach(e => log('err', `Main [OB1]: ${e.message}`))
      log('err', `Übersetzen beendet (Fehler: ${errs.length}; Warnungen: 0)`)
      setCompiled(null)
      return false
    }
    log('ok', 'PLC_1: Main [OB1] übersetzt')
    log('ok', 'Übersetzen beendet (Fehler: 0; Warnungen: 0)')
    setCompiled(project)
    return true
  }
  const startSim = () => {
    if (plcsim) return
    setPlcsim(true)
    sim.running = true
    log('info', 'S7-PLCSIM gestartet: PLC_1 [CPU 1516F-3 PN/DP], Adresse 192.168.0.1')
    redraw()
  }
  const download = () => {
    if (!plcsim) { log('warn', 'Laden: kein erreichbares Gerät. Zuerst Simulation starten (PLCSIM).'); setInsp('info'); return }
    if (compiled !== project && !compile()) { log('err', 'Laden abgebrochen: das Programm hat Fehler.'); return }
    const errs = runPlc.load(full)
    if (errs.length) { errs.forEach(e => log('err', e.message)); return }
    runPlc.start()
    setLoaded(project)
    log('ok', 'Laden in Gerät: PLC_1, 1 Baustein geladen. Baugruppen starten: RUN')
    redraw()
  }
  const connect = (v: boolean) => {
    if (v && !plcsim) { log('warn', 'Online verbinden: kein erreichbares Gerät. Zuerst Simulation starten.'); setInsp('info'); return }
    setOnline(v)
    if (!v) setMonitor(false)
    log('info', v ? 'Online-Verbindung zu PLC_1 über Adresse IP=192.168.0.1 hergestellt' : 'Online-Verbindung getrennt')
  }
  const cpuRun = () => {
    if (!plcsim) { log('warn', 'CPU starten: Simulation läuft nicht'); return }
    if (!loaded) { log('warn', 'CPU starten: es ist noch kein Programm geladen'); return }
    runPlc.start()
    log('info', 'PLC_1: Betriebszustand RUN')
    redraw()
  }
  const cpuStop = () => { runPlc.stop(); log('info', 'PLC_1: Betriebszustand STOP'); redraw() }

  // ---------- pieces
  const toolbar = (
    <div className="tia-tools">
      <button title="Projekt speichern" onClick={() => log('ok', 'Projekt Halle_270077 gespeichert')}>💾<span>Speichern</span></button>
      <i />
      <button title="Übersetzen" onClick={compile}>⚙<span>Übersetzen</span></button>
      <button title="Laden in Gerät" onClick={download}>⤓<span>Laden</span></button>
      <button title="Simulation starten" className={plcsim ? 'on' : ''} onClick={startSim}>▣<span>Simulation</span></button>
      <i />
      <button title="Online verbinden" className={online ? 'on' : ''} onClick={() => connect(true)}>⇄<span>Online</span></button>
      <button title="Online-Verbindung trennen" onClick={() => connect(false)}>⨯<span>Offline</span></button>
      <i />
      <button title="CPU starten" onClick={cpuRun}>▶<span>Start CPU</span></button>
      <button title="CPU stoppen" onClick={cpuStop}>■<span>Stop CPU</span></button>
      <i />
      <button title="Beobachten ein/aus" className={monitor ? 'on' : ''} disabled={!online} onClick={() => setMonitor(!monitor)}>👓<span>Beobachten</span></button>
    </div>
  )

  const menus: Record<string, [string, () => void][]> = {
    Projekt: [['Speichern', () => log('ok', 'Projekt gespeichert')], ['Portalansicht', () => setView('portal')], ['Schließen', () => go({ name: 'home' })]],
    Bearbeiten: [['Übersetzen', compile]],
    Ansicht: [['Projektnavigation', () => setPane('tree')], ['Inspektorfenster', () => setPane('insp')], ['Task Cards', () => setPane('cards')]],
    Online: [['Simulation starten', startSim], ['Online verbinden', () => connect(true)], ['Online-Verbindung trennen', () => connect(false)], ['Laden in Gerät', download], ['Online & Diagnose', () => open('diag')]],
    Extras: [['Beobachtungstabelle', () => open('watch')], ['HMI-Bild Halle', () => open('hmi')]],
    Hilfe: [['Aufbau der Halle', () => { setCardTab('help'); setPane('cards') }]]
  }

  const node = (label: string, t?: Tab, depth = 0, icon = '▸', extra?: string) => (
    <button key={label} className={`tia-node${t && tab === t ? ' sel' : ''}`} style={{ paddingLeft: 8 + depth * 14 }} onClick={() => t && open(t)} disabled={!t}>
      <span className="tia-ico">{icon}</span>{label}
      {extra && <span className={`tia-badge ${extra}`} />}
    </button>
  )
  const status = !online ? undefined : runPlc.mode === 'RUN' ? (same ? 'ok' : 'diff') : 'stop'

  const tree = (
    <div className="tia-tree">
      <div className="tia-pane-title">Projektnavigation</div>
      <div className="tia-sub">Geräte</div>
      {node('Halle_270077', undefined, 0, '▾')}
      {node('Geräte & Netze', 'net', 1, '🖧')}
      {node('PLC_1 [CPU 1516F-3 PN/DP]', undefined, 1, '▾', status)}
      {node('Gerätekonfiguration', 'hw', 2, '▤')}
      {node('Online & Diagnose', 'diag', 2, '✚')}
      {node('Programmbausteine', undefined, 2, '▾')}
      {node(`Main [OB1] (${lang})`, 'main', 3, '▭', status)}
      {node('PLC-Variablen', undefined, 2, '▾')}
      {node(`Standard-Variablentabelle [${project.tags.length}]`, 'tags', 3, '▦')}
      {node('Beobachtungs- und Forcetabellen', undefined, 2, '▾')}
      {node('Beobachtungstabelle_1', 'watch', 3, '👓')}
      {node('HMI_1 [TP1500 Comfort]', undefined, 1, '▾')}
      {node('Bilder', undefined, 2, '▾')}
      {node('Übersicht Halle', 'hmi', 3, '▣')}
      <div className="tia-sub">Details</div>
      <div className="tia-details">
        <div><b>Main</b> OB1 · {lang}</div>
        <div>Netzwerke/Zeilen: {lang === 'SCL' ? (project.blocks[0].source ?? '').split('\n').length : project.blocks[0].networks.length}</div>
        <div>Variablen: {project.tags.length}</div>
      </div>
    </div>
  )

  const values = watching ? (name: string) => { try { return String(runPlc.read(name)) } catch { return '' } } : undefined

  const editor = (() => {
    switch (tab) {
      case 'main':
        return (
          <div className="tia-editor">
            <div className="tia-blockbar">
              <span>Main [OB1]</span>
              <label>Sprache
                <select value={lang} onChange={e => { setLang(e.target.value as Lang); setCompiled(null) }}>
                  <option value="KOP">KOP</option>
                  <option value="SCL">SCL</option>
                </select>
              </label>
              <button onClick={() => { if (confirm('Programm durch das Beispielprogramm ersetzen?')) save(halleStart(lang, true)) }}>Beispiel laden</button>
              {online && monitor && !same && <span className="tia-warn">Online und offline unterschiedlich: Laden in Gerät</span>}
            </div>
            <div className="dk">{lang === 'SCL'
              ? <SclEditor project={project} source={project.blocks[0].source ?? ''} plc={watching && same ? runPlc : labelPlc} online={watching && same} errors={labelPlc.errors}
                  onChange={src => save({ ...project, blocks: [{ ...project.blocks[0], source: src }, ...project.blocks.slice(1)] })} />
              : <Editor project={project} onChange={save} plc={watching && same ? runPlc : labelPlc} online={watching && same} errors={labelPlc.errors} view={kopView} onView={setKopView} />}</div>
          </div>
        )
      case 'tags':
        return <div className="tia-editor dk tia-darkbg"><TagTable project={project} fixed={fixed} onChange={save} values={values} /></div>
      case 'watch':
        return <WatchTable names={watch} onNames={setWatch} project={project} read={values} />
      case 'hw':
        return <HwConfig line={line} />
      case 'diag':
        return (
          <div className="tia-editor tia-doc">
            <h3>Online & Diagnose · PLC_1</h3>
            {!online ? <p>Offline. Online verbinden, um den Zustand zu sehen.</p> : (
              <>
                <p>Betriebszustand: <b className={runPlc.mode === 'RUN' ? 'ok-t' : 'bad-t'}>{runPlc.mode}</b> · Zyklus {runPlc.cycleMs} ms · Zyklen {runPlc.cycles}</p>
                <h4>Diagnosepuffer</h4>
                {runPlc.diag.length ? runPlc.diag.map((d, i) => <div key={i} className="tia-msg err">#{d.cycle} · {d.message}</div>) : <p>Keine Einträge.</p>}
                <h4>Meldungen der Anlage</h4>
                {line.faults.length ? line.faults.map((f, i) => <div key={i} className="tia-msg warn">{f}</div>) : <p>Keine Störungen.</p>}
              </>
            )}
          </div>
        )
      case 'net':
        return (
          <div className="tia-editor tia-doc">
            <h3>Geräte & Netze</h3>
            <div className="tia-net">
              <div className="tia-dev">PLC_1<br /><small>CPU 1516F-3 PN/DP</small><br /><small>192.168.0.1</small></div>
              <div className="tia-wire">PN/IE_1</div>
              <div className="tia-dev">HMI_1<br /><small>TP1500 Comfort</small><br /><small>192.168.0.10</small></div>
              <div className="tia-dev">6× LINEx Roboter<br /><small>Fanuc R-30iB+</small></div>
              <div className="tia-dev">TC 5111<br /><small>Transferwagen</small></div>
              <div className="tia-dev">Strema 7100 / 7200<br /><small>Wickler</small></div>
            </div>
            <p className="tia-note">Roboter, Wickler und Transferwagen haben eigene Steuerungen. PLC_1 gibt ihnen Befehle über Signale (Handshake), wie auf der Linie.</p>
          </div>
        )
      case 'hmi':
        return (
          <div className="tia-editor tia-hmi">
            {!plcsim && <p className="tia-warn">HMI Runtime ohne Verbindung: erst Simulation starten und Programm laden.</p>}
            <ZoomScene initial={1}><LineScene line={line} plc={runPlc} /></ZoomScene>
            <div className="dk"><ButtonPanel line={line} paused={!sim.running} onChange={redraw} /></div>
          </div>
        )
    }
  })()

  const cards = (
    <div className="tia-cards">
      <div className="tia-cardtabs">
        <button className={cardTab === 'test' ? 'on' : ''} onClick={() => setCardTab('test')}>Testen</button>
        <button className={cardTab === 'instr' ? 'on' : ''} onClick={() => setCardTab('instr')}>Anweisungen</button>
        <button className={cardTab === 'help' ? 'on' : ''} onClick={() => setCardTab('help')}>Hilfe</button>
      </div>
      {cardTab === 'test' && (
        <div className="tia-card">
          <h4>CPU-Bedienpanel</h4>
          <div className="tia-cpu">
            <div className="tia-leds">
              <span className={`tled ${plcsim && runPlc.mode === 'RUN' ? 'green' : plcsim ? 'orange' : ''}`} />RUN/STOP
              <span className={`tled ${line.faults.length || runPlc.diag.length ? 'red blink' : ''}`} />ERROR
              <span className={`tled ${online ? 'orange' : ''}`} />MAINT
            </div>
            <div className="tia-cpu-btns">
              <button onClick={cpuRun} disabled={!plcsim}>RUN</button>
              <button onClick={cpuStop} disabled={!plcsim}>STOP</button>
            </div>
          </div>
          <h4>S7-PLCSIM</h4>
          {!plcsim ? <button className="tia-big" onClick={startSim}>Simulation starten</button> : (
            <div className="tia-plcsim">
              <button onClick={() => { sim.running = !sim.running; redraw() }}>{sim.running ? '❚❚ Pause' : '▶ Weiter'}</button>
              <button disabled={sim.running} onClick={() => { sim.cycle(); redraw() }}>1 Zyklus</button>
              <button onClick={() => { sim.speed = sim.speed === 1 ? 0.25 : sim.speed === 0.25 ? 4 : 1; redraw() }}>{sim.speed === 1 ? '1×' : sim.speed === 4 ? '4×' : '¼×'}</button>
              <select value={p.settings.cycleMs} onChange={e => setProgress(q => ({ ...q, settings: { ...q.settings, cycleMs: Number(e.target.value) } }))}>
                {[10, 20, 50].map(c => <option key={c} value={c}>{c} ms</option>)}
              </select>
              <button onClick={() => { line.reset(); log('info', 'Anlage zurückgesetzt'); redraw() }}>Anlage zurücksetzen</button>
              <div className="tia-small">Zyklus {runPlc.cycles} · {(runPlc.timeMs / 1000).toFixed(1)} s</div>
            </div>
          )}
          <h4>Bedienpult</h4>
          <div className="dk"><ButtonPanel line={line} paused={!sim.running} onChange={redraw} /></div>
          <h4>Ein- und Ausgänge</h4>
          <div className="tia-io dk"><IoPanel plant={line} plc={runPlc} /></div>
        </div>
      )}
      {cardTab === 'instr' && (
        <div className="tia-card tia-doc">
          <h4>Einfache Anweisungen</h4>
          <ul>
            <li><b>Bitverknüpfungen:</b> -| |- Schließer, -|/|- Öffner, -( )- Zuweisung, -(S)- / -(R)- Setzen/Rücksetzen, P/N Flanken</li>
            <li><b>Zeiten:</b> TON, TOF, TP</li>
            <li><b>Zähler:</b> CTU, CTD</li>
            <li><b>Vergleicher:</b> ==, &lt;&gt;, &gt;, &lt;</li>
            <li><b>Mathematische Funktionen:</b> ADD, SUB, MUL, DIV, MOD</li>
            <li><b>Übertragung:</b> MOVE</li>
          </ul>
          <p className="tia-note">{tr('В KOP блоки берутся из палитры редактора: перетащи или нажми блок и место. В SCL пиши текстом, подсказки над редактором.')}</p>
          <h4>Stationen Transferwagen</h4>
          <div className="tia-small">{HALLE_STATIONS.map(s => `${s.num}${s.ptype ? ` (${s.ptype})` : ''}`).join(' · ')}</div>
          <h4>Pickpoints und Artikel</h4>
          <div className="tia-small">{HALLE_LANES.map(l => `${l.pusher} → ${l.acc}/${l.pick}: Art. ${l.article}, Palette ${l.pal} ${l.ptype}`).map(s => <div key={s}>{s}</div>)}</div>
        </div>
      )}
      {cardTab === 'help' && <div className="tia-card"><HalleInfo /></div>}
    </div>
  )

  const inspector = (
    <div className="tia-insp">
      <div className="tia-insp-tabs">
        <button className={insp === 'props' ? 'on' : ''} onClick={() => setInsp('props')}>Eigenschaften</button>
        <button className={insp === 'info' ? 'on' : ''} onClick={() => setInsp('info')}>Info{msgs.some(m => m.kind === 'err') ? ' ⚠' : ''}</button>
        <button className={insp === 'diag' ? 'on' : ''} onClick={() => setInsp('diag')}>Diagnose{line.faults.length ? ` (${line.faults.length})` : ''}</button>
      </div>
      <div className="tia-insp-body">
        {insp === 'props' && (
          <div className="tia-small">
            <div>Objekt: {TAB_TITLE[tab]}</div>
            <div>Gerät: PLC_1, CPU 1516F-3 PN/DP, Firmware V3.0 (Simulation)</div>
            <div>Zykluszeit: {p.settings.cycleMs} ms · Programmiersprache Main: {lang}</div>
          </div>
        )}
        {insp === 'info' && (msgs.length ? msgs.map((m, i) => <div key={i} className={`tia-msg ${m.kind}`}><span>{m.t}</span>{m.text}</div>) : <div className="tia-small">Keine Meldungen. Übersetzen und Laden schreiben hier ihre Ergebnisse.</div>)}
        {insp === 'diag' && (
          line.faults.length || runPlc.diag.length
            ? [...runPlc.diag.map(d => `CPU: ${d.message}`), ...line.faults].map((f, i) => <div key={i} className="tia-msg warn">{f}</div>)
            : <div className="tia-small">Keine Störungen.</div>
        )}
      </div>
    </div>
  )

  if (view === 'portal') {
    return <PortalView onOpen={open} onBack={() => go({ name: 'home' })} startSim={() => { startSim(); open('hmi') }} />
  }

  return (
    <div className="tia" data-pane={pane} onClick={() => menu && setMenu(null)}>
      <div className="tia-title">
        <button className="tia-x" onClick={() => go({ name: 'home' })} aria-label={tr('Закрыть')}>‹</button>
        <span>TIA Portal V19 · Projekt Halle_270077</span>
        <span className="tia-sim-tag">Lernsimulation</span>
      </div>
      <div className="tia-menubar">
        {Object.keys(menus).map(m => (
          <div key={m} className="tia-menu">
            <button onClick={e => { e.stopPropagation(); setMenu(menu === m ? null : m) }}>{m}</button>
            {menu === m && (
              <div className="tia-drop">
                {menus[m].map(([label, f]) => <button key={label} onClick={() => { f(); setMenu(null) }}>{label}</button>)}
              </div>
            )}
          </div>
        ))}
        <span className="tia-brand">Totally Integrated Automation</span>
      </div>
      {toolbar}
      <div className="tia-body">
        <aside className="tia-left">{tree}</aside>
        <main className="tia-main">
          <div className="tia-tabs">
            {tabs.map(t => (
              <div key={t} className={`tia-tab${t === tab ? ' on' : ''}${(t === 'main' || t === 'watch') && watching ? ' online' : ''}`}>
                <button onClick={() => setTab(t)}>{TAB_TITLE[t]}</button>
                <button className="tia-tab-x" onClick={() => close(t)} aria-label="Schließen">×</button>
              </div>
            ))}
          </div>
          <div className={`tia-work${watching ? ' online' : ''}`}>{tabs.length ? editor : <div className="tia-doc">Kein Editor geöffnet. Objekt in der Projektnavigation doppelklicken.</div>}</div>
          {inspector}
        </main>
        <aside className="tia-right">{cards}</aside>
      </div>
      <div className="tia-phone-nav">
        <button className={pane === 'tree' ? 'on' : ''} onClick={() => setPane('tree')}>Projekt</button>
        <button className={pane === 'work' ? 'on' : ''} onClick={() => setPane('work')}>Editor</button>
        <button className={pane === 'cards' ? 'on' : ''} onClick={() => setPane('cards')}>Testen</button>
        <button className={pane === 'insp' ? 'on' : ''} onClick={() => setPane('insp')}>Info</button>
      </div>
      <div className="tia-status">
        <button onClick={() => setView('portal')}>◂ Portalansicht</button>
        <span className="tia-status-tabs">{tabs.map(t => TAB_TITLE[t]).join(' · ')}</span>
        <span className={`tia-conn ${online ? 'on' : ''}`}>{online ? `Verbunden mit PLC_1, über Adresse IP=192.168.0.1 · ${runPlc.mode}` : plcsim ? 'PLCSIM läuft · offline' : 'Offline'}</span>
      </div>
    </div>
  )
}

function WatchTable({ names, onNames, project, read }: { names: string[]; onNames(n: string[]): void; project: Project; read?: (n: string) => string }) {
  const [add, setAdd] = useState('')
  return (
    <div className="tia-editor">
      <table className="tia-table">
        <thead><tr><th>i</th><th>Name</th><th>Adresse</th><th>Format</th><th>Beobachtungswert</th><th /></tr></thead>
        <tbody>
          {names.map((n, i) => {
            const t = project.tags.find(x => x.name === n)
            const v = read?.(n) ?? ''
            return (
              <tr key={n}>
                <td>{i + 1}</td>
                <td>"{n}"</td>
                <td><code>{t?.address ?? '?'}</code></td>
                <td>{t?.type === 'Bool' ? 'BOOL' : 'DEC'}</td>
                <td className={v === 'true' ? 'tv-true' : v === 'false' ? 'tv-false' : ''}>{read ? (v === 'true' ? 'TRUE' : v === 'false' ? 'FALSE' : v) : ''}</td>
                <td><button className="tia-mini" onClick={() => onNames(names.filter(x => x !== n))}>×</button></td>
              </tr>
            )
          })}
          <tr>
            <td>+</td>
            <td colSpan={5}>
              <input list="tia-tags" value={add} placeholder="<Hinzufügen>" onChange={e => setAdd(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && project.tags.some(t => t.name === add) && !names.includes(add)) { onNames([...names, add]); setAdd('') } }} />
              <datalist id="tia-tags">{project.tags.map(t => <option key={t.name} value={t.name} />)}</datalist>
              <button className="tia-mini" onClick={() => { if (project.tags.some(t => t.name === add) && !names.includes(add)) { onNames([...names, add]); setAdd('') } }}>OK</button>
            </td>
          </tr>
        </tbody>
      </table>
      {!read && <p className="tia-note">Werte erscheinen mit Online verbinden und Beobachten ein (Brille in der Symbolleiste).</p>}
    </div>
  )
}

function HwConfig({ line }: { line: ReturnType<typeof makeMachine> }) {
  const byte = (a: string) => Number(/%[IQ]W?(\d+)/.exec(a)?.[1] ?? 0)
  const range = (list: { address: string }[]) => {
    const b = list.map(x => byte(x.address))
    return `${Math.min(...b)}..${Math.max(...b) + (list.some(x => /W/.test(x.address)) ? 1 : 0)}`
  }
  const iBits = line.inputs.filter(x => !/W/.test(x.address))
  const qBits = line.outputs.filter(x => !/W/.test(x.address))
  const mods = [
    { slot: 0, name: 'PM 190W', sub: 'Laststromversorgung' },
    { slot: 1, name: 'CPU 1516F-3 PN/DP', sub: 'PLC_1 · 192.168.0.1', cpu: true },
    { slot: 2, name: 'DI 32x24VDC HF', sub: `E ${range(iBits)} (${iBits.length} Signale)` },
    { slot: 3, name: 'DQ 32x24VDC/0.5A HF', sub: `A ${range(qBits)} (${qBits.length} Signale)` },
    { slot: 4, name: 'Tracking / TC-Daten', sub: `EW ${range(line.inputs.filter(x => /W/.test(x.address)))}, AW 60` }
  ]
  return (
    <div className="tia-editor tia-doc">
      <h3>Gerätesicht · PLC_1</h3>
      <div className="tia-rack">
        {mods.map(m => (
          <div key={m.slot} className={`tia-mod${m.cpu ? ' cpu' : ''}`}>
            <div className="tia-slot">{m.slot}</div>
            <div className="tia-mod-name">{m.name}</div>
            <div className="tia-small">{m.sub}</div>
          </div>
        ))}
      </div>
      <p className="tia-note">Adressen kommen aus dem Stromlaufplan der Simulation und sind fest. Eigene Merker legst du in der Variablentabelle an.</p>
    </div>
  )
}

function PortalView({ onOpen, onBack, startSim }: { onOpen(t: Tab): void; onBack(): void; startSim(): void }) {
  const [portal, setPortal] = useState<'start' | 'dev' | 'plc' | 'hmi' | 'diag'>('start')
  const P: { id: typeof portal; label: string; icon: string }[] = [
    { id: 'start', label: 'Starten', icon: '★' },
    { id: 'dev', label: 'Geräte & Netze', icon: '🖧' },
    { id: 'plc', label: 'PLC-Programmierung', icon: '▭' },
    { id: 'hmi', label: 'Visualisierung', icon: '▣' },
    { id: 'diag', label: 'Online & Diagnose', icon: '✚' }
  ]
  const actions: Record<typeof portal, [string, () => void][]> = {
    start: [['Vorhandenes Projekt öffnen: Halle_270077', () => onOpen('main')], ['Projekt-Einführung: Geräte & Netze', () => onOpen('net')]],
    dev: [['Geräte anzeigen', () => onOpen('net')], ['Gerätekonfiguration PLC_1', () => onOpen('hw')]],
    plc: [['Main [OB1] öffnen', () => onOpen('main')], ['PLC-Variablen anzeigen', () => onOpen('tags')], ['Beobachtungstabelle öffnen', () => onOpen('watch')]],
    hmi: [['Bild Übersicht Halle öffnen', () => onOpen('hmi')]],
    diag: [['Simulation starten und HMI öffnen', startSim], ['Online & Diagnose', () => onOpen('diag')]]
  }
  return (
    <div className="tia-portal">
      <div className="tia-portal-head">
        <button className="tia-x" onClick={onBack} aria-label={tr('Назад')}>‹</button>
        <div>
          <div className="tia-portal-brand">Totally Integrated Automation</div>
          <div className="tia-portal-sub">PORTAL · Lernsimulation · Projekt Halle_270077</div>
        </div>
      </div>
      <div className="tia-portal-body">
        <nav className="tia-portals">
          {P.map(x => (
            <button key={x.id} className={portal === x.id ? 'on' : ''} onClick={() => setPortal(x.id)}>
              <span className="tia-portal-ico">{x.icon}</span>{x.label}
            </button>
          ))}
        </nav>
        <div className="tia-portal-actions">
          <h3>{P.find(x => x.id === portal)!.label}</h3>
          {actions[portal].map(([label, f]) => <button key={label} onClick={f}>{label}</button>)}
          {portal === 'start' && (
            <div className="tia-recent">
              <div className="tia-small">Zuletzt verwendet</div>
              <button onClick={() => onOpen('main')}><b>Halle_270077</b><span>Zentrale Palettierung · CPU 1516F-3 PN/DP · HMI TP1500</span></button>
            </div>
          )}
        </div>
      </div>
      <div className="tia-status">
        <button onClick={() => onOpen('main')}>▸ Projektansicht</button>
        <span>Geöffnetes Projekt: Halle_270077</span>
      </div>
    </div>
  )
}
