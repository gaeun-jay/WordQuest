export function parseCSV(source) {
  const rows = []
  let row = [], value = '', quoted = false
  const text = source.replace(/^\uFEFF/, '') + '\n'
  for (let i=0; i<text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i+1] === '"') { value += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(value.replace(/\r$/, ''))
      value = ''
      if (c === '\n') {
        if (row.length > 1) rows.push(row)
        row = []
      }
    } else value += c
  }
  if (quoted) throw Error('CSV 따옴표 오류')
  const headers = rows.shift()
  return rows.map(values => {
    if (headers.length !== values.length) throw Error('CSV 열 오류')
    return Object.fromEntries(headers.map((h,i)=>[h,values[i]]))
  })
}

export function shuffle(ids) {
  const a = [...ids]
  for (let i=a.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1))
    ;[a[i],a[j]] = [a[j],a[i]]
  }
  return a
}

export const initial = () => ({plans:[], saved:[], wrong:{}, ledger:[], cursor:0})
export const roundDay=day=>(day-1)%88+1
export const roundNo=day=>Math.ceil(day/88)
export function beginRound(state,words,completedDay){
  if(!completedDay || completedDay%88 || state.plans.length!==completedDay ||
     !state.plans.slice(-88).every(p=>p.done))return null
  const before=state.cursor
  state.cursor=0
  const plan=appendPlan(state,words)
  if(!plan)state.cursor=before
  return plan
}
export function assign(state, words, today) {
  const last = state.plans.at(-1)
  // An older client may have preassigned Day 2 immediately after Day 1.
  if(last && roundDay(last.day)===2 && !last.shuffled && !last.done && !last.studied &&
     !last.visited.length && !Object.keys(last.answers).length && last.index===0){
    const pool=words.slice(100)
    if(pool.length>=60 && pool.every(w=>w.content_status==='ready') &&
       last.ids.slice(last.review).every((id,i)=>pool[i]?.id===id)){
      last.ids=last.ids.slice(0,last.review).concat(shuffle(pool).slice(0,60).map(w=>w.id))
      last.order=shuffle(last.ids)
      last.shuffled=true
    }
  }
  if (last && (!last.done || last.day%88===0)) return last
  return appendPlan(state,words)
}

// Free practice uses a separate state and never completes skipped days.
export function practiceDay(state,words,day) {
  if(!Number.isInteger(day)||day<1||day>88)return null
  while(state.plans.length<day){
    if(!appendPlan(state,words))return null
  }
  state.current=day
  return state.plans[day-1]
}

function appendPlan(state,words) {
  const last=state.plans.at(-1)
  const day = state.plans.length+1
  const exam = roundDay(day)%15 === 0
  let ids, fresh = []
  if (exam) {
    const period = state.plans.slice(-14)
    const errors = new Map()
    for (const id of period.flatMap(p=>p.misses)) errors.set(id,(errors.get(id)||0)+1)
    ids = shuffle(new Set(period.flatMap(p=>p.ids)))
      .sort((a,b)=>(errors.get(b)||0)-(errors.get(a)||0)).slice(0,100)
  } else {
    if(roundDay(day)===1){
      fresh=words.slice(0,100)
    }else{
      const used=new Set(state.plans.slice(1-roundDay(day)).flatMap(plan=>plan.ids))
      const pending=words.findIndex(w=>w.content_status!=='ready')
      const available=words.slice(0,pending<0?words.length:pending).filter(w=>!used.has(w.id))
      if(available.length<Math.min(60,words.length-state.cursor))return null
      fresh=shuffle(available).slice(0,60)
    }
    if (!fresh.length || fresh.some(w=>w.content_status!=='ready')) return null
    const previous = roundDay(day)===1?null:state.plans.findLast(p=>!p.exam)
    const saved = new Set(state.saved)
    const missed = new Set(previous?.misses)
    const priority = id => missed.has(id) ? 0 : saved.has(id) ? 1 : 2
    const review = shuffle(previous?.ids||[]).sort((a,b)=>priority(a)-priority(b)).slice(0,40)
    ids = review.concat(fresh.map(w=>w.id))
  }
  const plan = {day,exam,ids,shuffled:true,review:exam?0:ids.length-fresh.length, order:shuffle(ids),
    visited:[], answers:{}, index:0, question:0, misses:[]}
  state.cursor += fresh.length
  state.plans.push(plan)
  return plan
}

export const dateKST = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
export const shift = (date,n) => new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10)
export function streak(state,date) {
  const dates = new Set(state.plans.map(p=>p.done))
  if (!dates.has(date)) date = shift(date,-1)
  let n=0
  while (dates.has(shift(date,-n))) n++
  return n
}
export const XP = {study:100,daily:50,correct:1,exam:200,week:100,level:1000}
export const normalize = s => s.normalize('NFKC').trim().toLowerCase().replace(/[‘’]/g,"'").replace(/[‐‑–—]/g,'-')
export const answer = (p,w) => p.exam?w.cloze_answer:w.word
function award(state,p,date,key,xp) {
  if (!state.ledger.some(e=>e.day===p.day && e.key===key))
    state.ledger.push({day:p.day,date,key,xp})
}
export function finish(state,p,date) {
  if (p.exam || p.studied || p.index!==p.ids.length-1 || !p.ids.every(id=>p.visited.includes(id))) return
  p.studied = date
  award(state,p,date,'study',XP.study)
}
export function submit(state,p,byId,date) {
  if (p.done || (!p.exam && !p.studied)) return
  p.misses = p.order.filter(id=>normalize(p.answers[id]||'')!==normalize(answer(p,byId.get(id))))
  p.done = date
  for (const id of p.misses) {
    state.wrong[id] = {count:(state.wrong[id]?.count||0)+1,date,day:p.day}
  }
  award(state,p,date,'test',p.exam?XP.exam:XP.daily+XP.correct*(p.ids.length-p.misses.length))
  if (streak(state,date)%7===0 && !state.ledger.some(e=>e.key==='week' && e.date===date)) award(state,p,date,'week',XP.week)
}
