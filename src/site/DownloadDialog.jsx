import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Copy, ExternalLink, X } from 'lucide-react'
import { getMarketingContent } from '../content/marketingLanding.js'
import { useSmartLinkJourney } from '../contexts/SmartLinkJourneyContext.jsx'
import { useStoreActionAdapter } from '../components/marketing/useStoreActionAdapter.js'
import { useSmartLinkStoreActionAdapter } from '../components/marketing/useSmartLinkStoreActionAdapter.js'
import { MARKETING_ACTION_KEYS } from '../lib/marketingStoreActions.js'
import { buildInstallEntryUrl } from '../lib/attributionState.js'
import { buildHandoffAppUrl } from '../lib/mobileAppHandoff.js'
import { config } from '../config/index.js'
import { observeDownloadOption } from './downloadOptionVisibility.js'
import { useSite } from './SiteContext.js'
import { trackReaderUse } from '../lib/analytics.js'
import { tabaoEntry, sutra } from './edition.js'

const analyticsContext = { download_path: 'dialog' }

export default function DownloadDialog({ handoff, region, close, seen }) {
  const { locale, tx, editionId } = useSite()
  const { usesHomepageSurface, controller } = useSmartLinkJourney()
  const content = getMarketingContent(locale)
  const { intent, quote, viaTabao } = handoff
  const placement = 'website_' + intent
  const direct = useStoreActionAdapter({ locale: content.locale, placement, analyticsContext, websiteMarket: region.market })
  const smart = useSmartLinkStoreActionAdapter({ controller, locale: content.locale, placement, analyticsContext })
  const adapter = usesHomepageSurface ? smart : direct
  const [qr, setQr] = useState(null)
  const [notice, setNotice] = useState('')
  const dialog = useRef(null)
  const options = useRef(null)
  const entry = buildInstallEntryUrl(placement, region.market)
  const nativeLink =
    config.smartLink.appLinkBase && (viaTabao ? tabaoEntry : buildHandoffAppUrl(undefined, 'continue'))
  const showWechatGuide = !usesHomepageSurface && adapter.primaryAction?.actionKey === MARKETING_ACTION_KEYS.WECHAT_GUIDE
  const needsMarket = !showWechatGuide && direct.device !== 'harmonyos_next'
  const qrUrl = viaTabao && nativeLink ? nativeLink : entry
  const qrReady = qr && qr.url === qrUrl
  const titles = {
    ask: tx('在 App 問塔寶', '在 App 问塔宝'),
    notes: tx('在 App 寫筆記', '在 App 写笔记'),
    plan: tx('在 App 安排閱讀計畫', '在 App 安排阅读计划'),
    listen: tx('在 App 聽經', '在 App 听经'),
    count: tx('在 App 用塔寶計數', '在 App 用塔宝计数'),
    calendar: tx('在 App 查看修學日曆', '在 App 查看修学日历'),
    statistics: tx('在 App 查看修學統計', '在 App 查看修学统计'),
    sync: tx('換裝置閱讀', '换设备阅读'),
    download: tx('下載汝塔 App', '下载汝塔 App'),
  }
  const tips = {
    listen: tx('在汝塔搜尋經名，選擇有音訊的版本就能聽讀。', '在汝塔搜索经名，选择有音频的版本就能听读。'),
    count: tx(
      '打開塔寶，選「現在開始計數」或「記下已念的遍數」。',
      '打开塔宝，选“现在开始计数”或“记下已念的遍数”。'
    ),
    calendar: tx('到「我的」打開修學日曆，選一天查看紀錄。', '到“我的”打开修学日历，选一天查看记录。'),
    statistics: tx(
      '問塔寶這週念了幾遍，或從修學日曆右上角打開修學總覽。',
      '问塔宝这周念了几遍，或从修学日历右上角打开修学总览。'
    ),
  }
  useEffect(() => {
    const node = dialog.current
    const trigger = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    if (!adapter.isDesktop || !qrUrl) return
    let live = true
    import('qrcode')
      .then((q) => q.default.toDataURL(qrUrl, { scale: 9, margin: 4, errorCorrectionLevel: 'M' }))
      .then((src) => {
        if (live) setQr({ url: qrUrl, src })
      })
      .catch(() => { if (live) setQr({ url: qrUrl, src: null }) })
    return () => {
      live = false
    }
  }, [adapter.isDesktop, qrUrl])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(quote)
      setNotice(tx('已複製，可以貼到汝塔 App。', '已复制，可以粘贴到汝塔 App。'))
    } catch {
      setNotice(tx('請選取上方經句，使用裝置的複製功能。', '请选中上方经句，使用设备的复制功能。'))
    }
  }
  const states = showWechatGuide ? [] : adapter.states
  const primary = adapter.primaryAction || states[0]
  const alternatives = states.filter(state => state !== primary)
  const canSwitchMarket = region.canSelect && needsMarket
  const switchMarket = () => {
    adapter.closeTestflightConfirm()
    region.selectMarket(region.market === 'cn' ? 'global' : 'cn')
    options.current.open = false
    options.current.querySelector('summary').focus()
  }
  const storeButton = (state) => {
    const ref = state.status === 'ready'
      ? node => observeDownloadOption(node, () => adapter.recordVisibleOption(state, seen))
      : null
    const label = (state.copy || content.store.actions[state.actionKey])?.label || content.store.loading
    const className = state === primary ? 'site-action' : 'soft-action'
    if (!usesHomepageSurface && direct.device === 'ios'
      && state.actionKey === MARKETING_ACTION_KEYS.APPLE_STORE && state.status === 'ready') {
      return (
        <a ref={ref} key={state.actionKey} className={className} href={direct.appStoreHref} onClick={() => direct.recordStoreClick(state)}>
          {label}
        </a>
      )
    }
    return (
      <button
        type="button"
        ref={ref}
        key={state.actionKey}
        className={className}
        disabled={['disabled', 'loading'].includes(state.status)}
        onClick={() => adapter.activate(state.actionKey)}
      >
        {label}
      </button>
    )
  }
  return (
    <dialog
      ref={dialog}
      className={intent === 'download' ? 'site-modal download-modal' : 'site-modal'}
      aria-labelledby="handoff-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) {
          const b = e.target.getBoundingClientRect()
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
            close()
        }
      }}
    >
      <button className="site-close" aria-label={tx('關閉', '关闭')} onClick={close}>
        <X size={17} />
      </button>
      <h2 id="handoff-title">{titles[intent]}</h2>
      {tips[intent] && <p>{tips[intent]}</p>}
      {quote && (
        <>
          <blockquote lang={handoff.quoteLang}>{quote}</blockquote>
          <button className="soft-action" onClick={copy}>
            <Copy size={15} />
            {tx('複製經句', '复制经句')}
          </button>
          <p className="status" role="status">
            {notice || tx('先複製經句，打開 App 後可直接貼上。', '先复制经句，打开 App 后可直接粘贴。')}
          </p>
        </>
      )}
      {intent === 'sync' && (
        <p>
          {tx(
            '網頁進度存在這個瀏覽器。在其他裝置上使用汝塔，可登入同一個 App 帳號接續 App 內的閱讀。',
            '网页进度存在这个浏览器。在其他设备上使用汝塔，可登录同一个 App 账号接续 App 内的阅读。'
          )}
        </p>
      )}
      {adapter.platformSelectable && !showWechatGuide && (
        <div className="site-segments device-tabs" role="group" aria-label={tx('下載平台', '下载平台')}>
          {['ios', 'android'].map((os) => (
            <button
              key={os}
              aria-pressed={adapter.selectedPlatform === os}
              onClick={() => adapter.changeDesktopTab(os)}
            >
              {os === 'ios' ? 'iOS' : 'Android'}
            </button>
          ))}
        </div>
      )}
      {adapter.isDesktop && (!qrReady || qr.src) && (
        <>
          <div className="download-qr" aria-busy={!qrReady}>
            {qrReady && <img className="qr" src={qr.src} width="164" height="164" alt={tx('汝塔行動入口 QR Code', '汝塔手机入口二维码')} />}
          </div>
          <p className="qr-caption">
            {viaTabao && nativeLink
              ? tx(
                  '用手機掃描 QR Code 開啟塔寶，或選擇適合手機的下載方式。',
                  '用手机扫码打开塔宝，或按手机系统下载汝塔。'
                )
              : tx('用手機掃描 QR Code 下載', '用手机扫码下载')}
          </p>
        </>
      )}
      <div className="modal-actions">
        {!adapter.isDesktop && nativeLink && intent !== 'download' && (
          <a
            className="site-action"
            href={nativeLink}
            onClick={() => trackReaderUse('app_open_clicked', editionId || (quote ? sutra.id : undefined))}
          >
            {viaTabao
              ? tx('在汝塔 App 開啟塔寶', '在汝塔 App 打开塔宝')
              : tx('開啟汝塔 App', '打开汝塔 App')}
            <ExternalLink size={15} />
          </a>
        )}
        {!showWechatGuide && primary && storeButton(primary)}
      </div>
      {(canSwitchMarket || alternatives.length > 0) && (
        <details className="download-alternatives" ref={options}>
          <summary>{tx('其他下載方式', '其他下载方式')} <ChevronDown size={15} aria-hidden="true" /></summary>
          <div className="modal-actions">
            {alternatives.map(storeButton)}
            {adapter.testflightConfirmVisible && adapter.testflightExpanded && (
              <>
                <p>{tx('這個步驟將開啟 TestFlight 的商品頁。', '这一步将打开 TestFlight 的商店页面。')}</p>
                <button className="soft-action" onClick={adapter.confirmTestflightApp}>
                  TestFlight <ExternalLink size={14} />
                </button>
              </>
            )}
            {canSwitchMarket && (
              <button type="button" className="soft-action" onClick={switchMarket}>
                {region.market === 'cn'
                  ? tx('使用台灣及其他地區的商店', '使用中国大陆以外的应用商店')
                  : tx('使用中國大陸的下載方式', '使用中国大陆的下载方式')}
              </button>
            )}
          </div>
        </details>
      )}
      {(showWechatGuide || adapter.wechatGuideVisible || controller.wechatEmphasis) && (
        <p role="status">
          {tx('請使用系統瀏覽器開啟這個頁面，再繼續安裝。', '请使用系统浏览器打开本页，再继续安装。')}
        </p>
      )}
      {usesHomepageSurface && controller.isTerminalState && (
        <button className="soft-action" onClick={controller.exitToWebsite}>
          {controller.copy.recoveryWebsite}
        </button>
      )}
    </dialog>
  )
}
