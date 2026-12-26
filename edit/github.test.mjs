import test from 'node:test'
import assert from 'node:assert/strict'
import {publish} from './github.js'

const key='github_pat_'+'test'
function mock({conflicts=0,errorAt,status=403,same=false}={}) {
  const calls=[]
  let version=0
  async function send(url,options) {
    const path=url.split('/tea-website/')[1]
    const {body,method}=options
    calls.push({url,options,path,method,data:body && JSON.parse(body)})
    if(path===errorAt) {
      if(!status) throw Error(key)
      return new Response(key,{status})
    }
    if(path==='commits/main') return Response.json({sha:'head'+ ++version,commit:{tree:{sha:'base'+version}}})
    if(path==='contents/index.html?ref=head'+version) return Response.json({encoding:'base64',content:btoa('page'+version)})
    if(path==='git/blobs') return Response.json({sha:'blob'})
    if(path==='git/trees') return Response.json({sha:same?'base'+version:'tree'})
    if(path==='git/commits') return Response.json({sha:'commit'})
    if(method==='PATCH') return new Response('',{status:version<=conflicts?422:200})
    throw Error()
  }
  const run=(prepare=html=>({'index.html':html+'茶'}),token=key)=>publish({key:token,labels:['料金'],prepare,send})
  return {calls,run}
}

test('固定の送り先と安全な通信設定で最新版に一度だけ当て直します',async()=>{
  const {calls,run}=mock({conflicts:1})
  assert.equal((await run())['index.html'],'page2茶')
  assert.equal(calls.filter(c=>c.method==='PATCH').length,2)
  for(const {url,options} of calls) {
    assert.ok(url.startsWith('https://api.github.com/repos/chiaki940/tea-website/'))
    assert.ok(!url.includes(key) && !options.body?.includes(key))
    assert.equal(options.headers.Authorization,'Bearer '+key)
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
  }
  assert.equal(calls.at(-3).data.base_tree,'base2')
  assert.deepEqual(calls.at(-2).data,{tree:'tree',parents:['head2'],message:'編集ページから更新　料金'})
  assert.equal(calls.at(-1).path,'git/refs/heads/main')
  assert.deepEqual(calls.at(-1).data,{sha:'commit',force:false})
  assert.equal(Buffer.from(calls.at(-4).data.content,'base64').toString(),'page2茶')
})
test('二度目の競合で停止します',async()=>{
  const {calls,run}=mock({conflicts:2})
  await assert.rejects(run(),/競合/)
  assert.equal(calls.filter(c=>c.method==='PATCH').length,2)
})
test('編集欄の欠落や同一内容では書き込みません',async()=>{
  const {calls,run}=mock()
  await assert.rejects(run(()=>{throw Error('編集欄')}),/編集欄/)
  await run(html=>({'index.html':html}))
  assert.ok(calls.every(c=>c.method==='GET'))
})
test('画像も同じツリーならコミットしません',async()=>{
  const {calls,run}=mock({same:true})
  await run(html=>({'index.html':html,'ogp.jpg':new Blob(['test'])}))
  assert.equal(calls.at(-1).path,'git/trees')
})
test('従来の鍵は通信前に拒否します',async()=>{
  const {calls,run}=mock()
  await assert.rejects(run(undefined,'ghp_'+'test'),/権限が広い/)
  assert.equal(calls.length,0)
})
for(const [status,pattern] of [[401,/期限/],[403,/Contents/],[404,/Contents/],[409,/競合/],[422,/競合/],[429,/回数/],[0,/通信/]]) {
  test('コミット作成失敗時は鍵を表示せず PATCH を呼びません '+status,async()=>{
    const {calls,run}=mock({errorAt:'git/commits',status})
    await assert.rejects(run(),e=>!e.message.includes(key) && pattern.test(e.message))
    assert.ok(!calls.some(c=>c.method==='PATCH'))
  })
}
