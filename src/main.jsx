import { useEffect, useId, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Aperture, ArrowUp, Armchair, AppWindow, BedSingle, Camera, Flame, Check, DoorClosed, DoorOpen, CircleHelp, Clapperboard, Copy, Download, Eye, EyeOff, Gift, Hand, ImagePlus, Images,
  Link2, Loader2, Mail, Music2, Pause, PenLine, Play, RotateCcw, Share2, Sparkles, Star, Trash2, Upload, X,
} from 'lucide-react'
import { dateCountdown, defaultPhotos, localRead, localWrite, photoStorage } from './data'
import { chime, defaultTrack, fallbackTrack, useSound } from './sound'
import { HandController } from './hand'
import { Intro } from './intro'
import { createShareLink, loadGift, loadGiftAudio } from './share'
import { exportGiftFile, readEmbeddedGift } from './gift-file'
import { makePostcard } from './postcard'
import './styles.css'

const params = new URLSearchParams(location.search)
const lite = params.has('lite')
const makeMode = params.has('make')
const emptyHand = { x: .5, y: .5, present: false, gesture: 'idle' }
const DEFAULT_MESSAGE = '今年辛苦了。窗台上的灯我一直留着，外面再冷，回来就有暖和的地方。圣诞快乐。'
const storageKeys = { draft: 'lantern-house:draft', removed: 'ct_removed_defaults', legacyName: 'aurora-noel:name', legacyMessage: 'aurora-noel:message' }
const lamps = [
  { id: 'amber', name: '琥珀', color: '#ffb25c' },
  { id: 'berry', name: '莓果', color: '#ff7d6e' },
  { id: 'cream', name: '奶油', color: '#ffe2ae' },
]
const snowLevels = [{ name: '轻', value: .35 }, { name: '中', value: .7 }, { name: '大', value: 1 }]
const SECRETS = [
  { id: 'lantern', name: '窗台的灯', hint: '右侧窗台上，点亮它' },
  { id: 'letter', name: '桌上的信', hint: '扶手椅旁的小圆桌' },
  { id: 'fire', name: '壁炉', hint: '拨一拨火' },
  { id: 'tree', name: '小圣诞树', hint: '点一下换一种灯光' },
  { id: 'musicbox', name: '八音盒', hint: '右前方矮柜上' },
  { id: 'skylight', name: '玻璃天窗', hint: '屋顶的那扇窗' },
  { id: 'pine', name: '门外的松树', hint: '屋子左后方，摇一摇' },
  { id: 'photo', name: '墙上的照片', hint: '点一张看看' },
  { id: 'frost', name: '窗上的霜', hint: '窗玻璃靠上的地方，哈口气' },
  { id: 'clock', name: '老挂钟', hint: '壁炉上方的石墙上' },
  { id: 'starlamp', name: '纸星星灯', hint: '屋顶下挂着，进屋抬头看更清楚' },
  { id: 'icicles', name: '屋檐下的冰柱', hint: '敲一敲，会响' },
  { id: 'armchair', name: '扶手椅', hint: '坐进去看看门外' },
  { id: 'gifts', name: '树下的礼物', hint: '最上面那个红盒子' },
  { id: 'calendar', name: '降临历', hint: '后墙照片下面，今天这一格' },
  { id: 'attic', name: '阁楼', hint: '屋里那架木梯，爬上去' },
  { id: 'starjar', name: '星星罐', hint: '阁楼圆窗下面' },
]
const cnNumber = n => n <= 10 ? '零一二三四五六七八九十'[n] : n < 20 ? '十' + '零一二三四五六七八九'[n - 10] : String(n)
let sceneModule
const loadScene = () => sceneModule ??= import('./scene')

function initialDraft() {
  const saved = localRead(storageKeys.draft, null)
  if (saved) return { to: '', from: '', message: DEFAULT_MESSAGE, lamp: 'amber', snow: 1, ...saved }
  return { to: localRead(storageKeys.legacyName, ''), from: '', message: DEFAULT_MESSAGE, lamp: 'amber', snow: 1 }
}
const clean = text => String(text || '').trim().replace(/[ \t]+/g, ' ')

function FileButton({ accept, multiple, onFiles, children, className = '' }) {
  const input = useRef(null)
  return <>
    <button type="button" className={'secondary ' + className} onClick={() => input.current?.click()}>{children}</button>
    <input tabIndex={-1} hidden type="file" ref={input} accept={accept} multiple={multiple} onChange={event => {
      onFiles(Array.from(event.target.files ?? []))
      event.target.value = ''
    }} />
  </>
}

