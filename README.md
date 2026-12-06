# 赛博鱼缸 · Cyber Fish Tank

常驻 macOS 桌面的程序化 WebGL 鱼缸：透明置顶、鼠标可穿透，缸里的鱼、虾、水草、泥床全部由代码实时绘制，**不包含任何图片或模型素材**。

![整缸效果](shots/preview-dark.png)

## 它有什么

- **六种鱼**：群游、同类对齐聚集、互相避让、觅食、受惊炸散
- **黑壳虾**：贴着泥面爬行，偶尔会爬到水草上刮食
- **完整缸景**：水草（随风摆动）、礁石、珊瑚、海星、卵石、水草泥床（起伏泥面 + 上千颗泥粒 + 小石子）
- **氛围**：气泡、浮游生物、鱼食沉底、涟漪、迸溅、四套主题配色
- **桌面挂件**：透明置顶、鼠标穿透、拖动移窗、滚轮缩放、托盘菜单、配置持久化

## 跑起来

```bash
npm install
npm start
```

打包成 macOS 应用（需要 `npm run dist`，不要用 `npx electron-builder`，否则不会注入 `.npmrc` 里的 Electron 镜像）：

```bash
npm run dist     # 产出 dist/mac-arm64/CyberFishTank.app
npm run zip      # 产出 dist/CyberFishTank-mac-arm64.zip
```

## 快捷键

**全局**（焦点不在鱼缸上也生效）

| 快捷键 | 作用 |
| --- | --- |
| ⌘⇧F | 在鼠标处投喂 |
| ⌘⇧T | 切换鼠标穿透 |
| ⌘⇧H | 显示 / 隐藏鱼缸 |

**窗口内**（需要鱼缸获得焦点）

| 按键 | 作用 |
| --- | --- |
| 1 – 4 | 切换主题 |
| F | 在鼠标处投喂 |
| 空格 | 暂停 / 继续 |
| B | 辉光开关 |
| H | 面板底色 |
| C | 昼夜循环 |
| [ ] | 亮度增减 |
| I | 性能面板 |

## 托盘菜单

显示/隐藏、投喂、暂停、鼠标穿透、始终置顶、主题、亮度、面板底色、辉光、昼夜循环、帧率、**鱼群数量**（每种鱼和黑壳虾都能单独增减数量，设置会记住）、快捷键说明、开机自启、退出。

## 目录结构

```
src/
  index.html      渲染层入口
  main.js         帧循环、对外接口（window.tank）、键盘快捷键
  sim.js          模拟层：鱼群行为、虾的行为、装饰、泥床、食物、气泡
  render.js       渲染管线：场景 → 泛光 → 合成
  ribbons.js      线段/圆/三角打包成一次 draw call
  shaders.js      GLSL：背景、水面光柱、焦散、霓虹线条、合成
  gl.js           WebGL 小工具
  theme.js        四套配色
  species.js      鱼种名单（名字、默认数量、上限），渲染层与托盘菜单共用
shell/
  main.cjs        主进程：窗口、托盘菜单、配置、快捷键
  preload.cjs     渲染层与外壳之间的桥
  png.cjs         极简 PNG 编码（生成托盘图标用）
tools/
  make-icon.cjs   程序化生成托盘图标与应用图标
  specimen.html   标本页：把某一种鱼/虾放大摆好，评估造型与配色
  shot.mjs        截图与验收工具（见 tools/README.md）
  smoke-test.mjs  冒烟测试
shots/             预览图
```

## 开发

```bash
npm test          # 冒烟测试：跑模拟层，不需要浏览器
npm run spec      # 标本页截图（需要 Chrome）
npm run shot app  # 给运行中的应用截图（应用需带 --remote-debugging-port）
```

带调试端口启动：

```bash
./node_modules/.bin/electron . --remote-debugging-port=9335
./dist/mac-arm64/CyberFishTank.app/Contents/MacOS/CyberFishTank --remote-debugging-port=9337
```

## 说明

- 这台机器直连 `github.com:443` 不通，`.npmrc` 里把 Electron 二进制指向了国内镜像；Git 推送走 `ssh.github.com:443`（见 `~/.ssh/config`）。
- 屏幕录制权限未开放，所以无法在系统层面自动验证桌面合成效果，需要人工确认。
