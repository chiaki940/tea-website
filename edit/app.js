import {publish,keyError} from './github.js'
import {fontURL,fontValue,themeValues,validDraft,delta,mergeLatest} from './lib.js'
import {writeText,rebase,titles,link,mapURL,changes,missing,contrast,zip} from './lib.js'

const $ = id => document.getElementById(id)
const frame = document.querySelector('iframe')
const root = new URL('../',location.href)
const fresh = async path => {
  const r = await fetch(new URL(path,root),{cache:'no-store'})
  if (!r.ok) throw Error(path+' を読み込めませんでした。')
  return r
}
function add(parent,tag,text='') {
  const el = document.createElement(tag)
  el.textContent = text
  parent.append(el)
  return el
}
const base = {}, fields = {}, thumbs = {}, urls = {}, invalid = new Set()
let site, original, values, db, preview, pending=0, publishedOG, width=1280
const nodes = (doc,id) => doc.querySelectorAll('[data-edit="'+id+'"]')
const meta = (doc,key) => doc.querySelector('meta[property="'+key+'"]')
const isOG = id => id==='ogp.image'

function read({id,type},original) {
  if (isOG(id)) return {src:publishedOG?'ogp.jpg':'',alt:''}
  if (type==='meta') return original.querySelector('meta[name=description]').content
  const el = nodes(original,id)[0]
  if (!el) throw Error('公開ページに '+id+' の編集欄がありません。')
  if(type==='image' && !el.matches('img[src]') || type==='link' && !el.matches('a[href]') ||
     type==='map' && !el.matches('div.map') || type==='text' && el.querySelector(':not(br)'))
    throw Error('編集欄の形式を確認してください。')
  if (type==='image') return {src:el.getAttribute('src'),alt:el.alt}
  if (type==='map') return el.querySelector('iframe')?.getAttribute('src') || ''
  if (type==='link') return el.getAttribute('href').replace(/^mailto:/,'')
  return Array.from(el.childNodes,n=>n.nodeName==='BR'?'\n':n.textContent).join('')
}

function apply(doc,id,live=false,state=values) {
  const v = state[id]
  if (id==='layout') { doc.body.dataset.layout=v; return }
  if (id.startsWith('--')) {
    setTheme(doc,state)
    return
  }
  const slot = site.slots.find(s=>s.id===id)
  if (isOG(id)) {
    if (v.src) meta(doc,'og:image').content=new URL('ogp.jpg',meta(doc,'og:url')?.content || root).href
    return
  }
  if (slot.type==='meta') {
    doc.querySelector('meta[name=description]').content=meta(doc,'og:description').content=v
    return
  }
  if (id==='salon.name') {
    for (const [key,title] of Object.entries(titles(v))) {
      if (key==='title') doc.title=title
      else meta(doc,key).content=title
    }
  }
  for (const el of nodes(doc,id)) {
    switch(slot.type) {
      case 'image':
        el.src=live && urls[id] || v.src
        el.alt=v.alt
        break
      case 'link':
        if (!live) el.href=link(v)
        break
      case 'map':
        el.textContent=v?'公開するとここに地図が表示されます。':'地図をここに掲載します。'
        if (v && !live) {
          const m=doc.createElement('iframe')
          m.src=mapURL(v)
          m.title='会場の地図'
          m.loading='lazy'
          el.replaceChildren(m)
        }
        break
      default:
        writeText(doc,el,v)
    }
  }
}

function setTheme(doc,state) {
  const selected=site.fontSlots.map(c=>site.fonts.find(f=>f.id===state[c.var]))
  const rules=site.colors.map(c=>c.var+':'+state[c.var])
  site.fontSlots.forEach((c,i)=>rules.push(c.var+':'+fontValue(selected[i])))
  for(const slot of site.sizeSlots) rules.push(slot.var+':'+state[slot.var])
  doc.getElementById('theme').textContent=':root{'+rules.join(';')+'}'
  const sheet=doc.querySelector('link#fonts,link[href^="https://fonts.googleapis.com/css2"]') || add(doc.head,'link')
  sheet.id='fonts'
  sheet.rel='stylesheet'
  sheet.href=fontURL(selected)
}

