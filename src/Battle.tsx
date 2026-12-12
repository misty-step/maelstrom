import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Archive, BookOpen, Clock3, Copy, Flag, Gem, Heart, Layers, Moon,
  ScrollText, Shield, ShieldCheck, Snowflake, Sparkles, Sword, Swords, Trophy,
  Undo2, X,
} from 'lucide-react'
import type { Card } from './world'
import {
  canAttack, canBlock, canCast, castCost, targets, UNIT_LIMIT,
  type Action, type BattleView, type SideView, type Unit, type View
} from './engine'
import { Art, CardFace, CardRow, Detail, Modal, Rule, SchoolIcon, hues } from './ui'
import { chime } from './audio'
import './battle.css'

interface Props {
  v: View
  act: (action: Action) => void
  busy: boolean
  inspect: (card: Card) => void
  showBracket: () => void
}

type Panel = 'journal' | 'concede' | 'guide' | 'own' | 'other'

function unavailable(b: BattleView, i: number) {
  const c=b.hand[i]
  if (b.priority !== b.you.id) return 'Wait for your turn to act.'
  if (b.phase==='block' && c.kind==='creature') return 'Only spells can be played while defending.'
  if (castCost(b,i)>b.you.mana) return 'You need '+castCost(b,i)+' mana.'
  if (c.kind==='creature') return 'Your board already has '+UNIT_LIMIT+' creatures.'
  return 'No eligible targets in play.'
}

function Crest({side,own,targetable,choose,open}: {
  side: SideView; own: boolean; targetable: boolean; choose: () => void; open: () => void
}) {
  const {mana,maxMana,life,deckSize,handSize}=side
  const previous = useRef(life)
  const [delta,setDelta] = useState(0)
  useEffect(()=>{
    const n = life - previous.current
    previous.current = life
    if (!n) return
    setDelta(n)
    const t = window.setTimeout(()=>setDelta(0),1200)
    return ()=>window.clearTimeout(t)
  },[life])
  return <div className={'wm-crest '+(targetable?'wm-target':'') + (delta<0?' wm-hit':'')}>
    <button className="wm-portrait" onClick={targetable?choose:open} title={targetable?'Hit '+side.name:side.name+' · '+deckSize+' in deck · '+handSize+' in hand'}
      aria-label={(targetable?'Target ':'View ')+side.name+', '+life+' life, '+mana+' mana'}>
      <span key={life} className="wm-hp"><Heart size={17} fill="currentColor"/>{life}
        {delta!==0 && <span className={'wm-splash '+(delta>0?'heal':'')}>{delta>0?'+'+delta:delta}</span>}
      </span>
      <span className="wm-who">
        <b>{own?'You':side.name}</b>
        <span className="wm-counts"><Layers size={13}/>{deckSize} <Copy size={13}/>{handSize}</span>
      </span>
      <span className="wm-crystals" aria-hidden="true">
        {Array.from({length:Math.max(maxMana,mana)},(_,i)=>
          <i key={i} className={i>=mana?'spent':i>=maxMana?'bonus':''}/>)}
      </span>
      <span className="wm-mana"><Gem size={17}/>{mana}<small>{mana>maxMana?' (+1)':'/'+maxMana}</small></span>
    </button>
  </div>
}

function damageFrom(b: BattleView,blocks: Record<string,string>) {
  return b.foe.units.reduce((n,attacker) => {
    if (!b.attackers.includes(attacker.id)) return n
    const defender = b.you.units.find(u => u.id===blocks[attacker.id])
    return n + (!defender?attacker.attack:attacker.card.keyword==='Trample'?Math.max(0,attacker.attack-defender.health):0)
  },0)
}

