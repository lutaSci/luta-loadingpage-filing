import { AggregatesTip } from './ReadingTips.jsx'
import { useSite } from './SiteContext.js'
import { ArrowRight, ArrowUpRight, ExternalLink, Plus } from 'lucide-react'
import { ActionLink, ArrowLink } from './SiteFrame.jsx'
import { PlainHelp } from './PlainReading.jsx'
import { citationPlain, citationQuestions } from './citationRanges.js'
import CitationLink from './CitationLink.jsx'
import { textSource } from './editionShared.js'

export default function HeartSutraNotes({ simplified, edition: sutra, citations, onReturn }) {
  const { tx } = useSite()
  const [form, aggregates] = citationQuestions(sutra)
  const plain = question => {
    const text = citationPlain(sutra, { ...question, showPlain: true }, citations)
    return text && <p className="citation-plain"><small>{tx('汝塔白話', '汝塔白话')}</small>{text}</p>
  }
  return (
    <>
      <section id="verse-source">
        <span className="site-chip">{tx('經句與出處', '经句与出处')}</span>
        <h2>{tx('「色即是空，空即是色」是什麼意思？出自哪一段？', '「色即是空，空即是色」是什么意思？出自哪一段？')}</h2>
        <blockquote>{form.quote}</blockquote>
        {plain(form)}
        <p>{tx('「色即是空，空即是色」出自唐玄奘譯《般若波羅蜜多心經》第二段，見《大正藏》第八冊第 848 頁下欄第 8 行。這段先說「色不異空，空不異色」，接著談到受、想、行、識。', '「色即是空，空即是色」出自唐玄奘译《般若波罗蜜多心经》第二段，见《大正藏》第八册第 848 页下栏第 8 行。这段先说「色不异空，空不异色」，接着谈到受、想、行、识。')}</p>
        <div className="note-links">
          <CitationLink question={form} citations={citations} onReturn={onReturn}>{tx('回到經句', '回到经句')}</CitationLink>
          <a href={textSource('0848c08')}>{tx('核對 CBETA 原文 ', '核对 CBETA 原文 ')}<ExternalLink size={14} />
          </a>
        </div>
        <h2 id="five-aggregates">{tx('「照見五蘊皆空」是什麼意思？五蘊指什麼？', '「照见五蕴皆空」是什么意思？五蕴指什么？')}</h2>
        <blockquote>{aggregates.quote}</blockquote>
        {plain(aggregates)}
        <p>{tx('五蘊指色、受、想、行、識。「照見五蘊皆空」見於玄奘譯《心經》第一段。第二段先說色與空的關係，再說「受、想、行、識，亦復如是」。', '五蕴指色、受、想、行、识。「照见五蕴皆空」见于玄奘译《心经》第一段。第二段先说色与空的关系，再说「受、想、行、识，亦复如是」。')}</p>
        <AggregatesTip />
        <div className="note-links">
          <CitationLink question={aggregates} citations={citations} onReturn={onReturn}>{tx('讀', '读')}「{aggregates.quote}」</CitationLink>
          <a href={textSource('0848c06')}>{tx('核對 CBETA 原文 ', '核对 CBETA 原文 ')}<ExternalLink size={14} />
          </a>
        </div>
      </section>
      <section id="editions">
        <span className="site-chip">版本</span>
        <h2>{tx('我讀的是哪個《心經》譯本？', '我读的是哪个《心经》译本？')}</h2>
        <p>{tx('這個讀本採玄奘譯《般若波羅蜜多心經》。大正藏另收鳩摩羅什譯本，經名與經號都不同。找白話、聽朗讀或引用經文時，都可以先核對這兩項。', '本页采用玄奘译《般若波罗蜜多心经》。大正藏另收鸠摩罗什译本，经名与经号都不同。查找白话、音频或引用时，可以先核对这两项。')}</p>
        <p>{tx('對讀首句時，玄奘譯本（T0251）作「觀自在菩薩」，鳩摩羅什譯本（T0250）作「觀世音菩薩」。', '对读首句时，玄奘译本（T0251）作「观自在菩萨」，鸠摩罗什译本（T0250）作「观世音菩萨」。')}</p>
        <ul className="edition-pair" role="list">
          <li>
            <span>{tx('本頁讀本 · T0251', '本页读本 · T0251')}</span>
            <h3>{simplified?.title || sutra.title}</h3>
            <p>{simplified?.translator || sutra.translator}</p>
            <a href={textSource('0848c05')}>{tx('核對本譯 ', '核对本译 ')}<ExternalLink size={13} />
            </a>
          </li>
          <li>
            <span>{tx('對照譯本 · T0250', '对照译本 · T0250')}</span>
            <h3>{tx('摩訶般若波羅蜜大明咒經', '摩诃般若波罗蜜大明咒经')}</h3>
            <p>{tx('姚秦鳩摩羅什譯', '姚秦鸠摩罗什译')}</p>
            <a href="https://cbetaonline.dila.edu.tw/zh/T0250">{tx('在 CBETA 對讀 ', '在 CBETA 对读 ')}<ExternalLink size={13} />
            </a>
          </li>
        </ul>
      </section>
      <section id="first-reading">
        <span className="site-chip">{tx('初次閱讀', '初次阅读')}</span>
        <h2>{tx('第一次讀，要從序文開始嗎？', '第一次读，要从序文开始吗？')}</h2>
        <PlainHelp />
        <p>{tx('想誦讀玄奘譯的經文，可以從「觀自在菩薩」開始。兩篇序在底本中列於經文之前，本頁將它們收在下方，保留原來的次序與出處。', '想诵读玄奘译的经文，可以从「观自在菩萨」开始。两篇序在底本中列于经文之前，本页将它们收在下方，保留原来的次序与出处。')}</p>
        <p>{tx('想聽玄奘譯本，可點選「聽」連續播放全文，也可以點選單句聆聽。', '想听玄奘译本，可点击“听”连续播放全文，也可以点击单句收听。')}</p>
        <p>{tx('點選一句經文，還可以查看出處，或複製直達該句的連結。用同一個瀏覽器回來時，可以從上次的段落繼續讀。', '点击一句经文，还可以查看出处，或复制直达该句的链接。用同一个浏览器回来时，可以从上次的段落继续读。')}</p>
        <ArrowLink href="#text">回到正文第一句</ArrowLink>
      </section>
      <section id="prefaces">
        <span className="site-chip">本卷序文</span>
        <h2>{tx('底本收錄的兩篇序', '底本收录的两篇序')}</h2>
        {sutra.prefaces.map((v, i) => (
          <details className="preface" id={'preface-' + (i + 1)} key={v.line}>
            <summary>
              <span>{simplified?.prefaces?.[i]?.title || v.title}</span>
              <Plus size={18} />
            </summary>
            <div>
              {i === 1 && <p>{simplified ? '唐释慧忠撰' : tx('唐釋慧忠撰', '唐释慧忠撰')}</p>}
              <p lang={simplified ? 'zh-Hans' : 'zh-Hant'}>{simplified?.prefaces?.[i]?.text || v.text}</p>
              <a href={textSource(v.line)}>
                查看 CBETA {v.line}
                <ExternalLink size={14} />
              </a>
            </div>
          </details>
        ))}
        <p className="book-credit">{tx('底本取自財團法人佛教電子佛典基金會（CBETA）《大正新脩大藏經》T08，no. 251。數位檔日期', '底本取自财团法人佛教电子佛典基金会（CBETA）《大正新修大藏经》T08，no. 251。数字文件日期')}{' '}
          {sutra.version}{tx('，段落依 CBETA 行號定位。', '，段落依 CBETA 行号定位。')}<a href={sutra.sourceDownload || '/site-media/T08n0251.xml'} download>{tx('下載底本 XML', '下载底本 XML')}</a>{' '}
          · <a href={sutra.source}>{tx('CBETA 檔案紀錄', 'CBETA 文件记录')}</a> · <a href="https://cbeta.org/copyright">{tx('使用說明', '使用说明')}</a>
        </p>
        <p className="book-credit">{tx('白話與朗讀取自汝塔 App 的玄奘譯《心經》（T0251）。白話按正文段落對照，繁體白話與簡體經文經字形轉換。核對引文時可查閱上方 CBETA 底本。', '白话与朗读取自汝塔 App 的玄奘译《心经》（T0251）。白话按正文段落对照，繁体白话与简体经文经字形转换。核对引文时可查阅上方 CBETA 底本。')}</p>
      </section>
      <div className="book-end">
        <h2>{tx('還想問哪一句？', '还想问哪一句？')}</h2>
        <p>{tx('帶著這次讀到的經句，到 App 裡和塔寶聊聊。', '带着这次读到的经句，到 App 里和塔宝聊聊。')}</p>
        <ActionLink intent="ask">{tx('在 App 問塔寶', '在 App 问塔宝')}<ArrowUpRight size={16} />
        </ActionLink>
        <ActionLink className="text-link" intent="plan">{tx('安排下一次閱讀', '安排下一次阅读')}<ArrowRight size={15} />
        </ActionLink>
      </div>
    </>
  )
}
