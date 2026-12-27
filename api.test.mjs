import test from 'node:test'
import assert from 'node:assert/strict'
import {connect} from './api.mjs'

const config={url:'https://example.invalid',publishableKey:'sb_publishable_test'}
test('remote requests use an in-memory session, never submit XP or an owner',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push({url,...options})
    return Response.json(url.endsWith('quest-session')?{owner:'member-a',access:'fixture',expires:Date.now()/1000+900}:true)
  })
  const api=connect(config)
  await api.resume()
  await api.action('answer',3,'w0012','response',12)
  await api.action('submit',3)
  await api.ranking(true)
  await api.logout()
  assert.equal(calls[0].credentials,'include')
  assert.equal(calls[1].headers.Authorization,'Bearer fixture')
  assert.deepEqual(JSON.parse(calls[1].body),{op:'answer',d:3,item:'w0012',val:'response',pos:12})
  assert.deepEqual(JSON.parse(calls[2].body),{op:'submit',d:3})
  assert.deepEqual(JSON.parse(calls[3].body),{weekly:true})
  assert.equal(JSON.parse(calls[4].body).op,'logout')
  assert.ok(calls.every(c=>!c.url.includes('fixture')&&!c.url.includes('response')))
})
test('no session, unavailable database and private config fail closed',async t=>{
  assert.throws(()=>connect({...config,url:'http://example.invalid'}))
  assert.throws(()=>connect({...config,publishableKey:'private'}))
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status:401}))
  const api=connect(config)
  assert.equal(await api.resume(),false)
  await assert.rejects(api.action('load'))
})
test('a shared cookie cannot silently redirect outstanding writes to a second member',async t=>{
  let owner='A'
  t.mock.method(globalThis,'fetch',async url=>{
    assert.ok(url.endsWith('quest-session'))
    return Response.json({owner,access:'fixture',expires:1})
  })
  const api=connect(config)
  await api.resume()
  owner='B'
  await assert.rejects(api.action('answer',1,'1','a',0),/세션 변경/)
})

test('member login sends only trimmed name and PIN, preserving leading zeros',async t=>{
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.deepEqual(JSON.parse(options.body),{op:'login',name:'Fixture',pin:'0001'})
    return Response.json({owner:'fixture',access:'fixture',expires:Date.now()/1000+900})
  })
  assert.equal(await connect(config).login(' Fixture ','0001'),true)
})
