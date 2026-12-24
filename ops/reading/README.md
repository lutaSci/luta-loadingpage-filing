# 经文制作与本机预览

正式经文只通过官网内容管理后台和配套发布服务管理。新增、修订、排期、撤回与恢复均按公司工作区 `main` 的[经文发布操作规范](https://github.com/lutaSci/luta-team-workspace/blob/main/.agents/skills/luta-sutra-publish/SKILL.md)和[官网经文自动化说明](https://github.com/lutaSci/luta-team-workspace/blob/main/docs/subsystems/website-and-market/reading-production-automation.md)执行。官网在渲染经文前读取公开状态，发布经文无需官网发版。

## 本地校验

只使用已公开的样例或本机测试数据。在仓库根目录运行以下命令，检查静态样例、首屏内容、索引和阅读交互。

```sh
npm ci
npm run check:reading
npm run build
npm run check:llms
npm run test:reading:browser
```

浏览器测试需要 Chromium 和 WebKit。检查范围见[阅读页一致性说明](../../docs/reading-consistency.md)。核对当前官网如何渲染公开内容，请运行[服务端渲染测试](../website/README.md)。

本地样例只覆盖部分内容。构建成功不能证明线上目录完整、内容获批或发布完成。不得将未公开正文、素材、排期、审核记录、凭据或环境配置提交到本仓库。

## 旧流程已停用

旧发布手册仅在 Git 历史中保留，供只读追溯。目录中的旧工具仅供本地制作、预览和回归测试。禁止启动旧定时器、重放队列、补发通知或运行旧发布与回退脚本。不得把静态目录、旧版静态镜像或本地预览产物用于生产恢复，以免覆盖已生效的新增或撤回。
