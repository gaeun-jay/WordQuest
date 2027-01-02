import {parseCSV,initial,assign,finish,submit,answer,dateKST,streak,shift,XP,roundDay,roundNo,beginRound} from './core.mjs?v=shuffle1'

import {server,embedded,sandbox} from './config.mjs'
import {connect} from './api.mjs?v=shuffle1'

const main=document.querySelector('main'), nav=document.querySelector('nav')
const key='wordquest.demo.v1'
const localDemo=()=>!server&&!sandbox
const sessionKey=sandbox?'quest.preview.session.v2':'demoSession'
let api, pending=Promise.resolve(), failed=false
function connectionError(){
  failed=true
  document.onkeydown=null
  nav.replaceChildren()
  main.replaceChildren(el('p','서버와 동기화하지 못했습니다. 마지막 변경 사항이 저장되지 않았을 수 있습니다.'))
  btn(main,'서버 기록 다시 열기',()=>location.reload())
}
let queuedAnswer,unsaved=0
function sync(...args){
  if(!api||failed)return
  if(args[0]==='answer' && queuedAnswer?.args[2]===args[2] && queuedAnswer.args[1]===args[1]){
    queuedAnswer.args=args
    return
  }
  const job={args}
  queuedAnswer=args[0]==='answer'?job:null
  unsaved++
  pending=pending.then(()=>{
    if(queuedAnswer===job)queuedAnswer=null
    if(!failed)return api.action(...job.args)
  }).catch(connectionError).finally(()=>{unsaved--})
}
window.addEventListener('beforeunload',e=>{
  if(unsaved){e.preventDefault();e.returnValue=''}
})
async function reloadServer(next='홈',day=null){
  main.inert=true
  nav.inert=true
  document.onkeydown=null
  try{
    await pending
    if(failed)return
    const snapshot=await api.action('load')
    words=snapshot.words
    byId=new Map(words.map(w=>[w.id,w]))
    delete snapshot.words
    state=snapshot
    show(next,day)
  }catch{connectionError()}
  finally{main.inert=false;nav.inert=false}
}
async function logout(){
  if(api){
    main.inert=nav.inert=true
    try{
      await pending
      await api.logout()
    }catch{return connectionError()}
    finally{main.inert=nav.inert=false}
    state=p=words=byId=null
  }else localStorage.setItem(sessionKey,'out')
  displayedLevel=null
  document.querySelector('.level-up')?.remove()
  wrongTab=false
  month=null
  login()
}
let words,byId,state,p,today,page='홈',wrongTab=false,weekly=true,month
function el(tag,txt='',cls='') {
  const node=document.createElement(tag)
  node.textContent=txt
  node.className=cls
  return node
}
function box(parent,cls='',tag='div') {
  const node=el(tag,'',cls)
  parent.append(node)
  return node
}
function btn(parent,label,fn,cls='',disabled=false) {
  const b=el('button',label,cls)
  b.type='button'
  b.disabled=disabled
  b.onclick=fn
  parent.append(b)
  return b
}
function bar(parent,value,max,label) {
  const meter=box(parent,'','progress')
  meter.max=max
  meter.value=value
  meter.setAttribute('aria-label',label)
}
function save() {
  if(api)return
  try { localStorage.setItem(sandbox?sandbox.key():key,JSON.stringify(state)) }
  catch { main.textContent='저장에 실패했습니다. 브라우저 저장 공간을 확인해 주세요.'; throw Error('저장 실패') }
}
function login() {
  main.replaceChildren()
  nav.replaceChildren()
  const form=box(main,'narrow','form'), panel=box(form,'','section')
  if(api)panel.append(el('h1','회원 로그인'))
  else panel.append(el('h1','데모 로그인'),el('p','이름 학습자 / 데모 PIN 0000'),el('p','실제 개인정보나 PIN은 입력하지 마세요.'))
  form.autocomplete='off'
  const fields=['이름',api?'개인 PIN':'데모 PIN'].map((name,i)=>{
    const label=el('label',name)
    panel.append(label)
    const input=box(label,'','input')
    input.required=true
    if(i===1){input.type='password';input.inputMode='numeric'}
    else {input.autocapitalize='none';input.spellcheck=false}
    return input
  })
  const msg=box(panel)
  msg.role='alert'
  const controls=box(panel,'controls')
  btn(controls,'로그인',null,'primary').type='submit'
  if(!api)btn(controls,'연습 계정으로 시작',start)
  form.onsubmit=async e=>{
    e.preventDefault()
    if(api){
      form.inert=true
      try{
        if(!await api.login(...fields.map(f=>f.value)))throw Error()
        await reloadServer()
      }catch{msg.textContent='로그인 정보를 확인해 주세요.'}
      finally{fields[1].value='';form.inert=false}
      return
    }
    if(fields.every((f,i)=>f.value===['학습자','0000'][i])) start()
    else msg.textContent='로그인 정보를 확인해 주세요.'
  }
  function start(){localStorage.setItem(sessionKey,'yes');show('홈')}
}
const pages={'홈':home,'학습':study,'시험':test,'단어장':books,'랭킹':ranking,'내 기록':profile}
let selectedDay=null
function show(next,day=next?null:selectedDay) {
  stopSpeech()
  page=next||page
  selectedDay=day
  if(api){
    today=state.today
    p=state.plans.find(plan=>plan.day===state.current)
  }else{
    state=sandbox?sandbox.read():JSON.parse(localStorage.getItem(key))||initial()
    today=sandbox?state.simDate:dateKST()
    p=sandbox && state.plans.at(-1)?.done===today ? state.plans.at(-1) : assign(state,words,today)
    save()
  }
  checkLevel()
  nav.replaceChildren()
  main.replaceChildren()
  document.onkeydown=null
  for(const name of Object.keys(pages)){
    const b=btn(nav,name,()=>api?reloadServer(name):show(name))
    if(name===page)b.setAttribute('aria-current','page')
  }
  main.classList.toggle('notebook',page==='단어장')
  if(['학습','시험','단어장'].includes(page)){
    if(day===null)dayMenu()
    else {
      p=state.plans.find(plan=>plan.day===day)
      if(p || (page==='단어장' && day===0))pages[page]()
      else dayMenu()
    }
  } else pages[page]()
  if(!main.contains(document.activeElement)) main.focus()
  window.scrollTo(0,0)
}
function dayLabel(day){
  return (day>88?roundNo(day)+'회차 · ':'')+'Day '+roundDay(day)
}
function roundButton(root,plan){
  if(!plan?.done || plan.day%88 || state.plans.at(-1)?.day!==plan.day || sandbox)return
  const button=btn(root,(roundNo(plan.day)+1)+'회차 Day 1 시작',async()=>{
    button.disabled=true
    if(api){
      sync('next_round',plan.day)
      return reloadServer('학습',plan.day+1)
    }
    const fresh=JSON.parse(localStorage.getItem(key))
    if(!fresh || !beginRound(fresh,words,plan.day))return show('홈')
    state=fresh
    save()
    show('학습',plan.day+1)
  },'primary')
}
function dayMenu(selected=roundNo(state.plans.at(-1)?.day||1)){
  main.append(el('h1',page))
  const latest=roundNo(state.plans.at(-1)?.day||1)
  if(latest>1){
    const selector=box(main,'','select')
    selector.ariaLabel='학습 회차'
    for(let n=latest;n>=1;n--)selector.add(new Option(n+'회차',String(n),false,n===selected))
    selector.onchange=()=>{
      main.replaceChildren()
      dayMenu(Number(selector.value))
      main.querySelector('select').focus()
    }
  }
  const grid=box(main,'days')
  if(page==='단어장'){
    const all=btn(grid,'전체 단어장',()=>show(page,0))
    all.append(el('small','북마크 '+state.saved.length+'개 / 오답 '+Object.keys(state.wrong).length+'개'))
  }
  const plans=new Map(state.plans.map(plan=>[plan.day,plan]))
  const limit=sandbox?15:88
  for(let n=1;n<=limit;n++){
    const day=(selected-1)*88+n
    const plan=plans.get(day)
    if(!plan && page==='단어장')continue
    const exam=n%15===0
    const locked=!plan || (page==='시험' && !exam && !plan.studied)
    let status
    if(!plan){
      status=exam?'종합 시험 · Day '+(n-1)+' 완료 후':'Day '+(n-1)+' 시험 완료 후 열림'
      if(!p && day===state.plans.length+1)status='콘텐츠 준비 중'
    }else if(page==='학습'){
      status=exam?(plan.done?'종합 시험 결과':'종합 시험 보기'):plan.studied?'다시 학습':plan.visited.length+' / '+plan.ids.length+'개 확인'
    }else if(page==='시험'){
      status=plan.done?'결과 보기':locked?'학습 후 열림':exam?'종합 시험':'일일 시험'
    }else{
      status='북마크 '+plan.ids.filter(id=>state.saved.includes(id)).length+'개 / 오답 '+plan.misses.length+'개'
    }
    const button=btn(grid,'',locked?null:()=>{
      if(page==='학습' && exam)return show('시험',day)
      if(page==='학습' && plan.studied){plan.index=0;save()}
      show(page,day)
    },'day day-label',locked)
    button.append(el('span','Day '+n,'day-title'))
    if(locked){
      const lock=el('span','','day-lock')
      lock.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="11" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/></svg>'
      lock.setAttribute('aria-label','잠김')
      button.append(lock)
    }
    button.append(el('small',status))
  }
}
function dayBack(root){
  const link=el('button','‹ Day 선택','day-back')
  link.type='button'
  link.onclick=()=>show(page)
  root.append(link)
}
function xp(from=''){return state.ledger.reduce((sum,e)=>sum+(e.date>=from?e.xp:0),0)}
const level=()=>1+Math.floor(xp()/XP.level)
let displayedLevel=null
function checkLevel(){
  const current=level()
  const increased=displayedLevel!==null && current>displayedLevel
  displayedLevel=current
  if(!increased)return
  document.querySelector('.level-up')?.remove()
  const badge=box(document.body,'level-up')
  badge.setAttribute('role','status')
  badge.setAttribute('aria-label','레벨 업! 레벨 '+current)
  badge.onanimationend=()=>badge.remove()
  setTimeout(()=>badge.remove(),2500)
}
function stats(root) {
  const s=box(root,'','section')
  const done=state.plans.filter(x=>x.done)
  const total=done.reduce((a,x)=>a+x.ids.length,0)
  const missed=done.reduce((a,x)=>a+x.misses.length,0)
  s.append(el('h2',(state.display||'학습자')+' LV '+level()),el('strong',xp()+' XP'))
  bar(s,xp()%XP.level,XP.level,'다음 레벨까지 진행률')
  s.append(el('p','다음 레벨까지 '+(XP.level-xp()%XP.level)+' XP'))
  const last=state.plans.at(-1)
  if(last && !sandbox){
    box(s,'row item').append(roundNo(last.day)+'회차 진행',el('b',done.filter(x=>roundNo(x.day)===roundNo(last.day)).length+' / 88 Day'))
    box(s,'row item').append('누적 학습 완료',el('b',done.length+' Day · '+Math.floor(done.length/88)+'회 완주'))
  }
  box(s,'row item').append('연속 학습',el('b',streak(state,today)+'일'))
  box(s,'row item').append('누적 정답률',el('b',total?Math.round(100*(total-missed)/total)+'%':'—'))
}
function calendar(root) {
  const s=box(root,'','section')
  month ||= today.slice(0,7)+'-01'
  const d=new Date(month),m=d.getUTCMonth()
  const row=box(s,'row')
  function move(offset) {
    d.setUTCMonth(m+offset)
    month=d.toISOString().slice(0,10)
    show()
  }
  btn(row,'‹',()=>move(-1)).ariaLabel='이전 달'
  row.append(el('b',d.getUTCFullYear()+'년 '+(m+1)+'월'))
  btn(row,'›',()=>move(1)).ariaLabel='다음 달'
  const grid=box(s,'calendar')
  for(const c of '일월화수목금토') grid.append(el('small',c))
  for(let i=0;i<d.getUTCDay();i++)box(grid)
  for(let i=0;shift(month,i).slice(0,7)===month.slice(0,7);i++){
    const date=shift(month,i)
    const status=state.plans.some(x=>x.done===date)?'completed':state.activity?.includes(date)?'started':''
    const cell=el('div',i+1,status+(date===today?' today':''))
    cell.ariaLabel=date+({completed:' 완료',started:' 학습 중'}[status]||'')
    grid.append(cell)
  }
}
function home() {
  if(sandbox){
    main.append(el('h1','15일 기능 테스트'))
    sandbox.controls()
  }else main.append(el('small',today),el('h1','오늘의 퀘스트'))
  const grid=box(main,'grid'),left=box(grid),right=box(grid)
  const hero=box(left,'hero','section')
  if(!p) hero.append(el('h2','다음 콘텐츠 준비 중'))
  else {
    const studying=!p.exam&&!p.studied
    const count=studying?p.visited.length:p.done?p.ids.length:Object.values(p.answers).filter(a=>a.trim()).length
    hero.append(el('small',dayLabel(p.day)+'   /   '+(p.exam?'종합 복습':'일반 학습')),
      el('h2',p.done?'퀘스트 완료':studying?'단어 카드 학습':p.exam?'예문 빈칸 시험':'영영 정의 시험'),
      el('p',count+' / '+p.ids.length+(studying?'개 확인':'문항')))
    bar(hero,count,p.ids.length,'퀘스트 진행률')
    btn(hero,p.done?'결과 보기':studying?(count?'이어서 학습':'학습 시작'):'시험 보기',()=>p.done?results(p):show(studying?'학습':'시험',p.day))
    roundButton(hero,p)
    const list=box(left,'','section')
    list.append(el('h2','오늘의 미션'))
    if(!p.exam) box(list,'row item').append('카드 학습 +'+XP.study+' XP',el('span',p.studied?'완료':p.visited.length+'개 확인'))
    box(list,'row item').append((p.exam?'종합 시험 +'+XP.exam:'일일 시험 +'+XP.daily+'~'+(XP.daily+p.ids.length))+' XP',el('span',p.done?'완료':studying?'학습 후 열림':'응시 가능'))
  }
  const links=box(left,'row','section')
  for(const wrong of [false,true])btn(links,(wrong?'오답 '+Object.keys(state.wrong).length:'북마크 '+state.saved.length)+'개',()=>{wrongTab=wrong;show('단어장',0)})
  stats(right)
  calendar(right)
}
function activity(){
  state.activity ||= []
  if(!state.activity.includes(today)) state.activity.push(today)
  save()
}
function toggle(id){
  if(state.saved.includes(id))state.saved=state.saved.filter(x=>x!==id)
  else state.saved.push(id)
  sync('bookmark',p?.day||state.plans.at(-1).day,id,state.saved.includes(id)?'yes':'no')
  save()
}
function study(){
  if(p.exam){main.append(el('h1','이번 Day는 종합 복습 시험입니다.'));btn(main,'시험 보기',()=>show('시험'));return}
  const id=p.ids[p.index]
  if(!p.visited.includes(id))p.visited.push(id)
  sync('visit',p.day,id,null,p.index)
  activity()
  card(id,true)
}
let currentSpeech
function stopSpeech(){
  if(!currentSpeech)return
  currentSpeech=null
  speechSynthesis.cancel()
}
function pronounce(word,status){
  status.textContent=''
  const synth=globalThis.speechSynthesis
  if(!synth||!globalThis.SpeechSynthesisUtterance){
    status.textContent='이 브라우저에서는 음성 재생을 지원하지 않아요.'
    return
  }
  stopSpeech()
  const unavailable='영국식 음성을 사용할 수 없어요. 기기의 영어(영국) 음성 설정을 확인해 주세요.'
  try{
    const voices=synth.getVoices().filter(v=>/^en[-_]GB\b/i.test(v.lang))
    if(!voices.length){
      status.textContent=unavailable
      return
    }
    const sound=new SpeechSynthesisUtterance(word)
    sound.lang='en-GB'
    sound.voice=voices.find(v=>v.localService)||voices[0]
    sound.rate=0.9
    currentSpeech=sound
    sound.onend=sound.onerror=e=>{
      if(currentSpeech!==sound)return
      currentSpeech=null
      status.textContent=e.type==='error'?unavailable:''
    }
    synth.speak(sound)
  }catch{
    currentSpeech=null
    status.textContent=unavailable
  }
}
function card(id,official=false,container=main,review=null) {
  container.replaceChildren()
  const root=box(container,'narrow'),w=byId.get(id)
  if(official){
    dayBack(root)
    box(root,'row').append(el('b',dayLabel(p.day)+' '+(p.index<p.review?'복습':'신규')),el('b',(p.visited.length)+' / '+p.ids.length+'개 학습'))
    bar(root,p.index+1,p.ids.length,'카드 위치')
  }
  const deck=box(root,'deck'),inner=box(deck,'card')
  inner.tabIndex=0
  inner.role='button'
  const front=box(inner,'face'),back=box(inner,'face back')
  front.lang='en'
  front.append(el('h2',w.word),el('span',w.pos_cefr))
  if(w.ipa)front.append(el('div',w.ipa,'ipa'))
  const status=box(front,'speech-status','small')
  status.lang='ko'
  status.setAttribute('role','status')
  const listen=btn(deck,'',()=>pronounce(w.word,status),'listen')
  listen.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8.5a5 5 0 0 1 0 7M19 5.5a9.2 9.2 0 0 1 0 13"/></svg>'
  listen.ariaLabel='영국식 발음 듣기'
  listen.title=listen.ariaLabel
  globalThis.speechSynthesis?.getVoices()
  const senses=w.definition_2?[1,2]:[1]
  function lines(field){
    return senses.flatMap(n=>{
      const value=w[field+'_'+n]?.trim()
      return value?[senses.length===1?value:n+'. '+value]:[]
    })
  }
  for(const [field,title] of Object.entries({definition:'Definition',synonyms:'Synonyms',usage:'Usage',example:'Examples'})){
    const entries=lines(field)
    if(entries.length)front.append(el('h3',title),...entries.map(value=>el('p',value)))
  }
  for(const meaning of lines('meaning_ko'))back.append(el('div',meaning))
  function flip(change){
    if(change)inner.classList.toggle('flip')
    const flipped=inner.classList.contains('flip')
    listen.hidden=flipped
    if(flipped)stopSpeech()
    front.setAttribute('aria-hidden',flipped)
    back.setAttribute('aria-hidden',!flipped)
  }
  flip(false)
  // Keep the text exposed to native selection, including both edge zones.
  let down,ignoreTap=false
  const selecting=()=>!window.getSelection().isCollapsed
  inner.onpointerdown=e=>{
    down=e.timeStamp
    ignoreTap=selecting()||!e.isPrimary
  }
  inner.onpointercancel=inner.oncontextmenu=()=>{ignoreTap=true}
  inner.onclick=e=>{
    if(selecting()||e.ctrlKey||e.metaKey||e.shiftKey)return
    if(e.detail && (ignoreTap||e.timeStamp-down>=450))return
    const rect=deck.getBoundingClientRect()
    const x=e.detail?(e.clientX-rect.left)/rect.width:0.5
    if(x<0.28)prev.click()
    else if(x>0.72)next.click()
    else flip(true)
  }
  inner.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();flip(true)}}
  const mark=btn(deck,'',()=>{toggle(id);paint()},'mark')
  function paint(){
    const saved=state.saved.includes(id)
    deck.classList.toggle('saved',saved)
    mark.textContent=saved?'★':'☆'
    mark.ariaLabel='북마크'
    mark.setAttribute('aria-pressed',saved)
  }
  paint()
  const index=official?p.index:review.index
  const last=index===(official?p.ids.length:review.length)-1
  function move(step){
    if(!official)return review.move(step)
    p.index+=step
    save()
    show()
  }
  const hint=box(root,'tap-guide','small')
  hint.id='tap-guide'
  const prev=btn(hint,'‹ 이전',()=>move(-1),'edge left',index===0)
  hint.append(el('b','한국어 뜻'))
  const next=btn(hint,'다음 ›',()=>move(1),'edge right',last)
  prev.ariaLabel='이전 카드'
  next.ariaLabel='다음 카드'
  inner.setAttribute('aria-describedby',hint.id)
  if(official&&last)btn(box(root,'actions'),p.studied?'목록으로':'학습 완료',()=>{
    if(p.studied)return show('학습')
    if(api){
      sync('finish',p.day)
      return reloadServer('시험',p.day)
    }
    finish(state,p,sandbox?today:dateKST());save();show('시험',p.day)
  },'primary',last&&p.visited.length!==p.ids.length)
  document.onkeydown=e=>{
    if(selecting()||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey)return
    if(e.key==='ArrowLeft')prev.click()
    if(e.key==='ArrowRight')next.click()
  }
  inner.focus({preventScroll:true})
}
function test(){
  if(p.done)return results(p)
  const root=box(main,'narrow')
  dayBack(root)
  root.append(el('h1',dayLabel(p.day)+' '+(p.exam?'종합 복습 시험':'일일 시험')))
  if(!p.exam&&!p.studied){root.append(el('p','학습 완료 후 시험이 열립니다.'));btn(root,'학습하기',()=>show('학습',p.day));return}
  activity()
  const id=p.order[p.question],w=api?p.prompts[id]:byId.get(id)
  root.append(el('b',(p.question+1)+' / '+p.order.length+'문항'))
  bar(root,p.question+1,p.order.length,'문항 위치')
  const form=box(root,'','form'),panel=box(form,'','section')
  const details=el('p',w.pos_cefr)
  const initialLetter=api?w.initial:answer(p,w).trim().charAt(0)
  if(initialLetter){
    const hint=el('span',`start\u00a0with\u00a0'${initialLetter}'`,'accent')
    hint.id='answer-hint'
    hint.lang='en'
    details.append('  ',hint)
  }
  const label=el('label',p.exam?'빈칸에 맞는 형태':'')
  panel.append(el('h2',p.exam?w.cloze_question:w.definition_1),details,label)
  const input=box(label,'','input')
  if(!p.exam)input.setAttribute('aria-label','영어 단어 입력')
  if(initialLetter)input.setAttribute('aria-describedby','answer-hint')
  input.autocomplete='off'
  input.spellcheck=false
  input.autocapitalize='none'
  input.value=p.answers[id]||''
  input.maxLength=150
  sync('question',p.day,id,null,p.question)
  input.oninput=()=>{
    p.answers[id]=input.value
    sync('answer',p.day,id,input.value,p.question)
    save()
  }
  const actions=box(form,'actions')
  btn(actions,'이전',()=>{p.question--;save();show()},'',!p.question)
  const last=p.question===p.order.length-1
  btn(actions,last?'답안 제출':'다음',null,'primary').type='submit'
  form.onsubmit=e=>{
    e.preventDefault()
    if(last){
      const blanks=p.order.filter(k=>!p.answers[k]?.trim()).length
      if(!confirm('미응답 '+blanks+'개입니다. 제출하면 수정할 수 없습니다. 제출할까요?'))return
      if(api){
        sync('submit',p.day)
        return reloadServer('시험',p.day)
      }
      submit(state,p,byId,sandbox?today:dateKST())
    }else p.question++
    save();show()
  }
  input.focus()
}
function results(plan){
  main.replaceChildren()
  const root=box(main,'narrow')
  btn(root,'‹ 뒤로가기',()=>show(page),'result-back')
  const missed=new Set(plan.misses)
  const correct=plan.order.length-missed.size
  root.append(el('h1',dayLabel(plan.day)+(plan.exam?' 종합 시험 결과':' 일일 시험 결과')),
    el('p',correct+' / '+plan.order.length+' 정답 ('+Math.round(correct*100/plan.order.length)+'%)'))
  roundButton(root,plan)
  const next=state.plans.find(candidate=>candidate.day===plan.day+1)
  if(next&&!next.done){
    const study=!next.exam&&!next.studied
    btn(root,dayLabel(next.day)+(study?' 학습하기':next.exam?' 종합 시험 보기':' 시험 보기'),
      ()=>show(study?'학습':'시험',next.day),'primary')
  }
  const tabs=box(root,'book-tabs result-tabs')
  const list=box(root,'word-list results','ul')
  const filters=[true,false].map(wrong=>btn(tabs,wrong?'오답 '+missed.size:'정답 '+correct,()=>render(wrong)))
  function render(wrong){
    filters.forEach((tab,i)=>tab.setAttribute('aria-pressed',wrong===(i===0)))
    list.replaceChildren()
    plan.order.forEach((id,i)=>{
      if(missed.has(id)!==wrong)return
      const row=box(list,'result-row','li')
      row.append(el('small',(i+1)+'번'),el('b',plan.solutions?.[id]||answer(plan,byId.get(id))))
      if(wrong)row.append(el('p','내 답안  '+(plan.answers[id]?.trim()||'미응답')))
    })
    if(!list.childElementCount)list.append(el('li',wrong?'틀린 문제가 없습니다.':'맞힌 문제가 없습니다.'))
  }
  render(missed.size>0)
  main.focus()
  window.scrollTo(0,0)
}
const bookCards=[false,false]
function books(){
  dayBack(main)
  main.append(el('h1',p?dayLabel(p.day)+' 단어장':'전체 단어장'))
  const toolbar=box(main,'book-toolbar')
  const tabs=box(toolbar,'book-tabs')
  for(const wrong of [false,true]){
    const tab=btn(tabs,wrong?'오답':'북마크',()=>{wrongTab=wrong;show()})
    tab.setAttribute('aria-pressed',wrong===wrongTab)
  }
  const mode=Number(wrongTab)
  const views=box(toolbar,'book-views')
  views.setAttribute('role','group')
  views.setAttribute('aria-label','단어장 보기 방식')
  for(const cards of [false,true]){
    const view=btn(views,cards?'낱말카드':'목록',()=>{
      bookCards[mode]=cards
      show()
      main.querySelector('.book-views [aria-pressed=true]').focus({preventScroll:true})
    })
    view.setAttribute('aria-pressed',cards===bookCards[mode])
  }
  const ids=wrongTab?(p?p.misses:Object.keys(state.wrong))
    :state.saved.filter(id=>!p||p.ids.includes(id))
  if(!ids.length){
    main.append(el('p',wrongTab?'기록된 오답이 없습니다.':'카드의 별표를 눌러 단어를 저장하세요.'))
    return
  }
  if(bookCards[mode])return reviewCards(ids)
  const list=box(main,'word-list','ul')
  for(const id of ids){
    const row=box(list,'word-row','li')
    const w=byId.get(id)
    const open=btn(row,'',()=>{main.replaceChildren();reviewCards(ids,ids.indexOf(id),true);window.scrollTo(0,0)},'word-open')
    open.append(el('b',w.word),el('span',[w.meaning_ko_1,w.meaning_ko_2].filter(Boolean).join(' / '),'word-meaning'))
    if(wrongTab)row.append(el('small',state.wrong[id].count+'회'))
    else btn(row,'해제',()=>{toggle(id);show()},'remove').ariaLabel=w.word+' 북마크 해제'
  }
}

