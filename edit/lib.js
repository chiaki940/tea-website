export function writeText(doc,el,text) {
  el.textContent=''
  text.split(/\r\n?|\n/).forEach((line,i)=>{
    if (i) el.append(doc.createElement('br'))
    el.append(doc.createTextNode(line))
  })
}

export function titles(name) {
  const title = name + '｜テーブル茶道の体験'
  return { title, 'og:title': title, 'og:site_name': name }
}

export function link(input) {
  const s = input.trim()
  if (/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(s)) return 'mailto:' + s
  if (/^https:\/\/[^/\\\s]/.test(s) && !/[\s\\<>\x00-\x1f]/.test(s) && URL.canParse(s)) {
    const u = new URL(s)
    if (!u.username && !u.password) return u.href
  }
  throw Error('メールアドレスか、https:// で始まる予約ページのURLを入力してください。')
}

export function mapURL(input) {
  let s = input.trim()
  if (/^<iframe\s/i.test(s)) {
    const match = s.match(/^<iframe(?:\s+[\w:-]+(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'<>]+))?)*?\s+src\s*=\s*(["'])([^"'<>]+)\1[^<>]*>\s*<\/iframe>$/i)
    s = match?.[2].replaceAll('&amp;', '&') || ''
  }
  if (/^https:\/\/www\.google\.com\/maps\/embed(?:[/?]|$)/.test(s) &&
      !/[\s<>\\\x00-\x1f]/.test(s) && /^\/maps\/embed(?:\/|$)/.test(new URL(s).pathname)) return new URL(s).href
  throw Error('通常の共有リンクは使えません。Google マップの「共有」から「地図を埋め込む」を選び、コードを貼り付けてください。')
}

export function rebase(base,draft,ogHash) {
  const result={...base}
  for(const [id,v] of Object.entries(draft)) {
    if(!Object.hasOwn(base,id)) continue
    if(typeof v!=='object') { result[id]=v; continue }
    const same=id==='ogp.image'?v.hash===ogHash:v.src===base[id].src
    const photo=v.blob && !same?v:{}
    result[id]={...base[id],...photo,alt:v.alt ?? base[id].alt}
  }
  return result
}

export function changes(base, draft) {
  return Object.fromEntries(Object.entries(draft).filter(([k,v]) =>
    Object.hasOwn(base,k) && JSON.stringify(base[k]) !== JSON.stringify(v)))
}

export function missing(slots, values) {
  return slots.filter(({required,id,type}) => {
    if (!required) return false
    const v = values[id]
    if (type === 'image') return !v?.src || /images\.unsplash\.com|placeholder/.test(v.src)
    return !v?.trim() || /［[^］]+］|【[^】]+】|○○|ここに講師の紹介文|未記入/.test(v)
  })
}

export function contrast(a,b) {
  function light(hex) {
    return hex.slice(1).match(/../g).reduce((sum,p,i) => {
      const c = parseInt(p,16)/255
      return sum + [.2126,.7152,.0722][i]*(c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4)
    },.05)
  }
  const ratio = light(a)/light(b)
  return Math.max(ratio,1/ratio)
}

function crc32(bytes) {
  let c = -1
  for (const b of bytes) {
    c ^= b
    for (let i=0;i<8;i++) c = (c>>>1) ^ ((c&1) ? 0xedb88320 : 0)
  }
  return ~c >>> 0
}

// ZIP の整数は下位バイトから格納します。
function word(n) { return [n&255,(n>>>8)&255] }
function long(n) { return [...word(n),...word(n>>>16)] }

export async function zip(files) {
  const local = [], directory = []
  let offset = 0, size = 0
  for (const [path,data] of Object.entries(files)) {
    const name = new TextEncoder().encode(path)
    const bytes = new Uint8Array(await new Blob([data]).arrayBuffer())
    const header = [...word(20),...word(2048),0,0,0,0,33,0,...long(crc32(bytes)),
      ...long(bytes.length),...long(bytes.length),...word(name.length),0,0]
    const entry = Uint8Array.of(80,75,3,4,...header,...name)
    const record = Uint8Array.of(80,75,1,2,20,0,...header,...Array(10).fill(0),...long(offset),...name)
    local.push(entry,bytes)
    directory.push(record)
    size += record.length
    offset += entry.length + bytes.length
  }
  const count = word(directory.length)
  return new Blob([...local,...directory,Uint8Array.of(80,75,5,6,0,0,0,0,...count,...count,
    ...long(size),...long(offset),0,0)],{type:'application/zip'})
}

export const fontValue = f => '"'+f.family+'",'+f.fallback
export function fontURL(fonts) {
  const families=new Set(fonts.map(f=>'family='+encodeURIComponent(f.family).replaceAll('%20','+')+':wght@'+f.weights))
  return 'https://fonts.googleapis.com/css2?'+[...families,'display=swap'].join('&')
}

export function themeValues(site,css,strict=false) {
  const entries=css.slice(css.indexOf('{')+1,css.lastIndexOf('}')).split(';')
    .map(rule=>rule.split(':').map(s=>s.trim()))
  const rules=Object.fromEntries(entries)
  const result={}
  for(const {var:key} of site.colors) {
    if(!/^#[a-f0-9]{6}$/i.test(rules[key])) throw Error('色の設定を確認してください。')
    result[key]=rules[key].toLowerCase()
  }
  for(const {var:key} of site.fontSlots) {
    const font=site.fonts.find(f=>fontValue(f)===rules[key])
    if(strict && Object.hasOwn(rules,key) && !font) throw Error('書体の設定を確認してください。')
    result[key]=font?.id ?? 'noto-serif'
  }
  for(const slot of site.sizeSlots) result[slot.var]=slot.default
  const seen=new Set()
  for(const [key,value,...extra] of entries) {
    if(!key.startsWith('--size-')) continue
    const slot=site.sizeSlots.find(s=>s.var===key)
    if(extra.length || seen.has(key) || !slot?.options.some(o=>o.value===value)) {
      if(strict) throw Error('文字サイズの設定を確認してください。')
      continue
    }
    seen.add(key)
    result[key]=value
  }
  return result
}

export function validDraft(site,draft) {
  return Object.fromEntries(Object.entries(draft).filter(([id,v])=>{
    if(id==='layout') return site.layouts.some(l=>l.id===v)
    if(site.fontSlots.some(f=>f.var===id)) return site.fonts.some(f=>f.id===v)
    const size=site.sizeSlots.find(s=>s.var===id)
    if(size) return size.options.some(o=>o.value===v)
    if(id.startsWith('--')) return site.colors.some(c=>c.var===id) && /^#[a-f0-9]{6}$/i.test(v)
    return true
  }))
}

// 写真と説明を独立させ、別の人が直した方を保持します。
export function delta(base,current) {
  const patch=changes(base,current)
  for(const [id,v] of Object.entries(patch)) {
    if(typeof v!=='object') continue
    const photo=v.src!==base[id].src || v.hash!==base[id].hash
    patch[id]=photo?{src:v.src,hash:v.hash,blob:v.blob}:{}
    if(v.alt!==base[id].alt) patch[id].alt=v.alt
  }
  return patch
}

export function mergeLatest(latest,patch) {
  const result={...latest}
  for(const [id,v] of Object.entries(patch)) {
    if(!Object.hasOwn(latest,id)) throw Error('編集欄がありません。再読み込みしてください。')
    result[id]=typeof v==='object'?{...latest[id],...v}:v
  }
  return result
}
