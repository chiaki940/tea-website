import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { check } from './check.mjs'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const run = source => check(source, undefined, path => path !== 'missing.jpg')

test('名簿と3種類の配置を受け付けます', () => {
  for (const layout of ['classic','photo','simple']) {
    assert.deepEqual(run(html.replace(/data-layout="[^"]+"/, 'data-layout="'+layout+'"')).errors, [])
  }
})

for (const [before, after] of [
  ['data-edit="hero.body"', ''],
  ['data-edit="hero.body"', 'data-edit="unknown"'],
  ['data-section="facts"', 'data-section="hero"'],
  [/data-layout="[^"]+"/, 'data-layout="unknown"'],
  ['--rust:', '--other:'],
  ['--ink:#', '--ink:#z'],
  ['data-edit="hero.title">', 'data-edit="hero.title"><em>字</em>'],
  ['data-edit="reserve.button"', ''],
  ['property="og:title"', 'property="unknown"'],
  [/alt="[^"]*"/, 'alt=""'],
  [/<img([^>]*?)src="[^"]+"/, '<img$1src="missing.jpg"']
]) {
  test(String(before)+' → '+after+' を検出します', () => {
    assert.ok(run(html.replace(before,after)).errors.length)
  })
}

test('地図は iframe を1つだけ受け付けます', () => {
  const frame = '<iframe src="https://maps.google.com/"></iframe>'
  const embed = count => run(html.replace(/(data-edit="access.map"[^>]*>)[^]*?<\/div>/, '$1'+frame.repeat(count)+'</div>'))
  assert.deepEqual(embed(1).errors, [])
  assert.ok(embed(2).errors.length)
})

test('仮の値と共有画像の不足は警告になります', () => {
  const sample = html.replace('<main', '【店】［駅］example.com<img src="https://images.unsplash.com/test" alt="茶"><main')
  const { errors, warnings } = check(sample, undefined, path => path !== 'ogp.jpg')
  assert.deepEqual(errors, [])
  for (const key of ['【店】','［駅］','example.com','unsplash.com/test','ogp.jpg']) {
    assert.ok(warnings.some(w => w.includes(key)))
  }
})

test('通常は警告を許容し、strict では警告でも失敗します', () => {
  const script = fileURLToPath(new URL('./check.mjs', import.meta.url))
  for (const args of [[],['--strict']]) {
    const result = spawnSync(process.execPath,[script,...args],{encoding:'utf8'})
    assert.equal(result.status, Number(args.length > 0 && check().warnings.length > 0))
    if (check().warnings.length) assert.match(result.stdout,/公開前に直すところ/)
  }
})

test('サロン名に記号があっても連動を正しく判定します', () => {
  const name = html.match(/property="og:site_name" content="([^"]*)"/)[1]
  const renamed = html.replaceAll(name, () => '茶房 A &amp; &lt;B&gt; "C"')
    .replace(/(property="og:(?:site_name|title)" content=")(.*?)("><)/g, (_, a, value, b) => a + value.replaceAll('"', '&quot;') + b)
  assert.deepEqual(run(renamed).errors, [])
})

test('書体の欠落、未知の値、読み込み先の不一致を検出します',()=>{
  for(const [from,to] of [['--font-heading','--other'],['"Noto Serif JP",serif','"Unknown",serif'],['id="fonts"',''],['display=swap','display=block']])
    assert.ok(run(html.replace(from,to)).errors.length)
})

test('文字サイズの欠落、重複、余分な変数、段階外の値を検出します',()=>{
  const replaceSizes=rules=>html.replace(/--size-heading:[^;}]+;--size-body:[^;}]+/,rules)
  const valid='--size-heading:0.85;--size-body:1.45'
  assert.deepEqual(run(replaceSizes(valid)).errors,[])
  for(const rules of ['', '--size-body:1', '--size-heading:1', valid+';--size-body:1',
    valid+';--size-extra:1', '--size-heading:1.45;--size-body:0.85', valid+'px']) {
    assert.ok(run(replaceSizes(rules)).errors.some(e=>e.includes('文字サイズ')))
  }
})