function readPage(doc,strict=false) {
  const css=doc.querySelector('style#theme')?.textContent
  if(!css || !doc.body.dataset.layout) throw Error('配置と色の設定を確認してください。')
  const state={layout:doc.body.dataset.layout,...themeValues(site,css,strict)}
  for(const key of ['og:image','og:title','og:site_name','og:description'])
    if(!meta(doc,key)) throw Error('共有用の設定を確認してください。')
  if(!doc.querySelector('title') || nodes(doc,'salon.name').length<3) throw Error('サロン名の設定を確認してください。')
  for(const slot of site.slots) state[slot.id]=read(slot,doc)
  return state
}

let busy=false, publishingPhotos=new Set()
const labels=patch=>Object.keys(patch).map(id=>{
  if(id==='layout') return '配置'
  if(id.startsWith('--')) return [...site.colors,...site.fontSlots,...site.sizeSlots].find(c=>c.var===id).label
  const slot=site.slots.find(s=>s.id===id)
  return site.sections.find(s=>s.id===slot.section).label+'の'+slot.label
})

function unavailable() {
  db=null
  $('notice').textContent='この環境では下書きを保存できません。画面を閉じる前に反映用ファイルを保存してください。'
  $('status').textContent=''
}
function request(req) {
  return new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
async function restore() {
  try {
    const open=indexedDB.open('tea:'+root.pathname,2)
    open.onupgradeneeded=()=>{
      if(!open.result.objectStoreNames.contains('slots')) open.result.createObjectStore('slots')
      open.result.createObjectStore('keys')
    }
    open.onblocked=()=>{$('notice').textContent='他のタブの編集ページを閉じてください。'}
    db=await request(open)
    const store=db.transaction('slots').objectStore('slots')
    const [keys,data]=await Promise.all([request(store.getAllKeys()),request(store.getAll())])
    values=rebase(base,validDraft(site,Object.fromEntries(keys.map((id,i)=>[id,data[i]]))),publishedOG)
    persist(keys)
    const saved=await request(db.transaction('keys').objectStore('keys').get('publish'))
    if(saved && !keyError(saved)) {
      $('key').value=saved
      $('remember').checked=true
    }
  } catch { unavailable() }
}
function persist(keys) {
  if (!db) return
  try {
    const tx=db.transaction('slots','readwrite')
    tx.onabort=unavailable
    tx.oncomplete=()=>{if(db) $('status').textContent='下書きはこのブラウザに自動保存されます。'}
    const store=tx.objectStore('slots'), draft=changes(base,values)
    for (const id of keys) {
      if (Object.hasOwn(draft,id)) {
        const v=draft[id]
        if(typeof v==='object') {
          const image=v.blob?{src:v.src,hash:v.hash,blob:v.blob}:{}
          if(v.alt!==base[id].alt) image.alt=v.alt
          store.put(image,id)
        } else store.put(v,id)
      }
      else store.delete(id)
    }
  } catch { unavailable() }
}

function jump(id) {
  const el=fields[id]
  if (!el) return
  view(false)
  for (let p=el.parentElement;p;p=p.parentElement) if(p.tagName==='DETAILS') p.open=true
  el.focus({preventScroll:true})
  el.scrollIntoView({block:'center'})
}
function refresh() {
  const todo=missing(site.slots,{...values,...Object.fromEntries([...invalid].map(id=>[id,'']))})
  $('remaining').textContent='必須　あと'+todo.length+'個'
  $('remaining').disabled=!todo.length
  $('remaining').onclick=()=>jump(invalid.values().next().value || todo[0].id)
  const names=labels(changes(base,values))
  const dirty=names.length
  $('summary').textContent='必須は残り'+todo.length+'個です。'+(dirty?'変更項目は'+names.join('、')+'です。':'変更はありません。')
  const key=$('key').value
  $('publish').disabled=!!(busy || pending || invalid.size || !dirty || keyError(key))
  for(const id of ['reset','forget','key']) $(id).disabled=busy
  $('remember').disabled=busy || !db
  for(const input of $('samples').querySelectorAll('input')) input.checked=values[input.name]===input.value
  $('save').disabled=!!(pending || invalid.size || !dirty)
  $('check').textContent=invalid.size?'「⑤ 文字と予約先・地図を直す」で赤い案内のある欄を確認してください。':pending?'写真を処理しています。':
    !dirty?'変更はありません。':todo.length?'未記入や仮写真が残っています。公開前にご確認ください。':'必須の入力が済みました。プレビューでご確認ください。'
  const ratio=contrast(values['--paper'],values['--ink'])
  $('ratio').className=ratio<4.5?'warn':''
  $('ratio').textContent='背景と文字の明るさの差（コントラスト比）は '+ratio.toFixed(2)+' です。'+(ratio<4.5?'読みにくい可能性があります。4.5以上がおすすめです。':'')
  for(const b of $('layouts').children) b.setAttribute('aria-pressed',b.value===values.layout)
  $('guide').hidden=true
}
function change(id,v) {
  values[id]=v
  if(preview) apply(preview,id,true)
  persist([id])
  refresh()
  requestAnimationFrame(position)
}

async function digest(blob) {
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}
async function convert(file,slot) {
  const img=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const {width:w,height:h,id}=slot
  const scale=isOG(id)?Math.max(w/img.width,h/img.height):Math.min(1,w/img.width,h/img.height)
  const x=img.width*scale,y=img.height*scale
  canvas.width=isOG(id)?w:Math.max(1,Math.round(x))
  canvas.height=isOG(id)?h:Math.max(1,Math.round(y))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(img,(canvas.width-x)/2,(canvas.height-y)/2,x,y)
  img.close()
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.89))
  const hash=await digest(blob)
  const src=isOG(id)?'ogp.jpg':'images/'+id.replaceAll('.','-')+'-'+hash.slice(0,8)+'.jpg'
  const alt=values[id].alt
  return !publishingPhotos.has(id) && (isOG(id)?hash===publishedOG:src===base[id].src)?{src,alt}:{src,alt,hash,blob}
}
function thumbnail(id) {
  URL.revokeObjectURL(urls[id])
  const v=values[id]
  urls[id]=v.blob?URL.createObjectURL(v.blob):''
  thumbs[id].hidden=!v.src
  if(v.src) thumbs[id].src=urls[id] || new URL(v.src,root)
}
function photo(slot,label) {
  const {id}=slot, box=add($('photos'),'article')
  thumbs[id]=add(box,'img')
  thumbs[id].alt=slot.label
  thumbnail(id)
  const input=fields[id]=add(add(box,'label',label),'input')
  input.type='file'
  input.accept='image/*'
  const error=add(box,'div')
  error.role='alert'
  async function select(file) {
    if(!file || input.disabled) return
    input.disabled=true
    pending++
    refresh()
    error.textContent=''
    try {
      values[id]=await convert(file,slot)
      thumbnail(id)
      change(id,values[id])
    } catch { error.textContent='写真を読み込めませんでした。JPEGかPNGにして選び直してください。' }
    finally { input.disabled=false; input.value=''; pending--; refresh() }
  }
  input.onchange=()=>select(input.files[0])
  box.ondragover=e=>{e.preventDefault();box.classList.add('over')}
  box.ondragleave=()=>box.classList.remove('over')
  box.ondrop=e=>{e.preventDefault();box.classList.remove('over');select(e.dataTransfer.files[0])}
  if(!isOG(id)) {
    const alt=fields[id+'.alt']=add(add(box,'label','写真の説明（画像が見えないときに読み上げます）'),'input')
    alt.value=values[id].alt
    alt.oninput=()=>change(id,{...values[id],alt:alt.value})
  }
}
function word(parent,slot,label) {
  const {id,type}=slot
  const input=fields[id]=add(add(parent,'label',label),slot.multiline || type==='map'?'textarea':'input')
  input.value=values[id]
  if(input.tagName==='TEXTAREA') input.rows=4
  if(type==='map') add(parent,'p','Google マップの埋め込みコードか埋め込み用URLを貼り付けます。新しい地図は公開後に表示されます。')
  const error=add(parent,'div')
  error.role='alert'
  input.oninput=()=>{
    try {
      let v=input.value
      if(type==='link') v=link(v).replace(/^mailto:/,'')
      if(type==='map' && v.trim()) v=mapURL(v)
      else if(type==='map') v=''
      invalid.delete(id)
      error.textContent=''
      input.removeAttribute('aria-invalid')
      change(id,v)
    } catch(e) {
      invalid.add(id)
      input.setAttribute('aria-invalid','true')
      error.textContent=e.message
      refresh()
    }
  }
}

