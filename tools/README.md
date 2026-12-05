# 开发工具

都不进打包产物，只在开发期用。

## smoke-test.mjs —— 冒烟测试

```bash
npm test
```

不依赖浏览器和 WebGL，直接在 node 里跑 `src/sim.js`：检查鱼种名单、数量增减、非法输入夹取、长时间运行不抛异常、鱼虾不出缸、虾会爬水草、小窗口按比例出鱼。

## specimen.html —— 标本页

把某一种鱼或虾单独放大摆好，用来评估造型、配色、姿态。在浏览器里打开 `tools/specimen.html`，参数：

| 参数 | 说明 |
| --- | --- |
| `theme=cyber` | 主题名（cyber / amber / matrix / ice） |
| `real=1` | 1:1 像素（对比眼睛细节） |
| `same=1` | 同一个鱼种摆一排 |
| `shrimp=1` | 摆黑壳虾 |
| `big=1` | 虾放大 3.2 倍 |
| `climb=1` | 虾攀在水草上（需 `shrimp=1`） |
| `plant=N` | 用第 N 棵水草（默认 4） |
| `full=1` | 按实机窗口尺寸（1600×1000 @2x）渲染 |
| `shc=#hex` | 临时改虾的体色，用来挑配色 |

页面会暴露 `window.specimenShrimpPos` / `window.specimenHeadPos`（CSS 像素坐标），截图脚本据此精确裁切。

## shot.mjs —— 截图与验收

```bash
node tools/shot.mjs app       [--target dev|packaged]   整缸截图
node tools/shot.mjs feed      [--target dev|packaged]   投喂抓拍
node tools/shot.mjs themes    [--target dev|packaged]   四主题各一张
node tools/shot.mjs specimen  [--theme cyber] [--shrimp] [--big] [--climb] [--plant N]
node tools/shot.mjs composite [--light|--dark]          桌面合成预览图
node tools/shot.mjs stats     [--target dev|packaged]   状态自检（fps / quads / 鱼虾数）
```

前四个动作需要应用带调试端口在跑：

```bash
./node_modules/.bin/electron . --remote-debugging-port=9335
./dist/mac-arm64/CyberFishTank.app/Contents/MacOS/CyberFishTank --remote-debugging-port=9337
```

`app` 会把整缸截图写到 `shots/tmp/page.png`，`composite` 再把它垫到模拟桌面上生成 `shots/preview-*.png`。

## make-icon.cjs —— 图标

```bash
npm run icon
```

用代码画出托盘图标（鱼形模板图）和应用图标，不依赖任何素材。
