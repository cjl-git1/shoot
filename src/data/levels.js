// 4 关战役数据（零依赖纯数据，供 world.js 构建场景、Node 测试直接校验）。
// 坐标：x 向东，z 向南；玩家出生朝向 yaw=0 面向 -Z（北）。
// 道具 rot 只允许 0 / 90 / 180 / 270 度（碰撞体为轴对齐 AABB）。

const C = (pos, rot = 0, variant = 'olive') => ({ type: 'container', pos, rot, variant });
const AMMO_CRATE = (pos) => ({ pos });

export const LEVELS = [
  /* ================= 第 1 关：前哨渗透 ================= */
  {
    id: 'outpost',
    code: '01',
    name: '前哨渗透',
    location: '西区 · 沙丘前哨',
    desc: '黄昏时分，潜入沙漠前哨，清除守军并夺取电台发送撤离信号。',
    briefing:
      '指挥部：目标前哨位于沙丘背风面，守军约一个班。黄昏能见度正在下降，正适合从南侧围栏缺口渗透。' +
      '清除守军后，用庭院里的电台发送撤离信号，然后向北侧撤离点移动。弹药有限，注意补给。',
    theme: {
      skyTop: '#22375a', skyHorizon: '#cd9466', sunColor: '#ffd6a4',
      sunDir: [0.45, 0.3, 0.62], sunIntensity: 3.4,
      fogColor: '#c99a6c', fogDensity: 0.0078,
      hemiSky: '#8496b8', hemiGround: '#7a6040', hemiIntensity: 0.8,
      exposure: 1.05, groundEnvColor: '#b98a55', roadX: 0,
    },
    bounds: { minX: -48, maxX: 48, minZ: -52, maxZ: 52 },
    spawn: { pos: [0, 48], yaw: 0 },
    props: [
      // 南侧围栏与入口
      { type: 'fence', pos: [-34, 34] }, { type: 'fence', pos: [-19, 34] },
      { type: 'fence', pos: [19, 34] }, { type: 'fence', pos: [34, 34] },
      { type: 'jersey', pos: [-6, 30] }, { type: 'jersey', pos: [6, 30] },
      { type: 'wreck', pos: [-32, -14] },
      // 集装箱通道
      C([-11, 22], 0, 'olive'), C([-11, 15], 0, 'rust'),
      C([11, 24], 0, 'blue'), C([11, 17], 0, 'olive'),
      C([0, 8], 90, 'rust'), C([0, -8], 90, 'blue'),
      C([24, -8], 0, 'olive'), C([24, -15], 0, 'rust'),
      C([30, -8], 90, 'blue'), C([-26, -8], 90, 'olive'),
      C([36, 14], 0, 'rust'),
      // 建筑与帐篷
      { type: 'building', pos: [16, -26] },
      { type: 'building', pos: [-24, -30], rot: 90 },
      { type: 'tent', pos: [-24, -18] }, { type: 'tent', pos: [24, 6], rot: 90 },
      { type: 'tower', pos: [-17, 7] },
      // 庭院掩体
      { type: 'sandbag', pos: [-2, -4] }, { type: 'sandbag', pos: [-10, -4] },
      { type: 'sandbag', pos: [2, -16] }, { type: 'sandbag', pos: [-12, -16] },
      { type: 'sandbag', pos: [8, -21] },
      { type: 'hesco', pos: [6, -2] }, { type: 'hesco', pos: [12, -4] },
      { type: 'hesco', pos: [-16, -16] }, { type: 'hesco', pos: [20, -18] },
      { type: 'twall', pos: [-26, 2], rot: 90 }, { type: 'twall', pos: [31, 2] },
      // 杂项
      { type: 'crate', pos: [4, 6] }, { type: 'crate', pos: [-4, 16] },
      { type: 'crate', pos: [18, 12] }, { type: 'crate', pos: [-28, 16] },
      { type: 'crate', pos: [30, -18] },
      { type: 'barrel', pos: [7, 8] }, { type: 'barrel', pos: [7.9, 8] },
      { type: 'barrel', pos: [20, 20] }, { type: 'barrel', pos: [-13, 26] },
      { type: 'barrel', pos: [34, -2] },
      { type: 'rock', pos: [-40, 18] }, { type: 'rock', pos: [38, 30] },
      { type: 'rock', pos: [-36, 44] }, { type: 'rock', pos: [26, 40] },
      { type: 'rock', pos: [42, -20] }, { type: 'rock', pos: [-40, -32] },
      { type: 'tireStack', pos: [22, 14] },
      // 电台（交互目标）
      { type: 'radioStation', pos: [-6, -10], id: 'radio' },
      { type: 'mast', pos: [2, -20] },
      { type: 'flag', pos: [12, -19] },
      { type: 'pallet', pos: [9, 18] }, { type: 'pallet', pos: [-18, 22] },
      { type: 'tireStack', pos: [-8, 26] }, { type: 'crate', pos: [12, 6] },
      // 集装箱堆叠与地面痕迹
      C([24, -8, 2.6], 0, 'rust'), C([-11, 22, 2.6], 0, 'blue'),
      { type: 'tireTrack', pos: [0, 38] }, { type: 'tireTrack', pos: [0, 18] },
      { type: 'tireTrack', pos: [0, -2] }, { type: 'tireTrack', pos: [0, -24] },
      { type: 'oilStain', pos: [8, 8] }, { type: 'oilStain', pos: [-14, 26] },
      { type: 'oilStain', pos: [31, -17] },
    ],
    ammoCrates: [AMMO_CRATE([0, 14]), AMMO_CRATE([16, -20])],
    smoke: [{ pos: [-32, -14] }, { pos: [30, -18], scale: 1.3 }],
    enemies: [
      { type: 'rifleman', pos: [0, 0], patrol: [[-4, 0], [4, 0]] },
      { type: 'rifleman', pos: [-16, 18], patrol: [[-16, 22], [-16, 14]] },
      { type: 'rifleman', pos: [16, 20], patrol: [[16, 16], [16, 24]] },
      { type: 'rifleman', pos: [10, -2], patrol: [[8, -6], [14, -2]] },
      { type: 'rifleman', pos: [-12, -22], patrol: [[-12, -26], [-18, -22]] },
      { type: 'rifleman', pos: [22, -20], patrol: [[22, -21], [27, -21]] },
      { type: 'rifleman', pos: [0, -32], patrol: [[-4, -34], [4, -34]] },
      { type: 'rifleman', pos: [-20, 30], patrol: [[-20, 27], [-20, 32]] },
      { type: 'rifleman', pos: [30, 18], patrol: [[30, 14], [30, 24]] },
    ],
    objectives: [
      { type: 'eliminate', count: 9, text: '清除前哨守军（9）' },
      { type: 'interact', id: 'radio', duration: 3, text: '操作电台发送撤离信号' },
      { type: 'reach', pos: [0, -46], radius: 4, text: '抵达北侧撤离点' },
    ],
    extraction: { pos: [0, -46], radius: 4 },
    outro: '电台里传来确认声。北侧撤离点的绿色信号已经亮起。',
  },

  /* ================= 第 2 关：补给站清剿 ================= */
  {
    id: 'depot',
    code: '02',
    name: '补给站清剿',
    location: '东区 · 三号补给站',
    desc: '暮色中的补给站囤积着敌军弹药。摧毁两座弹药库，取回情报后撤离。',
    briefing:
      '侦察显示补给站有两个弹药堆放点，位于仓库前沿。摧毁它们可以切断前线补给，但爆炸会引来增援。' +
      '情报终端在站内，拿到后从北侧撤离。注意油料区，那里不适合久留。',
    theme: {
      skyTop: '#1b2c46', skyHorizon: '#b47a55', sunColor: '#ffbb86',
      sunDir: [-0.5, 0.32, 0.7], sunIntensity: 2.9,
      fogColor: '#a97a58', fogDensity: 0.009,
      hemiSky: '#7387a6', hemiGround: '#6a5238', hemiIntensity: 0.78,
      exposure: 1.08, groundEnvColor: '#9c6f47', roadX: -20,
    },
    bounds: { minX: -56, maxX: 56, minZ: -58, maxZ: 54 },
    spawn: { pos: [-40, 46], yaw: 0 },
    props: [
      { type: 'fence', pos: [-34, 40] }, { type: 'fence', pos: [-18, 40] },
      { type: 'fence', pos: [5, 40] }, { type: 'fence', pos: [21, 40] },
      { type: 'building', pos: [-18, -8] }, { type: 'building', pos: [20, -6] },
      // 集装箱堆场
      C([-2, 2]), C([-2, -4]), C([4, 4]), C([6, -4], 90),
      C([30, 6]), C([32, 0]), C([36, -6], 90),
      C([-30, 8]), C([-34, -2], 90), C([12, 14]), C([14, 8], 90),
      C([-14, 18]), C([-20, 20], 90), C([0, -20]), C([8, -22], 90),
      C([-8, -24]), C([-28, -22], 90), C([34, -20]),
      // 油料区
      { type: 'fuelTank', pos: [36, 24] }, { type: 'fuelTank', pos: [40, 18] },
      { type: 'fuelTank', pos: [33, 30] },
      { type: 'barrel', pos: [30, 20] }, { type: 'barrel', pos: [31, 20.8] },
      { type: 'barrel', pos: [44, 24] }, { type: 'barrel', pos: [43.2, 24.6] },
      // 掩体与杂项
      { type: 'jersey', pos: [-8, 28] }, { type: 'jersey', pos: [8, 28] },
      { type: 'twall', pos: [0, 34] },
      { type: 'sandbag', pos: [-26, 30] }, { type: 'sandbag', pos: [26, 30] },
      { type: 'crate', pos: [6, -14] }, { type: 'crate', pos: [7.2, -14] },
      { type: 'crate', pos: [-24, -14] }, { type: 'crate', pos: [-16, 12] },
      { type: 'wreck', pos: [40, 32] }, { type: 'wreck', pos: [-40, -6] },
      { type: 'tent', pos: [-44, 18] }, { type: 'tent', pos: [44, 8] },
      { type: 'mast', pos: [44, -18] },
      { type: 'tower', pos: [-46, -30] },
      { type: 'rock', pos: [-48, 34] }, { type: 'rock', pos: [46, 38] },
      { type: 'rock', pos: [50, -32] }, { type: 'rock', pos: [-50, -42] },
      // 弹药库（交互目标）
      { type: 'ammoCache', pos: [-18, 0], id: 'cache1' },
      { type: 'ammoCache', pos: [20, 2], id: 'cache2' },
      // 情报点（用电台模型）
      { type: 'radioStation', pos: [0, -32], id: 'intel' },
      // 堆叠、滑托与地面痕迹
      C([30, 6, 2.6], 0, 'blue'), C([-2, 2, 2.6], 0, 'rust'),
      { type: 'pallet', pos: [8, -10] }, { type: 'pallet', pos: [9.5, -10] },
      { type: 'tireStack', pos: [16, 24] }, { type: 'tireStack', pos: [-26, 8] },
      { type: 'tireTrack', pos: [-20, 34], rot: 90 }, { type: 'tireTrack', pos: [-20, 16], rot: 90 },
      { type: 'tireTrack', pos: [-20, -2], rot: 90 }, { type: 'tireTrack', pos: [-20, -20], rot: 90 },
      { type: 'oilStain', pos: [33, 27] }, { type: 'oilStain', pos: [38, 21] },
      { type: 'oilStain', pos: [5, -16] }, { type: 'oilStain', pos: [-30, 12] },
    ],
    ammoCrates: [AMMO_CRATE([-40, 30]), AMMO_CRATE([0, -10]), AMMO_CRATE([35, 36])],
    smoke: [{ pos: [40, 26], scale: 1.5 }, { pos: [-40, -6] }],
    enemies: [
      { type: 'rifleman', pos: [-18, 6], patrol: [[-18, 10], [-12, 6]] },
      { type: 'rifleman', pos: [20, 10], patrol: [[20, 6], [26, 10]] },
      { type: 'rifleman', pos: [-2, -7], patrol: [[-2, -10], [1, -12]] },
      { type: 'scout', pos: [2, -10], patrol: [[2, -6], [2, -14]] },
      { type: 'rifleman', pos: [30, 10], patrol: [[30, 15], [30, 9]] },
      { type: 'rifleman', pos: [-30, 14], patrol: [[-30, 18], [-30, 10]] },
      { type: 'rifleman', pos: [12, 18], patrol: [[8, 18], [16, 18]] },
      { type: 'scout', pos: [-14, 24], patrol: [[-14, 28], [-14, 20]] },
      { type: 'rifleman', pos: [0, -14], patrol: [[-4, -14], [4, -14]] },
      { type: 'rifleman', pos: [8, -28], patrol: [[8, -31], [8, -27]] },
      { type: 'rifleman', pos: [-26, -26], patrol: [[-26, -30], [-20, -26]] },
      { type: 'rifleman', pos: [34, -24], patrol: [[34, -28], [34, -25]] },
      { type: 'heavy', pos: [-38, 20], patrol: [[-38, 24], [-32, 20]] },
    ],
    reinforcements: [
      {
        after: 'cache1',
        enemies: [
          { type: 'scout', pos: [-30, -14] },
          { type: 'scout', pos: [30, -14] },
        ],
      },
      {
        after: 'cache2',
        enemies: [
          { type: 'rifleman', pos: [-10, -36] },
          { type: 'rifleman', pos: [12, -36] },
        ],
      },
    ],
    objectives: [
      { type: 'interact', id: 'cache1', duration: 0, text: '摧毁一号弹药库' },
      { type: 'interact', id: 'cache2', duration: 0, text: '摧毁二号弹药库' },
      { type: 'interact', id: 'intel', duration: 3, text: '取回情报终端' },
      { type: 'eliminate', count: 17, text: '清除补给站守军（17）' },
      { type: 'reach', pos: [0, -52], radius: 4, text: '抵达北侧撤离点' },
    ],
    extraction: { pos: [0, -52], radius: 4 },
    outro: '弹药库的浓烟升上暮色。情报已经发出，北侧撤离通道打开。',
  },

  /* ================= 第 3 关：沙暴防线 ================= */
  {
    id: 'storm',
    code: '03',
    name: '沙暴防线',
    location: '南区 · 通讯站',
    desc: '沙暴中的通讯站是撤离行动的中继点。守住它，挡住三波进攻。',
    briefing:
      '通讯站是撤离航线的中继节点，丢了它直升机就进不来。沙暴正在加强，能见度很低，敌人会从四面接近。' +
      '利用沙袋和掩体，熬过三波进攻，然后向北侧撤离。波次之间记得补充弹药。',
    theme: {
      skyTop: '#5a4a3a', skyHorizon: '#c09460', sunColor: '#ffd9a0',
      sunDir: [0.4, 0.45, 0.55], sunIntensity: 1.5,
      fogColor: '#bb8d5c', fogDensity: 0.022,
      hemiSky: '#8f8068', hemiGround: '#7a6040', hemiIntensity: 1.05,
      exposure: 1.12, storm: 0.8, groundEnvColor: '#a5794f', road: false,
    },
    bounds: { minX: -44, maxX: 44, minZ: -48, maxZ: 48 },
    spawn: { pos: [0, 10], yaw: 0 },
    props: [
      // 环形阵地
      { type: 'sandbag', pos: [-8, 0], rot: 90 }, { type: 'sandbag', pos: [8, 0], rot: 90 },
      { type: 'sandbag', pos: [-8, 9], rot: 90 }, { type: 'sandbag', pos: [8, 9], rot: 90 },
      { type: 'sandbag', pos: [0, -6] }, { type: 'sandbag', pos: [0, 15] },
      { type: 'hesco', pos: [-16, 4] }, { type: 'hesco', pos: [16, 4] },
      { type: 'hesco', pos: [-16, 12] }, { type: 'hesco', pos: [16, 12] },
      { type: 'jersey', pos: [-4, 20] }, { type: 'jersey', pos: [4, 20] },
      { type: 'jersey', pos: [-20, -4] }, { type: 'jersey', pos: [20, -4] },
      // 通讯站主体
      { type: 'mast', pos: [0, -12] },
      { type: 'building', pos: [0, -22] },
      { type: 'radioStation', pos: [-6, -16], id: 'station' },
      { type: 'flag', pos: [8, -12] },
      // 外围掩体
      C([-24, 0], 90), C([24, 0], 90),
      C([-24, 16]), C([24, 16]),
      C([-30, -10]), C([30, -10]),
      { type: 'tent', pos: [-34, 10] }, { type: 'tent', pos: [34, 10] },
      { type: 'twall', pos: [-36, -24], rot: 90 }, { type: 'twall', pos: [36, -24], rot: 90 },
      { type: 'crate', pos: [-12, 6] }, { type: 'crate', pos: [12, 6] },
      { type: 'crate', pos: [-12, 7.2] }, { type: 'crate', pos: [12, 7.2] },
      { type: 'barrel', pos: [-22, 22] }, { type: 'barrel', pos: [22, 22] },
      { type: 'barrel', pos: [-22, 22.8] }, { type: 'barrel', pos: [22, 22.8] },
      { type: 'wreck', pos: [28, 30] }, { type: 'wreck', pos: [-30, 30] },
      { type: 'rock', pos: [-40, 20] }, { type: 'rock', pos: [40, 34] },
      { type: 'rock', pos: [-40, -36] }, { type: 'rock', pos: [38, -38] },
      { type: 'pallet', pos: [-14, 22] }, { type: 'pallet', pos: [14, 22] },
      { type: 'tireStack', pos: [-20, 26] }, { type: 'tireStack', pos: [20, 26] },
      { type: 'tireTrack', pos: [0, 30], rot: 90 }, { type: 'tireTrack', pos: [0, -18], rot: 90 },
      { type: 'oilStain', pos: [26, 28] }, { type: 'oilStain', pos: [-28, 28] },
    ],
    ammoCrates: [AMMO_CRATE([0, 4]), AMMO_CRATE([-6, 12]), AMMO_CRATE([6, 12])],
    smoke: [{ pos: [28, 30], scale: 1.2 }, { pos: [-30, 30], scale: 1.4 }],
    enemies: [],
    waves: [
      {
        delay: 3,
        enemies: [
          { type: 'rifleman', pos: [0, 38] }, { type: 'rifleman', pos: [38, 4] },
          { type: 'rifleman', pos: [-38, 4] }, { type: 'rifleman', pos: [24, 34] },
          { type: 'rifleman', pos: [-24, 34] },
        ],
      },
      {
        delay: 6,
        enemies: [
          { type: 'rifleman', pos: [0, 40] }, { type: 'rifleman', pos: [40, 0] },
          { type: 'rifleman', pos: [-40, 0] }, { type: 'scout', pos: [28, -24] },
          { type: 'scout', pos: [-28, -24] }, { type: 'rifleman', pos: [20, 34] },
        ],
      },
      {
        delay: 6,
        enemies: [
          { type: 'heavy', pos: [0, 40] }, { type: 'rifleman', pos: [40, 10] },
          { type: 'rifleman', pos: [-40, 10] }, { type: 'scout', pos: [26, 26] },
          { type: 'rifleman', pos: [-26, 26] },
        ],
      },
    ],
    objectives: [
      { type: 'defend', waves: 3, text: '守住通讯站（3 波进攻）' },
      { type: 'reach', pos: [0, -40], radius: 4, text: '抵达北侧撤离点' },
    ],
    extraction: { pos: [0, -40], radius: 4 },
    outro: '最后一波敌人退去，沙暴里传来直升机的旋翼声。撤离航线保住了。',
  },

  /* ================= 第 4 关：夜间撤离 ================= */
  {
    id: 'extraction',
    code: '04',
    name: '夜间撤离',
    location: '北区 · 集装箱货场',
    desc: '夜色中穿过货场，击溃指挥组，抵达停机坪撤离。',
    briefing:
      '货场是撤离的最后一道关卡。敌军指挥组在停机坪前集结，两名重甲护卫守着指挥官的侧翼。' +
      '泛光灯会暴露你的位置，也会暴露他们。利用集装箱的阴影接近，击溃指挥组后登上直升机。',
    theme: {
      skyTop: '#050a18', skyHorizon: '#16233a', sunColor: '#9fb8e8',
      sunDir: [0.55, 0.5, 0.45], sunIntensity: 2.4,
      fogColor: '#0e1728', fogDensity: 0.013,
      hemiSky: '#3a557f', hemiGround: '#242830', hemiIntensity: 1.0,
      exposure: 1.5, night: 1, groundEnvColor: '#1a2130', road: false,
      ambientIntensity: 1.0,
    },
    bounds: { minX: -58, maxX: 58, minZ: -60, maxZ: 56 },
    spawn: { pos: [-46, 48], yaw: 0 },
    props: [
      // 集装箱迷宫
      C([-30, 30]), C([-30, 22]), C([-30, 14]), C([-10, 30], 90), C([-10, 22], 90),
      C([12, 28]), C([12, 20]), C([30, 24], 90), C([36, 12]), C([36, 4]),
      C([-20, 6]), C([-20, -2]), C([-20, -10]), C([0, 4], 90), C([0, -4], 90),
      C([0, -12], 90), C([20, 8], 90), C([26, 0], 90), C([26, -8], 90),
      C([-34, -18]), C([-40, -28], 90), C([8, -20]), C([14, -28], 90),
      C([-8, -30]), C([30, -30]), C([40, -20], 90), C([-28, -38], 90), C([-16, -40]),
      // 泛光灯
      { type: 'floodlight', pos: [0, 18] }, { type: 'floodlight', pos: [22, 6] },
      { type: 'floodlight', pos: [-22, 12] }, { type: 'floodlight', pos: [6, -24] },
      { type: 'floodlight', pos: [-8, 36] },
      // 建筑与飞机坪
      { type: 'building', pos: [30, -42] },
      { type: 'helipad', pos: [0, -48] },
      { type: 'flag', pos: [20, -40] },
      { type: 'jersey', pos: [-12, 34] }, { type: 'jersey', pos: [12, 34] },
      { type: 'sandbag', pos: [-24, -22] }, { type: 'sandbag', pos: [24, -22] },
      { type: 'twall', pos: [-42, -6], rot: 90 }, { type: 'twall', pos: [42, 10] },
      { type: 'tent', pos: [-48, 14] }, { type: 'tent', pos: [48, 32] },
      { type: 'crate', pos: [4, 14] }, { type: 'crate', pos: [5.2, 14] },
      { type: 'crate', pos: [-14, -18] }, { type: 'crate', pos: [-12.3, -18] },
      { type: 'barrel', pos: [18, -16] }, { type: 'barrel', pos: [18.8, -16] },
      { type: 'barrel', pos: [-36, 24] }, { type: 'wreck', pos: [34, 32] },
      { type: 'rock', pos: [-52, 34] }, { type: 'rock', pos: [52, 40] },
      { type: 'rock', pos: [-52, -30] }, { type: 'rock', pos: [50, -44] },
      C([12, 28, 2.6], 0, 'rust'), C([26, -8, 2.6], 90, 'blue'),
      { type: 'pallet', pos: [-46, 40] }, { type: 'pallet', pos: [-45, 40] },
      { type: 'tireStack', pos: [14, 8] }, { type: 'tireStack', pos: [-4, 30] },
      { type: 'tireTrack', pos: [-42, 30], rot: 90 }, { type: 'tireTrack', pos: [-42, 10], rot: 90 },
      { type: 'tireTrack', pos: [-42, -10], rot: 90 }, { type: 'tireTrack', pos: [-42, -30], rot: 90 },
      { type: 'oilStain', pos: [10, 2] }, { type: 'oilStain', pos: [-22, -6] },
      { type: 'oilStain', pos: [28, -18] }, { type: 'oilStain', pos: [4, -30] },
    ],
    ammoCrates: [AMMO_CRATE([-40, 40]), AMMO_CRATE([0, 8]), AMMO_CRATE([30, -10])],
    smoke: [{ pos: [34, 32], scale: 1.6 }, { pos: [-8, -24], scale: 1.2 }],
    enemies: [
      { type: 'rifleman', pos: [-34, 38], patrol: [[-34, 42], [-28, 38]] },
      { type: 'rifleman', pos: [-20, 34], patrol: [[-20, 38], [-16, 37]] },
      { type: 'rifleman', pos: [-2, 38], patrol: [[-4, 40], [4, 38]] },
      { type: 'rifleman', pos: [16, 36], patrol: [[16, 40], [20, 34]] },
      { type: 'rifleman', pos: [34, 34], patrol: [[34, 38], [30, 32]] },
      { type: 'rifleman', pos: [-40, 18], patrol: [[-40, 22], [-36, 18]] },
      { type: 'rifleman', pos: [-24, 18], patrol: [[-24, 22], [-24, 14]] },
      { type: 'scout', pos: [-8, 16], patrol: [[-8, 20], [-2, 16]] },
      { type: 'rifleman', pos: [8, 14], patrol: [[6, 16], [14, 12]] },
      { type: 'rifleman', pos: [24, 12], patrol: [[24, 16], [28, 12]] },
      { type: 'scout', pos: [38, 6], patrol: [[40, 8], [34, -2]] },
      { type: 'rifleman', pos: [-32, 2], patrol: [[-32, 6], [-28, 2]] },
      { type: 'rifleman', pos: [-14, -6], patrol: [[-14, -2], [-10, -6]] },
      { type: 'rifleman', pos: [6, -10], patrol: [[6, -6], [10, -10]] },
      { type: 'commander', pos: [0, -34], patrol: [[-4, -34], [4, -34]] },
      { type: 'heavy', pos: [16, -34], patrol: [[16, -30], [12, -34]] },
      { type: 'heavy', pos: [-16, -34], patrol: [[-16, -30], [-12, -34]] },
    ],
    objectives: [
      { type: 'eliminate', count: 17, text: '击溃货场守军与指挥组（17）' },
      { type: 'reach', pos: [0, -48], radius: 5, text: '抵达停机坪，登上直升机' },
    ],
    extraction: { pos: [0, -48], radius: 5 },
    helicopter: true,
    outro: '直升机拔地而起，货场的灯光在脚下缩小。任务完成。',
  },
];

export function getLevel(index) {
  return LEVELS[index] || null;
}

export function totalEnemyCount(level) {
  let n = (level.enemies || []).length;
  for (const w of level.waves || []) n += w.enemies.length;
  for (const r of level.reinforcements || []) n += r.enemies.length;
  return n;
}
