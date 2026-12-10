# 經咒閱讀頁一致性檢查

新增經書沿用 `Reader`、`EditionNotes` 與同一書目入口；不要複製頁面元件。共用結構及操作一致，經文、版本、附文等由本經來源決定，不硬套《心經》的內容。

本次基準為已發布的 `1a7e2c83efd42830ee2b6d3f50a226dc36550ee3`（官網 PR #56、Workspace PR #264）。《心經》僅作未改內容的參照；《金剛經》、〈普門品〉沿用 r6 App 原白話及宇豪確認的共用修復。完整復盤見 [Workspace 一致性交付方案](https://github.com/lutaSci/luta-team-workspace/blob/main/docs/domains/official-website-experience/operations/reading-page-consistency.md)；共用檢查已經 PR #57 合入 main。

## 製作與審閱

1. 先確認底本、譯者、經號、卷品起訖、App 書目／句 ID、封面、音訊和白話來源。網站只做對應映射與已確認字形轉換。發現白話疑義另列給內容負責人，禁止另寫覆蓋稿。缺素材明列缺件，不靜默刪功能。
2. 在獨立候選分支加入書目與資料；逐項比對正文、頁末說明、目錄、分享及入口。內容來源審閱後，才把核定段數、讀本內容及媒體 SHA-256 納入 `tests/fixtures/reading-baselines.json`，附審閱出處。不得只重算雜湊來消除失敗；測試通過不代簽內容批准。
3. 跑以下檢查。`editions` 為實際路由清單；每個路由必須有基準，基準也不能留失效書目。新增書目會自動加入構建與瀏覽器測試，不再修改「只檢查首批兩頁」的清單。
4. 送審記錄精確內容／程式版本、素材來源、產物指紋、差異及實測範圍。由使用者本人逐頁體驗確認，不再預設宇豪審核或固定體驗時刻；做好即可提前體驗，確認版本留待按批發布。正式發布仍須當批授權；檢查腳本不發布頁面。

```sh
npm ci
npm run check:reading
npm run lint
npm run test:attribution
npm run build
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium webkit
npm run test:reading:browser
node scripts/reading-artifact.mjs snapshot /absolute/review/receipt.json dist
# 發布前對實際候選目錄再比對，不重新產生回執掩蓋差異
node scripts/reading-artifact.mjs verify /absolute/review/receipt.json dist
```

Linux CI 安裝瀏覽器加 `--with-deps`。產物回執放在 `dist` 外；snapshot 拒絕覆蓋既有檔案，初始狀態一律 `pending_review`。verify 會拒絕檔案增減或變更，但不驗人員身分、內容批准或發布權限。每頁批准必須引用此回執與實際送審版本，發布流程目前尚未自動強制執行此人工關聯。

## 實際覆蓋與限制

- 來源檢查：十個繁簡路由（含第二批本人已確認的兩頁，詳見 [第二批記錄](reading-batch-02.md)）、固定段數／全讀本內容摘要、底本／音訊／App 封面檔案摘要、白話及簡體映射完整、音訊時間合法、錨點唯一。這鎖定既有已審輸出；**不是重新連線稽核 App 後台**。新頁須先獨立核定來源，才建立基準。
- 構建檢查：全量段句與目錄錨點、逐句原文及逐段白話實際輸出、附文數量／標題／全文、閱讀工具、頁末結構順序、標題／canonical／站圖、首頁及閱讀頁／專區的單一下拉、頁腳和卡片入口、實際產物媒體。
- 瀏覽器：Chromium／WebKit，1440／390 寬。逐書實操白話、字級邊界與鍵盤、音訊播放、繁簡原位保持狀態、首中尾句鏈新頁／重整、中段續讀與返回、附文折疊。使用本機構建，路由按正式 Nginx 閱讀映射；禁止外部請求，點選「僅必要」。剪貼簿接收器及慧語卡片 API 的 503 不可用回應作測試替身；其他外網請求阻擋，音訊／切換／儲存用實際瀏覽器行為。不以此驗收線上慧語 API。
- 故障注入：缺音訊／白話、白話改寫、錯封面、非法音訊、重複錨點、缺／新增書目、漏導航、多選單、保留錨點但刪除正文／白話、刪除附文、字形重載、字級圖示偏左，以及產物增刪改。檢查須真的拒絕，不能只看用例名稱。
- 截圖和失敗 trace：`output/playwright/`；CI 會保存為附件。瀏覽器成功不等於 iPhone／Android／小米真機驗收，不等於全量聽校、經義正確或人工內容批准。
- 本工具不建立遠端預覽、草稿發布控制平台或定時任務。候選分支中的書目不可部署到正式站；草稿媒體不得隨正式產物上傳。新預覽環境及正式部署仍按既有權限辦理。
- 慧語範圍沿用既有 `reflectionArchive` 測試與逐頁來源核對；此瀏覽器組阻擋外網，不宣稱驗證線上慧語、實收觀測、搜尋收錄或 AI 引用。

不要把缺少原資料寫成「不適用」。真實不適用的版本／附文差異要附來源、經確認後調整共用檢查；不能為了過測試補假內容或刪掉檢查。
