import { DiamondTip, DharaniTip } from './ReadingTips.jsx'
import { Fragment } from 'react'
import { ArrowRight, ArrowUpRight, ExternalLink, Plus } from 'lucide-react'
import { ActionLink, ArrowLink } from './SiteFrame.jsx'
import { useSite } from './SiteContext.js'
import { PlainHelp } from './PlainReading.jsx'
import { citesEditionTitle, citationPlain } from './citationRanges.js'
import CitationLink from './CitationLink.jsx'
import { textSource } from './editionShared.js'

function PassageLinks({ links }) {
  return links?.length ? (
    <div className="passage-index">
      {links.map(([label, id]) => <a key={id} href={'#' + id}>{label}</a>)}
    </div>
  ) : null
}

export default function EditionNotes({ edition, citations, onReturn }) {
  const { tx } = useSite()
  const { notes, questions, sourceRange } = edition
  const materials = Object.values(edition.resources?.paragraphs || {})
  const hasPlain = materials.some(item => item.plain?.hant || item.plain?.hans)
  const hasPassageAudio = Boolean(edition.resources?.audio?.src) && materials.some(item => item.audio)
  return (
    <>
      <section id="verse-source">
        <span className="site-chip">{tx('經句與出處', '经句与出处')}</span>
        {questions.map(question => {
          const plain = citationPlain(edition, question, citations)
          const title = citesEditionTitle(edition, question)
          return (
            <Fragment key={question.id}>
              <h2 id={question.id}>{question.title}</h2>
              <PassageLinks links={question.beforeQuote} />
              <blockquote>{question.quote}</blockquote>
              {plain && <p className="citation-plain"><small>{tx('汝塔白話', '汝塔白话')}</small>{plain}</p>}
              <p>{question.answer}</p>
              {question.comparison && <p>{question.comparison}</p>}
              <PassageLinks links={question.passages} />
              {edition.pageId === 'diamond-sutra' && question.id === 'verse-dream' && <DiamondTip />}
              <div className="note-links">
                <CitationLink question={question} citations={citations} onReturn={onReturn} title={title}>
                  {title ? tx('回到經題', '回到经题') : tx('回到經句', '回到经句')}
                </CitationLink>
                <a href={textSource(question.line, question.teiId ? question : edition)}>{tx('核對 CBETA 原文', '核对 CBETA 原文')} <ExternalLink size={14} /></a>
              </div>
            </Fragment>
          )
        })}
      </section>
      <section id="edition-source">
        <span className="site-chip">版本</span>
        <h2>{notes.editions.title}</h2>
        <p>{notes.editions.description}</p>
        <ul className="edition-pair" role="list">
          {notes.editions.cards.map(card => (
            <li key={card.href}>
              <span>{card.label}</span><h3>{card.title}</h3><p>{card.description}</p>
              <a href={card.href}>{card.linkLabel} <ExternalLink size={13} /></a>
            </li>
          ))}
        </ul>
        {notes.editions.extra && <>
          <h2 className="edition-detail">{notes.editions.extra.title}</h2>
          <p>{notes.editions.extra.description}</p>
          {notes.editions.extra.link && <ArrowLink href={notes.editions.extra.link.href}>{notes.editions.extra.link.label}</ArrowLink>}
        </>}
      </section>
      <section id="first-reading">
        <span className="site-chip">{tx('初次閱讀', '初次阅读')}</span>
        <h2>{notes.firstReading.title}</h2>
        {hasPlain && <PlainHelp />}
        <p>{notes.firstReading.description}</p>
        <p>{hasPlain ? tx('點選一句經文，還可以', '点击一句经文，还可以') : tx('點選一句經文，可以', '点击一句经文，可以')}
          {hasPassageAudio && tx('聽本段朗讀、', '听本段朗读、')}
          {tx('查看出處，或複製直達該句的連結。用同一個瀏覽器回來時，可以從上次的段落繼續讀。', '查看出处，或复制直达该句的链接。用同一个浏览器回来时，可以从上次的段落继续读。')}</p>
        {edition.pageId === 'great-compassion-dharani' && <DharaniTip />}
        <ArrowLink href="#text">回到正文第一句</ArrowLink>
      </section>
      <section id="supplementary">
        <span className="site-chip">{notes.supplementary.label}</span>
        <h2>{notes.supplementary.title}</h2>
        <p>{notes.supplementary.description}</p>
        {notes.supplementary.items.map(item => (
          <details className="preface" id={item.id} key={item.id}>
            <summary><span>{item.title}</span><Plus size={18} /></summary>
            <div>
              {item.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
              <a href={textSource(item.line, edition)}>{tx('查看 CBETA 原文', '查看 CBETA 原文')} {item.line} <ExternalLink size={14} /></a>
            </div>
          </details>
        ))}
        {notes.supplementary.links?.map(link => <ArrowLink key={link.href} href={link.href}>{link.label}</ArrowLink>)}
        {edition.sourceParts ? <>
          <p className="book-credit">{edition.sourceNote}</p>
          {edition.sourceParts.map(part => (
            <p key={part.teiId} className="book-credit">
              CBETA · {part.id} · <a href={textSource(part.start, part)}>{part.start}</a> 至 <a href={textSource(part.end, part)}>{part.end}</a> · {part.sourceDate} ·{' '}
              <a href={part.sourceDownload} download>{tx('下載底本 XML', '下载底本 XML')}</a> · <a href={part.source}>{tx('檔案紀錄', '文件记录')}</a>
            </p>
          ))}
          <p className="book-credit">{tx('底本取自財團法人佛教電子佛典基金會（CBETA）《大正新脩大藏經》。', '底本取自财团法人佛教电子佛典基金会（CBETA）《大正新修大藏经》。')}<a href="https://cbeta.org/copyright">{tx('使用說明', '使用说明')}</a></p>
        </> : <>
        <p className="book-credit">{edition.sourceNote} {tx('本頁正文範圍：', '本页正文范围：')}
          <a href={textSource(sourceRange.start, edition)}>{sourceRange.start}</a> 至 <a href={textSource(sourceRange.end, edition)}>{sourceRange.end}</a>。
        </p>
        <p className="book-credit">
          {tx('底本取自財團法人佛教電子佛典基金會（CBETA）《大正新脩大藏經》', '底本取自财团法人佛教电子佛典基金会（CBETA）《大正新修大藏经》')}{edition.volume}，{edition.id}。
          {tx('數位檔日期', '数字文件日期')} {edition.sourceDate}{tx('，段落依 CBETA 行號定位。', '，段落依 CBETA 行号定位。')}
          <a href={edition.sourceDownload} download>{tx('下載底本 XML', '下载底本 XML')}</a> · <a href={edition.source}>{tx('CBETA 檔案紀錄', 'CBETA 文件记录')}</a> · <a href="https://cbeta.org/copyright">{tx('使用說明', '使用说明')}</a>
        </p>
        </>}
        <p className="book-credit">{notes.materialCredit} {hasPlain
          ? tx('白話按正文段落對照，繁體白話與簡體經文經字形轉換。核對引文時可查閱上方 CBETA 底本。', '白话按正文段落对照，繁体白话与简体经文经字形转换。核对引文时可查阅上方 CBETA 底本。')
          : tx('簡體經文經字形轉換。核對引文時可查閱上方 CBETA 底本。', '简体经文经字形转换。核对引文时可查阅上方 CBETA 底本。')}
          {edition.resources.audioPreface && tx('朗讀首段包含本品品名。', '朗读首段包含本品品名。')}
        </p>
        {edition.showContentVersion !== false && <p className="book-credit">{tx('內容版本：', '内容版本：')}{edition.contentVersion}</p>}
      </section>
      <div className="book-end">
        <h2>{tx('還想問哪一句？', '还想问哪一句？')}</h2>
        <p>{tx('帶著這次讀到的經句，到 App 裡和塔寶聊聊。', '带着这次读到的经句，到 App 里和塔宝聊聊。')}</p>
        <ActionLink intent="ask">{tx('在 App 問塔寶', '在 App 问塔宝')}<ArrowUpRight size={16} /></ActionLink>
        <ActionLink className="text-link" intent="plan">{tx('安排下一次閱讀', '安排下一次阅读')}<ArrowRight size={15} /></ActionLink>
      </div>
    </>
  )
}
