# 汝塔官網與閱讀｜2026-12-05 本機實作驗收

交付為可操作的繁中／簡中首頁、繁中閱讀專區與玄奘譯《心經》。視覺依據為 Today 官網在 `Accept-Language: zh-TW` 下提供的中文頁面。與英文首頁相比，Today 中文標題、副文的字級與行數都有自己的設定。[Today](https://today.ai/)

## 同尺寸比對

在同一瀏覽器、同一 CSS 視窗檢查初載、進場完成、點選導覽捲到情境卡及展開手機選單。1440 × 900 的參考首頁，標題起點為 144 px，雙欄 App 視窗落在 x 172、y 334，寬 1096 px。390 × 844 的參考首頁，標題起點為 176 px，手機模型外框位於 x 25、y 356，寬 340 px。768 px 參考頁已切換為單一手機模型及行動選單。320 px 的汝塔模型會縮入螢幕以保留可操作範圍。

- 首屏以攝影式窗光、依序對焦的標題與浮現的 App 示範組成。寬螢幕呈現雙欄，平板與手機顯示可操作的手機介面。頁面捲動時導覽列收窄。
- 以 Today 的手持裝置、衣料與動作特寫、有人生活的室內環境為取景依據。汝塔使用新生成的相片，塔寶形象與產品小畫面取自汝塔既有 App 展示。情境切換會一起更新照片與面板。弧形相簿能連續移動、暫停、拖曳與按鍵切換。
- 閱讀專區與經頁共用首頁的字體、窗光、導覽、半透明表面、按鈕、焦點與 App 視窗。經文字級與行寬單獨服務長讀。桌面目錄移到側邊，手機按需展開。

## 走查與可重複檢查

- Chromium 檢查 320、390、768、1024、1440 px 三個頁面的溢出。走過導覽、功能切換、情境卡、相簿、鍵盤和系統減少動態設定。
- 初次進入《心經》可見首句。由分享經句進入時優先定位並選中經句。測過字級、原段出處、複製經句／連結、展開兩篇序以及回訪續讀。來源 XML 隨檔保留 TEI 標頭，建置測試驗 SHA-256、原段 ID、經句連結及段落拼接。
- 臺灣語言與時區、iPhone Safari／Android Chrome 的使用者代理字串下，普通首頁停在網站；親自點選下載分別產生 App Store 與 Google Play 的正式目的網址。桌面測過真 QR 編碼及手動換平台。選句後的塔寶視窗能複製當句並使用登記的入口。新安裝後的原句接續與實際 App 回答仍待真機驗證。
- HTML 直接請求檢查首頁、書目、經頁與法律／聯絡頁，各有主要內容、單一 H1 與各自的標準網址。閱讀路徑已列在 sitemap，缺頁與無對應資料的經書網址回 HTTP 404。使用 `npm run lint`、`npm run test:attribution` 與 `npm run build` 復驗。測試預覽關閉外部 PostHog 傳輸。
- 關閉快取，以 100 ms 延遲、170 kB/s 下載測試初次載入。原候選曾用準備畫面替換 HTML。修訂後從根首頁、繁中首頁、書目與經頁進入，直到互動元件接手，原始主內容持續可見。
- 搜尋成效須自實際發布與可索引之日另記。閱讀操作量測有獨立的主動選項，採經號與操作類別；本機進度保留在瀏覽器。須分開驗證 App 安裝、首次開啟與功能抵達。

# Footer social links — implementation QA

final result: passed

Verified: 2026-09-12. This result covers the local website implementation and visual comparison. It does not claim deployment, external group membership, or native mobile app handoff.

## Source and evidence

- The requester selected the third PC/Mobile concept and instructed: “以这个作为最终版本实现，请推进研发”. All regions see the same channels; team accounts serve cooperation enquiries and help.
- Source visual truth: [selected preview](https://github.com/lutaSci/luta-docs/blob/codex/footer-social-design-20260912/docs/domains/official-website-experience/tasks/2026-09-12-footer-social-design/preview-3.png).
- Owning decision and verification record: [footer design task](https://github.com/lutaSci/luta-docs/blob/codex/footer-social-design-20260912/docs/domains/official-website-experience/tasks/2026-09-12-footer-social-design/README.md).
- Implementation screenshots: [PC](https://github.com/lutaSci/luta-docs/blob/codex/footer-social-design-20260912/docs/domains/official-website-experience/tasks/2026-09-12-footer-social-design/implemented-footer-pc.png), [Mobile](https://github.com/lutaSci/luta-docs/blob/codex/footer-social-design-20260912/docs/domains/official-website-experience/tasks/2026-09-12-footer-social-design/implemented-footer-mobile.png).
- Combined source/implementation comparison inputs, opened and visually reviewed: [PC footer](https://github.com/lutaSci/luta-docs/blob/codex/footer-social-design-20260912/docs/domains/official-website-experience/tasks/2026-09-12-footer-social-design/comparison-pc.png), [Mobile footer](https://github.com/lutaSci/luta-docs/blob/codex/footer-social-design-20260912/docs/domains/official-website-experience/tasks/2026-09-12-footer-social-design/comparison-mobile.png).
- Local route: `http://127.0.0.1:4178/global/zh-cn`; initial website base: `628039944ba5a773c817aa138ee7f8dfbd7b6f09`.

## Comparison state and normalization

Both views show the light footer in simplified Chinese after scrolling to the bottom; the mobile install control is visible. The reference is a 1586 × 992 generated concept board, not a browser capture with known CSS dimensions. Its desktop and mobile footer regions were cropped, then placed alongside the actual captures at equal display widths (1000 px desktop; 390 px mobile). These focused footer comparisons include all new information groups and legal content; the uncropped implementation screenshots also include the preceding download area. Additional micro-crops were unnecessary because the mobile comparison makes all labels and icons readable.

The in-app browser used CSS viewport overrides of 1440 × 1100 and 390 × 1150. Saved screenshots are 1425 × 1089 and 375 × 1106 respectively; scrollbar exclusion and capture scaling mean they are not a claimed deviceScaleFactor=1 pixel baseline. Density was normalized only for comparison. The generated board has a different desktop frame width, so existing site container/font tokens take precedence over exact raster coordinates.

## Findings and iteration history

- Resolved P2: the initial mobile brand/title were too small relative to the selected hierarchy. Increased the footer wordmark icon to 40 px and the heading to a 28 px minimum. Revised screenshots and both combined comparisons above are the post-fix evidence.
- Resolved P2: narrow contact rows could compress WhatsApp text. The contact grid now falls back to one column at 320 px. Rechecked 320/390/430 px: no horizontal overflow or clipped social labels; every social target is at least 48 px high.
- Resolved P1 functional finding: same-tab external navigation followed by Back could remount the SPA at the page top. Store only scroll position on the originating history entry and consume it on history restoration. LINE group navigation and Back now return to the footer. Four behavioral tests cover restoration, ordinary/modifier navigation, invalid state/cancellation, and React StrictMode setup/cleanup.
- No actionable P0/P1/P2 visual differences remain within the selected footer scope.

## Required fidelity surfaces

- **Fonts and typography:** retained the site's existing Chinese/system font stack, with a large heading, readable platform names, 14 px legal links and 12 px fine print. Labels wrap rather than truncate. The generated font is not an authoritative font asset. Desktop type and content width follow the existing website scale.
- **Spacing and layout:** four equal community tiles at ≥1024 px, two columns at 768–1023 px, full-width rows below 768 px. Follow and contact share a secondary desktop row and stack on mobile. Thin separators and restrained radii match the selected structure. Mobile legal actions keep 44 px targets, giving them more vertical room than the concept. At the captured 390 px viewport, copyright ends about 16 px above the fixed install control.
- **Colors and tokens:** existing light paper, dark text, muted copy, border and green focus tokens retained. Source platform SVGs retain recognizable brand colors. No new dark/alternate theme or gradient illustration introduced.
- **Images and icons:** actual LUTA wordmark reused; platform marks are static Simple Icons assets with recorded license/provenance, not redrawn approximations. All footer image assets loaded. Generated logo/platform geometry was schematic and is intentionally replaced by source assets.
- **Copy and content:** all seven selected entries appear, with distinct group/page/team semantics. Simplified and traditional copy checked in the browser. Existing legal wording, copyright computation, download copy and install control remain authoritative. No generated response-time, membership, or service promises were imported.

## Functional verification

- `npm run lint`: passed.
- `npm run test:attribution`: 190 passed, zero failed/skipped.
- `npm run build`: passed, including prerender.
- Browser widths 320, 390, 430, 768, 1024, 1440: no horizontal overflow, no clipped footer labels; all seven social targets ≥48 px. Grid and link target switch at the intended breakpoints.
- `/`, `/global/zh-cn`, `/global/zh-tw`: same seven destinations; language changes labels only. Retained EN/JA/KO resources keep the existing locale contract; their retired public routes are not re-enabled.
- All social anchors use fixed HTTPS destinations, `noopener noreferrer` and `no-referrer`; page query/attribution state is not appended.
- Desktop source page remained open after clicking LINE; `_blank` is verified in DOM. The browser connector did not surface the external window, so complete new-window UI behavior is not claimed.
- Mobile-width LINE link navigated in the same tab to the supplied join page; Back returned to the footer after the fix. This used a desktop browser UA and is not an iOS/Android app test.
- Keyboard Tab advanced through community links; a 3 px green focus outline was visible. Advertising measurement settings reopened from the footer. Help handler and internal legal destinations are retained; a successful help destination visit is not claimed.
- Browser console error check on the local page returned none. Read-only HTTP requests reached all seven supplied platform destinations with status 200, which does not prove group identity, invite acceptance or team control.

## Remaining evidence boundary

Physical-device testing with installed/uninstalled apps and logged-in/logged-out accounts remains for release acceptance. Screen-reader speech and browser text-only zoom have not been tested. No group was joined, no account followed and no message sent. Merge and deployment are separate authorized steps.

## Implementation checklist

- [x] Implement selected PC/Mobile information hierarchy with existing site assets.
- [x] Correct and recheck observed responsive/return-navigation regressions.
- [x] Compare reference and final browser captures together.
- [x] Run existing checks and targeted history-restoration tests.
- [ ] Independent human PR review and scoped release authorization.
- [ ] Physical iOS/Android platform handoff and invitation acceptance checks.
