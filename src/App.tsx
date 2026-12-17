import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cars, carById, type Car } from './cars'
import { asset, cx } from './lib/assets'
import { ShowroomStage, liveries } from './scene/ShowroomStage'
import { Garage } from './scene/Garage'
import { TrackDrive } from './scene/TrackDrive'
import { wrapStyles } from './lib/wrap'
import {
  ArrowRight, Box, CarFront, Check, ChevronLeft, ChevronRight, Gauge, ImageOff, Info, Layers,
  LoaderCircle, Map, MoveUpRight, Palette, Rotate3d, RotateCcw, ShieldCheck, Sparkles, Warehouse, X,
} from 'lucide-react'
import './style.css'

type Page = 'select' | 'garage' | 'drive'
type Views = 'front' | 'side' | 'rear' | 'top'
const viewList: Array<{ id: Views; name: string }> = [
  { id: 'front', name: '前斜 3/4' }, { id: 'side', name: '正侧' }, { id: 'rear', name: '后斜' }, { id: 'top', name: '俯视' },
]

function useHashPage(): [Page, (p: Page) => void] {
  const read = (): Page => { const h = location.hash.replace(/^#\/?/, '').split('?')[0]; return h === 'garage' || h === 'drive' ? h : 'select' }
  const [page, setPage] = useState<Page>(read)
  useEffect(() => {
    const f = () => setPage(read())
    window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f)
  }, [])
  const go = useCallback((p: Page) => { if (read() !== p) location.hash = p === 'select' ? '#/select' : '#/' + p; setPage(p); window.scrollTo(0, 0) }, [])
  return [page, go]
}

export default function App() {
  const [page, go] = useHashPage()
  const [carId, setCarId] = useState('huajing')
  const [liveryId, setLiveryId] = useState('G')
  const [wrapId, setWrapId] = useState('original')
  const [view, setView] = useState<Views>('front')
  const [viewSeq, setViewSeq] = useState(0)
  const [auto, setAuto] = useState(true)
  const [info, setInfo] = useState(false)
  const [loading, setLoading] = useState<number | null>(0)
  const [tris, setTris] = useState<number | null>(null)
  const [stageFailed, setStageFailed] = useState(false)
  const [stageError, setStageError] = useState('')
  const [toast, setToast] = useState('')
  const [showPoster, setShowPoster] = useState(false)
  const car = carById(carId)
  const isUV = car.playable
  const toastTimer = useRef<number | undefined>(undefined)
  const flash = (m: string) => { setToast(m); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(''), 3600) }

  const switchCar = (id: string) => {
    setCarId(id); setView('front'); setAuto(true); setLoading(0); setStageFailed(false); setStageError(''); setInfo(false)
  }
  const presetView = (v: Views) => { setView(v); setViewSeq((n) => n + 1); setAuto(false) }
  const resetView = () => { setView('front'); setViewSeq((n) => n + 1); setAuto(true) }

  // deep-linkable selection for teacher/demos: ?car=aito-m9&livery=Azur&wrap=Nocturne
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const c = q.get('car'); const l = q.get('livery'); const w = q.get('wrap')
    if (c && cars.some((x) => x.id === c)) setCarId(c)
    if (l && liveries.some((x) => x.id === l)) setLiveryId(l)
    if (w && wrapStyles.some((x) => x.id === w)) setWrapId(w)
  }, [])
  const shareLink = async () => {
    const u = new URL(location.href); u.hash = page === 'select' ? '#/select' : '#/' + page
    u.searchParams.set('car', carId); u.searchParams.set('livery', liveryId); u.searchParams.set('wrap', wrapId)
    try { await navigator.clipboard.writeText(u.toString()); flash('已复制当前选车配置链接') } catch { flash('当前浏览器不允许写剪贴板，可直接复制地址栏') }
  }

  const staticTintFor = (styleId: string) => wrapStyles.find((s) => s.id === styleId)?.bg || '#101216'

  return (
    <div className="app-shell">
      {page === 'select' && (
        <SelectPage
          car={car} setCarId={switchCar} liveryId={liveryId} setLiveryId={setLiveryId} wrapId={wrapId} setWrapId={setWrapId}
          view={view} setView={presetView} viewSeq={viewSeq} setViewSeq={setViewSeq} auto={auto} setAuto={setAuto} resetView={resetView}
          loading={loading} setLoading={setLoading} tris={tris} setTris={setTris} stageFailed={stageFailed} setStageFailed={setStageFailed}
          stageError={stageError} setStageError={setStageError} info={info} setInfo={setInfo} go={go} showPoster={showPoster}
          setShowPoster={setShowPoster} flash={flash} shareLink={shareLink}
        />
      )}
      {page === 'garage' && (
        <Garage car={carById('huajing')} liveryId={liveryId} onExit={() => go('select')} onDrive={(lid) => { setLiveryId(lid); go('drive') }} />
      )}
      {page === 'drive' && (
        <TrackDrive car={carById('huajing')} liveryId={liveryId} onExit={() => go('select')} onGarage={() => go('garage')} onSelect={() => go('select')} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
      {page === 'select' && <Nav page={page} go={go} />}
    </div>
  )
}

function Nav({ page, go }: { page: Page; go: (p: Page) => void }) {
  return (
    <nav className="side-nav" aria-label="主导航">
      <button className="brand" onClick={() => go('select')} aria-label="GARAGE 1217 首页">
        <span className="brand-mark">1217</span><span className="brand-sub">GARAGE</span>
      </button>
      <div className="nav-items">
        <button className={cx(page === 'select' && 'active')} onClick={() => go('select')} title="选车"><CarFront size={19} /><span>选车</span></button>
        <button className={cx(page === 'garage' && 'active')} onClick={() => go('garage')} title="车库"><Warehouse size={19} /><span>车库</span></button>
        <button className={cx(page === 'drive' && 'active')} onClick={() => go('drive')} title="赛道"><Gauge size={19} /><span>赛道</span></button>
      </div>
      <div className="nav-foot"><span>v0.1</span><small>1217 LAB</small></div>
    </nav>
  )
}

type SelectProps = {
  car: Car; setCarId: (id: string) => void; liveryId: string; setLiveryId: (id: string) => void; wrapId: string; setWrapId: (id: string) => void
  view: Views; setView: (v: Views) => void; viewSeq: number; setViewSeq: (fn: (n: number) => number) => void; auto: boolean; setAuto: (v: boolean) => void; resetView: () => void
  loading: number | null; setLoading: (n: number | null) => void; tris: number | null; setTris: (n: number | null) => void
  stageFailed: boolean; setStageFailed: (v: boolean) => void; stageError: string; setStageError: (s: string) => void
  info: boolean; setInfo: (v: boolean) => void; go: (p: Page) => void; showPoster: boolean; setShowPoster: (v: boolean) => void
  flash: (m: string) => void; shareLink: () => void
}

function SelectPage(p: SelectProps) {
  const { car, go } = p
  const isUV = car.playable
  const swatches = isUV ? liveries : [{ id: 'original', name: '原车漆', code: 'ORIGINAL', subtitle: '未叠加涂装', map: null, color: car.bodyColor, baseColor: car.bodyColor }, ...wrapStyles.map((w) => ({ id: w.id, name: w.name, code: 'WRAP', subtitle: '通用投影 · ' + w.period, map: `textures/wrap/${w.id}.webp`, color: w.bg, baseColor: w.bg }))]
  const activeIdx = isUV ? Math.max(0, liveries.findIndex((l) => l.id === p.liveryId)) : Math.max(0, swatches.findIndex((l) => l.id === p.wrapId))
  const activeSwatch = swatches[activeIdx]
  const step = (d: number) => {
    const n = swatches.length, nx = swatches[(activeIdx + d + n) % n]
    if (isUV) p.setLiveryId(nx.id); else p.setWrapId(nx.id)
  }
  return (
    <div className="select-page">
      <main className="showroom">
        <div className="stage-bg" style={{ ['--accent' as string]: car.accent, ['--tint' as string]: isUV ? '#141a21' : (p.wrapId === 'original' ? car.bodyColor : p.wrapId ? (wrapStyles.find((w) => w.id === p.wrapId)?.bg || '#141a21') : '#141a21') }}>
          <div className="stage-grid" />
          <div className="stage-halo"><span /><span /><span /></div>
          <div className="stage-word" aria-hidden="true">{car.en.split(' ').slice(-1)[0]}</div>
        </div>
        <div className={cx('stage-wrap', (isUV || p.wrapId !== 'original') && 'stage-dark')}>
          {(p.showPoster && !p.stageFailed) && <img className="stage-poster" src={asset(car.poster)} alt={car.name + ' 离线海报'} />}
          {!p.stageFailed && (
            <ShowroomStage
              car={car} liveryId={p.liveryId} wrapId={p.wrapId} view={p.view} viewSeq={p.viewSeq} autoRotate={p.auto}
              onReady={(n) => { p.setTris(n); p.setLoading(null) }}
              onProgress={(v) => { p.setLoading(v); if (v === 0) { p.setShowPoster(true) } else if (v === null) { p.setShowPoster(false) } }}
              onError={(m) => { p.setStageError(m); p.setLoading(null); p.setStageFailed(true); p.setTris(null) }}
              onFail={(f) => { if (f) { p.setStageFailed(true); p.setTris(null) } }}
            />
          )}
        </div>
        {p.stageFailed && (
          <div className="stage-fail-card">
            <div className="poster-area"><img src={asset(car.poster)} alt="" /></div>
            <div><b>3D 视窗未启动，当前为静态海报</b><p>{p.stageError || '模型没有成功载入。'}</p><button onClick={() => { p.setStageFailed(false); p.setStageError(''); p.setLoading(0); p.setViewSeq((x) => x + 1); history.replaceState(null, '', location.pathname + location.search); p.go('select'); window.location.reload() }}>重新载入</button></div>
          </div>
        )}
        {(!p.stageFailed && p.loading !== null) && (
          <div className="stage-loading"><LoaderCircle size={18} className="spin" />{p.loading === 0 ? '准备视窗与光照…' : `调出 ${car.name} · ${p.loading}%`}<small>模型到了就自动换成 3D，不耽误先看海报</small></div>
        )}
        {!p.stageFailed && p.loading === null && (
          <div className="view-bar">
            {viewList.map((v) => <button key={v.id} className={cx(p.view === v.id && 'active')} onClick={() => p.setView(v.id)}>{v.name}</button>)}
            <span className="sep" />
            <button onClick={p.resetView} title="重置角度"><RotateCcw size={15} /></button>
            <button className={cx(p.auto && 'active')} onClick={() => p.setAuto(!p.auto)} title="自动环绕"><Rotate3d size={15} /><span className="auto-label">{p.auto ? '环绕中' : '环绕'}</span></button>
          </div>
        )}
        {!p.stageFailed && p.loading === null && <div className="drag-hint">拖动旋转 · 滚轮缩放 · 右键拖动可平移 <span className="hide-mobile">（Orbit）</span></div>}
      </main>

      <section className="hero-copy">
        <div className="hero-toprow"><span className="eyebrow">FIG. {car.n} <i /> {car.segment}</span><span className="micro">GARAGE 1217 <i /> LIVERY LAB</span></div>
        <div className="hero-title">
          <h1><span className="cn">{car.name}</span></h1>
          <div className="title-meta"><em>{car.en}</em><span>{car.tagline}</span></div>
        </div>
        <p className="blurb">{car.blurb}</p>
        <div className="stat-row">
          {car.stats.map((s) => <div key={s.label} className="stat"><small>{s.label}</small><b>{s.value}</b></div>)}
        </div>
        <div className="hero-actions">
          {car.playable ? (
            <>
              <button className="cta primary" onClick={() => go('drive')}><Gauge size={18} />直接去赛道<span className="cta-note">Monza 1998</span><ArrowRight size={17} /></button>
              <button className="cta ghosty" onClick={() => go('garage')}><Warehouse size={17} />进车库 · 走动 / 上车</button>
            </>
          ) : (
            <>
              <div className="static-note"><Info size={16} /><div><b>静态展车 · 这台车先不上赛道</b><span>{car.driveNote}</span></div></div>
              <button className="cta ghosty small" onClick={() => p.setCarId('huajing')}><Gauge size={16} />驾驶完整主车 · 华境 S</button>
              <button className="cta ghosty small" onClick={() => go('garage')}><Warehouse size={16} />车库（只展示华境 S）</button>
            </>
          )}
        </div>
        <div className="hero-subline"><button className="text-btn" onClick={() => p.setInfo(true)}><Info size={14} />这台车的来源、面数与限制</button><button className="text-btn" onClick={p.shareLink}><MoveUpRight size={14} />复制当前配置链接</button></div>
      </section>

      <aside className="right-rail" aria-label="车辆列表">
        <div className="rail-head"><span>选择车辆</span><small>{cars.length} 台 · 01 可驾驶</small></div>
        <div className="car-list">
          {cars.map((c) => (
            <button key={c.id} className={cx('car-row', c.id === car.id && 'active')} onClick={() => p.setCarId(c.id)}>
              <span className="row-n">{c.n}</span>
              <span className="row-thumb"><img src={asset(c.poster)} alt="" loading="lazy" /></span>
              <span className="row-copy"><b>{c.name}</b><small>{c.segment}</small></span>
              <span className={cx('row-badge', c.playable && 'live')}>{c.playable ? '可驾驶' : '静态'}</span>
            </button>
          ))}
        </div>
        <div className="rail-legend"><span><i className="lg live" />可驾驶（完整结构）</span><span><i className="lg" />静态展示（仅外观）</span></div>
      </aside>

      <div className="swatch-dock">
        <div className="dock-head">
          <div className="dock-title"><small>{isUV ? 'LIVERY ARCHIVE' : 'BAND PROJECTION'}</small><strong>{isUV ? '涂装方案' : '外观 · 通用投影试贴'}</strong></div>
          <span className="dock-count">{String(activeIdx + 1).padStart(2, '0')} <i /> {String(swatches.length).padStart(2, '0')}</span>
          <div className="dock-nav"><button onClick={() => step(-1)} aria-label="上一款"><ChevronLeft size={16} /></button><button onClick={() => step(1)} aria-label="下一款"><ChevronRight size={16} /></button></div>
        </div>
        <div className="swatch-strip">
          {swatches.map((s, i) => {
            const sel = i === activeIdx
            return (
              <button key={s.id} className={cx('swatch', sel && 'active')} onClick={() => { if (isUV) p.setLiveryId(s.id); else p.setWrapId(s.id) }}>
                <div className="swatch-img" style={{ background: s.map ? `#0c0d10 url(${asset(s.map)}) center/cover` : s.baseColor }}>
                  {s.map && <img src={asset(s.map)} alt="" loading="lazy" />}
                  {sel && <span className="swatch-check"><Check size={13} /></span>}
                </div>
                <span className="swatch-name">{s.name}</span>
                <span className="swatch-sub">{isUV ? ('code' in s ? (s as { subtitle?: string }).subtitle : '') : (s.id === 'original' ? '无叠加 · 原车材质' : (s as { subtitle?: string }).subtitle?.replace('通用投影 · ', ''))}</span>
              </button>
            )
          })}
        </div>
        {isUV ? (
          <div className="dock-foot"><span className="ok"><ShieldCheck size={13} />真实 UV · 与 1216 模型逐一对应</span><span>切换即时生效 · 当前 <b>{activeSwatch?.name}</b>{activeSwatch?.id === 'BASE' ? ' · 原厂漆不加载贴图' : ''}</span></div>
        ) : (
          <div className="dock-foot wrap-foot"><span className="ok"><Layers size={13} />通用投影预览：取原设计侧面画带，不是重画 UV；弯曲处会拉伸，边缘已柔化。</span><button onClick={() => { p.setWrapId('original'); p.flash('已切回原车漆，方便对照') }}>看原车漆</button></div>
        )}
      </div>

      {p.info && (
        <div className="info-modal" onClick={() => p.setInfo(false)}>
          <div className="info-card" onClick={(e) => e.stopPropagation()}>
            <button className="info-close" onClick={() => p.setInfo(false)}><X size={18} /></button>
            <span className="eyebrow">ASSET NOTE <i /> {car.en}</span>
            <h2>{car.name} <small>{car.en}</small></h2>
            <p className="info-lead">{car.blurb}</p>
            <div className="info-grid">
              <div><small>来源 / SOURCE</small><b>{car.origin}</b></div>
              <div><small>类型 / TYPE</small><b>{car.sourceType}</b></div>
              <div><small>版本 / TIER</small><b>{car.tier}</b></div>
              <div><small>三角面 / MEASURED</small><b>{p.tris != null && p.tris > 0 && !isUV ? p.tris.toLocaleString('en-US') : car.trisLabel}{!isUV ? '（浏览器实测）' : '（来自 1216 验收记录）'}</b></div>
              <div><small>文件 / BROWSER ASSET</small><b>{car.bytesLabel}{isUV ? ' · 另有手机版 4.27 MB' : ' · 原包已保留'}</b></div>
              <div><small>尺寸 / SIZE</small><b>{car.dims}</b></div>
              <div><small>驾驶 / PLAYABLE</small><b>{car.playable ? '可驾驶 · 四门开合 / 六座座舱' : '静态展示 · 仅外观与投影试贴'}</b></div>
              <div><small>处理 / PIPELINE</small><b>{car.playable ? '沿用 1216 的 Meshopt 压缩 GLB，未改动模型' : 'GLB + Meshopt + WebP，内嵌贴图；未进一步减面；仅去除动画与多余节点'}</b></div>
            </div>
            <div className="info-note"><b>地图与声音的边界</b><span>赛道是 Monza 1998 的下载模型，仅用于原型驾驶；路径为近似，不是真实走线。发动机声为浏览器实时合成，不是实录。素材权利由使用者负责；本页不宣称已取得公开授权。</span></div>
            <div className="info-actions"><button onClick={() => p.setInfo(false)}>知道了</button></div>
          </div>
        </div>
      )}
    </div>
  )
}