function controls() {
  const sheet=add(document.head,'link')
  sheet.rel='stylesheet'
  sheet.href=fontURL(site.fonts)
  for(const slot of [...site.fontSlots,...site.sizeSlots]) {
    const group=add($('samples'),'fieldset')
    add(group,'legend',slot.label)
    if(slot.var==='--size-body')
      add(group,'p','スマートフォンで読みにくいときは『大きめ』以上がおすすめです。')
    for(const option of slot.options ?? site.fonts) {
      const label=add(group,'label')
      const radio=add(label,'input')
      radio.type='radio'
      radio.name=slot.var
      radio.value=option.value ?? option.id
      radio.onchange=()=>change(slot.var,radio.value)
      if(slot.options) {
        label.append(option.label+'　')
        add(label,'span','お茶の時間').style.fontSize=option.value+'em'
      } else {
        label.style.fontFamily=fontValue(option)
        label.append('お茶の時間　'+option.family)
        add(label,'small',option.label)
      }
    }
  }
  for(const layout of site.layouts) {
    const b=add($('layouts'),'button')
    b.value=layout.id
    add(b,'i').className=layout.id
    add(b,'strong',layout.label)
    add(b,'br')
    b.append(layout.recommend+'おすすめです。')
    b.onclick=()=>change('layout',layout.id)
  }
  $('wide').onchange=$('priority').onchange=()=>{
    const n=$('priority').selectedIndex
    const id=n===2?'simple':n===1 && !$('wide').selectedIndex?'photo':'classic'
    $('advice').textContent='おすすめは「'+site.layouts.find(l=>l.id===id).label+'」です。いつでも選び直せます。'
  }
  $('wide').onchange()
  for(const c of site.colors) {
    const input=fields[c.var]=add(add($('colors'),'label',c.label),'input')
    input.type='color'
    input.value=values[c.var]
    input.oninput=()=>change(c.var,input.value)
  }
  for(const [name,list] of Object.entries({
    抹茶:['#faf8ef','#30382b','#395637','#e4eada','#914127'],
    藍染:['#f5f8f9','#202e40','#294e65','#dfeaec','#803f35'],
    桜鼠:['#fff8f5','#443336','#693e49','#f3e4e1','#90422d']
  })) {
    const b=add($('sets'),'button',name)
    add(b,'span').style.background='linear-gradient(90deg,'+list.join(',')+')'
    b.onclick=()=>site.colors.forEach((c,i)=>{fields[c.var].value=list[i];change(c.var,list[i])})
  }
  for(const section of site.sections) {
    add($('section'),'option',section.label).value=section.id
    const group=add($('words'),'details')
    add(group,'summary',section.label)
    for(const slot of site.slots.filter(s=>s.section===section.id)) {
      const label=slot.label+(slot.required?' ＊':'')
      if(slot.type==='image') photo(slot,label)
      else word(group,slot,label)
    }
  }
  $('reset').onclick=()=>{
    if(!confirm('この端末の下書きを消して、公開中の内容に戻しますか？')) return
    if(!db) return location.reload()
    document.querySelector('main').inert=true
    const tx=db.transaction('slots','readwrite')
    tx.oncomplete=()=>location.reload()
    tx.onabort=()=>{document.querySelector('main').inert=false;unavailable()}
    tx.objectStore('slots').clear()
  }
}

