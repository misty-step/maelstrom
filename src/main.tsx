import {useEffect,useState,useRef,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {BookOpen,Volume2,VolumeX,LogIn,ArrowLeft,ChevronRight,UserRound,Feather,Swords,LibraryBig,Sparkles,Users,Shuffle,Dices,Check,ScrollText,HelpCircle,Sun,LogOut,Plus,Crown,X,LoaderCircle,Play,KeyRound,Flame} from 'lucide-react'
import '@fontsource/cinzel/latin-600.css'
import '@fontsource/cinzel/latin-700.css'
import '@fontsource/alegreya/latin-400.css'
import '@fontsource/alegreya/latin-400-italic.css'
import '@fontsource/alegreya/latin-600.css'
import '@fontsource/alegreya-sans/latin-400.css'
import '@fontsource/alegreya-sans/latin-500.css'
import '@fontsource/alegreya-sans/latin-700.css'
import './style.css';import './cards.css'
import {Sigil,Ornament,Modal,Rule,CardFace,Detail,CardRow,SchoolIcon} from './ui'
import {Lobby,Bracket,Draft,Builder,Result} from './Table'
import {Battle} from './Battle'
import {awaken,chime,soundOn,toggleAudio} from './audio'
import type {View,Action} from './engine'
import {SCHOOLS,KEYWORDS,type World,type Card} from './world'
type User={name:string,id:string,guest:boolean}
type Account={user:User|null,rooms:{code:string,title:string,phase:string,players:number,updated:number}[],worlds:{id:string,title:string,description:string,ruleName:string,ruleText:string,created:number}[]}
type Game={version:number,code:string,view:View,sourceTitle?:string}
type Page='login'|'signup'|'account'|'play'|'join'|'help'|'games'|'worlds'|'world'|'rule'|'bracket'|'menu'|null
type Plan={solo:boolean,worldId?:string,remixIds?:string[]}
const empty:Account={user:null,rooms:[],worlds:[]}
const query=(key:string)=>new URL(location.href).searchParams.get(key)?.toUpperCase()||''
const prompts=['A moon stolen by a parliament of owls','Cities growing on the backs of wandering giants','A kingdom where memories are currency','Sea witches guarding a drowned library','A star that falls in love with a mountain','An orchard of dragons blooming in winter']
const stageLabels:Record<string,string>={lobby:'Lobby',draft:'Draft',build:'Deckbuilding',battle:'Duel',complete:'Finished'}
async function api<T>(path:string,body?:unknown):Promise<T>{
 const r=await fetch('/api/'+path,{...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),signal:AbortSignal.timeout(18000)})
 const data=await r.json<T & {error?:string}>().catch(()=>null)
 if(!r.ok||!data)throw Object.assign(new Error(data?.error||'Lost touch with the table. Try again.'),{status:r.status})
 return data
}
function Lights(){
 return <div className="lights" aria-hidden>{Array.from({length:40},(_,i)=><i key={i} style={{left:(i*17.24%99)+'%',bottom:(i*43.7%94)+'%',animationDelay:-(i*3.9%14)+'s',animationDuration:7+i%8+'s'}}/>)}</div>
}
function How(){
 return <div className="instructions">
 <h3>Draft a world</h3><p>Play solo against a bot or gather up to eight players. Each player can suggest an idea. Your world has a special rule that shapes every duel.</p>
 <p>Take one card at a time from three packs of ten. The rest pass around the table. Pick 20 of your 30 cards for the duel. Look for a mix of costs and at least a dozen creatures.</p>
 <h3>Cast and attack</h3><p>Bring your rival from 18 life to zero. Your mana refills and grows by one each turn, up to ten. The second player gets a bonus mana on their first two turns. Empty deck? Each missed draw hurts more.</p>
 <p>Play creatures and spells, then choose attackers and end your turn. Creatures usually wait a turn to attack. Keep some ready to defend. Two creatures of the same school discount its cards by one, down to one.</p>
 <h3>Defend</h3><p>Spend leftover mana on spells as you defend. Pair each attacker with a ready blocker, or take the hit. The left number is damage and the right is health. Survivors heal at the end of the turn.</p>
 <h3>Abilities</h3>{Object.entries(KEYWORDS).map(([word,def])=><p key={word}><b>{word}.</b> {def}</p>)}
 <p>In groups, the last duelist standing wins the tournament. Each round starts once all the other duels are over.</p>
 </div>
}
function AccountForm({mode,switchTo,submit,busy,guest}:{mode:'signup'|'login',switchTo:(page:Page)=>void,submit:(name:string,password:string)=>void,busy:boolean,guest:boolean}){
 const signup=mode==='signup'
 return <form className="auth" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);submit(String(data.get('name')),String(data.get('password')))}} >
 {guest&&<p className="muted">{signup?'Keep your guest drafts and saved worlds on any device.':'Signing in replaces this guest session. Create a new account to keep guest progress.'}</p>}
 <label>Player name<input name="name" autoComplete="username" autoCapitalize="none" minLength={3} maxLength={24} required placeholder="Your name at the table"/></label>
 <label>Password<input type="password" name="password" autoComplete={signup?'new-password':'current-password'} minLength={8} maxLength={128} required placeholder="At least 8 characters"/></label>
 <button disabled={busy} className="btn primary full">{busy?'One moment…':signup?'Create account':'Sign in'}</button>
 <button type="button" className="link full" onClick={()=>switchTo(signup?'login':'signup')}>{signup?'Already playing? Sign in':'New here? Create account'}</button></form>
}
function App(){
 const [me,setMe]=useState<Account>(empty),[game,setGame]=useState<Game|null>(null),[page,setPage]=useState<Page>(query('join')?'join':null)
 const [sound,setSound]=useState(soundOn),[busy,lock]=useState(false),[loaded,ready]=useState(false)
 const [notice,msg]=useState(''),[offline,disconnected]=useState(false),[code,invite]=useState(query('join').slice(0,6))
 const [plan,setup]=useState<Plan>({solo:true}),[idea,write]=useState(''),[inspect,see]=useState<Card|null>(null)
 const [book,read]=useState<World|null>(null),[parents,combine]=useState<string[]>([]),[revealed,reveal]=useState(''),[working,spin]=useState(false)
 const inFlight=useRef(false), v=game?.view, world=v?.world
 const account=me.user,guest=!!account?.guest,playing=v?.stage==='battle'&&v.battle&&!v.battle.winner
 const current=me.rooms.filter(r=>r.phase!=='complete')
 
 const isReveal=!!(game&&v?.stage==='draft'&&v.pick===1&&v.round===1&&revealed!==game.code&&sessionStorage.getItem('seen-'+game.code)!=='yes')
 const [err,setErr]=useState('')
 function open(p:Page){setErr('');setPage(p)}
 function close(){open(null)}
 const [nowhere,notFound]=useState(location.pathname!=='/')
 useEffect(()=>{if(notice){const t=setTimeout(()=>msg(''),5000);return()=>clearTimeout(t)}},[notice])
 useEffect(()=>{document.addEventListener('pointerdown',awaken);return()=>document.removeEventListener('pointerdown',awaken)},[])
 useEffect(()=>{
  let live=true
  const load=async()=>{
    try{
     const a=await api<Account>('me');if(!live)return;setMe(a)
     const id=query('table')
     if(id&&a.user){const g=await api<Game>('rooms/'+encodeURIComponent(id));if(live)setGame(g)}
     else if(id){invite(id);open('join')}
    }catch(e){msg((e as Error).message)}
    finally{if(live)ready(true)}
  };void load()
  const back=()=>location.reload();window.addEventListener('popstate',back);return()=>{live=false;window.removeEventListener('popstate',back)}
 },[])
 useEffect(()=>{
   if(!game||game.view.stage==='complete'||(game.view.stage!=='lobby'&&!game.view.players.some(p=>!p.bot&&p.id!==game.view.me)))return
   let live=true,pending=false
   async function update(){
    if(!live||pending||inFlight.current||document.hidden)return
    pending=true
    try{
      const next=await api<Game|{unchanged:true}>('rooms/'+game!.code+'?since='+game!.version)
      if(!live||inFlight.current)return
      disconnected(false)
      if('view'in next){
        if(next.view.stage!==game!.view.stage)chime('reveal')
        else if(next.view.battle?.priority===next.view.me||(!game!.view.pack.length&&next.view.pack.length))chime('turn')
        setGame(last=>last?.code===next.code&&last.version<next.version?next:last)
      }
    }catch{if(live)disconnected(true)}finally{pending=false}
   }
   const t=setInterval(update,1400);document.addEventListener('visibilitychange',update)
   return()=>{live=false;clearInterval(t);document.removeEventListener('visibilitychange',update)}
 },[game])
 useEffect(()=>{window.scrollTo(0,0);if(v?.stage==='build'||v?.stage==='battle'){see(null);close()}},[v?.stage])
 async function task(fn:()=>Promise<void>,generating=false){
   if(inFlight.current)return
   inFlight.current=true;lock(true);spin(generating);setErr('');msg('')
   try{await fn()}catch(e){
    const error=e as Error&{status?:number}
    const text=error.status?error.message:'Connection interrupted. Try again.'
    if(page)setErr(text);else msg(text)
    if(error.status===409&&game){try{setGame(await api<Game>('rooms/'+game.code))}catch{}}
    if(error.status===401&&game){setGame(null);setMe(empty);open('login')}
   }finally{inFlight.current=false;lock(false);spin(false)}
 }
 async function ensure(){
   if(account)return
   setMe(await api<Account>('guest',{}))
 }
 function enter(g:Game){
  setGame(g);see(null);close();notFound(false);disconnected(false);write('');combine([])
  if(query('table')!==g.code)history.pushState(null,'','/?table='+g.code)
  chime(g.view.world?'reveal':'pick')
 }
 function home(){
   if(busy)return
   close();setGame(null);see(null);notFound(false);disconnected(false)
   history.pushState(null,'','/')
   void task(async()=>setMe(await api<Account>('me')))
 }
 function start(p:Plan){
   setup(p);write('');open('play');chime()
 }
 function submit(){void task(async()=>{
   await ensure();const g=await api<Game>('rooms',{...plan,idea:idea.trim()});enter(g)
 },plan.solo)}
 function act(action:Action){
   if(!game)return
   void task(async()=>{
     const next=await api<Game>('rooms/'+game.code,{action,version:game.version,seq:game.view.seq})
     if(next.view.stage!==game.view.stage)chime('reveal')
     else chime(action.type==='attack'&&action.attackers.length||action.type==='block'?'clash':action.type==='cast'?'cast':action.type==='pick'?'pick':'soft')
     setGame(next);disconnected(false)
   },action.type==='start')
 }
 function resume(id:string){void task(async()=>enter(await api<Game>('rooms/'+id)))}
 function viewWorld(id:string){void task(async()=>{const data=await api<{world:World}>('worlds/'+id);read(data.world);open('world')})}
 function archive(){combine([]);open('worlds');void task(async()=>setMe(await api<Account>('me')))}
 function sign(){open(!account?'login':guest?'signup':'account')}
 const tools=<><button className="icon" aria-label={sound?'Mute sound':'Enable sound'} title={sound?'Mute':'Enable sound'} onClick={()=>setSound(toggleAudio())}>{sound?<Volume2/>:<VolumeX/>}</button>
 <button className={'account '+(v?'icon':'btn')} title={account?.name||'Sign in'} aria-label={guest?'Save guest account':account?'Account':'Sign in'} onClick={sign}><UserRound/>{!v&&<span>{guest?'Save progress':account?.name||'Sign in'}</span>}</button></>
 const error=err?<p role="alert" className="error">{err}</p>:null
 const tableProps=v?{v,act,busy,inspect:see}:null
 const base=plan.worldId?me.worlds.find(w=>w.id===plan.worldId)?.title||world?.name||'Saved world':null
 return <div className={'shell '+(playing?'in-duel':game?'in-table':'on-title')}>
 <div className="scenery"/>{!playing&&<Lights/>}
 <header className="bar">
 {v?<><button className="icon" onClick={()=>open('menu')} aria-label="Game menu"><ArrowLeft/></button>
 <button className="world-name" onClick={()=>open(world?'rule':'help')}>{world?.name||'Wild Magic'}<BookOpen size={18}/></button>
 <div className="row tools"><button className="icon help" aria-label="How to play" onClick={()=>open('help')}><HelpCircle/></button>{tools}</div></>:
 <><button className="link manual" onClick={()=>open('help')}><BookOpen/> How to play</button><div className="row tools">{tools}</div></>}
 </header>
 {nowhere?<div className="page-center"><div className="panel"><Sigil/><h1>Lost in the wilds</h1><p>This path ends here.</p><button className="btn primary" onClick={home}>Return home</button></div></div>:!v?
 <main className="title-page"><div className="title-body">
 <div className="crest"><Ornament/></div>
 <h1 className="wordmark"><span>Wild</span><span>Magic</span></h1>
 <p className="subtitle">A new world in every draft.</p>
 <div className="start-actions">
 {current.length>0&&<button className="btn resume" onClick={()=>open('games')}><Play/>Resume game <ChevronRight/></button>}
 <button className="btn primary large" disabled={!loaded||busy} onClick={()=>start({solo:true})}><Swords/>Play solo</button>
 <button className="btn large" disabled={!loaded||busy} onClick={()=>start({solo:false})}><Users/>Play with friends</button>
 <div className="title-links"><button className="link" onClick={()=>{invite('');open('join')}}><KeyRound/>Join by code</button><i/><button className="link" onClick={archive}><LibraryBig/>My worlds</button></div>
 </div>
 </div></main>:game&&tableProps?
 <div className={'table-stage '+v.stage}>
 {v.stage==='lobby'?<Lobby {...tableProps} sourceTitle={game.sourceTitle}/>:isReveal&&world?
 <div className="page-center"><section className="panel reveal">
 <div className="reveal-fan">{[v.pack[1],v.pack[0],v.pack[2]].filter(Boolean).map(c=><span key={c.id}><CardFace card={c}/></span>)}</div>
 <h1>{world.name}</h1><p className="lore">{world.lore}</p><Rule world={world}/>
 <button className="btn primary large" onClick={()=>{sessionStorage.setItem('seen-'+game.code,'yes');reveal(game.code);chime('reveal')}}><Sparkles/>Open first pack</button>
 </section></div>:v.stage==='draft'?<Draft {...tableProps}/>:v.stage==='build'?<Builder {...tableProps}/>:
 playing?<Battle {...tableProps} showBracket={()=>open('bracket')}/>:<Result v={v} guest={guest} save={sign} home={home} redraft={()=>start({solo:true,worldId:world?.id})}/>}
 </div>:null}
 {page==='menu'&&<Modal title="Game menu" close={close}><p>Table {v?.code} · Progress saved</p>
 <button className="btn full primary" onClick={close}>Continue playing</button>
 <button className="btn full" onClick={()=>open('help')}>How to play</button>
 {world&&<button className="btn full" onClick={()=>open('rule')}>World rule</button>}
 {v?.bracket.length?<button className="btn full" onClick={()=>open('bracket')}>Tournament</button>:null}
 <button className="link full" onClick={home}>Save and return to menu</button></Modal>}
 {page==='bracket'&&v&&<Modal title="Tournament" close={close}><Bracket v={v}/></Modal>}
 {page==='rule'&&world&&<Modal title={world.name} close={close}><p className="lore">{world.lore}</p><Rule world={world}/><p>Control two creatures from one school to pay one less mana for that school’s cards.</p><button className="btn full" onClick={()=>open('help')}>How to play</button></Modal>}
 {page==='help'&&<Modal title="How to play" close={close}><How/></Modal>}
 {(page==='login'||page==='signup')&&<Modal title={page==='signup'?'Create account':'Welcome back'} close={close}>
 {error}<AccountForm mode={page} switchTo={open} guest={guest} busy={busy} submit={(name,password)=>void task(async()=>{
  const a=await api<Account>(page,{name,password});setMe(a);close()
  if(game&&a.user?.id!==v?.me){setGame(null);history.replaceState(null,'','/')}
  msg('Welcome, '+a.user!.name+'.');chime('pick')
  if(query('join')&&!game)open('join')
 })}/></Modal>}
 {page==='account'&&account&&<Modal title={account.name} close={close}><p>Your games and worlds are saved to this account.</p>{error}<button className="btn full" onClick={archive}><LibraryBig/>My worlds</button><button className="link full" disabled={busy} onClick={()=>void task(async()=>{await api('logout',{});setMe(empty);setGame(null);close();history.replaceState(null,'','/')})}><LogOut/>Sign out</button></Modal>}
 {page==='join'&&<Modal title="Join a table" close={close}><form className="auth" onSubmit={e=>{e.preventDefault();void task(async()=>{await ensure();enter(await api<Game>('rooms/'+code+'/join',{}))})}}>
 <label>Six-character invite code<input placeholder="ABC234" value={code} onChange={e=>invite(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g,'').slice(0,6))} autoComplete="off" maxLength={6}/></label>{error}
 <button className="btn primary full" disabled={code.length!==6||busy}>Join table</button>
 {!account&&<button type="button" className="link full" onClick={sign}>Sign in first</button>}</form></Modal>}
 {page==='play'&&<Modal title={base?'Redraft '+base:plan.remixIds?'Remix worlds':plan.solo?'Solo draft':'Play with friends'} close={close}>
 <form className="auth" onSubmit={e=>{e.preventDefault();submit()}}>
 <p className="intro">{plan.solo?'Draft three packs, build a 20-card deck and face a rival mage.':'Invite up to seven friends. Draft together, then duel for the crown.'}</p>
 {(base||plan.remixIds)&&<div className="filters center">{[true,false].map(s=><button key={String(s)} type="button" aria-pressed={plan.solo===s} onClick={()=>setup({...plan,solo:s})}>{s?'Solo':'With friends'}</button>)}</div>}
 {!base&&<label>What should this world hold? <small className="muted">Optional</small>
 <textarea maxLength={160} rows={3} placeholder="Floating gardens, forgotten gods, a little mischief…" value={idea} onChange={e=>write(e.target.value)}/>
 <button className="link random" type="button" onClick={()=>write(prompts.filter(p=>p!==idea)[Math.floor(Math.random()*(prompts.length-1))])}><Dices/>Suggest an idea</button></label>}
 {error}<button className="btn primary full" disabled={busy}><Sparkles/>{plan.solo?'Start draft':'Create table'}</button>
 {!plan.solo&&<button type="button" className="link full" onClick={()=>open('join')}>Join by code</button>}
 </form></Modal>}
 {page==='games'&&<Modal title="Your games" close={close}>{error}
 {current.map(g=><button className="entry" key={g.code} onClick={()=>resume(g.code)}><Sigil/><span>{g.title}<small>{stageLabels[g.phase]} · {g.players} players · {g.code}</small></span><ChevronRight/></button>)}</Modal>}
 {page==='worlds'&&<Modal title="My worlds" close={close}>{error}
 {!me.worlds.length?<div className="empty"><Sigil size={60}/><p>Your first world will appear here when the draft begins.</p><button className="btn primary" onClick={()=>start({solo:true})}>Play solo</button></div>:<>
 <p className="muted">Open a world to redraft it, or select up to two to remix.</p>
 <button className="btn full" disabled={!parents.length} onClick={()=>start({solo:true,remixIds:parents})}><Shuffle/>Remix {parents.length||''}</button>
 {me.worlds.map(w=><div className="row" key={w.id}>
 <button aria-label={'Select '+w.title} className="icon" aria-pressed={parents.includes(w.id)} disabled={parents.length>=2&&!parents.includes(w.id)} onClick={()=>combine(x=>x.includes(w.id)?x.filter(i=>i!==w.id):[...x,w.id])}>{parents.includes(w.id)?<Check/>:<Plus/>}</button>
 <button className="entry" onClick={()=>viewWorld(w.id)}><span>{w.title}<small>{w.ruleName} · {new Date(w.created).toLocaleDateString()}</small></span><ChevronRight/></button></div>)}</>}
 {guest&&<button className="link full" onClick={sign}>Keep these worlds with an account</button>}{!account&&<button className="link full" onClick={sign}>Sign in to your archive</button>}</Modal>}
 {page==='world'&&book&&<Modal title={book.name} close={()=>open('worlds')}><p className="lore">{book.lore}</p><Rule world={book}/>
 <div className="row wrap center"><button className="btn primary" onClick={()=>start({worldId:book.id,solo:true})}>Redraft</button><button className="btn" onClick={()=>start({remixIds:[book.id],solo:true})}>Remix</button></div>
 <h3>{book.cards.length} cards</h3>
 {book.cards.map(c=><CardRow key={c.id} card={c} click={()=>see(c)}/>)}</Modal>}
 {inspect&&<Detail card={inspect} close={()=>see(null)}/>}
 {working&&<Modal title="Weaving your world" close={()=>{}}><div className="spin"><Sigil size={70}/></div><p className="muted">Dealing the first packs…</p></Modal>}
 {(notice||offline)&&<div className="toast" role="status">{notice||'Reconnecting to the table…'}</div>}
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>)

