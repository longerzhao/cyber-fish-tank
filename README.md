# 赛博鱼缸 · Cyber Fish Tank

常驻 macOS 桌面的程序化 WebGL 鱼缸：透明置顶、鼠标可穿透，缸里的鱼、虾、水草、泥床全部由代码实时绘制，**不包含任何图片或模型素材**。

![整缸效果](shots/preview-dark.png)

## 下载安装

**[⬇ 下载 CyberFishTank v0.1.0（macOS / Apple Silicon）](https://github.com/longerzhao/cyber-fish-tank/releases/tag/v0.1.0)**

| 附件 | 大小 | 说明 |
| --- | --- | --- |
| [CyberFishTank-mac-arm64.dmg](https://github.com/longerzhao/cyber-fish-tank/releases/download/v0.1.0/CyberFishTank-mac-arm64.dmg) | 126 MB | 双击打开，把 CyberFishTank 拖进「应用程序」即可 |
| [CyberFishTank-mac-arm64.zip](https://github.com/longerzhao/cyber-fish-tank/releases/download/v0.1.0/CyberFishTank-mac-arm64.zip) | 115 MB | 免安装版，解压即用 |

> 装好后鱼缸会常驻桌面：透明置顶、可鼠标穿透。它没有 Dock 图标，入口在菜单栏右侧的托盘图标里（右键有托盘菜单与快捷键说明）。首次打开若被 Gatekeeper 拦住，去「系统设置 → 隐私与安全性」点「仍要打开」。

> 安装包放在 **Release 附件**而不是仓库文件里：GitHub 仓库内单文件上限 100 MB，而 dmg 有 126 MB，直接提交会被服务端拒掉（GH006）；Release 附件上限 2 GB，正好适合放这种大文件。

## 它有什么

- **六种鱼**：群游、同类对齐聚集、互相避让、觅食、受惊炸散
- **黑壳虾**：贴着泥面爬行，偶尔会爬到水草上刮食，也会去泥面捡残渣吃
- **完整缸景**：水草（随风摆动）、礁石、珊瑚、海星、卵石、水草泥床（起伏泥面 + 上千颗泥粒 + 小石子）
- **真实昼夜**：跟着系统时钟走，白天是普通亮度，入夜后缸里变暗、浮游变成夜光点、水面落下一道月光；日出日落时天光偏暖
- **生态闭环**：三种鱼食（薄片 / 颗粒 / 红虫）各有下沉速度与营养，鱼各有口味与饱食度，饿了就急着找吃的、吃饱了就挑食；吃剩的沉到缸底变成残渣，虾来清理，残渣与排泄让水变浑，得手动**换水**
- **氛围**：气泡、浮游生物、鱼食沉底、涟漪、迸溅、四套主题配色
- **桌面挂件**：透明置顶、鼠标穿透、拖动移窗、滚轮缩放、托盘菜单、配置持久化

![夜晚效果](shots/night.png)

## 跑起来

```bash
npm install
npm start
```

## 打包成 macOS 应用

工程用的是 electron-builder，三种产物各有各的用处：

```bash
npm run dist     # 免安装的 .app：dist/mac-arm64/CyberFishTank.app
npm run dmg      # 可分发的安装包：dist/CyberFishTank-mac-arm64.dmg（双击即装）
npm run zip      # 打包成 zip：dist/CyberFishTank-mac-arm64.zip
```

几点说明：

- **必须用 `npm run dist`**，不要用 `npx electron-builder`：`.npmrc` 里把 Electron 二进制指向了国内镜像（`npmmirror.com`），直接调 `npx` 不会注入这个配置，会去 GitHub 下 Electron 然后卡住。
- **`npm run dmg` 走的是 `tools/make-dmg.sh`**，用系统 `hdiutil` 拼的，没走 electron-builder 的 dmg 目标——后者构建时要去下载辅助组件，这台机器连不上外网。
- **签名是临时的（ad-hoc，`identity: "-"`）**。自己机器上直接双击能开；拷到别的 Mac 上第一次打开会被 Gatekeeper 拦（"无法验证开发者"），在「系统设置 → 隐私与安全性」里点「仍要打开」即可。要让别人装得顺，需要有 Apple 开发者证书并配置 `CSC_LINK` / `CSC_KEY_PASSWORD` 做正式签名和公证（notarization）。
- 应用里没有写死任何外部素材：托盘图标是 `tools/make-icon.cjs` 用代码画的 PNG，`build/icon.icns` 也是脚本生成的。
- 打包只包含 `src/`、`shell/`、`package.json`（见 `package.json` 的 `build.files`），`tools/`、`shots/`、`dist/` 都不会进包。


## 快捷键

**全局**（焦点不在鱼缸上也生效）

| 快捷键 | 作用 |
| --- | --- |
| ⌘⇧F | 在鼠标处投喂 |
| ⌘⇧T | 切换鼠标穿透 |
| ⌘⇧H | 显示 / 隐藏鱼缸 |
| ⌘⇧W | 换水 |

**窗口内**（需要鱼缸获得焦点）

| 按键 | 作用 |
| --- | --- |
| 1 – 4 | 切换主题 |
| F | 在鼠标处投喂 |
| 空格 | 暂停 / 继续 |
| B | 辉光开关 |
| H | 面板底色 |
| N | 昼夜模式（跟随系统 / 常亮 / 缓慢呼吸） |
| Q | 切换鱼食种类 |
| W | 换水 |
| [ ] | 亮度增减 |
| I | 性能面板 |

## 托盘菜单

显示/隐藏、投喂、暂停、鼠标穿透、始终置顶、主题、亮度、面板底色、辉光、**昼夜**（跟随系统时间 / 常亮 / 缓慢呼吸）、**鱼食种类**（薄片 / 颗粒 / 红虫）、**换水**（菜单上会显示当前水质）、帧率、**鱼群数量**（每种鱼和黑壳虾都能单独增减数量，设置会记住）、快捷键说明、开机自启、退出。

## 目录结构

```
src/
  index.html      渲染层入口
  main.js         帧循环、对外接口（window.tank）、键盘快捷键
  sim.js          模拟层骨架：造缸、尺寸变化、数量调整、每帧调度
  fish.js         鱼：品种表、群游行为、觅食与饱食度、绘制
  shrimp.js       黑壳虾：泥面爬行、爬水草、吃残渣、姿态与绘制
  decor.js        缸景：边框、泥床、水草、礁石、珊瑚、海星、水面与月光
  env.js          缸里的其他生命与物质：浮游、气泡、鱼食、迸溅
  ecology.js      水质：浑浊度、残渣、换水
  daynight.js     昼夜：按本地时间算天黑程度
  render.js       渲染管线：场景 → 泛光 → 合成
  ribbons.js      线段/圆/三角打包成一次 draw call
  shaders.js      GLSL：背景、水面光柱、焦散、霓虹线条、合成
  gl.js           WebGL 小工具
  theme.js        四套配色，以及夜色 / 暖色 / 浑浊的调色
  species.js      鱼种与鱼食名单（名字、默认数量、上限、口味），渲染层与托盘菜单共用
shell/
  main.cjs        主进程：窗口、托盘菜单、配置、快捷键
  preload.cjs     渲染层与外壳之间的桥
  png.cjs         极简 PNG 编码（生成托盘图标用）
tools/
  make-icon.cjs   程序化生成托盘图标与应用图标
  specimen.html   标本页：把某一种鱼/虾放大摆好，评估造型与配色
  shot.mjs        截图与验收工具（见 tools/README.md）
  smoke-test.mjs  冒烟测试
  push-via-api.mjs 通过 GitHub git-data API 推送（这台机器连不上 github.com:443）
  make-dmg.sh     用 hdiutil 离线生成可安装的 .dmg
shots/             预览图
```

## 开发

```bash
npm test          # 冒烟测试：跑模拟层，不需要浏览器
npm run spec      # 标本页截图（需要 Chrome）
npm run shot app  # 给运行中的应用截图（应用需带 --remote-debugging-port）
npm run shot night  # 夜晚画面（强制天黑后截图）
```

带调试端口启动：

```bash
./node_modules/.bin/electron . --remote-debugging-port=9335
./dist/mac-arm64/CyberFishTank.app/Contents/MacOS/CyberFishTank --remote-debugging-port=9337
```

调试小窍门：

- `window.tank` 是渲染层对外接口（投喂、切主题、改数量、换水……）
- `window.tankSim` 是模拟层对象，可以在控制台里直接改：`tankSim.turbidity = 0.8` 立刻看到浑水
- 渲染层页面支持 `?night=1` 强制夜晚、`?debug=1` 打开性能面板、`?theme=ice` 指定主题

## 说明

- 这台机器直连 `github.com:443` 不通，`.npmrc` 里把 Electron 二进制指向了国内镜像；Git 推送走 `ssh.github.com:443`（见 `~/.ssh/config`），临时可用 `node tools/push-via-api.mjs` 走 API 推送。
- 屏幕录制权限未开放，所以无法在系统层面自动验证桌面合成效果，需要人工确认。
