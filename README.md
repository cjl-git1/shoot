# 沙暴前哨 · DUST OUTPOST

浏览器 3D 第一人称射击 · 单人战役 · 写实军事风格。

一把步枪，一条撤离线。从黄昏的沙丘前哨一路打到夜色中的集装箱货场，穿过沙暴与泛光灯，活着登上直升机。

- **4 关单人战役**：渗透 → 清剿 → 防守 → 撤离
- **一把 M4 风格步枪**：全自动射击、右键开镜、后坐力、散布、换弹
- **全程序化素材**：模型、PBR 贴图、音效全部由代码生成，无外部素材文件
- **纯前端 + 无构建步骤**：Three.js 已本地化，离线可玩，可直接部署 GitHub Pages
- **写实军事氛围**：黄昏暖光、长投影、沙暴低能见度、夜间泛光灯与直升机撤离

![主菜单](docs/screenshot-menu.jpg)
![游戏画面](docs/screenshot-game.jpg)

---

## 一、运行

需要 Node.js 18+（本机已验证 Node 24）。

```bash
cd shoot
npm install
npm start
```

浏览器打开：<http://127.0.0.1:5173>

> 首次 `npm install` 会自动执行 `tools/vendor-three.js`，把 three.js 构建与所需插件复制到 `vendor/three/`，之后运行时不再依赖 node_modules。

推荐 Chrome / Edge（需要 WebGL2）。点击「开始战役」后鼠标会被锁定，按 `Esc` 暂停。

---

## 二、操作

| 按键 | 功能 |
|---|---|
| `W` `A` `S` `D` | 移动 |
| `Shift` | 冲刺 |
| `Ctrl` / `C` | 蹲下 |
| `Space` | 跳跃 |
| 鼠标左键 | 射击（按住连发） |
| 鼠标右键 | 开镜瞄准 |
| `R` | 换弹 |
| `E` | 按住交互（摧毁弹药库 / 操作电台） |
| `Esc` | 暂停 |
| `M` | 静音 |
| `F3` | 显示 FPS / 调试信息 |

- 受伤后脱离交火 6 秒开始自动回血
- 地图上的弹药补给箱靠近即可补满备弹（每个有冷却）
- 死亡后从检查点重试；防守关失败会重开本关

---

## 三、关卡

| # | 关卡 | 场景 | 目标 |
|---|---|---|---|
| 01 | 前哨渗透 | 黄昏沙漠前哨 | 清除 9 名守军 → 操作电台 → 抵达撤离点 |
| 02 | 补给站清剿 | 暮色补给站 | 摧毁 2 座弹药库 → 取回情报 → 清除 17 名敌人 → 撤离 |
| 03 | 沙暴防线 | 沙暴中的通讯站 | 守住 3 波进攻（5/6/5）→ 撤离 |
| 04 | 夜间撤离 | 夜晚集装箱货场 | 击溃 17 名守军与指挥组 → 登上直升机 |

四关复用同一套程序化道具库（集装箱、沙袋、HESCO、帐篷、瞭望塔、油罐、泛光灯、电线杆等），通过布局、天气、光照和敌人组合区分。

---

## 四、画面与性能

- Three.js WebGL2：ACES Filmic 色调映射、PCFSoft 阴影、PMREM 环境反射
- 后处理：Bloom + 自写调色（暗角/颗粒/对比/饱和）+ SMAA + OutputPass
- 程序化 PBR：沙地、混凝土、波纹钢板、沙袋布、木材、迷彩、枪械金属等
- 独立武器视图场景（55° FOV + 专属三灯打光），避免穿墙与比例失真
- 画质档位：设置里可选 **高 / 中 / 低**；游戏内若持续掉帧会自动降一档
- 设置（灵敏度、音量、画质、FOV、反转 Y、屏幕晃动）保存在 localStorage

> 无头浏览器使用 SwiftShader 软件渲染，帧率不代表真实 GPU 表现；1080p 60fps 请在普通 Chrome 中体验。

---

## 五、测试

```bash
npm run validate   # 关卡数据校验：边界、出生点、导航连通性、数量一致性、碰撞体重叠
npm run e2e 1      # 第 1 关端到端：加载、射击、换弹、电台交互、撤离、存档
npm run e2e 2      # 其余关卡使用调试 API 推进目标，验证关卡流转
npm run e2e 3
npm run e2e 4
npm run menu       # 主菜单 → 简报 → 进入游戏
npm run shots 1    # 高质量截图（test/artifacts/）
```