function view(show) {
  document.body.classList.toggle('view',show)
  $('toggle').textContent=show?'入力に戻る':'プレビューを見る'
  if(show) { window.scrollTo(0,0); resize() }
}
$('toggle').onclick=()=>view(!document.body.classList.contains('view'))
// 枠の外に写真を落としても、ブラウザが写真を開いて画面が切り替わらないようにします。
for(const type of ['dragover','drop']) window.addEventListener(type,e=>e.preventDefault())
const overlay=$('overlay'), stage=$('stage')
let scale=1
function target() {
  return preview?.querySelector('[data-section="'+$('section').value+'"]') || preview?.body
}
function side() { return !overlay.hidden && $('mode').selectedIndex===1 }
function position() {
  if(overlay.hidden || !target()) return
  const r=target().getBoundingClientRect()
  overlay.style.width=r.width*scale+'px'
  overlay.style.top=r.top*scale+'px'
  overlay.style.left=parseFloat(frame.style.left)+(r.left+(side()?width:0))*scale+'px'
  overlay.style.opacity=side()?1:$('opacity').value/100
}
function resize() {
  if(!stage.clientWidth) return
  const total=width*(side()?2:1)
  scale=Math.min(1,stage.clientWidth/total)
  frame.style.width=width+'px'
  frame.style.height=stage.clientHeight/scale+'px'
  frame.style.left=(stage.clientWidth-total*scale)/2+'px'
  frame.style.transform='scale('+scale+')'
  position()
}
function compare() {
  resize()
  target()?.scrollIntoView({block:'start',behavior:'instant'})
  position()
}
function stop() {
  URL.revokeObjectURL(overlay.src)
  overlay.hidden=true
  overlay.removeAttribute('src')
  $('png').value=''
  resize()
}
function setupPreview() {
  new ResizeObserver(resize).observe(stage)
  for(const id of ['pc','phone']) $(id).onclick=()=>{
    width=id==='pc'?1280:375
    for(const key of ['pc','phone']) $(key).setAttribute('aria-pressed',key===id)
    if(overlay.hidden) resize()
    else compare()
  }
  $('section').onchange=()=>{
    stop()
    const s=site.sections[$('section').selectedIndex]
    $('prompt').value='まず AGENTS.md を読んでください。Canva のページ「'+s.canvaPage+'」を '+site.canva.exportFolder+'/'+s.canvaPage+'.png に置きました。「'+s.label+'」の配置や色を見本に合わせ、編集用の属性を維持してください。'
    $('copied').textContent=''
  }
  $('section').onchange()
  $('copy').onclick=async()=>{
    try { await navigator.clipboard.writeText($('prompt').value); $('copied').textContent='コピーしました。' }
    catch { $('prompt').select(); $('copied').textContent='選択した文章をコピーしてください。' }
  }
  $('stop').onclick=stop
  $('opacity').oninput=position
  $('mode').onchange=compare
  $('png').onchange=()=>{
    const file=$('png').files[0]
    if(!file) return
    stop()
    overlay.onload=()=>{overlay.hidden=false;compare()}
    overlay.onerror=()=>{stop();$('notice').textContent='見本をPNGで保存して選び直してください。'}
    if(file.type!=='image/png') return overlay.onerror()
    overlay.src=URL.createObjectURL(file)
  }
  renderPreview()
}
function renderPreview() {
  preview=null
  const doc=original.cloneNode(true)
  const baseTag=doc.createElement('base')
  baseTag.href=root.href
  doc.head.prepend(baseTag)
  doc.querySelectorAll('script').forEach(el=>el.remove())
  add(doc.head,'style','[data-edit]{cursor:pointer}[data-edit]:hover,[data-edit]:focus-visible{outline:2px dashed #ac552c} .map iframe{pointer-events:none}')
  frame.onload=()=>{
    preview=frame.contentDocument
    for(const id of Object.keys(changes(base,values))) apply(preview,id,true)
    preview.querySelectorAll('[data-edit]').forEach(el=>el.tabIndex=0)
    function activate(e) {
      const el=e.target.closest('[data-edit]')
      if(e.type==='keydown' && (!el || !['Enter',' '].includes(e.key))) return
      if(el || e.target.closest('a')) e.preventDefault()
      if(el) jump(el.dataset.edit)
    }
    preview.addEventListener('click',activate)
    preview.addEventListener('auxclick',e=>e.preventDefault())
    preview.addEventListener('keydown',activate)
    preview.addEventListener('scroll',position)
    new ResizeObserver(position).observe(preview.body)
    resize()
  }
  frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML
}