export function Battle({v,act,busy,inspect,showBracket}: Props) {
  const b = v.battle!
  const {you,foe,hand,phase,attackers,priority}=b
  const [impact,setImpact]=useState<string[]>([])
  const [panel,setPanel]=useState<Panel|null>(null)
  const [detail,setDetail]=useState<number|null>(null)
  const [casting,setCasting]=useState<number|null>(null)
  const [swing,setSwing]=useState<string[]>([])
  const [blocks,setBlocks]=useState<Record<string,string>>({})
  const [link,setLink]=useState<string|null>(null)
  const myTurn = priority===you.id
  const blocking = phase==='block' && myTurn
  const attacking = phase==='main' && myTurn
  const ready=you.units.filter(canAttack).map(u=>u.id)
  const targetList=casting===null?[]:targets(b,casting)
  const assigned = Object.keys(blocks)
  const energy=hand.some((_,i)=>canCast(b,i))
  const blocked=foe.units.filter(u=>attackers.includes(u.id))
  const damage=blocking ? damageFrom(b,blocks) : 0
  const attackerFor=(id:string)=>assigned.find(a=>blocks[a]===id)
  const playableAttacker=(unit:Unit)=>blocked.some(a=>canBlock(unit,a))
  const focused = detail===null ? null : hand[detail]
  const reset=()=>{setBlocks({});setSwing([]);setLink(null);setCasting(null)}
  const end=()=>{setPanel(null);setDetail(null)}
  function send(a: Action) {
    if (busy) return
    if (a.type==='attack' && a.attackers.length) setImpact(a.attackers)
    if (a.type==='block') setImpact([...attackers,...Object.values(a.blocks)])
    if (a.type!=='cast') reset()
    end()
    setCasting(null)
    setLink(null)
    act(a)
  }
  function cast(index:number) {
    if (busy || !canCast(b,index)) return
    setDetail(null)
    setLink(null)
    if (targets(b,index).length) setCasting(index)
    else send({type:'cast',index})
  }
  function answer() {
    if (!myTurn || busy || casting!==null) return
    if (blocking) send({type:'block',blocks})
    else send({type:'attack',attackers:swing})
  }
  function chooseUnit(unit:Unit,own:boolean) {
    const {id}=unit
    if (casting!==null && targetList.includes(id)) return send({type:'cast',index:casting,target:id})
    if (attacking && own && canAttack(unit) && casting===null) {
      chime()
      setSwing(swing.includes(id)?swing.filter(s=>s!==id):[...swing,id])
      return
    }
    if (blocking && casting===null && (own?playableAttacker(unit):attackers.includes(id))) {
      chime()
      if (link===id) {setLink(null);return}
      const a=own?blocked.find(u=>u.id===link):unit
      const d=own?unit:you.units.find(u=>u.id===link)
      if (a && d) {
        if (!canBlock(d,a)) return inspect(a.card)
        const next={...blocks}
        const last=attackerFor(d.id)
        if (last) delete next[last]
        next[a.id]=d.id
        setBlocks(next)
        setLink(null)
        return
      }
      const paired=own?attackerFor(id):blocks[id]?id:null
      if (paired) {
        const next={...blocks}
        delete next[paired]
        setBlocks(next)
        setLink(null)
      } else setLink(id)
      return
    }
    inspect(unit.card)
  }

  // A new priority window invalidates local selections, while unrelated remote
  // matches can update their own table without disturbing this one.
  useEffect(()=>{reset();setDetail(null)},[v.round,b.turn,phase])
  useEffect(()=>{
    if (!impact.length) return
    const fade=window.setTimeout(()=>setImpact([]),270)
    return ()=>window.clearTimeout(fade)
  },[impact])
  useEffect(()=>{
    setBlocks(current=>Object.fromEntries(Object.entries(current).filter(([a,d])=>
      attackers.includes(a) && you.units.some(u=>u.id===d))))
  },[v.seq])
  useEffect(()=>{
    function press(e:KeyboardEvent) {
      if (busy || e.repeat || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return
      if (e.key==='Escape') reset()
      if (/^[1-9]$/.test(e.key) && hand[+e.key-1]) {setCasting(null);setDetail(+e.key-1)}
      if (e.key.toLowerCase()==='a' && attacking && casting===null) setSwing(swing.length===ready.length?[]:ready)
      if (e.key.toLowerCase()==='l') setPanel('journal')
      if (e.key===' ' && !(e.target instanceof HTMLButtonElement)) {e.preventDefault();answer()}
    }
    window.addEventListener('keydown',press)
    return ()=>window.removeEventListener('keydown',press)
  })

  const renderRow=(side:SideView,own:boolean)=><div className={'wm-lane '+(own?'friendly':'rival')} style={{'--lane-size':Math.max(1,side.units.length)} as CSSProperties} aria-label={own?'Your creatures':'Opponent creatures'}>
    {side.units.length===0 && <span className="wm-vacant" aria-hidden="true">{own?'Your field':foe.name+'’s field'}</span>}
    {side.units.map(unit=>{
      const {id,card}=unit
      const declared=attackers.includes(id)
      const chosen=swing.includes(id)
      const blockId=own?attackerFor(id):blocks[id]?id:undefined
      const match=blockId ? attackers.indexOf(blockId)+1 : null
      const compatible=own?blocked.some(a=>(!link||link===a.id)&&canBlock(unit,a))
        :declared && you.units.some(d=>(!link||link===d.id)&&canBlock(d,unit))
      const targetable=targetList.includes(id)
      const active=casting===null && (attacking && own && canAttack(unit) || blocking && compatible)
      const tag=unit.frozen?'Frozen':unit.tapped&&!declared?'Spent':unit.sick?'Resting':card.keyword==='Shield'&&!unit.ward?undefined:card.keyword
      const action=targetable?'Target':attacking&&own&&canAttack(unit)?(chosen?'Withdraw':'Attack with')
        :blocking && match?'Unblock':blocking && active?'Assign':'Inspect'
      return <button key={id} disabled={busy} title={card.name+(card.keyword?' · '+card.keyword:'')} onClick={()=>chooseUnit(unit,own)}
        onContextMenu={e=>{e.preventDefault();inspect(card)}}
        aria-label={action+' '+card.name+', '+unit.attack+' power, '+unit.health+' health'+(tag?', '+tag:'')}
        aria-pressed={chosen || id===link || !!match}
        className={['wm-unit',impact.includes(id)?'lunging':'',active?'ready':'',declared||chosen?'striking':'',match?'paired':'',id===link||targetable?'wm-target':'',
          unit.frozen?'iced':'',unit.tapped&&!declared?'spent':''].join(' ')}
        style={{'--affinity':hues[card.school]} as CSSProperties}>
          <span className="wm-art"><Art card={card}/></span>
          <span className="wm-emblem"><SchoolIcon school={card.school} size={14}/></span>
          {(unit.ward || tag) && <span className="wm-tag">
            {unit.ward && <ShieldCheck size={14}/>}
            {unit.frozen>0?<><Snowflake size={12}/>{unit.frozen}</>:unit.tapped&&!declared?<Moon size={13}/>:unit.sick?<Clock3 size={13}/>:card.keyword!=='Shield'&&<span>{card.keyword}</span>}
          </span>}
          {(match || declared || chosen) && <span className="wm-order">
            {match?<><Shield size={13}/>{match}</>:declared?<><Sword size={13}/>{attackers.indexOf(id)+1}</>:<Swords size={15}/>}
          </span>}
          <span className="wm-title">{card.name}</span>
          <span className="wm-stats"><b>{unit.attack}</b><i/><b className={unit.health<unit.maxHealth?'hurt':''}>{unit.health}</b></span>
      </button>
    })}
  </div>
  const prompt=casting!==null ? hand[casting]?.name
    :!myTurn ? (phase==='block'?'Waiting for blocks':foe.name+'’s turn')
    :blocking ? 'Defend' : 'Your turn'
  const promptDetail = casting!==null ? (targetList.includes(foe.id)?'Choose an enemy or their life total':'Choose a glowing creature')
    :!myTurn ? b.log.at(-1)
    :blocking ? link ? (attackers.includes(link)?'Choose your blocker':'Choose an attacker')
      :!attackers.length?'All attacks stopped' : assigned.length?assigned.length+' blocked · '+damage+' through'
      :you.units.some(playableAttacker)?'Pair attacker and blocker':energy?'Cast a defensive spell':'No legal blocks'
    :swing.length ? swing.length+' attacking'
    :ready.length ? 'Select attackers' :energy?'Play a glowing card':'Pass to your opponent'

  return <section className="battle wm-board" aria-label="Duel">
    <div className="wm-ribbon">
      <button title="Battle log and concede" className="icon" aria-label="Battle log and concede" onClick={()=>setPanel('journal')}><ScrollText size={20}/></button>
      <Crest own={false} side={foe} targetable={targetList.includes(foe.id)}
        choose={()=>send({type:'cast',index:casting!,target:foe.id})} open={()=>setPanel('other')}/>
      <button className="icon" aria-label="Tournament bracket" title="Tournament bracket" onClick={showBracket}><Trophy size={20}/></button>
    </div>
    {renderRow(foe,false)}
    <div className={'wm-commands '+(myTurn?'priority':'')}>
      <div className="wm-caption" key={b.turn+phase} aria-live="polite">
        <span className="wm-turn" aria-label={'Turn '+b.turn}>{b.turn}</span>
        <span><b>{prompt}</b><small>{promptDetail}</small></span>
      </div>
      {myTurn && <div className="wm-choices">
        {casting!==null ? <button className="btn" onClick={()=>setCasting(null)}><X size={16}/>Cancel</button>
          :<>
            {attacking && !!ready.length && <button className="btn" disabled={busy} onClick={()=>setSwing(swing.length===ready.length?[]:ready)}>
              {swing.length===ready.length?'Clear':'All'}
            </button>}
            {blocking && (!!link || assigned.length>0) && <button className="icon" disabled={busy} aria-label="Clear blocks" onClick={reset}><Undo2 size={18}/></button>}
            <button className="btn primary" disabled={busy} onClick={answer}>
              {blocking?<Shield size={17}/>:swing.length?<Swords size={17}/>:null}
              {blocking?(assigned.length?'Block':damage?'Take '+damage:'Continue') : swing.length?'Attack':'End turn'}
            </button>
          </>}
      </div>}
    </div>
    {renderRow(you,true)}
    <div className="wm-ribbon">
      <button className="icon" onClick={()=>setPanel('guide')} aria-label="Duel guide" title="Duel guide"><BookOpen size={20}/></button>
      <Crest own side={you} targetable={false} choose={()=>{}} open={()=>setPanel('own')}/>
      <button className="icon" aria-label="Your graveyard" title="Your graveyard" onClick={()=>setPanel('own')}><Archive size={20}/></button>
    </div>
    <div className="wm-hand" aria-label="Your hand">
      <div className="wm-cards">
        {!hand.length && <span className="wm-empty">Your hand is empty.</span>}
        {hand.map((card,i)=>{
          const offset=i-(hand.length-1)/2
          const live=canCast(b,i)
          return <button key={i+'-'+card.id} className={'wm-inhand '+(live?'live':'')}
            aria-label={'Inspect '+card.name+' · '+castCost(b,i)+' mana'+(live?' · playable':'')}
            style={{'--tilt': Math.max(-7,Math.min(7,offset*2))+'deg','--lower':Math.min(16,offset*offset*1.5)+'px'} as CSSProperties}
            disabled={busy} onClick={()=>{setCasting(null);setDetail(i)}}>
              <CardFace card={card} cost={castCost(b,i)}/>
          </button>
        })}
      </div>
    </div>
    {focused && detail!==null && <Detail card={focused} close={end}>
      {focused.cost!==castCost(b,detail) && <p>Concord reduces the cost by 1 mana.</p>}
      {canCast(b,detail) ? <button className="btn primary wm-cast" onClick={()=>cast(detail)} disabled={busy}>
        <Sparkles size={18}/>{targets(b,detail).length?'Choose target':'Cast'} · {castCost(b,detail)} mana</button>
        :<p className="muted">{unavailable(b,detail)}</p>}
    </Detail>}
    {panel==='guide' && <Modal title="Duel guide" close={end}>
      <Rule world={v.world!}/>
      <p><b>Mana.</b> Refill and gain one capacity each turn, up to 10. The second player gets 1 bonus mana on their first two turns. Control two creatures of a school to reduce its costs by 1, down to 1.</p>
      <p><b>Attack.</b> Play cards from your hand, then tap your ready creatures to send them into combat. Attacking ends your turn. Creatures usually rest on entry and after attacking.</p>
      <p><b>Defend.</b> Spend leftover mana on spells. Pair an attacker with a blocker, one to one. Tap a pair to undo. Unblocked power hits your life. Surviving creatures heal after combat.</p>
      <p><b>Win.</b> Bring your opponent to zero life. Each draw from an empty deck deals escalating damage.</p>
      <p className="muted">1–9 inspect cards · A select all · L log · Esc cancel</p>
    </Modal>}
    {(panel==='own'||panel==='other') && <Modal title={panel==='own'?'Your field':foe.name+'’s field'} close={end}>
      {(()=>{const s=panel==='own'?you:foe;return <>
        <p>{s.life} life · {s.deckSize} in deck · {s.handSize} in hand · {s.mana} mana</p>
        {!!s.fatigue && <p>Next draw costs {s.fatigue+1} life.</p>}
        <h3>Creatures</h3>
        {!s.units.length && <p className="muted">No creatures in play.</p>}
        {s.units.map(u=><CardRow key={u.id} card={{...u.card,power:u.attack,health:u.health}} click={()=>inspect(u.card)}/>)}
        <h3>Graveyard</h3>
        {!s.grave.length && <p className="muted">The graveyard is empty.</p>}
        {s.grave.slice().reverse().map((card,i)=><CardRow key={i} card={card} click={()=>inspect(card)}/>)}
      </>})()}
    </Modal>}
    {panel==='journal' && <Modal title="Battle log" close={end}>
      <div className="wm-journal">{b.log.slice().reverse().map((event,i)=><p key={i}>{event}</p>)}</div>
      <button className="btn wm-cast" onClick={()=>setPanel('concede')}><Flag size={16}/>Concede duel</button>
    </Modal>}
    {panel==='concede' && <Modal title="Concede this duel?" close={end}>
      <p>{foe.name} will win this match. The world stays in your archive.</p>
      <div className="row center"><button className="btn" onClick={()=>send({type:'concede'})} disabled={busy}>Concede</button>
        <button className="btn primary" onClick={end}>Keep playing</button></div>
    </Modal>}
  </section>
}
