import { compressPhoto } from './share'

// 离线礼物：把小屋本身连同祝福、照片和音乐打包成一个 HTML 文件。
// 收礼人双击即可在浏览器里打开，不依赖服务器或网络存储。
export const GIFT_ELEMENT_ID = 'lantern-gift'
const MAX_AUDIO_BYTES = 6 * 1024 * 1024
const MAX_PHOTOS = 8

export function readEmbeddedGift() {
  const element = document.getElementById(GIFT_ELEMENT_ID)
  if (!element) return null
  try {
    const data = JSON.parse(element.textContent)
    return data && data.v === 1 ? data : null
  } catch {
    return null
  }
}

function toDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function inlineUrls(css, base) {
  const urls = new Set()
  for (const match of css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) if (!match[2].startsWith('data:')) urls.add(match[2])
  for (const url of urls) {
    try {
      const response = await fetch(new URL(url, base))
      if (!response.ok) continue
      css = css.split(url).join(await toDataURL(await response.blob()))
    } catch {}
  }
  return css
}

// 单文件版直接读取内联脚本；Vite 构建版读取打包后的 JS/CSS（需 inlineDynamicImports）
async function appSource() {
  const script = document.querySelector('script[data-lantern-app]')
  const style = document.querySelector('style[data-lantern-style]')
  if (script) return { js: script.textContent, css: style?.textContent || '' }
  if (location.protocol === 'file:') throw new Error('unsupported')
  const external = document.querySelector('script[type="module"][src]')
  if (!external || /\/src\/main\.jsx/.test(external.getAttribute('src'))) throw new Error('dev-mode')
  const response = await fetch(external.src)
  if (!response.ok) throw new Error('fetch-failed')
  const js = await response.text()
  let css = ''
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    const sheet = await fetch(link.href)
    if (sheet.ok) css += await inlineUrls(await sheet.text(), link.href)
  }
  return { js, css }
}

const escapeHtml = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]))

export async function exportGiftFile({ to, from, message, lamp, snow, removed, photos, audioFile, fallbackAudio, onProgress }) {
  const { js, css } = await appSource()
  const payload = { v: 1, to, from, message, lamp, snow, removed, photos: [], audio: '', audioName: '' }
  const uploads = photos.filter(item => item.blob).slice(0, MAX_PHOTOS)
  for (let index = 0; index < uploads.length; index++) {
    onProgress?.(`正在压缩照片 ${index + 1}/${uploads.length}`)
    payload.photos.push({ name: uploads[index].name || '照片', data: await compressPhoto(uploads[index].blob, 1280, .8) })
  }
  if (audioFile) {
    if (audioFile.size > MAX_AUDIO_BYTES) throw new Error('audio-too-large')
    onProgress?.('正在装入音乐')
    payload.audio = await toDataURL(audioFile)
    payload.audioName = audioFile.name
  } else if (fallbackAudio && !fallbackAudio.startsWith('data:')) {
    // 内联在脚本里的默认曲会随小屋本体一起带走，不必重复装入
    try {
      const response = await fetch(fallbackAudio)
      if (response.ok) {
        payload.audio = await toDataURL(await response.blob())
        payload.audioName = 'Silent Night · Music Box'
      }
    } catch {}
  }
  onProgress?.('正在封装小屋')
  const json = JSON.stringify(payload).replace(/</g, '\\u003c')
  const title = `${to ? to + '，' : ''}有一盏灯为你留着 · 极光留灯屋`
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#07111d">
<meta name="description" content="外面很冷，这里有一盏为你留的灯。">
<title>${escapeHtml(title)}</title>
<style data-lantern-style>${css}</style>
</head>
<body>
<div id="root"></div>
<script type="application/json" id="${GIFT_ELEMENT_ID}">${json}</script>
<script type="module" data-lantern-app>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`
  const blob = new Blob([html], { type: 'text/html' })
  const name = `给${(to || '你').replace(/[\\/:*?"<>|]/g, '')}的极光留灯屋.html`
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return { name, size: blob.size, photos: payload.photos.length, audio: Boolean(payload.audio) }
}
