// 道具目录（纯数据，零依赖）：尺寸 [宽, 高, 深]（米），collider 表示是否阻挡移动/子弹。
// world.js 按类型生成程序化几何体；test/smoke.js 直接用这些尺寸做可达性校验。

export const PROP_CATALOG = {
  container:      { size: [6.0, 2.6, 2.44], collider: true, shadow: true },
  containerSmall: { size: [3.0, 2.6, 2.44], collider: true, shadow: true },
  hesco:          { size: [1.2, 1.5, 1.2],  collider: true, shadow: true },
  sandbag:        { size: [2.4, 1.05, 0.9], collider: true, shadow: true, low: true },
  jersey:         { size: [2.0, 0.95, 0.6], collider: true, shadow: true, low: true },
  twall:          { size: [5.0, 3.0, 0.6],  collider: true, shadow: true },
  crate:          { size: [1.1, 0.85, 1.1], collider: true, shadow: true, low: true },
  ammoCrate:      { size: [0.9, 0.55, 0.6], collider: true, shadow: true, low: true },
  barrel:         { size: [0.65, 0.95, 0.65], collider: true, shadow: true, low: true },
  fuelTank:       { size: [2.2, 2.6, 2.2],  collider: true, shadow: true },
  tower:          { size: [3.6, 8.5, 3.6],  collider: true, shadow: true },
  tent:           { size: [5.5, 2.6, 4.2],  collider: true, shadow: true },
  building:       { size: [9.0, 3.4, 7.0],  collider: true, shadow: true },
  wall:           { size: [4.0, 2.6, 0.4],  collider: true, shadow: true },
  adobeWall:      { size: [6.0, 2.2, 0.6],  collider: true, shadow: true },
  fence:          { size: [10.0, 1.9, 0.15], collider: true, shadow: false },
  mast:           { size: [0.6, 12.0, 0.6], collider: true, shadow: true },
  floodlight:     { size: [0.6, 7.0, 0.6],  collider: true, shadow: true },
  wreck:          { size: [4.8, 1.6, 2.1],  collider: true, shadow: true },
  helipad:        { size: [14.0, 0.08, 14.0], collider: false, shadow: false },
  helicopter:     { size: [14.0, 4.2, 4.2], collider: false, shadow: true },
  pallet:         { size: [1.4, 0.16, 1.2], collider: false, shadow: false },
  rock:           { size: [2.4, 1.8, 2.4],  collider: true, shadow: true },
  tireStack:      { size: [1.2, 1.4, 1.2],  collider: true, shadow: true, low: true },
  radioStation:   { size: [3.0, 2.4, 2.2],  collider: true, shadow: true },
  flag:           { size: [0.3, 7.2, 0.3],  collider: true, shadow: true },
  ammoCache:      { size: [2.4, 1.2, 1.6],  collider: true, shadow: true },
  jerseyRow:      { size: [8.0, 0.95, 0.6], collider: true, shadow: true, low: true },
  oilStain:       { size: [3.2, 0.02, 3.2], collider: false, shadow: false },
  tireTrack:      { size: [8.0, 0.02, 1.6], collider: false, shadow: false },
};

export function propSize(type) {
  const s = PROP_CATALOG[type]?.size;
  return s ? [...s] : [1, 1, 1];
}