const titles = { make: '定制这份礼物', gallery: '墙上的照片', help: '小屋里的秘密', postcard: '寄一张明信片' }
function Panel({ kind, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return <dialog className="panel" ref={ref} aria-labelledby="panel-title"
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="panel-inner">
      <header className="panel-heading">
        <h2 id="panel-title">{titles[kind]}</h2>
        <button type="button" className="icon-button" aria-label="关闭面板" onClick={close}><X size={19} /></button>
      </header>
      <div className="panel-content">{children}</div>
    </div>
  </dialog>
}

function Countdown() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(timer)
  }, [])
  const { festive, values } = dateCountdown(now)
  return <span className="countdown-chip">{festive ? '今天是圣诞节' : values[0] ? `距圣诞 ${values[0]} 天` : '圣诞就在今晚'}</span>
}

function MakeForm({ draft, setDraft, uploads, removed, sound, openGallery, onPreview }) {
  const id = useId()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const set = (key, value) => setDraft(current => ({ ...current, [key]: value }))
  const payload = () => ({ ...draft, to: clean(draft.to), from: clean(draft.from), message: clean(draft.message) || DEFAULT_MESSAGE })
  async function download() {
    setBusy('file'); setNotice('')
    try {
      const result = await exportGiftFile({
        ...payload(), removed, photos: uploads, audioFile: sound.file, fallbackAudio: fallbackTrack,
        onProgress: text => setNotice(text),
      })
      setNotice(`已生成「${result.name}」（${(result.size / 1024 / 1024).toFixed(1)} MB，${result.photos} 张照片${result.audio ? '，含音乐' : ''}）。把这个文件发给对方，用浏览器打开就能看到。`)
    } catch (error) {
      const messages = {
        'dev-mode': '开发模式下无法打包。请先运行 pnpm build && pnpm preview，或直接使用单文件版。',
        unsupported: '当前打开方式无法读取小屋本体，请换用网页版或单文件版。',
        'audio-too-large': '音乐超过 6MB，请换一首小一点的。',
      }
      setNotice(messages[error.message] || '打包失败，请重试。')
    } finally { setBusy('') }
  }
  async function share() {
    setBusy('link'); setNotice(''); setLink('')
    const data = payload()
    try {
      const result = await createShareLink({
        name: data.to, from: data.from, lamp: data.lamp, snow: data.snow, message: data.message, removed, photos: uploads,
        audioFile: sound.file, onProgress: (i, n) => setNotice(`正在压缩照片 ${i}/${n}`), onAudioProgress: text => setNotice(text),
      })
      setLink(result.url)
      setNotice('链接 30 天内有效。')
    } catch (error) {
      const messages = {
        unavailable: '分享服务未启用（需要部署到 Cloudflare Pages 或 Netlify）。可以改用上面的「下载礼物文件」。',
        network: '网络连接失败，请稍后重试。', 'photo-too-large': '有照片体积过大，请换一张。',
        'too-large': '照片总大小超出限制，请减少照片。', 'audio-too-large': '音乐超过 5MB，无法同步。',
      }
      setNotice(messages[error.message] || '生成失败，请稍后重试。')
    } finally { setBusy('') }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1600) }
    catch { setNotice('复制失败，请手动选中链接。') }
  }
  return <div className="make-form">
    <section className="panel-section">
      <div className="field-row">
        <label htmlFor={id + 'to'}>送给</label>
        <input id={id + 'to'} className="text-field" value={draft.to} maxLength={16} placeholder="TA 的名字" autoComplete="off" onChange={e => set('to', e.target.value)} />
      </div>
      <div className="field-row">
        <label htmlFor={id + 'from'}>署名</label>
        <input id={id + 'from'} className="text-field" value={draft.from} maxLength={16} placeholder="你的名字" autoComplete="off" onChange={e => set('from', e.target.value)} />
      </div>
      <label className="field-label" htmlFor={id + 'msg'}>信里的话 <small>{draft.message.length}/200</small></label>
      <textarea id={id + 'msg'} className="text-field" rows={5} maxLength={200} value={draft.message} onChange={e => set('message', e.target.value)} />
      <p className="field-note">这封信会放在扶手椅旁的小圆桌上，对方点亮窗台的灯后才会看到。</p>
    </section>
    <section className="panel-section">
      <h3>窗台那盏灯的灯色</h3>
      <div className="swatches">
        {lamps.map(lamp => <button key={lamp.id} type="button" aria-pressed={draft.lamp === lamp.id} onClick={() => set('lamp', lamp.id)}>
          <i style={{ '--swatch': lamp.color }} />{lamp.name}
        </button>)}
      </div>
      <h3 className="field-gap">窗外的雪</h3>
      <div className="segmented three">
        {snowLevels.map((level, index) => <button key={level.name} type="button" aria-pressed={draft.snow === index} onClick={() => set('snow', index)}>{level.name}</button>)}
      </div>
    </section>
    <section className="panel-section">
      <h3>照片与音乐</h3>
      <div className="track">
        <button type="button" className="track-play" data-sound-toggle aria-label={sound.playing ? '暂停音乐' : '播放音乐'} onClick={sound.toggle}>
          {sound.playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <div className="track-meta"><span>八音盒里的曲子</span><strong title={sound.title}>{sound.title}</strong></div>
      </div>
      <div className="button-row">
        <FileButton accept="audio/*" onFiles={files => sound.upload(files[0])}><Upload size={15} /> 换一首</FileButton>
        <button type="button" className="secondary" onClick={openGallery}><Images size={15} /> 墙上的照片（{uploads.length}）</button>
      </div>
    </section>
    <section className="panel-section">
      <h3>送出去</h3>
      <button type="button" className="primary wide" onClick={download} disabled={Boolean(busy)}>
        {busy === 'file' ? <Loader2 className="spin" size={16} /> : <Download size={16} />}下载礼物文件（推荐）
      </button>
      <p className="field-note">生成一个 .html 文件，照片、信和音乐都在里面。发给对方后用浏览器打开即可，不需要服务器。</p>
      <div className="button-row">
        <button type="button" className="secondary" onClick={share} disabled={Boolean(busy)}>
          {busy === 'link' ? <Loader2 className="spin" size={15} /> : <Link2 size={15} />}生成分享链接
        </button>
        <button type="button" className="secondary" onClick={onPreview}><Eye size={15} /> 以收礼人身份预览</button>
      </div>
      {link && <div className="share-result">
        <input readOnly value={link} onFocus={e => e.target.select()} aria-label="分享链接" />
        <button type="button" className="secondary" onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? '已复制' : '复制'}</button>
      </div>}
      {notice && <p className="notice" role="status">{notice}</p>}
    </section>
  </div>
}

