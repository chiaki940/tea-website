const repo='https://api.github.com/repos/chiaki940/tea-website'
const branch='main'

export function keyError(key) {
  return /^github_pat_[A-Za-z0-9_]+$/.test(key)?'':
    '権限が広い従来の鍵（ghp_ など）は使えません。github_pat_ で始まる Fine-grained personal access token を入力してください。'
}

function failure(status,headers) {
  let message
  if(status===401) message='鍵が無効か期限切れです。鍵を作り直して入力してください。'
  else if(status===429 || (status===403 && (headers?.get('x-ratelimit-remaining')==='0' || headers?.get('retry-after'))))
    message='GitHub の回数制限に達しました。時間を置いて再度お試しください。'
  else if(status===403 || status===404) message='対象が tea-website で、Contents が Read and write か確認してください。'
  else if(status===409 || status===422) message='更新が競合したか、変更が拒否されました。最新版と入力内容を確認して再度お試しください。'
  else message='GitHub と通信できません。接続と公開ページを確認して再度お試しください。'
  return Object.assign(Error(message),{status})
}

async function encode(data) {
  const bytes=new Uint8Array(await new Blob([data]).arrayBuffer())
  let binary=''
  for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(binary)
}

export async function publish({key,labels,prepare,progress=()=>{},send=fetch}) {
  if(keyError(key)) throw Error(keyError(key))
  async function api(path,body,method=body?'POST':'GET') {
    const options={method,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:body && JSON.stringify(body)}
    if(options.body?.includes(key) || path.includes(key)) throw Error('公開内容から鍵を取り除いてください。')
    let response
    try { response=await send(repo+path,options) } catch { throw failure(0) }
    if(!response.ok) throw failure(response.status,response.headers)
    if(method==='PATCH') return
    try { return await response.json() } catch { throw failure(0) }
  }
  for(let attempt=0;attempt<2;attempt++) {
    progress(attempt?'競合したため最新版から一度だけやり直します。':'最新版を取得しています。')
    const head=await api('/commits/'+branch)
    const base_tree=head.commit.tree.sha
    const file=await api('/contents/index.html?ref='+encodeURIComponent(head.sha))
    if(!file.content || file.encoding!=='base64') throw Error('最新版を読み込めません。ファイルをご確認ください。')
    const html=new TextDecoder().decode(Uint8Array.from(atob(file.content),c=>c.charCodeAt(0)))
    const files=prepare(html)
    if(files['index.html'].includes(key)) throw Error('公開内容から鍵を取り除いてください。')
    const tree=[]
    for(const [path,data] of Object.entries(files)) {
      if(path==='index.html' && data===html) continue
      if(!/^(index\.html|ogp\.jpg|images\/[a-z0-9-]+\.jpg)$/i.test(path)) throw Error('写真を選び直してください。')
      progress('変更したファイルを送っています。')
      const {sha}=await api('/git/blobs',{encoding:'base64',content:await encode(data)})
      tree.push({path,mode:'100644',type:'blob',sha})
    }
    if(!tree.length) return files
    const next=await api('/git/trees',{base_tree,tree})
    if(next.sha===base_tree) return files
    const commit=await api('/git/commits',{tree:next.sha,parents:[head.sha],message:'編集ページから更新　'+labels.join('、')})
    progress('公開先を更新しています。')
    try {
      await api('/git/refs/heads/'+branch,{sha:commit.sha,force:false},'PATCH')
      return files
    } catch(e) {
      if(attempt || ![409,422].includes(e.status)) throw e
    }
  }
}
