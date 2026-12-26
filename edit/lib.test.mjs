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

import {fontURL,themeValues,validDraft,delta,mergeLatest} from './lib.js'
import {readFileSync} from 'node:fs'
const site=JSON.parse(readFileSync(new URL('../design/site-map.json',import.meta.url)))
test('書体を重複させず名簿の太さを読み込みます',()=>{
  const serif=site.fonts.find(f=>f.id==='noto-serif')
  const klee=site.fonts.find(f=>f.id==='klee')
  const prefix='https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@400;500;600'
  assert.equal(fontURL([serif,serif]),prefix+'&display=swap')
  assert.equal(fontURL([serif,klee]),prefix+'&family=Klee+One:wght@400;600&display=swap')
})
test('旧テーマと未知の下書きを扱います',()=>{
  const css=':root{'+site.colors.map(c=>c.var+':#123456').join(';')+'}'
  assert.equal(themeValues(site,css)['--font-body'],'noto-serif')
  assert.deepEqual(validDraft(site,{'--font-heading':'klee','--font-body':'unknown','--ink':'red'}),{'--font-heading':'klee'})
})
test('写真と説明、色と書体を個別に最新版へ反映します',()=>{
  const base={photo:{src:'a',alt:'元'},'--ink':'#222222','--font-body':'klee'}
  const patch=delta(base,{...base,photo:{src:'a',alt:'茶'},'--font-body':'zen-old'})
  const latest={...base,photo:{src:'b',alt:'元'},'--ink':'#111111'}
  assert.deepEqual(mergeLatest(latest,patch),{...latest,photo:{src:'b',alt:'茶'},'--font-body':'zen-old'})
  assert.throws(()=>mergeLatest({},patch),/編集欄/)
})

test('未知の書体は表示時に既定に戻し、最新版への書き込み時は止めます',()=>{
  const css=':root{'+site.colors.map(c=>c.var+':#123456').join(';')+';--font-body:"Unknown",serif}'
  assert.equal(themeValues(site,css)['--font-body'],'noto-serif')
  assert.throws(()=>themeValues(site,css,true),/書体/)
})

test('公開中に加えた変更は新しい下書きとして残ります',()=>{
  const snapshot={title:'送信済み',photo:{src:'a.jpg',alt:'茶',hash:'a',blob:true},price:'旧料金'}
  const current={...snapshot,title:'編集中',photo:{...snapshot.photo,alt:'抹茶'}}
  const latest={title:'送信済み',photo:{src:'a.jpg',alt:'茶'},price:'新料金'}
  assert.deepEqual(rebase(latest,delta(snapshot,current)),{
    title:'編集中',photo:{src:'a.jpg',alt:'抹茶'},price:'新料金'
  })
})

test('旧形式の標準サイズから変更した方だけを最新版に反映します',()=>{
  const css=':root{'+site.colors.map(c=>c.var+':#123456').join(';')
  const base=themeValues(site,css+'}',true)
  assert.equal(base['--size-heading'],'1')
  assert.equal(base['--size-body'],'1')
  const patch=delta(base,{...base,'--size-body':'1.45'})
  const latest=themeValues(site,css+';--size-heading:0.85;--size-body:1.15}',true)
  assert.deepEqual(mergeLatest(latest,patch),{...latest,'--size-heading':'0.85','--size-body':'1.45'})
})

test('文字サイズの下書きと最新版を見出し・本文別に検証します',()=>{
  const css=':root{'+site.colors.map(c=>c.var+':#123456').join(';')+';'
  for(const slot of site.sizeSlots) {
    for(const {value} of slot.options) {
      const draft={[slot.var]:value}
      assert.deepEqual(validDraft(site,draft),draft)
      assert.equal(themeValues(site,css+slot.var+':'+value+'}',true)[slot.var],value)
    }
  }
  assert.deepEqual(validDraft(site,{'--size-heading':'1.45','--size-body':'0.85','--size-extra':'1'}),{})
  for(const rule of ['--size-heading:1.45','--size-body:0.85','--size-body:1px','--size-body:1:2','--size-extra:1','--size-body:2;--size-body:1']) {
    assert.equal(themeValues(site,css+rule+'}')['--size-body'],'1')
    assert.throws(()=>themeValues(site,css+rule+'}',true),/文字サイズ/)
  }
})
