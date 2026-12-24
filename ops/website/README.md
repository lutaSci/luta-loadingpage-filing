# 官网动态经文展示

生产官网使用 Node SSR 和 Nginx 网关。前端和 SSR 复用同一套 React 模板，读取已经公开的经文。展示服务不连接数据库，不持有发布权限，镜像不包含待发布内容。经文发布与回退统一走[内容管理流程](../reading/README.md)。

`npm run build` 和旧 `dockerfile` 只用于本地预览与回归测试。禁止用旧部署脚本或静态产物替换当前服务。

## 本地验证

```sh
npm ci
export VITE_DEPLOYMENT_ENV=qa VITE_LUTA_API_BASE=https://qa-api.lutaai.com
export VITE_ATTRIBUTION_CONTINUE_BASE=https://qa-go.lutaai.com VITE_POSTHOG_ENABLED=false
npm run build:website
npm run test:website
CHROME_CHANNEL=chrome npm run test:website:browser
```

浏览器用例拦截外部网络。若已安装 Playwright 的 Chromium，可去掉 `CHROME_CHANNEL=chrome`。

## 展示服务更新与回退

使用 `dockerfile.ssr` 的 `--target ssr` 与 `--target edge` 分别构建镜像，两个目标须来自同一提交及同一组构建参数。QA 构建显式传入上文四个 `--build-arg`，QA 网关始终禁止索引。默认为正式模板，正式切换前须检查抓取策略。

- 仅向外暴露 edge 的 80 端口。内部 DNS 默认按 Docker 网络解析 `WEBSITE_SSR_UPSTREAM=website-ssr:3000`。保留旧版静态资源目录，只读挂载到 edge 的 `/usr/share/nginx/legacy`。只允许 assets、site-media、reading-media 和 reading-sources 中指定的文件类型。旧页面、目录与书籍 JSON 不能从挂载目录恢复。
- ssr 监听 3000，设置 `WEBSITE_CONTENT_URL=http://website-content:8080`。公开 GET `/api/v1/website/readings` 返回 `{revision,catalog}`，详情追加 `/{slug}`，返回同一目录及 `book,contentRevision`。旧版 `/reading-data/catalog.json` 保留原约定，省略旧浏览器已经内置的《心经》。新客户端使用 HTML 携带的同版快照。
- `/healthz` 仅检查进程。`/readyz` 通过真实目录与首页渲染路径。每次请求均先确认公开状态，再使用进程内最多 32 MiB 的结果缓存。404/410、超时和服务故障不能缓存。首页和带参数页面禁止存储。不得挂载旧发布指针。
- 切换前清除 CDN 上的旧 HTML、目录、JSON、索引及负缓存。比较每个地址的首屏正文、canonical、hreflang、目录修订与详情摘要，复核历史媒体可读。上线后回退展示时成对切回兼容的 SSR 和 edge 镜像，保持同一公开 API。禁止用冻结的静态目录覆盖已生效的撤回或新增内容。