$('save').onclick=async()=>{
  try { await download() } catch { $('check').textContent='保存できませんでした。入力内容と端末の空き容量をご確認ください。' }
}
async function download() {
  const doc=original.cloneNode(true), files={}
  for(const [id,v] of Object.entries(changes(base,values))) {
    apply(doc,id)
    if(v.blob) files[v.src]=v.blob
  }
  setTheme(doc,values)
  files['index.html']='<!doctype html>\n'+doc.documentElement.outerHTML
  const a=document.createElement('a')
  a.download='tea-website-update.zip'
  a.href=URL.createObjectURL(await zip(files))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  $('guide').hidden=false
  $('guide').scrollIntoView({block:'nearest'})
}

async function start() {
  const [html,data]=await Promise.all([fresh('index.html'),fresh('design/site-map.json')])
  site=await data.json()
  original=new DOMParser().parseFromString(await html.text(),'text/html')
  try { publishedOG=await digest(await (await fresh('ogp.jpg')).blob()) } catch { publishedOG='' }
  Object.assign(base,readPage(original))
  values={...base}
  await restore()
  controls()
  refresh()
  document.querySelector('main').hidden=false
  setupPreview()
}


async function storeKey(key='') {
  try {
    const tx=db.transaction('keys','readwrite')
    const store=tx.objectStore('keys')
    if(key) store.put(key,'publish')
    else store.delete('publish')
    await new Promise((resolve,reject)=>{
      tx.oncomplete=resolve
      tx.onabort=reject
    })
    $('keyStatus').textContent=key?'このブラウザに鍵を保存しました。':'編集ページに保存した鍵を消しました。'
  } catch {
    $('keyStatus').textContent='鍵の保存先を操作できません。ブラウザのサイトデータを確認してください。'
  }
}
$('key').oninput=()=>{
  const key=$('key').value
  $('keyStatus').textContent=key?keyError(key):''
  refresh()
}
$('remember').onchange=()=>{
  if(!$('remember').checked) storeKey()
}
$('forget').onclick=()=>{
  $('remember').checked=false
  $('key').value=''
  refresh()
  if(db) return storeKey()
  $('keyStatus').textContent='入力欄を空にしました。保存済みの鍵はブラウザのサイトデータから削除してください。'
}

