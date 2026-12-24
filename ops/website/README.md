# 官网动态经文展示（可选）

现有 `npm run build`、`dockerfile` 与发布脚本仍走静态通道。新模式只读已公开数据，无凭证、无数据库连接、无发布或预览能力。经文内容和排期不进入镜像。前端和 SSR 复用同一套 React 模板。

## 本地验证

```sh
npm ci
export VITE_DEPLOYMENT_ENV=qa VITE_LUTA_API_BASE=https://qa-api.lutaai.com
export VITE_ATTRIBUTION_CONTINUE_BASE=https://qa-go.lutaai.com VITE_POSTHOG_ENABLED=false
npm run build:website
npm run test:website
CHROME_CHANNEL=chrome npm run test:website:browser
```

浏览器用例拦截外部网络。若已安装 Playwright 的 Chromium，可去掉 `CHROME_CHANNEL=chrome`。用 `node scripts/website/export-heart.mjs` 在本机导出原公开《心经》的 `{entry,book}` 用于迁移比对，该工具不写库。

## 独立部署

使用 `dockerfile.ssr` 的 `--target ssr` 与 `--target edge` 分别构建镜像，两个目标须来自同一提交及同一组构建参数。QA 构建显式传入上文四个 `--build-arg`，QA 网关始终禁止索引。默认为正式模板，正式切换前须检查抓取策略。

- 仅向外暴露 edge 的 80 端口。内部 DNS 默认按 Docker 网络解析 `WEBSITE_SSR_UPSTREAM=website-ssr:3000`。保留旧版静态资源目录，只读挂载到 edge 的 `/usr/share/nginx/legacy`。只允许 assets、site-media、reading-media 和 reading-sources 中指定的文件类型。旧页面、目录与书籍 JSON 不能从挂载目录恢复。
- ssr 监听 3000，设置 `WEBSITE_CONTENT_URL=http://website-content:8080`。公开 GET `/api/v1/website/readings` 返回 `{revision,catalog}`，详情追加 `/{slug}`，返回同一目录及 `book,contentRevision`。旧版 `/reading-data/catalog.json` 保留原约定，省略旧浏览器已经内置的《心经》。新客户端使用 HTML 携带的同版快照。
- `/healthz` 仅检查进程。`/readyz` 通过真实目录与首页渲染路径。每次请求均先确认公开状态，再使用进程内最多 32 MiB 的结果缓存。404/410、超时和服务故障不能缓存。首页和带参数页面禁止存储。新版无需挂载旧发布指针。
- 切换前清除 CDN 上的旧 HTML、目录、JSON、索引及负缓存。比较每个地址的首屏正文、canonical、hreflang、目录修订与详情摘要，复核历史媒体可读。上线后回退展示时成对切回兼容的 SSR 和 edge 镜像，保持同一公开 API。禁止用冻结的静态目录覆盖已生效的撤回或新增内容。
