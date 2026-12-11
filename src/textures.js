import * as T from 'three'
import { random } from './random'

// 所有纹理都由程序绘制：木纹、织物、石材、瓦片、雪面、铜牌。
// 同一张画布同时用作颜色贴图与凹凸贴图，让木、布、石、铜之间有可见的质感差别。

function surface(width, height = width) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return [canvas, canvas.getContext('2d')]
}

function textures(canvas, repeat = [1, 1], anisotropy = 8) {
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(...repeat)
  map.anisotropy = anisotropy
  const bump = new T.CanvasTexture(canvas)
  bump.wrapS = bump.wrapT = T.RepeatWrapping
  bump.repeat.set(...repeat)
  bump.anisotropy = anisotropy
  return { map, bump }
}

const rgba = (hex, alpha) => {
  const c = new T.Color(hex)
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${alpha})`
}

function roundRect(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  c.beginPath()
  c.moveTo(x + r, y)
  c.arcTo(x + w, y, x + w, y + h, r)
  c.arcTo(x + w, y + h, x, y + h, r)
  c.arcTo(x, y + h, x, y, r)
  c.arcTo(x, y, x + w, y, r)
  c.closePath()
}

export function woodTexture({
  base = '#7a5032', dark = '#3b2214', light = '#b98a5c', seed = 11, lines = 220,
  planks = 0, knots = 3, size = 512, repeat = [1, 1], wave = 1,
} = {}) {
  const [canvas, c] = surface(size)
  const r = random(seed)
  c.fillStyle = base
  c.fillRect(0, 0, size, size)
  if (planks) {
    for (let i = 0; i < planks; i++) {
      c.fillStyle = r() < .5 ? rgba(dark, .05 + r() * .14) : rgba(light, .04 + r() * .12)
      c.fillRect(0, i * size / planks, size, size / planks)
    }
  }
  for (let i = 0; i < lines; i++) {
    const y0 = r() * size
    const amp = (1 + r() * 5) * wave
    const freq = .004 + r() * .012
    const phase = r() * 6.28
    c.strokeStyle = r() < .62 ? rgba(dark, .05 + r() * .2) : rgba(light, .04 + r() * .16)
    c.lineWidth = .4 + Math.pow(r(), 2) * 2.6
    c.beginPath()
    for (let x = -8; x <= size + 8; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase * 2) * amp * .3
      x < 0 ? c.moveTo(x, y) : c.lineTo(x, y)
    }
    c.stroke()
  }
  for (let k = 0; k < knots; k++) {
    const x = r() * size, y = r() * size, rx = 6 + r() * 12, ry = rx * (.35 + r() * .2)
    for (let ring = 5; ring > 0; ring--) {
      c.strokeStyle = rgba(dark, .12 + ring * .04)
      c.lineWidth = 1.2
      c.beginPath()
      c.ellipse(x, y, rx * ring / 3, ry * ring / 3, 0, 0, Math.PI * 2)
      c.stroke()
    }
    c.fillStyle = rgba(dark, .55)
    c.beginPath(); c.ellipse(x, y, rx * .35, ry * .35, 0, 0, Math.PI * 2); c.fill()
  }
  if (planks) {
    for (let i = 0; i <= planks; i++) {
      const y = Math.round(i * size / planks)
      c.fillStyle = rgba('#1a0f08', .75)
      c.fillRect(0, y - 1.5, size, 3)
      c.fillStyle = rgba(light, .22)
      c.fillRect(0, y + 1.5, size, 1)
      const offset = (i % 2 ? .27 : .71) * size
      c.fillStyle = rgba('#1a0f08', .55)
      c.fillRect(offset, y, 2, size / planks)
    }
  }
  return textures(canvas, repeat)
}

export function plaidTexture({ base = '#7d2433', stripe = '#2b4a3a', line = '#e8c98e', repeat = [1, 1], seed = 3 } = {}) {
  const size = 256
  const [canvas, c] = surface(size)
  const r = random(seed)
  c.fillStyle = base
  c.fillRect(0, 0, size, size)
  const bands = [[0, 46, stripe, .72], [46, 10, '#151515', .4], [120, 30, stripe, .55], [176, 4, line, .8], [212, 18, '#1c1c1c', .35]]
  for (const [p, w, color, a] of bands) {
    c.fillStyle = rgba(color, a)
    c.fillRect(p, 0, w, size)
    c.fillRect(0, p, size, w)
  }
  for (let y = 0; y < size; y += 2) {
    for (let x = (y / 2) % 4; x < size; x += 4) {
      c.fillStyle = r() < .5 ? 'rgba(0,0,0,.16)' : 'rgba(255,240,210,.07)'
      c.fillRect(x, y, 2, 1)
    }
  }
  return textures(canvas, repeat, 4)
}

export function knitTexture({ base = '#efe4cf', shade = '#b9a98c', band = 'rgba(150,40,52,.55)', repeat = [1, 1] } = {}) {
  const size = 256
  const [canvas, c] = surface(size)
  c.fillStyle = base
  c.fillRect(0, 0, size, size)
  const cols = 16, rows = 22, cw = size / cols, rh = size / rows
  c.lineCap = 'round'
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * cw, y = j * rh
      c.strokeStyle = rgba(shade, .85)
      c.lineWidth = cw * .26
      c.beginPath(); c.moveTo(x + cw * .12, y + rh * .1); c.lineTo(x + cw * .5, y + rh * .92); c.stroke()
      c.beginPath(); c.moveTo(x + cw * .88, y + rh * .1); c.lineTo(x + cw * .5, y + rh * .92); c.stroke()
      c.strokeStyle = 'rgba(255,252,240,.55)'
      c.lineWidth = cw * .1
      c.beginPath(); c.moveTo(x + cw * .2, y + rh * .15); c.lineTo(x + cw * .48, y + rh * .75); c.stroke()
      c.beginPath(); c.moveTo(x + cw * .8, y + rh * .15); c.lineTo(x + cw * .52, y + rh * .75); c.stroke()
    }
    if (band && j % 7 === 3) {
      c.fillStyle = band
      c.fillRect(0, j * rh + rh * .2, size, rh * .6)
    }
  }
  return textures(canvas, repeat, 4)
}

export function braidTexture() {
  const size = 512
  const [canvas, c] = surface(size)
  const colors = ['#7d2b33', '#d9c6a0', '#2e4f43', '#a77a4d', '#5d1f2a', '#c9b48a']
  const center = size / 2
  c.fillStyle = '#2a1a12'
  c.fillRect(0, 0, size, size)
  for (let ring = 0; ring < 34; ring++) {
    const radius = center - ring * 7.4 - 2
    if (radius < 3) break
    const color = colors[ring % colors.length]
    const n = Math.max(8, Math.floor(radius * .7))
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2 + (ring % 2) * .08
      c.save()
      c.translate(center + Math.cos(a) * radius, center + Math.sin(a) * radius)
      c.rotate(a + .7)
      c.fillStyle = color
      c.beginPath(); c.ellipse(0, 0, 4.6, 2.8, 0, 0, Math.PI * 2); c.fill()
      c.fillStyle = 'rgba(255,255,255,.12)'
      c.beginPath(); c.ellipse(-1, -1, 2.2, 1.1, 0, 0, Math.PI * 2); c.fill()
      c.restore()
    }
  }
  const t = textures(canvas, [1, 1], 4)
  for (const tex of [t.map, t.bump]) tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  return t
}

export function stoneTexture({ seed = 7, repeat = [1, 1] } = {}) {
  const size = 512
  const [canvas, c] = surface(size)
  const r = random(seed)
  c.fillStyle = '#5b544d'
  c.fillRect(0, 0, size, size)
  const tones = ['#8d8379', '#7a7069', '#9b8f82', '#837a70', '#a49787', '#857a6f', '#93877a']
  let y = 0
  while (y < size) {
    const h = Math.min(size - y, 52 + r() * 34)
    let x = -r() * 60
    while (x < size) {
      const w = 70 + r() * 70
      const tone = tones[Math.floor(r() * tones.length)]
      const gx = x + 3, gy = y + 3, gw = w - 6, gh = h - 6
      const grad = c.createLinearGradient(gx, gy, gx + gw, gy + gh)
      grad.addColorStop(0, tone)
      grad.addColorStop(1, rgba('#4a423b', .95))
      c.fillStyle = grad
      roundRect(c, gx, gy, gw, gh, Math.min(gw, gh) * .22)
      c.fill()
      c.fillStyle = 'rgba(255,245,230,.07)'
      roundRect(c, gx + 3, gy + 3, gw * .8, gh * .25, 5)
      c.fill()
      for (let s = 0; s < 18; s++) {
        c.fillStyle = r() < .5 ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.08)'
        c.fillRect(gx + r() * gw, gy + r() * gh, 1 + r() * 2, 1 + r() * 2)
      }
      x += w
    }
    y += h
  }
  return textures(canvas, repeat, 4)
}

export function brickTexture() {
  const size = 256
  const [canvas, c] = surface(size)
  const r = random(17)
  c.fillStyle = '#2a1a14'
  c.fillRect(0, 0, size, size)
  const rows = 10, rh = size / rows, bw = size / 4
  for (let j = 0; j < rows; j++) {
    for (let i = -1; i < 5; i++) {
      const x = i * bw + (j % 2) * bw / 2
      const tone = ['#5a2c1e', '#4b2418', '#63301f', '#3f1f15'][Math.floor(r() * 4)]
      c.fillStyle = tone
      c.fillRect(x + 2, j * rh + 2, bw - 4, rh - 4)
      c.fillStyle = 'rgba(0,0,0,.35)'
      c.fillRect(x + 2, j * rh + rh * .55, bw - 4, rh * .45 - 2)
    }
  }
  return textures(canvas, [1, 1], 4)
}

export function shingleTexture({ base = '#2f4a3d', seed = 21, repeat = [1, 1] } = {}) {
  const size = 512
  const [canvas, c] = surface(size)
  const r = random(seed)
  c.fillStyle = '#121c18'
  c.fillRect(0, 0, size, size)
  const rows = 12, rh = size / rows, cols = 9, cw = size / cols
  for (let j = 0; j < rows; j++) {
    for (let i = -1; i <= cols; i++) {
      const x = i * cw + (j % 2) * cw * .5, y = j * rh
      const tone = new T.Color(base).offsetHSL((r() - .5) * .02, (r() - .5) * .1, (r() - .5) * .08)
      const grad = c.createLinearGradient(0, y, 0, y + rh)
      grad.addColorStop(0, '#' + tone.clone().multiplyScalar(.62).getHexString())
      grad.addColorStop(1, '#' + tone.getHexString())
      c.fillStyle = grad
      c.beginPath()
      c.moveTo(x + 2, y)
      c.lineTo(x + cw - 2, y)
      c.lineTo(x + cw - 2, y + rh * .72)
      c.quadraticCurveTo(x + cw / 2, y + rh * 1.12, x + 2, y + rh * .72)
      c.closePath()
      c.fill()
    }
  }
  return textures(canvas, repeat, 4)
}

export function snowTexture({ seed = 5, repeat = [1, 1] } = {}) {
  const size = 512
  const [canvas, c] = surface(size)
  const r = random(seed)
  c.fillStyle = '#e9eef6'
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) {
    const x = r() * size, y = r() * size, rad = 3 + r() * 22
    const g = c.createRadialGradient(x, y, 0, x, y, rad)
    const dark = r() < .5
    g.addColorStop(0, dark ? 'rgba(150,170,205,.13)' : 'rgba(255,255,255,.35)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  return textures(canvas, repeat, 4)
}

export function brassTexture() {
  const size = 256
  const [canvas, c] = surface(size)
  const r = random(41)
  c.fillStyle = '#8f8f8f'
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < 5000; i++) {
    const v = 95 + Math.floor(r() * 120)
    c.fillStyle = `rgba(${v},${v},${v},.2)`
    c.fillRect(0, r() * size, size, 1)
  }
  const map = new T.CanvasTexture(canvas)
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}

export function paperTexture({ base = '#f1e6cf', seed = 9 } = {}) {
  const size = 256
  const [canvas, c] = surface(size)
  const r = random(seed)
  c.fillStyle = base
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < 1600; i++) {
    c.strokeStyle = r() < .5 ? 'rgba(120,90,50,.06)' : 'rgba(255,255,255,.18)'
    c.lineWidth = .6
    const x = r() * size, y = r() * size, a = r() * 6.28, l = 2 + r() * 8
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke()
  }
  return textures(canvas, [1, 1], 4)
}

export function needleTexture() {
  const size = 256
  const [canvas, c] = surface(size)
  const r = random(77)
  c.fillStyle = '#244a35'
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < 2600; i++) {
    const x = r() * size, y = r() * size
    c.strokeStyle = ['#173826', '#2e5d43', '#3d7253', '#1d4430', '#5b8a6a'][Math.floor(r() * 5)]
    c.lineWidth = .8 + r() * 1.2
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - .5) * 7, y + 5 + r() * 8); c.stroke()
  }
  return textures(canvas, [3, 2], 4)
}

export function radialTexture(stops, size = 256) {
  const [canvas, c] = surface(size)
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [at, color] of stops) g.addColorStop(at, color)
  c.fillStyle = g
  c.fillRect(0, 0, size, size)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function frostTexture() {
  const size = 256
  const [canvas, c] = surface(size)
  const r = random(63)
  const g = c.createRadialGradient(size / 2, size / 2, size * .22, size / 2, size / 2, size * .74)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(1, 'rgba(235,244,255,.8)')
  c.fillStyle = g
  c.fillRect(0, 0, size, size)
  c.strokeStyle = 'rgba(255,255,255,.55)'
  c.lineWidth = .7
  for (let i = 0; i < 70; i++) {
    const edge = r() * 4 | 0
    let x = edge === 0 ? 0 : edge === 1 ? size : r() * size
    let y = edge === 2 ? 0 : edge === 3 ? size : r() * size
    let a = Math.atan2(size / 2 - y, size / 2 - x) + (r() - .5)
    c.beginPath(); c.moveTo(x, y)
    for (let s = 0; s < 6; s++) {
      x += Math.cos(a) * (5 + r() * 9); y += Math.sin(a) * (5 + r() * 9); a += (r() - .5) * .9
      c.lineTo(x, y)
    }
    c.stroke()
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function plaqueCanvas() {
  return surface(1024, 256)[0]
}

function star(c, x, y, outer, inner) {
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? inner : outer
    const a = -Math.PI / 2 + i * Math.PI / 5
    const px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius
    i ? c.lineTo(px, py) : c.moveTo(px, py)
  }
  c.closePath()
}

const plaqueFont = '"Noto Serif SC","Songti SC","STSong","SimSun",serif'

// 路边木牌上的铜牌：刻字 + 十七颗星位
export function drawPlaque(canvas, { title, subtitle, stars = 0, total = 17 }) {
  const c = canvas.getContext('2d')
  const w = canvas.width, h = canvas.height
  const g = c.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#a87a35')
  g.addColorStop(.45, '#e2bd75')
  g.addColorStop(.55, '#d3a962')
  g.addColorStop(1, '#8f652c')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  const r = random(301)
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = r() < .5 ? 'rgba(90,60,20,.08)' : 'rgba(255,240,200,.08)'
    c.fillRect(0, r() * h, w, 1)
  }
  c.strokeStyle = 'rgba(80,52,18,.7)'
  c.lineWidth = 5
  c.strokeRect(14, 14, w - 28, h - 28)
  c.strokeStyle = 'rgba(255,236,190,.45)'
  c.lineWidth = 2
  c.strokeRect(24, 24, w - 48, h - 48)
  const engrave = (text, font, y) => {
    c.font = font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = 'rgba(255,240,205,.55)'
    c.fillText(text, w / 2 + 1.5, y + 2)
    c.fillStyle = 'rgba(58,34,10,.92)'
    c.fillText(text, w / 2, y)
  }
  engrave(title, `600 74px ${plaqueFont}`, 84)
  engrave(subtitle, `500 32px ${plaqueFont}`, 148)
  const gap = Math.min(58, 900 / total), start = w / 2 - gap * (total - 1) / 2
  for (let i = 0; i < total; i++) {
    const lit = i < stars
    star(c, start + gap * i, 204, 15, 6.4)
    c.fillStyle = lit ? '#fff1c0' : 'rgba(70,44,14,.75)'
    c.fill()
  }
}

export function drawPlaqueGlow(canvas, { stars = 0, total = 17 }) {
  const c = canvas.getContext('2d')
  c.fillStyle = '#000'
  c.fillRect(0, 0, canvas.width, canvas.height)
  const gap = Math.min(58, 900 / total), start = canvas.width / 2 - gap * (total - 1) / 2
  for (let i = 0; i < stars; i++) {
    star(c, start + gap * i, 204, 17, 7.5)
    c.fillStyle = '#ffcf7a'
    c.fill()
  }
}
