import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { digest, editionDigest, publicAssets } from '../scripts/reading-contract.mjs'
import { artifactFiles } from '../scripts/reading-artifact.mjs'
import { loadEdition } from '../src/site/edition.js'

// Only disposable sources and a local child process. Real content is never published.
test('extension pack checks queue, reviewed preview, scoped gaps and prior snapshot', async t => {
  const site = fileURLToPath(new URL('..',import.meta.url))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reading-batch-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const put = (file, data) => {
    const dest = path.join(root, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data))
  }
  const old = 'rebirth-dharani', slug = 'sample-new'
  const book = JSON.parse(fs.readFileSync(path.join(site,'src/site/books/catalog.json'))).find(b => b.pageId === old)
  book.pageId = slug
  book.path = '/global/zh-tw/sutras/' + slug
  put('src/site/books/catalog.json', [book])
  put('src/site/books/' + slug + '.json', fs.readFileSync(path.join(site,'src/site/books/' + old + '.json')))
  const editionHashes = {}, pages = [], editions = {}, assetHashes = {}
  for (const locale of ['zh-tw','zh-cn']) {
    const url = '/global/' + locale + '/sutras/' + slug
    const edition = structuredClone(await loadEdition(url.replace(slug, old)))
    edition.pageId = slug
    edition.path = url
    editions[url] = edition
    editionHashes[locale] = editionDigest(edition)
    put('dist/documents'+url+'.html', url)
    pages.push({path:url,editionHash:editionHashes[locale],htmlSha256:digest(url)})
    for (const asset of publicAssets(edition)) {
      const data = fs.readFileSync(path.join(site,'public'+asset))
      put('public'+asset, data)
      assetHashes[asset] = digest(data)
    }
  }
  put('src/site/edition.js', 'export const loadEdition = url => ('+JSON.stringify(editions)+')[url]')
  const files = await artifactFiles(path.join(root,'dist'))
  const artifactSha256 = digest(JSON.stringify(files))
  put('TASK-501-example/preview.json', {schemaVersion:1, files,artifactSha256})
  const plan='P31', slot='2027-02-01T09:15:00+08:00'
  const row = {plan,slug,slot,task:'TASK-501',receipt:'user-approval-1.json',snapshot:'preview.json',
    editionHashes, assetHashes, artifactSha256, exceptions:['cover','plain','audio']}
  const receipt = {state:'user_approved_scheduled', published:false, version:book.version, pages,
    targetPublishAt:slot, assetHashes,artifactSha256, checksPassed:true, exceptions:row.exceptions}
  const file = 'TASK-501-example/user-approval-1.json'
  put(file, receipt)
  const line = '| 2027-02-01 09:15 | P31／T35 | 甲 | approved | TASK-501/user-approval-1.json | — |'
  put('reading-production-automation.md',line)
  const prior = JSON.stringify({items:Array.from({length:23},(_,i) => {
    const slug = 'sample-'+i
    const slot = '2026-12-'+(14+Math.ceil(i/2))+'T'+(i%2?'08':'22')+':00:00+08:00'
    return {plan:'P'+String(i+8).padStart(2,'0'),slug,slot,contents:digest('prior'),
      book:{pageId:slug,reviewStatus:'approved'},
      baselines:Object.fromEntries(['tw','cn'].map(script=>['/global/zh-'+script+'/sutras/'+slug,{assets:{}}]))}
  })})
  put('base/manifest.json', prior)
  put('base/'+digest('prior'),'prior')
  const batch = {schema:2,batch:'test-2',previous:digest(prior),status:'approved',pages:[row]}
  put('approval.json',batch)
  let n=0
  const run = (ok=false, preview=root, count=1) => {
    const out = path.join(root,'candidate-'+(++n))
    const result = spawnSync(process.execPath,['ops/reading/pack.mjs',preview,root,root,out,
      '--extend',path.join(root,'base'),path.join(root,'approval.json')],{cwd:site,encoding:'utf8'})
    const dest = path.join(out,'manifest.json')
    assert.equal(result.status === 0,ok,result.stderr)
    assert.equal(fs.existsSync(dest),ok)
    if (ok) {
      assert.equal(fs.readFileSync(path.join(out,batch.previous),'utf8'),prior)
      assert.equal(JSON.parse(fs.readFileSync(dest)).items[0].plan,plan)
      const validated = spawnSync('python3', ['-B', '-c',
        'import sys; from materialize import schedule, Path; print(len(schedule(Path(sys.argv[1]),sys.argv[2])))',
        out,digest(fs.readFileSync(dest))],{cwd:path.join(site,'ops/reading'),encoding:'utf8'})
      assert.equal(validated.stdout.trim(),String(23 + count),validated.stderr)
      return JSON.parse(fs.readFileSync(dest)).items[0]
    }
  }
  run(true)
  for (const change of [{checksPassed:false},{state:'pending_review'},{published:true},{exceptions:[]},
    {artifactSha256:'wrong'}, {targetPublishAt:'other'}, {pages:pages.slice(1)}]) {
    put(file,{...receipt,...change})
    run()
  }
  put(file,receipt)
  put('approval.json',{...batch,status:'pending'})
  run()
  put('approval.json',batch)
  put('reading-production-automation.md',line+'\n'+line)
  run()
  put('reading-production-automation.md',line)
  put('dist/unreviewed','new')
  run()
  fs.unlinkSync(path.join(root,'dist/unreviewed'))
  // Independently reviewed pages can share one batch without rebuilding either artifact.
  const separate = path.join(root,'previews')
  const second = 'sample-second'
  const otherHashes = {}, otherPages = [], otherEditions = {}
  for (const folder of ['src','dist','public']) {
    for (const plan of ['P31','P32']) {
      fs.cpSync(path.join(root,folder),path.join(separate,plan,folder),{recursive:true})
    }
  }
  for (const edition of Object.values(editions)) {
    const path = edition.path.replace(slug, second)
    const next = {...edition, pageId:second, path}
    otherEditions[path] = next
    otherHashes[edition.locale] = editionDigest(next)
    otherPages.push({path,editionHash:editionDigest(next),htmlSha256:digest(path)})
    put('previews/P32/dist/documents'+path+'.html',path)
  }
  const otherFiles = await artifactFiles(path.join(separate,'P32/dist'))
  const otherHash = digest(JSON.stringify(otherFiles))
  const otherSlot = '2027-02-01T22:00:00+08:00'
  put('previews/P32/src/site/books/catalog.json',[{...book,pageId:second,path:book.path.replace(slug,second)}])
  put('previews/P32/src/site/books/'+second+'.json',fs.readFileSync(path.join(root,'src/site/books/'+slug+'.json')))
  put('previews/P32/src/site/edition.js','export const loadEdition = url => ('+JSON.stringify(otherEditions)+')[url]')
  put('TASK-502-example/preview.json',{schemaVersion:1,files:otherFiles,artifactSha256:otherHash})
  put('TASK-502-example/user-approval-1.json',{...receipt,pages:otherPages,artifactSha256:otherHash,targetPublishAt:otherSlot})
  put('approval.json',{...batch,pages:[row,{...row,plan:'P32',slug:second,task:'TASK-502',slot:otherSlot,
    editionHashes:otherHashes,artifactSha256:otherHash}]})
  put('reading-production-automation.md',line+'\n'+line.replace('P31','P32').replace('501','502').replace('09:15','22:00'))
  run(true,separate,2)
  put('previews/P32/dist/modified','unreviewed')
  run(false,separate,2)
  put('approval.json',batch)
  put('reading-production-automation.md',line)
  // A newly introduced contentVersion precedes the hydrated guide in both scripts.
  const summary = {pageId:slug, path:book.path, locale:'zh-tw', version:book.version,
    reviewStatus:'draft', contentKind:'guide', localized:{'zh-cn':{title:'示例'}}}
  const guide = {sourceNote:'CBETA',excerpts:[{id:'example', title:'甲', heading:'乙',
    quote:'丙', extent:'一卷', translator:'丁', line:'0848c05', teiId:'T08n0251'}],
    questions:['first','second'].map(id=>({id,title:'甲',target:'example'}))}
  const hashes = {}
  for (const page of pages) {
    const locale = page.path.split('/')[2]
    const item = {...summary,...summary.localized[locale],locale,path:page.path,guide}
    editions[page.path] = item
    hashes[locale] = page.editionHash = editionDigest(item)
  }
  put('src/site/books/catalog.json',[summary])
  put('src/site/books/'+slug+'.json',{'zh-tw':guide,'zh-cn':guide})
  put('src/site/edition.js','export const loadEdition = url => ('+JSON.stringify(editions)+')[url]')
  put('approval.json',{...batch,pages:[{...row,editionHashes:hashes,assetHashes:{},exceptions:[]}]})
  put(file,{...receipt,pages,assetHashes:{},exceptions:[]})
  const packed = run(true)
  for (const page of pages) {
    const locale = page.path.split('/')[2]
    const item = {...packed.book,...summary.localized[locale],locale,path:page.path,guide}
    assert.equal(editionDigest(item),packed.baselines[page.path].editionSha256)
  }
  put('base/'+digest('prior'),'changed')
  run()
})