const parse=html=>new DOMParser().parseFromString(html,'text/html')
function prepareFiles(html,patch) {
  const doc=parse(html)
  let latest
  try { latest=readPage(doc,true) }
  catch { throw Error('最新版に必要な編集欄がないか、設定が変わっています。書き込まずに停止しました。再読み込みして設定をご確認ください。') }
  const state=mergeLatest(latest,patch)
  const files={}
  const before=doc.documentElement.outerHTML
  for(const [id,v] of Object.entries(changes(latest,state))) {
    apply(doc,id,false,state)
    if(v.blob) files[v.src]=v.blob
  }
  if(!doc.querySelector('link#fonts') || [...site.fontSlots,...site.sizeSlots].some(s=>!doc.getElementById('theme').textContent.includes(s.var)))
    setTheme(doc,state)
  const after=doc.documentElement.outerHTML
  files['index.html']=before===after?html:'<!doctype html>\n'+after
  return files
}

async function waitForPages(files) {
  const end=Date.now()+180000
  const images=Object.entries(files).filter(([path])=>path!=='index.html')
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),180000)
  try {
    while(Date.now()<end) {
      try {
        const get=async path=>{
          const r=await fetch(new URL(path,root),{cache:'no-store',signal:controller.signal})
          if(!r.ok) throw Error()
          return r
        }
        if(await (await get('index.html')).text()===files['index.html']) {
          const matches=await Promise.all(images.map(async ([path,data])=>
            await digest(await (await get(path)).blob())===await digest(data)))
          if(matches.every(Boolean)) return true
        }
      } catch { /* 配信の切り替え中も期限まで確認します。 */ }
      await new Promise(resolve=>setTimeout(resolve,Math.min(5000,end-Date.now())))
    }
    return false
  } finally { clearTimeout(timer) }
}