- `test/smoke.js` 零浏览器依赖，直接 import 关卡数据与导航代码
- `test/e2e.js` 用 `playwright-core` 驱动本机已安装的 Chrome/Edge
- 截图与日志输出在 `test/artifacts/`（已 gitignore）

---

## 六、项目结构

```
shoot/
├── index.html                # 页面骨架、HUD、菜单、import map
├── styles.css                # 军事风 UI
├── package.json
├── tools/
│   ├── server.js             # 零依赖静态服务器（端口 5173）
│   └── vendor-three.js       # 复制 three.js 到 vendor/
├── vendor/three/             # 本地 three.module.js / three.core.js / addons
├── src/
│   ├── main.js               # 启动、菜单、关卡流程、指针锁定、主循环
│   ├── config.js             # 所有可调数值（移动/武器/AI/画质/音频）
│   ├── data/
│   │   ├── levels.js         # 4 关纯数据
│   │   └── props.js          # 道具目录（尺寸/AABB）
│   └── core/
│       ├── input.js          # 键鼠 + Pointer Lock + 测试模式
│       ├── collision.js      # AABB 碰撞、射线、导航网格 + A*
│       ├── textures.js       # 程序化 PBR 贴图 / 法线 / 粒子贴图
│       ├── world.js          # 天空、光照、地面、道具库、关卡装配
│       ├── renderer.js       # 渲染器 + 后处理 + 画质档位
│       ├── player.js         # 移动/碰撞/跳跃/回血/相机反馈
│       ├── weapon.js         # 步枪视图模型、射击、ADS、换弹
│       ├── effects.js        # 曳光、弹孔、粒子、弹壳、浮尘、薄雾
│       ├── enemies.js        # 士兵模型、AI 状态机、寻路、命中判定
│       ├── audio.js          # WebAudio 合成音效
│       ├── hud.js            # HUD、罗盘、菜单、设置、结算
│       └── campaign.js       # 目标状态机、波次、检查点、存档
└── test/
    ├── smoke.js              # 关卡数据校验
    ├── e2e.js                # 无头浏览器流程测试
    └── shots.js              # 视觉截图脚本
```

---

## 七、调参

所有手感、难度、画质数值集中在 `src/config.js`：

- `player`：移动速度、跳跃、重力、生命、回血、灵敏度
- `weapon`：射速、伤害、散布、后坐力、开镜 FOV、换弹时间
- `enemy`：各兵种血量、速度、视野、点射、反应时间、精度
- `ai`：AI tick、丢失视野时间、掩体搜索半径
- `render`：FOV、曝光、阴影、Bloom、画质档位

关卡布局与敌人配置在 `src/data/levels.js`，道具尺寸在 `src/data/props.js`。

---

## 八、部署到 GitHub Pages

`shoot/` 内已经初始化了独立的 git 仓库（`main` 分支，尚未提交）。首次部署：

```bash
cd shoot
git add .
git commit -m "init"
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

仓库网页 → **Settings** → **Pages** → Source 选 `Deploy from a branch` → Branch `main` / `/ (root)` → Save。等 1–2 分钟即可通过 `https://<用户名>.github.io/<仓库名>/` 访问。

- 项目已包含 `.nojekyll`
- 所有资源使用相对路径，`vendor/three/` 已本地化，不依赖 CDN
- 存档与设置保存在浏览器 localStorage，换设备/浏览器不会同步

---

## 九、已知限制

- 程序化低多边形美术风格，强调氛围与手感，不追求照片级真实
- 仅桌面键鼠；未做手机触屏适配
- 单机战役，无联机
- 需要 WebGL2 与 Pointer Lock；建议最新版 Chrome / Edge
- 无头截图使用软件渲染，无法反映真实 GPU 帧率

---

## 十、素材说明

全部模型、贴图、音效由本项目代码在运行时生成，没有外部图片、模型或音频文件。唯一第三方代码是本地化的 [three.js](https://threejs.org/)（BSD 许可，许可证头保留在 `vendor/three/` 源文件中）。