// Keep navigation independent from the official Day cursor and visit history.
function reviewCards(ids,index=0,fromList=false){
  const root=box(main,'narrow')
  const controls=box(root,'row book-navigation')
  if(fromList)btn(controls,'‹ 단어장',()=>show())
  const counter=box(controls,'','b')
  counter.setAttribute('aria-live','polite')
  const slot=box(root,'')
  function move(step){
    if(!ids[index+step])return
    stopSpeech()
    index+=step
    counter.textContent=(index+1)+' / '+ids.length
    card(ids[index],false,slot,{index,length:ids.length,move})
  }
  move(0)
}
function ranking(){
  main.append(el('h1','학습 랭킹'))
  const periods=box(main,'controls periods')
  for(const mode of [true,false])btn(periods,mode?'이번 주':'누적',()=>{weekly=mode;show()},mode===weekly?'primary':'')
  if(api){
    const board=box(main,'','section')
    board.textContent='랭킹을 불러오는 중…'
    api.ranking(weekly).then(rows=>{
      board.textContent=rows.length?'':'공개된 랭킹이 없습니다.'
      for(const entry of rows)box(board,'row item').append(el('b',entry.place+'위 '+entry.display_name),
        el('span','LV '+entry.level+' '+entry.xp+' XP'),el('b',entry.status))
    }).catch(()=>{board.textContent='랭킹을 불러오지 못했습니다.'})
    return
  }
  const monday=shift(today,-((new Date(today).getUTCDay()+6)%7))
  const latest=state.plans.findLast(plan=>plan.done||plan.studied||plan.visited.length||
    plan.question>0||Object.values(plan.answers).some(Boolean))
  const progress=latest?dayLabel(latest.day)+(latest.done?' 완료':' 학습 중'):'미학습'
  box(main,'row','section').append(el('b','1위 학습자'),el('span','LV '+level()+' '+xp(weekly?monday:'')+' XP'),el('b',progress))
}
function profile(){
  const heading=box(main,'row profile-heading')
  heading.append(el('h1','내 기록'))
  btn(heading,'로그아웃',logout)
  stats(main)
  for(const plan of [...state.plans].reverse()){
    const row=box(main,'profile-record','section')
    row.append(el('b',dayLabel(plan.day)),el('p',plan.done||'진행 중'))
    if(plan.done)btn(row,'시험 결과',()=>results(plan))
  }
}
async function init(){
  if(server){
    api=connect(server)
    if(await api.resume())return reloadServer()
    return login()
  }
  if(embedded)words=embedded
  else{
    const response=await fetch('../data/oxford_word_seed.csv')
    if(!response.ok)throw Error('CSV')
    words=parseCSV(await response.text())
  }
  byId=new Map(words.map(w=>[w.id,w]))
  if(byId.size!==words.length || (!embedded&&words.length!==4973))throw Error('데이터 개수')
  const session=localStorage.getItem(sessionKey)
  if(session==='yes'||(sandbox&&session!=='out'))show()
  else login()
}
window.addEventListener('storage',e=>{
  if(!server&&[sandbox?sandbox.key():key,sessionKey].includes(e.key))location.reload()
})
init().catch(()=>{
  if(server)return connectionError()
  main.textContent='학습 데이터를 열 수 없습니다. 로컬 서버와 브라우저 저장 설정을 확인하세요.'
})
