import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWebsite } from '../../dist-website-ssr/server.js'
import { fixture } from './mock.mjs'

const preview = process.env.VITE_SEO_PREVIEW === '1'

test('bilingual reading additions render in the initial document within their original sections', async t => {
  const { catalog: entries, books } = fixture()
  const catalog = entries.filter(entry => entry.contentKind !== 'guide')
  const site = createWebsite({ apiBase: 'http://fixture.invalid' })
  t.mock.method(globalThis, 'fetch', async url => Response.json({
    revision: 1, catalog, book: books[url.split('/').at(-1)], contentRevision: 'a'.repeat(64),
  }))
  function render(url) {
    return new Promise(resolve => site.emit('request', { method: 'GET', url, headers: {} }, {
      setHeader() {}, writeHead() {}, end(body) { resolve(body.toString().split('id="website-snapshot"')[0]) },
    }))
  }

  const classic = (await render('/global/zh-tw')).split('id="site-footer"')[1].split('</footer>')[0]
  assert.match(classic, /經典閱讀/)
  assert.match(classic, /href="\/global\/zh-tw\/sutras\/diamond-sutra"/)
  assert.doesNotMatch(classic, /#guides/)

  for (const locale of ['zh-tw', 'zh-cn']) {
    const shelf = await render('/global/' + locale + '/sutras')
    assert.doesNotMatch(shelf, /class="guide-band"/)
    assert.equal(shelf.match(/class="library-window"/g)?.length, catalog.length)
  }

  const guide = {
    excerpts: [{ id: 'passage-1', title: 'Excerpt', teiId: 'T08n0251', line: '0848c06', quote: 'Text' }],
    questions: ['ask-1', 'ask-2'].map(id => ({ id, title: id, target: 'passage-1', answer: 'Answer' })),
  }
  const guides = ['dedication-verses-guide', 'daily-liturgy-sutras-dharanis-guide', 'beginner-sutra-reading-guide']
  for (const pageId of ['other-guide', ...guides.toReversed()]) {
    catalog.push({
      pageId, path: '/global/zh-tw/sutras/' + pageId, locale: 'zh-tw', contentKind: 'guide',
      topics: pageId === 'other-guide' ? undefined : guide.questions.map(q => [q.id, q.title]),
      books: ['missing', 'heart-sutra', 'diamond-sutra', 'amitabha-sutra', 'great-compassion-dharani'],
      title: 'Fixture', seo: { title: 'Fixture', description: 'Fixture' }, localized: { 'zh-cn': {} },
    })
    if (pageId === 'other-guide') {
      const partial = (await render('/global/zh-cn')).split('class="footer-guides">')[1].split('</div>')[0]
      assert.deepEqual([...partial.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
        ['/global/zh-cn/sutras/other-guide', '/global/zh-cn/sutras#guides'])
    }
    books[pageId] = { 'zh-tw': guide, 'zh-cn': guide }
  }

  const second = { ...guide.excerpts[0], id: 'passage-2', slug: 'heart-sutra', quote: '甲，乙，丙，丁。』' }
  const pair = { ...guide, excerpts: [...guide.excerpts, second] }
  books[guides[0]] = { 'zh-tw': pair, 'zh-cn': pair }

  const art = [
    ['T46n1956', '1011a27', 'dew.svg', '甘露咒', '甘露咒'],
    ['T46n1956', '1009c23', 'mountains.svg', '功德寶山神咒', '功德宝山神咒'],
    ['T20n1077', '0185a16', 'seo2-cover-20-r1.jpg', '準提神咒', '准提神咒'],
    ['T20n1080', '0188c10', 'seo2-cover-42-r1.jpg', '如意寶輪王咒', '如意宝轮王咒'],
    ['T19n0963', '0337c29', 'seo2-cover-22-r1.jpg', '消災吉祥神咒', '消灾吉祥神咒'],
    ['T19n0937', '0085b18', 'seo2-cover-43-r1.jpg', '無量壽王咒', '无量寿王咒'],
    ['T14n0451', '0414b29', 'T0451-r2-cover.png', '藥師七佛經', '药师七佛经'],
    ['T21n1339', '0656b13', 'seo2-cover-45-r1.jpg', '七佛滅罪真言', '七佛灭罪真言'],
    ['T16n0665', '0439c05', 'T0665-m244-cover.png', '大吉祥天女咒', '大吉祥天女咒'],
    ['T20n1161', '0663c08', 'seo2-cover-51-r1.jpg', '觀藥王藥上經', '观药王药上经'],
    ['T12n0325', '0038c21', 'seo2-cover-51-r1.jpg', '決定毗尼經', '决定毗尼经'],
  ]
  const excerpts = art.map(([teiId, line]) => ({ ...guide.excerpts[0], id: 'line-' + line, teiId, line }))
  const liturgy = { ...guide, excerpts: [...excerpts, ...guide.excerpts, second] }
  books[guides[1]] = { 'zh-tw': liturgy, 'zh-cn': liturgy }

  for (const lang of ['zh-tw', 'zh-cn']) {
    const root = '/global/' + lang
    const reader = slug => render(root + '/sutras/' + slug)
    const library = await render(root + '/sutras')
    const band = library.split('class="guide-band"')[1].split('</section>')[0]
    assert.doesNotMatch(band, /catalog-cover|data-guide-covers/)
    assert.deepEqual([...band.matchAll(/href="([^"]+)"/g)].map(m => m[1]), [
      guides[2], guides[2] + '#ask-1', guides[1], guides[1] + '#ask-1',
      guides[0], guides[0] + '#ask-2', 'other-guide',
    ].map(slug => root + '/sutras/' + slug))
    const tile = band.split('href="' + root + '/sutras/' + guides[1] + '"')[1].split('</article>')[0]
    assert.ok(tile.includes(lang === 'zh-tw' ? '18 項出處' : '18 项出处'))
    assert.ok(tile.includes(lang === 'zh-tw' ? '依早晚課次序查找經咒出處' : '按早晚课次序查找经咒出处'))
    assert.doesNotMatch(tile, /早[課课]\s*13\s*[項项]|晚[課课]\s*5\s*[項项]/)
    const count = entries.filter(entry => entry.contentKind !== 'guide').length
    assert.equal(library.match(/class="library-window"/g)?.length, count)
    assert.ok(library.replace(/<[^>]+>/g, '').includes('共 ' + count + ' 篇'))
    const verses = (await reader(guides[0])).split('id="text"')[1].split('</section>')[0]
    assert.ok(verses.includes(lang === 'zh-tw' ? '原偈對照' : '原偈对照'))
    assert.deepEqual([...verses.matchAll(/<mark>(.*?)<\/mark>/g)].map(m => m[1].replace(/<[^>]+>/g, '')),
      pair.excerpts.map(item => item.quote))
    const daily = await reader(guides[1])
    assert.ok(daily.indexOf('id="verse-source"') < daily.indexOf('id="text"'))
    assert.equal(daily.match(/class="guide-excerpt"/g)?.length, liturgy.excerpts.length)
    const cards = daily.split('class="guide-grid"')[1].split('</article>').slice(0, liturgy.excerpts.length)
    for (const [i, [, line, file, tw, cn]] of art.entries()) {
      assert.ok(cards[i].includes('href="#line-' + line + '" aria-label="Excerpt"'))
      assert.ok(cards[i].includes('id="line-' + line + '"'))
      assert.match(cards[i], /<mark>Text<\/mark>/)
      assert.match(cards[i], /class="catalog-cover"/)
      const name = lang === 'zh-tw' ? tw : cn
      assert.ok(cards[i].includes(Array.from(name, char => '<span>' + char + '</span>').join('')))
      assert.ok(cards[i].includes('src="/site-media/liturgy/' + file + '" alt="《' + (lang === 'zh-tw' ? tw : cn) + '》封面'))
      const category = file === 'seo2-cover-51-r1.jpg' ? (lang === 'zh-tw' ? '經' : '经') : '咒'
      assert.ok(cards[i].includes('<span>' + category + '</span>'))
      assert.doesNotMatch(cards[i], /excerpt-cover|site-action/)
    }
    assert.match(cards.at(-2), /class="excerpt-cover"/)
    assert.match(cards.at(-1), /class="catalog-cover"/)
    const diamond = await reader('diamond-sutra')
    const dream = diamond.split('id="verse-dream"')[1].split('class="note-links"')[0]
    assert.equal(dream.match(/<blockquote>/g).length, 1)
    assert.ok(dream.includes('<details><summary>') && dream.includes(lang === 'zh-tw' ? '查看六處原文' : '查看六处原文'))
    const ids = [...dream.matchAll(/href="#(pT08p\w+)"/g)].map(m => m[1])
    assert.deepEqual(ids, ['pT08p0749b2112', 'pT08p0750a0215', 'pT08p0750a0601', 'pT08p0750a2310', 'pT08p0751c2901', 'pT08p0752b2308'])
    for (const id of ids) assert.ok(diamond.includes('id="' + id + '"'))
    const heart = (await reader('heart-sutra')).split('id="five-aggregates"')[1].split('class="note-links"')[0]
    assert.ok(heart.includes(lang === 'zh-tw' ? '編者導讀' : '编者导读'))
    assert.equal(heart.match(/<a href=/g).length, 3)
    const first = (await reader('great-compassion-dharani')).split('id="first-reading"')[1].split('href="#text"')[0]
    assert.ok(first.includes(lang === 'zh-tw' ? '再記一遍' : '再记一遍'))
    assert.ok(!(await reader('amitabha-sutra')).includes('id="reading-tip"'))

    for (const slug of guides) {
      const section = (await reader(slug)).split('id="verse-source"')[1].split('</section>')[0]
      assert.equal(section.match(/href="#passage-1"/g).length, 2)
      assert.equal(section.match(/class="guide-return"/g)?.length ?? 0, preview ? 2 : 0)
      const [firstAsk, secondAsk] = section.split('id="ask-2"')
      assert.ok(!firstAsk.includes('id="reading-tip"'))
      assert.equal(secondAsk.includes('id="reading-tip"'), preview)
    }

    const home = await render(root + '?count=wide')
    const footer = home.split('id="site-footer"')[1].split('</footer>')[0]
    const column = footer.split('class="footer-guides">')[1].split('</div>')[0]
    const labels = lang === 'zh-tw'
      ? ['專題閱讀', '讀經迴向文', '在家早晚課', '初讀佛經', '更多專題']
      : ['专题阅读', '读经回向文', '在家早晚课', '初读佛经', '更多专题']
    assert.deepEqual(column.replace(/<[^>]+>/g, ' ').trim().split(/\s+/), labels)
    assert.deepEqual([...column.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
      [...guides.map(id => root + '/sutras/' + id), root + '/sutras#guides'])
    assert.equal(footer.match(/id="download-options"/g)?.length, 1)
    assert.equal(home.includes('aria-controls="count-copy" aria-expanded="false"'), preview)
    assert.equal(home.includes('id="count-copy" hidden=""'), preview)
    const countText = home.replace(/<[^>]+>/g, '')
    const instructions = lang === 'zh-tw'
      ? ['現在開始計數', '「點按」', '減一遍', '先核對暫存', '先查當日紀錄', '記下已念的遍數', '說出或輸入功課和遍數',
        '同一次就不用新增', '另一次，請告訴塔寶', '看到確認卡後，核對卡片上的日期、功課和遍數，再點「記下這一項」', '智慧珠不足', '處理後回到原卡片',
        '點按計數後，選「結束並核對」', '再點「儲存紀錄」', '「已記下」可能只存在本機', '「修學日曆」查當日紀錄',
        '「已儲存在本機」，恢復連線後如有「重新載入」，點一次再核對', '結果不明時先查紀錄，確定儲存失敗才重試']
      : ['现在开始计数', '“点按”', '撤回一遍', '先核对暂存', '先查当天的记录', '记下已念的遍数', '说出或输入功课和遍数',
        '同一次就不用新增', '另一次，请告诉塔宝', '看到确认卡后，核对卡片上的日期、功课和遍数，再点“记下这一项”', '智慧珠不足', '处理后回到原卡片',
        '点按计数后，选“结束并核对”', '再点“保存记录”', '“已记下”可能只保存在本机', '“修学日历”查当天的记录',
        '“已保存在本机”，恢复网络后如有“重新加载”，点一次再核对', '结果不明时先查记录，确定保存失败才重试']
    for (const phrase of instructions) assert.equal(countText.includes(phrase), preview, phrase)
    const countCopy = home.split('id="count-copy"')[1]?.split('</div></div>')[0] ?? ''
    assert.doesNotMatch(countCopy, /填入|自動|自动|保證|保证|一定能/)
  }
})
