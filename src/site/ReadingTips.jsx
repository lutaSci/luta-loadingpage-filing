import { useSite } from './SiteContext.js'
import './readingTips.css'

function BookIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
    </svg>
  )
}

export function DiamondTip() {
  const { tx } = useSite()
  const passages = [
    ['一', 'pT08p0749b2112', tx('受持經文與為他人說', '受持经文与为他人说')],
    ['二', 'pT08p0750a0215', tx('前後福德的比較', '前后福德的比较')],
    ['三', 'pT08p0750a0601', tx('說經之處與佛塔廟', '说经之处与佛塔庙')],
    ['四', 'pT08p0750a2310', '以身命布施'],
    ['五', 'pT08p0751c2901', tx('七寶如須彌山', '七宝如须弥山')],
    ['六', 'pT08p0752b2308', tx('卷末偈前的為人演說', '卷末偈前的为人演说')],
  ]
  return (
    <div id="reading-tip" className="verse-tip">
      <strong>{tx('《金剛經》的「四句偈」，就是卷末那一首嗎？', '《金刚经》的“四句偈”，就是卷末那一首吗？')}</strong>
      <p>{tx(
        '卷末偈是常見的例子。鳩摩羅什法師譯的《金剛般若波羅蜜經》有六處提到「四句偈等」，經文沒有說這六處都只指卷末這一首。',
        '卷末偈是常见的例子。鸠摩罗什法师译的《金刚般若波罗蜜经》有六处提到“四句偈等”，经文没有说这六处都只指卷末这一首。'
      )}</p>
      <details>
        <summary><BookIcon />{tx('查看六處原文', '查看六处原文')}</summary>
        <div className="verse-index">
          {passages.map(([number, id, label]) => <a key={id} href={'#' + id}><span>{number + '\u3000'}</span>{label}</a>)}
        </div>
      </details>
    </div>
  )
}

export function AggregatesTip() {
  const { tx } = useSite()
  return (
    <div id="reading-tip" className="reading-note">
      <small>{tx('編者導讀', '编者导读')}</small>
      <strong>{tx('讀到五蘊時，怎麼分辨這五個詞？', '读到五蕴时，怎样分辨这五个词？')}</strong>
      <p>{tx(
        <>對照前兩段時，可以借《大乘五蘊論》來讀。<strong>「色」</strong>包括眼、耳等感官，也包括聲音等對象。<strong>「受」</strong>是感到苦、樂或不苦不樂。<strong>「想」</strong>是認出事物的特徵。<strong>「行」</strong>的範圍很廣，例如推動心去做一件事的「思」。<strong>「識」</strong>是對所接觸的對象有所了別。</>,
        <>对照前两段时，可以借《大乘五蕴论》来读。<strong>“色”</strong>包括眼、耳等感官，也包括声音等对象。<strong>“受”</strong>是感到苦、乐或不苦不乐。<strong>“想”</strong>是认出事物的特征。<strong>“行”</strong>的范围很广，例如推动心去做一件事的“思”。<strong>“识”</strong>是对所接触的对象有所了别。</>
      )}</p>
      <p>{tx(
        '先讀第一段，找到「照見五蘊皆空」。再讀第二段，看看「亦復如是」前面列了哪四蘊。點選「白話」，對照第二段開頭所談的「色」，試著把五蘊一一找出來，再連著讀一次原文。',
        '先读第一段，找到“照见五蕴皆空”。再读第二段，看看“亦复如是”前面列了哪四蕴。点“白话”，对照第二段开头所谈的“色”，试着把五蕴一一找出来，再连着读一次原文。'
      )}</p>
      <div className="guide-links">
        <a href="#pT08p0848c0601"><BookIcon />第一段</a>
        <a href="#pT08p0848c0709"><BookIcon />第二段</a>
        <a href="https://cbetaonline.dila.edu.tw/zh/T31n1612_p0848b08">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M13 4h7v7M20 4 10 14M10 5H4v15h15v-6" />
          </svg>
          {tx('查《大乘五蘊論》', '查《大乘五蕴论》')}
        </a>
      </div>
    </div>
  )
}

export function DharaniTip() {
  const { tx } = useSite()
  return (
    <div id="reading-tip" className="reading-note">
      <p>{tx(
        <>若想記下今天讀了幾遍，可在汝塔 App 的塔寶使用計數。<strong>讀完一次完整咒文，再記一遍</strong>。頁上的句次用來找讀到哪裡，和誦完的遍數分開看。</>,
        <>想记下今天读了几遍，可以用汝塔 App 里的塔宝计数。<strong>读完一次完整咒文，再记一遍</strong>。页面上的句次用来找读到哪里了，要和诵完的遍数分开看。</>
      )}</p>
    </div>
  )
}
