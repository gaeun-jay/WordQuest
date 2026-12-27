// Runtime configuration contains only the project origin and publishable key.
// Access tokens stay in memory. The session function holds the refresh cookie.
export function connect({url,publishableKey}){
  const origin=new URL(url)
  if(origin.protocol!=='https:' || !publishableKey?.startsWith('sb_publishable_'))throw Error('서버 설정 확인 필요')
  let access='',expires=0,refreshing,owner
  const headers={'content-type':'application/json',apikey:publishableKey}
  async function session(op,fields={}){
    const response=await fetch(origin.origin+'/functions/v1/quest-session',{
      method:'POST',credentials:'include',headers,body:JSON.stringify({op,...fields})
    })
    if(!response.ok){
      if(response.status===401 && op==='resume')return false
      throw Error('로그인 실패')
    }
    const data=await response.json()
    if(op!=='logout' && (!data.owner || !data.access || (op==='resume' && owner && owner!==data.owner)))
      throw Error('세션 변경')
    owner=data.owner
    access=data.access||''
    expires=data.expires||0
    return !!access
  }
  async function ensureSession(){
    if(expires<Date.now()/1000+45){
      refreshing ||= session('resume').finally(()=>{refreshing=null})
      if(!await refreshing)throw Error('세션 만료')
    }
  }
  async function rpc(name,args){
    await ensureSession()
    const response=await fetch(origin.origin+'/rest/v1/rpc/'+name,{
      method:'POST',headers:{...headers,Authorization:'Bearer '+access},body:JSON.stringify(args)
    })
    if(!response.ok)throw Error('저장 또는 조회 실패')
    return response.json()
  }
  return {
    resume:()=>session('resume'),
    login:(number,name,pin)=>session('login',{number,name,pin}),
    async logout(){try{await ensureSession();await session('logout',{access})}finally{access='';expires=0;owner=null}},
    action:(op,d,item,val,pos)=>rpc('quest_action',{op,d,item,val,pos}),
    ranking:weekly=>rpc('quest_ranking',{weekly})
  }
}
