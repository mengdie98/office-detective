# 雾城档案 · 办公室推理

**[直接开始游戏 ↗](https://office-detective.pages.dev/)**　·　**[下载离线版 HTML](https://github.com/mengdie98/office-detective/releases/download/offline/office-detective.html)**　·　[备用入口](https://mengdie98.github.io/office-detective/)　·　[反馈问题](https://github.com/mengdie98/office-detective/issues)

一份证词说案发现场附近有两名邪恶者。你该相信它吗？先看看证人是谁，再拿另一份证词交叉验证。每次调查都会消耗时间，误捕还会损失名声。

这是《侦探杀：罪恶之城》办公室章节的非官方中文网页实现。手机和电脑均可直接游玩，无需注册或安装。游戏包含 81 个身份、0–10 级难度，每轮 7–9 关。仅包含办公室章节，具体规则和差异见游戏内手册。

电脑上下载 office-detective.html 后，双击用浏览器打开即可离线游玩，无需部署。离线版与网页版不共享存档，移动或重命名文件可能影响读档。

## 第一次办案

1. 从难度 0 开始。调整难度后，开启新一轮才会生效。
2. 选中地图上的住户，花 2 小时调查。记录证词中的地址和人数，用笔记标出互相矛盾的线索。
3. 对照身份规则判断证人是否可信。逮捕耗时 1 小时，误捕善良角色通常会扣 2 点名声。名声会带到下一关。
4. 确认所有**当前**邪恶者都已被捕或死亡，再提交结案。开局统计不会随阵营变化更新。

想下次继续玩，可以在页脚开启自动存档。存档含隐藏真相，保存在当前浏览器的本地存储中。更换设备、浏览器或网站域名不会自动迁移进度。清除网站数据会删除存档。

## 本地开发

安装 [Bun](https://bun.sh/) 后，在终端运行以下命令。

```sh
git clone https://github.com/mengdie98/office-detective.git
cd office-detective
bun install --frozen-lockfile
bun run dev
```

打开终端显示的本地地址。以下命令分别检查规则、关卡生成和生产构建。

```sh
bun src/check-rules.ts
bun src/check-generation.ts
bun run build
```

构建会先进行 TypeScript 类型检查，再将静态文件写入 `dist/`。关卡生成检查只覆盖固定种子，不保证所有随机局都可解。

## 部署

主站由 Cloudflare Pages 连接 main 分支自动发布，构建命令为 `npm run build`，输出目录为 `dist`。主站和备用站的浏览器存档相互独立。备用站由 [GitHub Actions](.github/workflows/pages.yml) 在推送到 `main` 后构建并发布到 GitHub Pages。游戏逻辑在浏览器内运行，无需后端或数据库。

自行部署时，可直接把 `dist/` 的内容放入静态站点。若使用自己的 GitHub 仓库，在 **Settings → Pages → Source** 选择 **GitHub Actions**，然后在 **Actions → Build and publish** 手动运行工作流。资源使用相对路径，支持部署在子目录。

## 来源与许可

本项目与原作权利人无隶属关系，未获官方背书。身份规则参考 [Dupery Wiki](https://dupery.miraheze.org/wiki/)，源码中的身份定义附有对应页面链接，中文名称参考 BWIKI。

作者有权授权的原创代码以 [MIT 许可证](LICENSE) 发布。原作名称、第三方文本和其他权利归各自权利人所有，不在本项目授权范围内。转载或再发布时请自行确认相关权利。
