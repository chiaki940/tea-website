import {fontURL,fontValue} from '../edit/lib.js'
import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(resolve(root, path), 'utf8')
const file = path => statSync(resolve(root, path), { throwIfNoEntry: false })?.isFile()

// 属性と本文では記号の書き方が違うため、元の文字に戻してから比べます。
const entities = { quot: '"', '#39': "'", lt: '<', gt: '>', nbsp: '\u00a0', amp: '&' }
const decode = text => text.replace(/&(quot|#39|lt|gt|nbsp|amp);/g, (_, key) => entities[key])

// このサイトで使う、終了タグを省略しない HTML を走査します。
function parse(html, errors) {
  const nodes = []
  const stack = [{ tag: '', children: [], text: '' }]
  const tokens = /<!--[^]*?-->|<!doctype[^>]*>|<\/?[a-z](?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+|</gi
  for (const [token] of html.matchAll(tokens)) {
    const parent = stack.at(-1)
    if (token.startsWith('<!')) continue
    if (token.startsWith('</')) {
      if (parent.tag !== token.slice(2,-1).trim().toLowerCase()) errors.push(token + ' の対応が違います')
      else stack.pop()
    } else if (token.startsWith('<') && token.length > 1) {
      const tag = token.match(/^<([^\s/>]+)/)[1].toLowerCase()
      const a = Object.create(null)
      for (const [,key,d,s,u] of token.slice(tag.length+1,-1).matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        const name = key.toLowerCase()
        if (name in a) errors.push(name + ' 属性が重複しています')
        a[name] = decode(d ?? s ?? u ?? '')
      }
      const node = { tag, a, children: [], text: '', section: a['data-section'] ?? parent.section ?? 'common', parent }
      nodes.push(node)
      parent.children.push(node)
      if (!/^(meta|link|img|br|hr|input|source|wbr|area|base|col|embed|param|track)$/.test(tag)) stack.push(node)
    } else parent.text += decode(token)
  }
  if (stack.length > 1) errors.push(stack.at(-1).tag + ' が閉じていません')
  return nodes
}

export function check(html = read('index.html'), map = JSON.parse(read('design/site-map.json')), exists = file) {
  const errors = [], warnings = new Set()
  const warn = message => warnings.add(message)
  const nodes = parse(html, errors)
  function one(label, test) {
    const found = nodes.filter(test)
    if (found.length !== 1) errors.push(label + ' は1つ必要です')
    return found[0] ?? { a: {}, text: '' }
  }
  const body = one('body', n => n.tag === 'body')
  if (!map.layouts.some(l => l.id === body.a['data-layout'])) errors.push('body の data-layout が不正です')
  const theme = one('style#theme', n => n.tag === 'style' && n.a.id === 'theme')
  const css = one('style.css', n => n.tag === 'link' && n.a.href === 'style.css' && n.a.rel === 'stylesheet')
  if (nodes.indexOf(css) >= nodes.indexOf(theme)) errors.push('theme は style.css の後に置きます')
  const rules = theme.text.match(/^\s*:root\s*\{([^{}]*)\}\s*$/)?.[1] ?? ''
  const sizes = new Map(map.sizeSlots.map(s=>[s.var,s.options]))
  const fonts = new Map()
  const colors = new Set(map.colors.map(c => c.var))
  for (const rule of rules.split(';').filter(r => r.trim())) {
    const [key,value,...rest] = rule.split(':').map(v => v.trim())
    if (key.startsWith('--size-')) {
      const options=sizes.get(key)
      if (!options?.some(o=>o.value===value) || rest.length) errors.push('文字サイズが不正です '+key)
      sizes.delete(key)
      continue
    }
    if (map.fontSlots.some(f=>f.var===key)) {
      const font=map.fonts.find(f=>fontValue(f)===value)
      if (!font || rest.length || fonts.has(key)) errors.push('書体が不正です '+key)
      else fonts.set(key,font)
      continue
    }
    if (!colors.delete(key) || rest.length || !/^#[\da-f]{6}$/i.test(value)) errors.push('theme の色が不正です ' + rule)
  }
  for (const key of sizes.keys()) errors.push('theme に文字サイズがありません '+key)
  for (const key of colors) errors.push('theme に色がありません ' + key)

  const link=one('link#fonts', n=>n.tag==='link' && n.a.id==='fonts')
  const selected=map.fontSlots.map(f=>fonts.get(f.var))
  if (selected.includes(undefined) || link.a.rel!=='stylesheet' || link.a.href!==fontURL(selected))
    errors.push('書体の変数と読み込み先を確認してください')

  const sections = new Set(map.sections.map(s => s.id).filter(id => id !== 'common'))
  const slots = new Map(map.slots.map(s => [s.id,s]))
  const seen = new Map()
  for (const n of nodes) {
    const { a, tag, children, text, section } = n
    if (tag === 'section' || 'data-section' in a) {
      if (!sections.delete(a['data-section'])) errors.push('セクション名が不明または重複しています ' + section)
    }
    const id = a['data-edit']
    if (tag === 'img') {
      const src = a.src?.trim()
      if (!a.alt?.trim()) errors.push((id ?? 'img') + ' に alt が必要です')
      if (!src) errors.push((id ?? 'img') + ' に src が必要です')
      else if (/^(https?:)?\/\//i.test(src)) warn((id ?? 'img') + ' の外部写真を確認します ' + src.split('?')[0])
      else {
        let path
        try { path = decodeURIComponent(src.split(/[?#]/)[0]).replace(/^\/tea-website\//,'') } catch {}
        if (!path || !exists(path)) errors.push('画像が見つかりません ' + src)
      }
    }
    if (id === undefined) continue
    const slot = slots.get(id)
    if (!slot || slot.section !== section) {
      errors.push('名簿にないか、セクションが違います ' + id)
      continue
    }
    if (!seen.has(id)) seen.set(id, [])
    seen.get(id).push(n)
    const invalid = () => errors.push(id + ' の要素または属性が不正です')
    switch (slot.type) {
      case 'text':
        if (children.some(c => c.tag !== 'br') || /^(img|meta|br|input|iframe)$/.test(tag)) invalid()
        if (slot.required && !text.trim()) warn(id + ' が未記入です')
        if (id === 'reserve.button' && (tag !== 'span' || n.parent.a['data-edit'] !== 'reserve.link')) invalid()
        break
      case 'image':
        if (tag !== 'img' || id === 'ogp.image') invalid()
        break
      case 'link':
        if (tag !== 'a' || !('href' in a) || !children.some(c => c.a['data-edit'] === 'reserve.button')) invalid()
        else if (!a.href.trim() || /^(#|mailto:)$/i.test(a.href)) warn(id + ' が未設定です')
        break
      case 'map':
        if (tag !== 'div' || !a.class?.split(/\s+/).includes('map')) invalid()
        if (!children.length) warn('会場の地図が未設定です')
        else if (children.length !== 1 || text.trim() || children[0].tag !== 'iframe' || !children[0].a.src?.trim()) invalid()
        break
      default: invalid()
    }
  }
  for (const id of sections) errors.push('セクションがありません ' + id)
  for (const id of slots.keys()) {
    if (!seen.has(id) && !['meta.description','ogp.image'].includes(id)) errors.push('編集箇所がありません ' + id)
  }
  function meta(key) {
    const node = one(key, n => n.tag === 'meta' && n.a[key === 'description' ? 'name' : 'property'] === key)
    if (!('content' in node.a)) errors.push(key + ' に content が必要です')
    return node.a.content
  }
  for (const id of ['meta.description','ogp.image']) {
    if (slots.get(id)?.type !== (id === 'ogp.image' ? 'image' : 'meta') || slots.get(id)?.section !== 'common') errors.push('名簿を確認します ' + id)
  }
  const names = seen.get('salon.name') ?? []
  for (const [id, occurrences] of seen) {
    if (slots.get(id).type !== 'text') continue
    const first = occurrences[0]
    if (occurrences.some(n => n.text !== first.text || n.children.length !== first.children.length))
      errors.push(id + ' の文字が一致しません')
  }
  const name = names[0]?.text
  const title = name + '｜テーブル茶道の体験'
  if (!['header','footer'].every(tag => names.some(n => n.parent.tag === tag && n.a.class?.split(/\s+/).includes('logo')))
      || !names.some(n => n.tag === 'span' && n.parent.text.includes('©'))
      || one('title', n => n.tag === 'title').text !== title || meta('og:title') !== title || meta('og:site_name') !== name)
    errors.push('サロン名とタイトルの連動を確認します')
  if (meta('description') !== meta('og:description')) errors.push('説明文が一致しません')
  if (!/(^|\/)ogp\.jpg([?#]|$)/.test(meta('og:image'))) errors.push('og:image の参照先を確認します')
  if (!exists('ogp.jpg')) warn('ogp.jpg（1200×630px）を用意します')
  const content = html.replace(/<!--[^]*?-->/g,'')
  for (const node of nodes) {
    const label = node.a['data-edit'] ?? node.tag
    for (const value of [node.text, ...Object.values(node.a)]) {
      if (/【[^】]*】|［[^］]*］/.test(value) && (node.tag !== "title" && (node.tag !== "meta" || node.a.name === "description")))
        warn(label + ' が未記入です ' + value.trim())
    }
  }
  if (/example\.com/i.test(content)) warn('example.com を実際の連絡先に変更します')
  if (content.includes('ここに講師の紹介文を入れてください')) warn('講師紹介の例文を変更します')
  return { errors, warnings: [...warnings] }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { errors, warnings } = check()
  for (const [heading, items] of [['構造のエラー',errors],['公開前に直すところ',warnings]]) {
    if (items.length) console.log(heading, '（' + items.length + '件）\n・' + items.join('\n・'))
  }
  if (!errors.length) console.log('構造の点検に合格しました。')
  process.exitCode = errors.length || (process.argv.includes('--strict') && warnings.length) ? 1 : 0
}
