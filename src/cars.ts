/**
 * Shared catalogue for GARAGE 1217. Metrics come from the audit reports in
 * reports/newcars.json / reports/cars_public.json and the 1216 delivery notes.
 */
export type Car = {
  id: string
  n: string
  name: string
  en: string
  segment: string
  year: string
  tagline: string
  blurb: string
  accent: string
  file: string
  poster: string
  origin: string
  sourceType: string
  tier: string
  playable: boolean
  driveNote: string
  bodyColor: string
  tris: number
  trisLabel: string
  bytesLabel: string
  dims: string
  stats: { label: string; value: string }[]
  tags: string[]
}

export const cars: Car[] = [
  {
    id: 'huajing', n: '01', name: '华境 S', en: 'HUAJING S', segment: '全尺寸旗舰 SUV', year: '14b / 既有成品',
    tagline: '主线座驾 · 真实 UV 涂装', blurb: '旧项目已经调通的完整车：18 项涂装（17 张 UV 图 + 原厂漆）、真实 UV、四门六座、可进座舱。驾驶与车库按这辆车做完整闭环，其他车先做展示。',
    accent: '#e3ff6a', file: 'models/hj/car.glb', poster: 'renders/set14-28.webp',
    origin: '1216 项目 · car.glb（14b）', sourceType: '自制重建 / 实拍参考', tier: '原始网页完整版 · Meshopt',
    playable: true, driveNote: '完整可用的驾驶与座舱。', bodyColor: '#efefeb',
    tris: 1075000, trisLabel: '约 107.5 万', bytesLabel: '9.97 MB', dims: '5235 × 1999 × 1800 mm',
    stats: [{ label: '三角面', value: '约 107.5 万' }, { label: '涂装', value: '18 项 UV' }, { label: '座舱', value: '6 座 / 可进' }, { label: '结构', value: '四门 · 前盖 · 尾门' }],
    tags: ['主车', '可驾驶', 'UV 涂装'],
  },
  {
    id: 'aito-m9', n: '02', name: '问界 M9', en: 'AITO M9', segment: '大型 SUV', year: '2026 · 静态展示',
    tagline: '最像主车的替代底子', blurb: '5.27 米大型 SUV，尺寸和定位最接近华境 S。静态展车：保留外观、车漆和内饰材质，轮组与座舱未适配为可动件，暂不能驾驶。',
    accent: '#b9c7ff', file: 'models/cars/aito-m9.glb', poster: 'renders/aito-m9.webp',
    origin: 'Sketchfab下载 / aito-m9-2026.zip', sourceType: '用户下载 / Sketchfab', tier: '网页派生 · 静态展示',
    playable: false, driveNote: '静态展车：轮组、转向、座舱可动结构未适配。', bodyColor: '#c8b8ae',
    tris: 538735, trisLabel: '538,735', bytesLabel: '20.85 MB', dims: '5268 × 2251 × 1842 mm',
    stats: [{ label: '三角面', value: '538,735' }, { label: '贴图', value: '86 张内嵌' }, { label: '车长', value: '5.27 m' }, { label: '状态', value: '静态展车' }],
    tags: ['SUV', '展示', '通用投影'],
  },
  {
    id: 'xiaomi-yu7', n: '03', name: '小米 YU7', en: 'XIAOMI YU7', segment: '中大型 SUV', year: '2025 · 静态展示',
    tagline: '轻量 · 曲面更圆润', blurb: '体积最小的一台，只有 6.51 MB；原包只有 FBX，用 Blender 转成 GLB。车头朝 +Z，本网页已统一转向。只有基础色贴图，观感比其余几台平。',
    accent: '#9ee4ff', file: 'models/cars/xiaomi-yu7.glb', poster: 'renders/xiaomi-yu7.webp',
    origin: 'Sketchfab下载 / 2025-xiaomi-yu7.zip（FBX→GLB）', sourceType: '用户下载 / Sketchfab', tier: '网页派生 · 静态展示',
    playable: false, driveNote: '静态展车：仅外观、材质和通用投影；方向已统一。', bodyColor: '#c9ccd3',
    tris: 579290, trisLabel: '579,290', bytesLabel: '6.51 MB', dims: '2027 × 4740 × 1508 mm',
    stats: [{ label: '三角面', value: '579,290' }, { label: '贴图', value: '20 张内嵌' }, { label: '车长', value: '4.74 m' }, { label: '状态', value: '静态展车' }],
    tags: ['SUV', '展示', 'FBX 转换'],
  },
  {
    id: 'maextro-s800', n: '04', name: '尊界 S800', en: 'MAEXTRO S800', segment: '豪华轿车', year: '2025 · 静态展示',
    tagline: '低车身的跨车型对照', blurb: '不是 SUV，用来对照：同样一张侧面涂装，放在更低、更长的行政轿车上会怎样。已移除源文件自带的一块地面阴影片，车辆本身未改。',
    accent: '#e9c995', file: 'models/cars/maextro-s800.glb', poster: 'renders/maextro-s800.webp',
    origin: 'Sketchfab下载 / maextro-s800-2025.zip', sourceType: '用户下载 / Sketchfab', tier: '网页派生 · 静态展示',
    playable: false, driveNote: '静态展车：跨车型涂装对照，不参与驾驶。', bodyColor: '#7f8287',
    tris: 506106, trisLabel: '506,106', bytesLabel: '21.92 MB', dims: '5482 × 2230 × 1557 mm',
    stats: [{ label: '三角面', value: '506,106' }, { label: '贴图', value: '86 张内嵌' }, { label: '车长', value: '5.48 m' }, { label: '状态', value: '静态展车' }],
    tags: ['轿车', '展示', '跨车型对照'],
  },
  {
    id: 'aito-m7', n: '05', name: '问界 M7', en: 'AITO M7', segment: '中大型 SUV', year: '2022 · 静态展示',
    tagline: '直腰线 · 一整块蓝漆', blurb: '车长 5 米，只有一层车漆材质，最适合观察通用投影在简单侧面上是否读得清。原车蓝漆和材质细节保留。',
    accent: '#d7e0ff', file: 'models/cars/aito-m7.glb', poster: 'renders/aito-m7.webp',
    origin: 'Sketchfab下载 / aito-m7-2022.zip', sourceType: '用户下载 / Sketchfab', tier: '网页派生 · 静态展示',
    playable: false, driveNote: '静态展车：仅外观与通用投影。', bodyColor: '#51708e',
    tris: 354235, trisLabel: '354,235', bytesLabel: '15.37 MB', dims: '4999 × 2172 × 1740 mm',
    stats: [{ label: '三角面', value: '354,235' }, { label: '贴图', value: '50 张内嵌' }, { label: '车长', value: '5.00 m' }, { label: '状态', value: '静态展车' }],
    tags: ['SUV', '展示', '通用投影'],
  },
  {
    id: 'maextro-v800', n: '06', name: '尊界 V800', en: 'MAEXTRO V800', segment: '大型 MPV', year: '2026 · 静态展示',
    tagline: '最大的一台 · 对比车身体量', blurb: '5.5 米 MPV，尺寸最大、文件也最大（27.93 MB）。体量高、侧面长，适合比较横向涂装在 MPV 上会不会显得过宽。',
    accent: '#ffd9ae', file: 'models/cars/maextro-v800.glb', poster: 'renders/maextro-v800.webp',
    origin: 'Sketchfab下载 / maextro-v800-2026.zip', sourceType: '用户下载 / Sketchfab', tier: '网页派生 · 静态展示',
    playable: false, driveNote: '静态展车：仅外观与通用投影。', bodyColor: '#252629',
    tris: 573548, trisLabel: '573,548', bytesLabel: '27.93 MB', dims: '5495 × 2318 × 1862 mm',
    stats: [{ label: '三角面', value: '573,548' }, { label: '贴图', value: '82 张内嵌' }, { label: '车长', value: '5.50 m' }, { label: '状态', value: '静态展车' }],
    tags: ['MPV', '展示', '通用投影'],
  },
]

export const carById = (id: string) => cars.find((c) => c.id === id) || cars[0]
export const staticCars = cars.filter((c) => !c.playable)