function Gallery({ items, upload, remove, notice, readOnly }) {
  return <div className="gallery-panel">
    <p>{readOnly ? '这些是对方挂在小屋墙上的照片。' : '照片会挂到小屋的墙上（最多 8 张），只保存在当前浏览器，送出时才会打包。'}</p>
    {!readOnly && <FileButton accept="image/jpeg,image/png,image/webp" multiple onFiles={upload}><ImagePlus size={16} /> 添加照片</FileButton>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="gallery-grid">
      {items.map((item, index) => <figure className="gallery-tile" key={item.id} data-off={index >= 8}>
        <img src={item.url} alt={item.name} loading="lazy" />
        {!readOnly && <button type="button" className="remove-photo" aria-label={'删除 ' + item.name} onClick={() => remove(item)}><Trash2 size={15} /></button>}
      </figure>)}
    </div>
    {!items.length && <p className="gallery-empty">还没有照片。</p>}
  </div>
}

function Help({ found, tracking, toggleHand, cameraStatus }) {
  return <div className="help-list">
    <section className="panel-section">
      <p className="field-note">每发现一处，路边木牌的铜牌上就会亮起一颗星。{cnNumber(SECRETS.length)}颗都亮起时，极光会有一点不一样。</p>
      <ul className="secret-list">
        {SECRETS.map(secret => <li key={secret.id} data-found={found.has(secret.id)}>
          <Star size={15} /><strong>{found.has(secret.id) ? secret.name : '？？？'}</strong><span>{secret.hint}</span>
        </li>)}
      </ul>
    </section>
    <section className="panel-section">
      <h3>操作</h3>
      <p>拖动旋转视角，滚轮或双指缩放；点击屋里的物件互动，按 Esc 回到全景。</p>
      <p>点亮窗台的灯以后，可以点「进屋」走进去：拖动环顾四周，滚轮拉近，底部可以换站的位置。</p>
      <p>按 H 隐藏界面，「录屏运镜」会让镜头缓慢环绕，适合录一段视频。</p>
      <button type="button" className="secondary" aria-pressed={tracking} data-camera={cameraStatus} onClick={toggleHand}>
        <Hand size={15} />{tracking ? '关闭手势' : '手势控制（实验）'}
      </button>
      <p className="field-note">开启后：食指移动光标，捏合 = 点击，张开手掌 = 摇一摇门外的松树。画面只在本地处理。</p>
      {!lite && <p className="field-note">电脑比较吃力？试试 <a href="?lite">轻量模式</a>。</p>}
    </section>
  </div>
}

function PostcardPanel({ world, gift }) {
  const [url, setUrl] = useState('')
  const [blob, setBlob] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false, objectUrl = ''
    const timer = setTimeout(async () => {
      try {
        const image = world.current.snapshot(2)
        const result = await makePostcard({ image, ...gift })
        if (cancelled) return
        objectUrl = URL.createObjectURL(result)
        setBlob(result)
        setUrl(objectUrl)
      } catch { if (!cancelled) setError('没能生成明信片，请再试一次。') }
    }, 120)
    return () => { cancelled = true; clearTimeout(timer); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [])
  async function share() {
    const file = new File([blob], '极光留灯屋.jpg', { type: 'image/jpeg' })
    try { await navigator.share({ files: [file], title: '极光留灯屋', text: '外面很冷，这里有一盏为你留的灯。' }) } catch {}
  }
  return <div className="postcard-panel">
    <p className="field-note">按当前视角拍一张，适合发朋友圈或打印。先调好角度、点亮灯再拍效果最好。</p>
    {url ? <img className="postcard-preview" src={url} alt="明信片预览" /> : <div className="postcard-preview is-loading">{error || <Loader2 className="spin" />}</div>}
    <div className="button-row">
      <a className={'primary' + (url ? '' : ' disabled')} href={url || undefined} download="极光留灯屋-明信片.jpg"><Download size={15} />保存图片</a>
      {url && navigator.canShare?.({ files: [new File([blob], 'a.jpg', { type: 'image/jpeg' })] }) && <button type="button" className="secondary" onClick={share}><Share2 size={15} />分享</button>}
    </div>
  </div>
}

function Letter({ to, from, message, onClose, gift, onMake }) {
  const ref = useRef(null)
  useEffect(() => { ref.current?.focus() }, [])
  return <div className="letter-layer" role="dialog" aria-modal="true" aria-label="信" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <article className="letter" tabIndex={-1} ref={ref}>
      <div className="letter-seal" aria-hidden="true" />
      <p className="letter-to">{to ? `${to}：` : '你好：'}</p>
      <p className="letter-body">{message}</p>
      <p className="letter-from">{from ? `—— ${from}` : '—— 一个记挂你的人'}</p>
      <p className="letter-ps">外面很冷，这里有一盏为你留的灯。</p>
      <div className="letter-actions">
        <button type="button" className="secondary" onClick={onClose}>把信放回桌上</button>
        {gift && <button type="button" className="primary" onClick={onMake}><Gift size={15} />我也为谁留一盏灯</button>}
      </div>
    </article>
  </div>
}

function App() {
  const embedded = useRef(makeMode ? null : readEmbeddedGift()).current
  const [intro, setIntro] = useState(true)
  const [revealing, setRevealing] = useState(false)
  const [draft, setDraftState] = useState(initialDraft)
  const [gift, setGift] = useState(() => embedded ? {
    to: embedded.to || '', from: embedded.from || '', message: embedded.message || DEFAULT_MESSAGE,
    lamp: embedded.lamp || 'amber', snow: Number.isInteger(embedded.snow) ? embedded.snow : 1,
    removed: Array.isArray(embedded.removed) ? embedded.removed : [],
    photos: (embedded.photos || []).map((photo, index) => ({ id: 'gift-' + index, name: photo.name || '照片', url: photo.data, gift: true })),
  } : null)
  const [giftState, setGiftState] = useState(embedded ? 'ready' : 'idle')
  const [panel, setPanel] = useState(null)
  const [letterOpen, setLetterOpen] = useState(false)
  const [letterRead, setLetterRead] = useState(false)
  const [lit, setLit] = useState(false)
  const [found, setFound] = useState(() => new Set())
  const [toast, setToast] = useState(null)
  const [focused, setFocused] = useState(null)
  const [inside, setInside] = useState(null)
  const [hidden, setHidden] = useState(false)
  const [cinema, setCinema] = useState(false)
  const [finale, setFinale] = useState(false)
  const [tracking, setTracking] = useState(false)
  const [cameraStatus, setCameraStatus] = useState('off')
  const [error, setError] = useState(false)
  const [defaults] = useState(defaultPhotos)
  const [removed, setRemoved] = useState(() => localRead(storageKeys.removed, []))
  const [uploads, setUploads] = useState([])
  const [notice, setNotice] = useState('')
  const [session, setSession] = useState(0)
  const view = useRef(null), world = useRef(null), hand = useRef(emptyHand), audio = useRef(0), photoUrls = useRef(new Set())
  const tipRef = useRef(null), beaconRef = useRef(null), toastTimer = useRef(0)
  const sound = useSound(audio)
  const giftActive = Boolean(gift)
  const active = giftActive ? gift : draft
  const activeRemoved = giftActive ? gift.removed : removed
  const photos = [...(giftActive ? gift.photos : uploads), ...defaults.filter(item => !activeRemoved.includes(item.id))]
  const latest = useRef(null)
  latest.current = { photos, active, sound, found, lit, giftActive, letterRead }

  function setDraft(update) {
    setDraftState(current => {
      const next = typeof update === 'function' ? update(current) : update
      localWrite(storageKeys.draft, next)
      return next
    })
  }
  function say(text, ms = 3600) {
    clearTimeout(toastTimer.current)
    setToast({ text, key: Date.now() })
    toastTimer.current = setTimeout(() => setToast(null), ms)
  }

  useEffect(() => { loadScene().catch(() => {}) }, [])

  // 本地相册（沿用 IndexedDB 存储）
  useEffect(() => {
    let cancelled = false
    photoStorage('getAll').then(items => {
      if (cancelled) return
      setUploads(items.map(item => {
        const url = URL.createObjectURL(item.blob)
        photoUrls.current.add(url)
        return { ...item, url }
      }))
    }).catch(() => {})
    return () => {
      cancelled = true
      for (const url of photoUrls.current) URL.revokeObjectURL(url)
      photoUrls.current.clear()
    }
  }, [])

  // 内嵌礼物的音乐
  useEffect(() => {
    if (embedded?.audio) sound.setSource(embedded.audio, embedded.audioName || '对方选的曲子', false)
  }, [])

  // 分享链接礼物
  useEffect(() => {
    const id = params.get('gift')
    if (!id || embedded || makeMode) return
    let cancelled = false
    setGiftState('loading')
    loadGift(id).then(data => {
      if (cancelled) return
      setGift({
        to: data.name || '', from: data.from || '', message: data.message || DEFAULT_MESSAGE,
        lamp: data.lamp || 'amber', snow: Number.isInteger(data.snow) ? data.snow : 1,
        removed: Array.isArray(data.removed) ? data.removed : [],
        photos: (data.photos || []).map((photo, index) => ({ id: 'gift-' + index, name: photo.name || '照片', url: photo.data, gift: true })),
      })
      setGiftState('ready')
      if (data.hasAudio) loadGiftAudio(id).then(blob => {
        if (!cancelled) sound.setSource(URL.createObjectURL(blob), data.audioName || '对方选的曲子')
      }).catch(() => {})
    }).catch(failure => { if (!cancelled) setGiftState(failure.message === 'expired' ? 'expired' : 'error') })
    return () => { cancelled = true }
  }, [])

  // 创建 3D 世界
  useEffect(() => {
    if (!revealing) return
    let cancelled = false
    loadScene().then(({ createWorld }) => {
      if (cancelled) return
      world.current = createWorld(view.current, {
        lite, hand, audio, overlay: { tip: tipRef.current, beacon: beaconRef.current },
        onEvent: (type, payload) => handleEvent(type, payload),
      })
      window.__lanternWorld = world.current
      const state = latest.current
      world.current.setPhotos(state.photos)
      applyLook()
      applyBeacon()
    }).catch(failure => {
      if (cancelled) return
      console.error(failure)
      setError(true)
    })
    return () => { cancelled = true; world.current?.dispose(); world.current = null }
  }, [revealing, session])

  function handleEvent(type, payload) {
    const state = latest.current
    const log = window.__lanternLog ??= []
    log.push([type, payload])
    if (log.length > 60) log.shift()
    if (type === 'discover') {
      setFound(current => {
        if (current.has(payload)) return current
        const next = new Set(current)
        next.add(payload)
        chime(next.size - 1)
        return next
      })
    } else if (type === 'toast') say(payload)
    else if (type === 'sleigh') { chime(4); setTimeout(() => chime(6), 240); setTimeout(() => chime(5), 480) }
    else if (type === 'inside') setInside(payload)
    else if (type === 'chimes') {
      if (payload.kind === 'bell') for (let i = 0; i < payload.count; i++) setTimeout(() => chime(0, 392, 3.2), 2300 + i * 650)
      else if (payload.kind === 'handbell') for (let i = 0; i < payload.count; i++) setTimeout(() => chime(0, i % 2 ? 1397 : 1760, 2.2), i * 170)
      else {
        const steps = [0, 2, 4, 7, 9]
        for (let i = 0; i < payload.count; i++) setTimeout(() => chime(0, 1047 * 2 ** ((steps[i % 5] + 12 * Math.floor(i / 5)) / 12) * .5, 1.1), i * 90)
      }
    }
    else if (type === 'letter') { setLetterOpen(true); setLetterRead(true) }
    else if (type === 'music') state.sound.toggle()
    else if (type === 'focus') setFocused(payload)
    else if (type === 'lit') {
      setLit(true)
      setTimeout(() => say(state.giftActive
        ? `${state.active.from || 'TA'} 在扶手椅旁的小圆桌上，给你留了一封信。`
        : '屋里暖起来了。小圆桌上有一封信，屋里还藏着几处小秘密。', 4200), 3800)
    }
  }

  function applyLook() {
    const w = world.current
    if (!w) return
    const state = latest.current
    const to = clean(state.active.to)
    w.setLamp(state.active.lamp)
    w.setSnow(snowLevels[state.active.snow ?? 1]?.value ?? .7)
    w.setPlaque({ title: to ? `给 ${to}` : '极光留灯屋', subtitle: '外面很冷，这里有一盏为你留的灯', stars: state.found.size, name: to })
    w.setMusic(state.sound.playing)
  }
  useEffect(applyLook, [active.to, active.lamp, active.snow, found, sound.playing])
  useEffect(() => { world.current?.setPhotos(photos) }, [defaults, removed, uploads, gift])
  function applyBeacon() {
    const w = world.current
    if (!w) return
    const { lit: isLit, letterRead: read } = latest.current
    w.setBeacon(!isLit ? 'lantern' : !read ? 'letter' : null)
    w.setLetterHint(isLit && !read)
  }
  useEffect(applyBeacon, [lit, letterRead])
  useEffect(() => {
    if (found.size === SECRETS.length && !finale) {
      world.current?.finale()
      // 先回到全景，让极光与流星完整入画，再弹出终章卡片
      setTimeout(() => world.current?.exitFocus(), 2600)
      setTimeout(() => setFinale(true), 4600)
    }
  }, [found])
  useEffect(() => { world.current?.setCinema(cinema) }, [cinema])
  useEffect(() => {
    if (revealing && !intro) setTimeout(() => { if (!latest.current.lit) say('先点亮窗台上的那盏灯。', 4200) }, 1600)
  }, [intro, revealing, session])
  useEffect(() => {
    const key = event => {
      if (event.target.closest?.('input,textarea')) return
      if (event.key === 'h' || event.key === 'H') { setHidden(value => !value); setCinema(false) }
      if (event.key === 'Escape') { setLetterOpen(false); setCinema(false) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  async function uploadPhotos(files) {
    const valid = files.filter(file => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name)))
    if (!valid.length) { if (files.length) setNotice('请选择 JPG、PNG 或 WEBP 格式的照片。'); return }
    const results = await Promise.all(valid.map(async file => {
      const preview = URL.createObjectURL(file)
      try { const image = new Image(); image.src = preview; await image.decode() }
      catch { URL.revokeObjectURL(preview); return null }
      const record = { id: crypto.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2), name: file.name, blob: file }
      let persisted = true
      try { await photoStorage('put', record) } catch { persisted = false }
      photoUrls.current.add(preview)
      return { ...record, url: preview, persisted }
    }))
    const pictures = results.filter(Boolean)
    setUploads(current => [...current, ...pictures])
    setNotice(pictures.length !== files.length ? '部分文件无法作为照片读取。' : pictures.some(item => !item.persisted) ? '浏览器未能保存部分照片，刷新后可能丢失。' : '')
  }
  async function deletePhoto(item) {
    if (item.default) {
      setRemoved(current => { const next = [...current, item.id]; localWrite(storageKeys.removed, next); return next })
      return
    }
    if (item.persisted !== false) {
      try { await photoStorage('delete', item.id) } catch { setNotice('照片未能删除，请重试。'); return }
    }
    setUploads(current => current.filter(photo => photo.id !== item.id))
    photoUrls.current.delete(item.url)
    URL.revokeObjectURL(item.url)
  }
  function resetJourney() {
    setFound(new Set()); setLit(false); setLetterRead(false); setLetterOpen(false); setFinale(false); setFocused(null)
    setCinema(false); setHidden(false); setPanel(null)
    setRevealing(false); setIntro(true); setSession(value => value + 1)
  }
  function previewAsReceiver() {
    setGift({
      ...draft, to: clean(draft.to), from: clean(draft.from), message: clean(draft.message) || DEFAULT_MESSAGE,
      removed, photos: uploads, preview: true,
    })
    resetJourney()
  }
  function exitPreview() { setGift(null); resetJourney() }
  function makeOwn() {
    if (gift?.preview) { exitPreview(); setTimeout(() => setPanel('make'), 50); return }
    location.assign(location.pathname + '?make')
  }
  function toggleHand() { setCameraStatus(tracking ? 'off' : 'loading'); setTracking(!tracking) }

  const showUi = revealing && !hidden && !cinema
  const letter = { to: clean(active.to), from: clean(active.from), message: clean(active.message) || DEFAULT_MESSAGE }
  return <div className="app" data-lite={lite} onPointerDownCapture={event => {
    if (!event.target.closest('[data-sound-toggle]')) sound.unlock()
  }}>
    <audio ref={sound.element} src={defaultTrack} crossOrigin="anonymous" preload="auto" loop />
    <div className="world" ref={view} />
    <div className="scene-vignette" aria-hidden="true" />
    <div className="scene-tip" ref={tipRef} data-show="false" aria-hidden="true" />
    <div className="beacon" ref={beaconRef} data-show="false" aria-hidden="true"><span /></div>
    {revealing && <>
      {showUi && <>
        <header className="topbar">
          <div className="brand">
            <span className="brand-lamp" aria-hidden="true" />
            <div><strong>极光留灯屋</strong><small>外面很冷，这里有一盏为你留的灯。</small></div>
          </div>
          <div className="top-actions">
            {giftActive && <span className="gift-chip"><Gift size={13} />{gift.preview ? '预览中 · ' : ''}来自 {gift.from || '朋友'} 的礼物</span>}
            {giftState === 'loading' && <span className="gift-chip">正在取回礼物…</span>}
            {(giftState === 'error' || giftState === 'expired') && <span className="gift-chip is-error">{giftState === 'expired' ? '这份礼物已过期' : '礼物链接已失效'}</span>}
            <Countdown />
            <button type="button" className="star-meter" onClick={() => setPanel('help')} aria-label={`已发现 ${found.size} / ${SECRETS.length} 处秘密`}>
              {SECRETS.map(secret => <i key={secret.id} data-on={found.has(secret.id)} />)}
              <span>{found.size}/{SECRETS.length}</span>
            </button>
            <button type="button" className="icon-button" data-sound-toggle aria-label={sound.playing ? '暂停音乐' : '播放音乐'} aria-pressed={sound.playing} onClick={sound.toggle}>
              {sound.playing ? <Pause size={17} /> : <Music2 size={18} />}
            </button>
          </div>
        </header>
        {inside ? <nav className="dock inside-bar" aria-label="屋里">
          <span className="inside-hint">拖动环顾 · 滚轮拉近 · 点物件互动</span>
          {[['door', DoorOpen, '门口'], ['hearth', Flame, '壁炉边'], ['chair', Armchair, '扶手椅'], ['attic', BedSingle, '阁楼'], ['window', AppWindow, '窗边'], ['up', ArrowUp, '抬头看']].map(([id, Icon, label]) =>
            <button key={id} type="button" aria-pressed={inside === id} onClick={() => world.current?.setSpot(id)}><Icon size={17} /><span>{label}</span></button>)}
          <button type="button" className="dock-primary" onClick={() => world.current?.exitInside()}><DoorClosed size={17} /><span>出门</span></button>
        </nav> : <nav className="dock" aria-label="小屋工具">
          {giftActive
            ? <button type="button" className="dock-primary" onClick={makeOwn}><Gift size={18} /><span>{gift.preview ? '回去继续编辑' : '我也送一份'}</span></button>
            : <button type="button" className="dock-primary" onClick={() => setPanel('make')}><PenLine size={18} /><span>定制并送出</span></button>}
          <button type="button" onClick={() => world.current?.enterInside('door')} disabled={!lit} title={lit ? '走进屋里看看' : '先点亮窗台的灯'}><DoorOpen size={18} /><span>进屋</span></button>
          <button type="button" onClick={() => setPanel('gallery')}><Images size={18} /><span>照片</span></button>
          <button type="button" onClick={() => setLetterOpen(true)} disabled={!lit}><Mail size={18} /><span>信</span></button>
          <button type="button" onClick={() => setPanel('postcard')}><Camera size={18} /><span>明信片</span></button>
          <button type="button" onClick={() => setCinema(true)}><Clapperboard size={18} /><span>录屏运镜</span></button>
          <button type="button" onClick={() => setHidden(true)}><EyeOff size={18} /><span>纯净画面</span></button>
          <button type="button" onClick={() => setPanel('help')}><CircleHelp size={18} /><span>秘密</span></button>
        </nav>}
        {focused && !inside && <button type="button" className="back-view" onClick={() => world.current?.exitFocus()}><RotateCcw size={14} />回到全景 <kbd>Esc</kbd></button>}
      </>}
      {(hidden || cinema) && <button type="button" className="restore" onClick={() => { setHidden(false); setCinema(false) }}><Eye size={14} />显示界面 <kbd>H</kbd></button>}
      {toast && !cinema && <div className="toast" key={toast.key} role="status">{toast.text}</div>}
      {tracking && <HandController currentHand={hand} onStatus={setCameraStatus} />}
      {error && <div className="world-error" role="alert"><Aperture size={21} /> 当前设备无法打开 3D 场景，请检查浏览器的 WebGL 支持。<a href="?lite">试试轻量模式</a></div>}
      {letterOpen && <Letter {...letter} gift={giftActive} onMake={makeOwn} onClose={() => { setLetterOpen(false); world.current?.exitFocus() }} />}
      {finale && <div className="finale" role="dialog" aria-label="八颗星都亮了">
        <div className="finale-card">
          <div className="finale-stars" aria-hidden="true">{SECRETS.map(secret => <Star key={secret.id} size={14} />)}</div>
          <h2>{cnNumber(SECRETS.length)}颗星都亮了</h2>
          <p>小屋里的秘密都被你找到了。{giftActive ? `${gift.from || 'TA'} 会很高兴的。` : '现在，把它送给那个人吧。'}</p>
          <div className="button-row">
            <button type="button" className="secondary" onClick={() => { setFinale(false); setPanel('postcard') }}><Camera size={15} />拍一张明信片</button>
            {giftActive
              ? <button type="button" className="primary" onClick={makeOwn}><Gift size={15} />我也为谁留一盏灯</button>
              : <button type="button" className="primary" onClick={() => { setFinale(false); setPanel('make') }}><Sparkles size={15} />定制并送出</button>}
          </div>
          <button type="button" className="finale-close" onClick={() => setFinale(false)} aria-label="关闭"><X size={16} /></button>
        </div>
      </div>}
      {panel && <Panel key={panel} kind={panel} close={() => setPanel(null)}>
        {panel === 'make' && <MakeForm draft={draft} setDraft={setDraft} uploads={uploads} removed={removed} sound={sound}
          openGallery={() => setPanel('gallery')} onPreview={previewAsReceiver} />}
        {panel === 'gallery' && <Gallery items={photos} upload={uploadPhotos} remove={deletePhoto} notice={notice} readOnly={giftActive} />}
        {panel === 'help' && <Help found={found} tracking={tracking} toggleHand={toggleHand} cameraStatus={cameraStatus} />}
        {panel === 'postcard' && <PostcardPanel world={world} gift={letter} />}
      </Panel>}
    </>}
    {intro && <Intro key={session} to={clean(active.to)} from={clean(active.from)} gift={giftActive} blocked={sound.blocked}
      onUnlock={sound.unlock} onReveal={() => setRevealing(true)} onFinish={() => setIntro(false)} />}
  </div>
}
createRoot(document.getElementById('root')).render(<App />)
