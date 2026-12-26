import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {writeText,titles,link,mapURL,changes,rebase,missing,contrast,zip} from './lib.js'

test('文字列はテキストノードにのみ渡し、改行だけを要素にします',()=>{
  const children=[]
  const doc={createElement:tag=>({tag}),createTextNode:text=>({text})}
  writeText(doc,{append:n=>children.push(n)},'<script>&\r\n<br>')
  assert.deepEqual(children,[{text:'<script>&'},{tag:'br'},{text:'<br>'}])
})
test('サロン名とタイトルが連動します',()=>{
  assert.deepEqual(titles('茶室'),{title:'茶室｜テーブル茶道の体験','og:title':'茶室｜テーブル茶道の体験','og:site_name':'茶室'})
})
test('予約先を検査します',()=>{
  assert.equal(link(' tea+1@example.jp '),'mailto:tea+1@example.jp')
  assert.equal(link('https://example.jp/tea'),'https://example.jp/tea')
  for(const s of ['//example.jp','javascript:alert(1)','http://example.jp','mailto:a@b.jp','https://','a@b.jp?bcc=x','https://a:b@host.jp']) assert.throws(()=>link(s))
})
test('地図は埋め込み用のURLだけを使います',()=>{
  const url='https://www.google.com/maps/embed?pb=1'
  assert.equal(mapURL(url),url)
  assert.equal(mapURL('<iframe src="'+url+'&amp;x=2" onload="bad()"></iframe>'),url+'&x=2')
  for(const s of ['<iframe data-src="'+url+'"></iframe>',url.replace('https','http'),url.replace('com','com.evil'),url.replace('?','x?'),url.replace('?','/../?'),'<iframe src="javascript:alert(1)"></iframe>','https://maps.app.goo.gl/example']) assert.throws(()=>mapURL(s))
})
test('最新のページへ変更点だけを戻します',()=>{
  const base={a:'公開済み',b:'新着',photo:{src:'new.jpg',alt:'元'}}
  const values=rebase(base,{a:'公開済み',c:'削除済み',photo:{alt:'変更'}})
  assert.equal(values.b,'新着')
  assert.deepEqual(changes(base,values),{photo:{src:'new.jpg',alt:'変更'}})
  const og={'ogp.image':{src:'ogp.jpg',alt:''}}
  assert.deepEqual(changes(og,rebase(og,{'ogp.image':{hash:'abc',blob:true}},'abc')),{})
})
test('必須の空欄と仮入力と仮写真を数えます',()=>{
  const values=[' ','［○］分','【住所】',{src:'https://images.unsplash.com/x'},{src:'images/a.jpg'},'茶室','']
  const slots=values.map((v,id)=>({id,required:id!==6,type:typeof v==='object'?'image':'text'}))
  assert.deepEqual(missing(slots,values).map(s=>s.id),[0,1,2,3])
  assert.equal(contrast('#ffffff','#000000'),21)
})
test('無圧縮ZIPのCRCと中身をunzipで検査します',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'tea-'))
  try {
    const path=join(dir,'tea-website-update.zip')
    const html='<!doctype html><p data-edit="salon.name">茶 &amp; 花<br>教室</p>'
    const blob=await zip({'index.html':html,'images/a.jpg':new Uint8Array([255,216,255,217])})
    writeFileSync(path,new Uint8Array(await blob.arrayBuffer()))
    execFileSync('unzip',['-t',path])
    assert.equal(execFileSync('unzip',['-p',path,'index.html']).toString(),html)
  } finally {rmSync(dir,{recursive:true})}
})