function acceptPublished(html,snapshot) {
  const edits=delta(snapshot,values)
  original=parse(html)
  if(snapshot['ogp.image'].blob) publishedOG=snapshot['ogp.image'].hash
  Object.assign(base,readPage(original))
  values=rebase(base,edits,publishedOG)
  persist(Object.keys(base))
  for(const slot of site.slots) {
    const id=slot.id
    if(slot.type==='image') {
      thumbnail(id)
      if(!isOG(id)) fields[id+'.alt'].value=values[id].alt
    } else if(!invalid.has(id) && !Object.hasOwn(edits,id)) fields[id].value=values[id]
  }
  for(const c of site.colors) fields[c.var].value=values[c.var]
  renderPreview()
}

$('publication').onsubmit=async event=>{
  event.preventDefault()
  if($('publish').disabled || busy) return
  const key=$('key').value
  const progress=text=>{$('progress').textContent=text}
  if(keyError(key)) return progress(keyError(key))
  const snapshot={...values}
  const patch=delta(base,snapshot)
  publishingPhotos=new Set(Object.keys(patch).filter(id=>patch[id].blob))
  busy=true
  refresh()
  $('result').hidden=true
  try {
    const files=await publish({key,labels:labels(patch),prepare:html=>prepareFiles(html,patch),progress})
    if($('remember').checked) await storeKey(key)
    progress('反映待ちです。公開ページを確認しています。')
    if(await waitForPages(files)) {
      acceptPublished(files['index.html'],snapshot)
      progress('公開されました。')
    } else progress('反映に時間がかかっています。しばらくしてから公開ページをご確認ください。')
    $('result').hidden=false
  } catch(e) {
    if(e.status===401) await $('forget').onclick()
    progress(e.message && !e.message.includes(key)?e.message:'公開状況と入力内容をご確認ください。')
  } finally {
    publishingPhotos.clear()
    busy=false
    refresh()
  }
}

// 鍵を本文や写真の説明に誤って貼り付けても、下書きや ZIP に入りません。
$('steps').addEventListener('input',event=>{
  const field=event.target
  if(field===$('key') || !field.matches('textarea,input[type=text],input:not([type])')) return
  if(/github_pat_|ghp_/.test(field.value)) {
    event.stopImmediatePropagation()
    const id=Object.keys(fields).find(k=>fields[k]===field)
    field.value=id?.endsWith('.alt')?values[id.slice(0,-4)].alt:values[id] ?? ''
    $('notice').textContent='鍵は⑦の公開用の鍵の欄だけに入力してください。'
  }
},true)

start().catch(e=>{$('notice').textContent='編集画面を準備できませんでした。'+e.message})
