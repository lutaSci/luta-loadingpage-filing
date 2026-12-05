import { ArrowRight, ArrowUpRight, ExternalLink, Plus } from 'lucide-react'
import { ActionLink, ArrowLink } from './SiteFrame.jsx'
import { sutra, quoteId, textSource } from './edition.js'

export default function HeartSutraNotes({ simplified }) {
  return (
    <div className="book-notes">
      <section id="verse-source">
        <span className="site-chip">經句與出處</span>
        <h2>「色即是空，空即是色」出自哪裡？</h2>
        <blockquote>色不異空，空不異色，色即是空，空即是色</blockquote>
        <p>
          「色即是空，空即是色」出自唐玄奘譯《般若波羅蜜多心經》第二段，見《大正藏》第八冊第 848 頁下欄第 8
          行。這段先說「色不異空，空不異色」，接著談到受、想、行、識。
        </p>
        <div className="note-links">
          <ArrowLink href={'#' + quoteId(sutra.paragraphs[1], 3)}>回到經句</ArrowLink>
          <a href={textSource('0848c08')}>
            核對 CBETA 原文 <ExternalLink size={14} />
          </a>
        </div>
        <h2 id="five-aggregates">「照見五蘊皆空」的五蘊指什麼？</h2>
        <p>
          五蘊指色、受、想、行、識。「照見五蘊皆空」見於玄奘譯《心經》第一段。第二段先說色與空的關係，再說「受、想、行、識，亦復如是」。
        </p>
        <div className="note-links">
          <ArrowLink href={'#' + quoteId(sutra.paragraphs[0], 1)}>讀「照見五蘊皆空」</ArrowLink>
          <a href={textSource('0848c06')}>
            核對 CBETA 原文 <ExternalLink size={14} />
          </a>
        </div>
      </section>
      <section id="editions">
        <span className="site-chip">版本</span>
        <h2>我讀的是哪個《心經》譯本？</h2>
        <p>
          這個讀本採玄奘譯《般若波羅蜜多心經》。大正藏另收鳩摩羅什譯本，經名與經號都不同。查找白話、音訊或引用時，可以先核對這兩項。
        </p>
        <ul className="edition-pair" role="list">
          <li>
            <span>本頁讀本 · T0251</span>
            <h3>{simplified?.title || sutra.title}</h3>
            <p>{simplified?.translator || sutra.translator}</p>
            <a href={textSource('0848c05')}>
              核對本譯 <ExternalLink size={13} />
            </a>
          </li>
          <li>
            <span>對照譯本 · T0250</span>
            <h3>摩訶般若波羅蜜大明咒經</h3>
            <p>姚秦鳩摩羅什譯</p>
            <a href="https://cbetaonline.dila.edu.tw/zh/T0250">
              在 CBETA 對讀 <ExternalLink size={13} />
            </a>
          </li>
        </ul>
      </section>
      <section id="first-reading">
        <span className="site-chip">初次閱讀</span>
        <h2>第一次讀，要從序文開始嗎？</h2>
        <p>
          想誦讀玄奘譯的經文，可以從「觀自在菩薩」開始。兩篇序在底本中列於經文之前，本頁將它們收在下方，保留原來的次序與出處。
        </p>
        <p>
          點選一句經文，可以看本段白話、聽本段朗讀、查看出處，或複製直達該句的連結。用同一個瀏覽器回來時，可以從上次的段落繼續讀。
        </p>
        <ArrowLink href="#text">回到正文第一句</ArrowLink>
      </section>
      <section id="prefaces">
        <span className="site-chip">本卷序文</span>
        <h2>底本收錄的兩篇序</h2>
        {sutra.prefaces.map((v, i) => (
          <details className="preface" id={'preface-' + (i + 1)} key={v.line}>
            <summary>
              <span>{simplified?.prefaces?.[i]?.title || v.title}</span>
              <Plus size={18} />
            </summary>
            <div>
              {i === 1 && <p>{simplified ? '唐释慧忠撰' : '唐釋慧忠撰'}</p>}
              <p lang={simplified ? 'zh-Hans' : 'zh-Hant'}>{simplified?.prefaces?.[i]?.text || v.text}</p>
              <a href={textSource(v.line)}>
                查看 CBETA {v.line}
                <ExternalLink size={14} />
              </a>
            </div>
          </details>
        ))}
        <p className="book-credit">
          底本取自財團法人佛教電子佛典基金會（CBETA）《大正新脩大藏經》T08，no. 251。數位檔日期{' '}
          {sutra.version}，段落依 CBETA 行號定位。
          <a href="/site-media/T08n0251.xml" download>
            下載底本 XML
          </a>{' '}
          · <a href={sutra.source}>CBETA 檔案紀錄</a> · <a href="https://cbeta.org/copyright">使用說明</a>
        </p>
        <p className="book-credit">
          白話與朗讀取自汝塔 App
          的玄奘譯《心經》（T0251）。白話按正文段落對照，繁體白話與簡體經文經字形轉換。核對引文時可查閱上方
          CBETA 底本。
        </p>
      </section>
      <div className="book-end">
        <h2>還想問哪一句？</h2>
        <p>帶著這次讀到的經句，到 App 裡和塔寶聊聊。</p>
        <ActionLink intent="ask">
          在 App 問塔寶
          <ArrowUpRight size={16} />
        </ActionLink>
        <ActionLink className="text-link" intent="plan">
          安排下一次閱讀
          <ArrowRight size={15} />
        </ActionLink>
      </div>
    </div>
  )
}
