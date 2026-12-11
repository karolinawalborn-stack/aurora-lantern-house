import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { random } from './random'
import {
  woodTexture, plaidTexture, knitTexture, braidTexture, stoneTexture, shingleTexture, brickTexture,
  snowTexture, paperTexture, needleTexture, radialTexture, frostTexture,
} from './textures'
import { makePoints } from './tree'

// 微缩小屋：剖面构图（正面墙体去掉），坐标以地板上表面为 y=0。
export const HOUSE = { W: 3, D: 2, H: 1.32, T: .1, RISE: 1.02, OVER: .2, FRONT: .16, BACK: .12 }
const { W, D, H, RISE, OVER, FRONT, BACK } = HOUSE
const WALL = HOUSE.T
const TAU = Math.PI * 2
const SLOPE = Math.atan2(RISE, W / 2)

export const lampColors = { amber: '#ffb25c', berry: '#ff7d6e', cream: '#ffe2ae' }

const flameVertex = `
  varying vec2 vUv;
  void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`
const flameFragment = `
  uniform float time; uniform float power; uniform float seed; uniform vec3 tint;
  varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){
    float t=time*1.7+seed*10.;
    float x=(vUv.x-.5)*2., y=vUv.y;
    float turb=n(vec2(x*2.4+seed,y*4.-t*2.3))*.55+n(vec2(x*5.3,y*8.-t*3.6))*.3;
    float width=(1.-y)*(.5+.4*power)+.04;
    float shape=1.-smoothstep(width*.45,width,abs(x+(turb-.45)*.55*y));
    float height=1.-smoothstep(.3+.48*power,.98,y+turb*.28);
    float a=shape*height*smoothstep(0.,.07,y)*clamp(power*1.4,0.,1.);
    vec3 col=mix(tint*vec3(.95,.3,.06),vec3(1.,.66,.26),smoothstep(.2,.9,a)*(1.-y*.6));
    col=mix(col,vec3(1.,.86,.55),pow(a,4.)*.35*(1.-y));
    if(a<.01)discard;
    gl_FragColor=vec4(col*a*(.42+power*.26),a*.85);
  }
`
const wispFragment = `
  uniform float time; uniform float amount; uniform float seed;
  varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){
    float y=vUv.y, t=time*.45+seed*7.;
    float x=vUv.x-.5+sin(y*5.+t*2.)*.12*y+(n(vec2(y*3.,t))-.5)*.18*y;
    float a=exp(-x*x*90./(.25+y))*smoothstep(0.,.2,y)*(1.-smoothstep(.55,1.,y));
    a*=.55+.45*n(vec2(vUv.x*4.,y*6.-t*2.));
    gl_FragColor=vec4(vec3(1.,.97,.92),a*amount*.42);
  }
`

function flameMaterial(seed, tint = '#ffffff') {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, power: { value: .2 }, seed: { value: seed }, tint: { value: new T.Color(tint) } },
    vertexShader: flameVertex, fragmentShader: flameFragment,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false,
  })
}
function wispMaterial(seed) {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, amount: { value: 0 }, seed: { value: seed } },
    vertexShader: flameVertex, fragmentShader: wispFragment,
    transparent: true, depthWrite: false, side: T.DoubleSide,
  })
}

export function makeCabin({ lite = false } = {}) {
  const root = new T.Group()
  root.name = 'cabin'
  const disposables = new Set()
  const keep = item => { disposables.add(item); return item }
  const geoCache = new Map()
  const rbox = (w, h, d, r = .014, seg = 2) => {
    const key = [w, h, d, r, seg].map(v => (+v).toFixed(4)).join()
    if (!geoCache.has(key)) {
      const radius = Math.max(.0008, Math.min(r, w / 2 - .0005, h / 2 - .0005, d / 2 - .0005))
      geoCache.set(key, keep(new RoundedBoxGeometry(w, h, d, seg, radius)))
    }
    return geoCache.get(key)
  }
  const mesh = (geo, mat, cast = true) => {
    const m = new T.Mesh(geo, mat)
    m.castShadow = cast
    m.receiveShadow = true
    return m
  }
  // 石材等需要统一尺度的材质：按盒子在小屋中的位置投影 UV，石块大小处处一致
  const boxUV = (geo, scale, ox, oy, oz) => {
    const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + ox, y = p.getY(i) + oy, z = p.getZ(i) + oz
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
      if (ax >= ay && ax >= az) uv.setXY(i, z * scale, y * scale)
      else if (ay >= az) uv.setXY(i, x * scale, z * scale)
      else uv.setXY(i, x * scale, y * scale)
    }
    return g
  }
  const block = (parent, w, h, d, mat, x, y, z, { r = .014, rx = 0, ry = 0, rz = 0, cast = true } = {}) => {
    const scale = mat.userData.worldUV
    const m = mesh(scale ? keep(boxUV(rbox(w, h, d, r), scale, x, y, z)) : rbox(w, h, d, r), mat, cast)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    parent.add(m)
    return m
  }
  const standard = options => keep(new T.MeshStandardMaterial(options))

  // ---------- 材质 ----------
  const pineTex = woodTexture({ base: '#9c7656', dark: '#4f3523', light: '#d2b08a', seed: 12, lines: 240, knots: 5, repeat: [1.4, .35] })
  const pineMaps = [0, .31, .67].map(offset => {
    const map = pineTex.map.clone(); map.offset.y = offset; map.needsUpdate = true
    return keep(map)
  })
  const pine = ['#c2a68c', '#b39a82', '#c8ad92'].map((color, i) => standard({
    color, map: pineMaps[i], bumpMap: pineTex.bump, bumpScale: 1.2, roughness: .78,
  }))
  const beamTex = woodTexture({ base: '#5c3a22', dark: '#2a160b', light: '#8d5f3a', seed: 33, lines: 200, knots: 2, repeat: [2, .5] })
  const beam = standard({ color: '#8d6343', map: beamTex.map, bumpMap: beamTex.bump, bumpScale: 1.5, roughness: .72 })
  const floorTex = woodTexture({ base: '#8a5a37', dark: '#40230f', light: '#c48e5c', seed: 51, lines: 300, planks: 9, knots: 4, repeat: [1, 1] })
  const floor = standard({ color: '#b07f55', map: floorTex.map, bumpMap: floorTex.bump, bumpScale: 2, roughness: .62 })
  const darkWoodTex = woodTexture({ base: '#4b2d1a', dark: '#1e0f07', light: '#7a4c2c', seed: 71, lines: 260, knots: 1, repeat: [1, 1] })
  const darkWood = standard({ color: '#7a5238', map: darkWoodTex.map, bumpMap: darkWoodTex.bump, bumpScale: 1, roughness: .5 })
  const creamPaint = standard({ color: '#eadfc6', roughness: .55, map: pineMaps[1], bumpMap: pineTex.bump, bumpScale: .4 })
  const stoneTex = stoneTexture({ seed: 9, repeat: [1, 1] })
  const stone = standard({ color: '#d6cdc2', map: stoneTex.map, bumpMap: stoneTex.bump, bumpScale: 2.2, roughness: .93 })
  stone.userData.worldUV = 1.75
  const brickTex = brickTexture()
  const firebox = standard({
    color: '#d0a090', map: brickTex.map, bumpMap: brickTex.bump, bumpScale: 2, roughness: .95,
    emissive: '#ff6a24', emissiveMap: radialTexture([[0, '#ffffff'], [.45, '#7a5040'], [1, '#000000']]), emissiveIntensity: 0,
  })
  const soot = standard({ color: '#14100d', roughness: 1 })
  const shingleTex = shingleTexture({ base: '#33523f', repeat: [2.2, 2.4] })
  const shingle = standard({ color: '#9fb5a4', map: shingleTex.map, bumpMap: shingleTex.bump, bumpScale: 3, roughness: .86 })
  const snowTex = snowTexture({ repeat: [2, 2] })
  const snow = standard({ color: '#d2dcea', map: snowTex.map, bumpMap: snowTex.bump, bumpScale: 2.5, roughness: .9 })
  const brass = standard({ color: '#d6aa5e', metalness: 1, roughness: .3 })
  const brassDark = standard({ color: '#a9813f', metalness: 1, roughness: .42 })
  const plaid = plaidTexture({ base: '#7a2232', stripe: '#24443a', repeat: [2, 2] })
  const plaidMat = standard({ color: '#ffffff', map: plaid.map, bumpMap: plaid.bump, bumpScale: 2.2, roughness: .95 })
  const knit = knitTexture({ repeat: [2.5, 2] })
  const knitMat = standard({ color: '#ffffff', map: knit.map, bumpMap: knit.bump, bumpScale: 4, roughness: 1 })
  const knitGreen = knitTexture({ base: '#4c7a62', shade: '#2c4c3d', band: 'rgba(240,226,196,.6)', repeat: [2, 2] })
  const knitGreenMat = standard({ color: '#ffffff', map: knitGreen.map, bumpMap: knitGreen.bump, bumpScale: 4, roughness: 1 })
  const braid = braidTexture()
  const rugMat = standard({ color: '#ffffff', map: braid.map, bumpMap: braid.bump, bumpScale: 3, roughness: 1 })
  const paper = paperTexture()
  const paperMat = standard({ color: '#f5ead3', map: paper.map, roughness: .9, emissive: '#ffcc88', emissiveIntensity: 0 })
  const berry = standard({ color: '#9e1f33', roughness: .38 })
  const berryGloss = keep(new T.MeshPhysicalMaterial({ color: '#b3263b', roughness: .25, clearcoat: .8, clearcoatRoughness: .15 }))
  const sealMat = standard({ color: '#8c1c2c', roughness: .45, emissive: '#ff5a5a', emissiveIntensity: 0 })
  const cream = standard({ color: '#efe1c2', roughness: .7 })
  const candle = standard({ color: '#f4e7cc', roughness: .55, emissive: '#ffb366', emissiveIntensity: 0 })
  const needleTex = needleTexture()
  const needles = standard({ color: '#c3dccb', map: needleTex.map, bumpMap: needleTex.bump, bumpScale: 3, roughness: .82 })
  const bark = standard({ color: '#4a3020', roughness: .95, map: beamTex.map })
  const ceramic = keep(new T.MeshPhysicalMaterial({ color: '#2e5a48', roughness: .22, clearcoat: 1, clearcoatRoughness: .08 }))
  const cocoa = standard({ color: '#3b2216', roughness: .35 })
  const wire = standard({ color: '#1c1a16', roughness: .6 })
  const glowWhite = keep(new T.MeshBasicMaterial({ color: '#fff1d2', toneMapped: false }))
  const frost = keep(frostTexture())
  const windowGlass = standard({
    color: '#b7cfe2', map: frost, transparent: true, opacity: .62, roughness: .12, metalness: 0,
    emissive: '#ffb060', emissiveIntensity: 0, depthWrite: false,
  })
  const skyGlass = keep(new T.MeshPhysicalMaterial({
    color: '#cfe6ff', transparent: true, opacity: .16, roughness: .04, metalness: 0,
    clearcoat: 1, clearcoatRoughness: .02, depthWrite: false, side: T.DoubleSide,
  }))
  const lanternGlass = keep(new T.MeshPhysicalMaterial({
    color: lampColors.amber, transparent: true, opacity: .32, roughness: .08, metalness: 0,
    emissive: lampColors.amber, emissiveIntensity: 0, depthWrite: false, side: T.DoubleSide,
  }))
  const halo = keep(radialTexture([[0, 'rgba(255,214,150,1)'], [.18, 'rgba(255,170,90,.55)'], [.5, 'rgba(255,140,60,.12)'], [1, 'rgba(255,120,40,0)']]))
  const spillTex = keep(radialTexture([[0, 'rgba(255,190,110,.9)'], [.35, 'rgba(255,160,80,.35)'], [1, 'rgba(255,140,60,0)']]))
  const blobTex = keep(radialTexture([[0, 'rgba(0,0,0,.7)'], [.55, 'rgba(0,0,0,.28)'], [1, 'rgba(0,0,0,0)']]))
  const blobMat = keep(new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: .8, polygonOffset: true, polygonOffsetFactor: -2 }))
  const blob = (parent, x, z, sx, sz, y = .002) => {
    const m = new T.Mesh(keep(new T.PlaneGeometry(1, 1)), blobMat)
    m.rotation.x = -Math.PI / 2
    m.position.set(x, y, z)
    m.scale.set(sx, sz, 1)
    m.renderOrder = 1
    parent.add(m)
    return m
  }

  const interactables = []
  const hitMat = keep(new T.MeshBasicMaterial({ visible: false }))
  // hit：放大点击区域的隐形碰撞盒 [宽, 高, 深, x, y, z]
  const register = (id, object, label, focus, hit) => {
    if (hit) {
      const proxy = new T.Mesh(keep(new T.BoxGeometry(hit[0], hit[1], hit[2])), hitMat)
      proxy.position.set(hit[3], hit[4], hit[5])
      object.add(proxy)
    }
    object.traverse(child => { child.userData.interactId = id })
    interactables.push({ id, object, label, focus })
  }

  // ---------- 地基、地板、门廊 ----------
  block(root, W + .22, .3, D + .2, stone, 0, -.17, 0, { r: .03 })
  block(root, W - .02, .045, D - .02, floor, 0, -.0225, 0, { r: .008 })
  block(root, .9, .07, .28, beam, .05, -.2, D / 2 + .2, { r: .02 })
  block(root, .78, .06, .2, beam, .05, -.27, D / 2 + .42, { r: .02 })

  // ---------- 墙体：带倒角的横向木板 ----------
  const boards = 8, bh = H / boards
  for (let i = 0; i < boards; i++) {
    const y = i * bh + bh / 2
    const mat = pine[i % 3]
    block(root, W, bh - .007, WALL, mat, 0, y, -D / 2 + WALL / 2, { r: .02 })
    block(root, WALL, bh - .007, D - WALL, pine[(i + 1) % 3], -W / 2 + WALL / 2, y, WALL / 2, { r: .02 })
    // 右墙留出窗洞：第 3–6 块板分成前后两段
    if (i >= 3 && i <= 6) {
      const z0 = -D / 2 + WALL, z1 = -.36, z2 = .36, z3 = D / 2
      block(root, WALL, bh - .007, z1 - z0, pine[(i + 2) % 3], W / 2 - WALL / 2, y, (z0 + z1) / 2, { r: .02 })
      block(root, WALL, bh - .007, z3 - z2, pine[(i + 2) % 3], W / 2 - WALL / 2, y, (z2 + z3) / 2, { r: .02 })
    } else {
      block(root, WALL, bh - .007, D - WALL, pine[(i + 2) % 3], W / 2 - WALL / 2, y, WALL / 2, { r: .02 })
    }
  }
  // 后山墙
  {
    const shape = new T.Shape()
    shape.moveTo(-W / 2, 0); shape.lineTo(W / 2, 0); shape.lineTo(0, RISE); shape.closePath()
    const map = pineTex.map.clone(); map.repeat.set(.4, .9); map.needsUpdate = true; keep(map)
    const gableMat = standard({ color: '#b9997c', map, bumpMap: pineTex.bump, bumpScale: 1, roughness: .8 })
    const gable = mesh(keep(new T.ExtrudeGeometry(shape, { depth: WALL, bevelEnabled: false })), gableMat)
    gable.position.set(0, H, -D / 2)
    root.add(gable)
    for (let k = 1; k < 6; k++) {
      const y = k * RISE / 6, half = W / 2 * (1 - y / RISE)
      block(root, half * 2 - .04, .012, .01, beam, 0, H + y, -D / 2 + WALL + .004, { r: .004, cast: false })
    }
  }
  // 角柱、前檐梁、墙顶压梁
  for (const sx of [-1, 1]) {
    block(root, .13, H + .02, .13, beam, sx * (W / 2 - .065), H / 2, D / 2 - .065, { r: .022 })
    block(root, .13, H, .13, beam, sx * (W / 2 - .065), H / 2, -D / 2 + .065, { r: .022 })
    block(root, .16, .09, D + .02, beam, sx * (W / 2 - .07), H + .03, 0, { r: .02 })
  }
  block(root, W + .04, .11, .14, beam, 0, H - .03, D / 2 - .07, { r: .022 })
  // 踢脚线
  block(root, W - WALL * 2, .05, .025, darkWood, 0, .025, -D / 2 + WALL + .012, { r: .008 })

  // ---------- 窗（右墙）----------
  const windowGroup = new T.Group()
  root.add(windowGroup)
  const wy0 = 3 * bh, wy1 = 7 * bh, wz = .36, wx = W / 2 - WALL / 2
  block(windowGroup, WALL + .05, .05, wz * 2 + .08, creamPaint, wx, wy0 + .02, 0, { r: .012 })
  block(windowGroup, WALL + .05, .05, wz * 2 + .08, creamPaint, wx, wy1 - .02, 0, { r: .012 })
  for (const s of [-1, 1]) block(windowGroup, WALL + .05, wy1 - wy0, .05, creamPaint, wx, (wy0 + wy1) / 2, s * (wz - .02), { r: .012 })
  block(windowGroup, .03, wy1 - wy0 - .06, .024, creamPaint, wx, (wy0 + wy1) / 2, 0, { r: .006 })
  block(windowGroup, .03, .024, wz * 2 - .06, creamPaint, wx, (wy0 + wy1) / 2, 0, { r: .006 })
  const pane = new T.Mesh(keep(new T.PlaneGeometry(wz * 2 - .06, wy1 - wy0 - .06)), windowGlass)
  pane.rotation.y = -Math.PI / 2
  pane.position.set(wx + .01, (wy0 + wy1) / 2, 0)
  windowGroup.add(pane)
  // ---------- 窗上的霜：哈一口气，用指尖写下对方的名字和一颗心 ----------
  const frostCanvas = document.createElement('canvas'), frostBase = document.createElement('canvas')
  const nameMask = document.createElement('canvas'), heartMask = document.createElement('canvas')
  for (const c of [frostCanvas, frostBase, nameMask, heartMask]) c.width = c.height = 512
  const fc = frostCanvas.getContext('2d')
  {
    const c = frostBase.getContext('2d'), r = random(77)
    const g = c.createRadialGradient(256, 256, 60, 256, 256, 380)
    g.addColorStop(0, 'rgba(160,178,204,.86)'); g.addColorStop(1, 'rgba(196,211,232,.96)')
    c.fillStyle = g; c.fillRect(0, 0, 512, 512)
    c.strokeStyle = 'rgba(225,235,250,.45)'; c.lineWidth = 1
    for (let i = 0; i < 220; i++) {
      let x = r() * 512, y = r() * 512, a = r() * TAU
      c.beginPath(); c.moveTo(x, y)
      for (let s = 0; s < 5; s++) { x += Math.cos(a) * (4 + r() * 10); y += Math.sin(a) * (4 + r() * 10); a += (r() - .5) * 1.2; c.lineTo(x, y) }
      c.stroke()
    }
    for (let i = 0; i < 1800; i++) { c.fillStyle = `rgba(255,255,255,${r() * .25})`; c.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2) }
  }
  fc.drawImage(frostBase, 0, 0)
  const frostMap = keep(new T.CanvasTexture(frostCanvas))
  frostMap.colorSpace = T.SRGBColorSpace
  windowGlass.map = frostMap
  windowGlass.opacity = .96
  windowGlass.needsUpdate = true
  let frostText = '', frostPending = false, frostT = -1, frostTick = 0, drips = []
  const frostFont = '"Noto Serif SC","Songti SC","STSong","SimSun",serif'
  // 窗上有十字窗棂（画布 x=256、y=256 处），名字按窗格排：前半在左上格、后半在右上格，心形在右下格
  const inkCanvas = document.createElement('canvas')
  inkCanvas.width = inkCanvas.height = 512
  const ic = inkCanvas.getContext('2d')
  function drawFrostMasks() {
    const text = [...(frostText || '圣诞快乐')]
    const left = text.slice(0, Math.ceil(text.length / 2)).join(''), right = text.slice(Math.ceil(text.length / 2)).join('')
    const c = nameMask.getContext('2d')
    c.clearRect(0, 0, 512, 512)
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000'; c.strokeStyle = '#000'
    c.lineJoin = 'round'
    let size = 132
    c.font = `800 ${size}px ${frostFont}`
    const widest = Math.max(c.measureText(left).width, right ? c.measureText(right).width : 0)
    if (widest > 210) { size = Math.max(34, Math.floor(size * 210 / widest)); c.font = `800 ${size}px ${frostFont}` }
    c.lineWidth = Math.max(4, size * .07)
    for (const [str, cx] of [[left, right ? 128 : 256], [right, 384]]) {
      if (!str) continue
      c.fillText(str, cx, 132); c.strokeText(str, cx, 132)
    }
    const h = heartMask.getContext('2d'), hx = 384, hy = 372, s = 66
    h.clearRect(0, 0, 512, 512)
    h.beginPath(); h.moveTo(hx, hy + s * .9)
    h.bezierCurveTo(hx - s * 1.3, hy + s * .1, hx - s * .75, hy - s * .85, hx, hy - s * .3)
    h.bezierCurveTo(hx + s * .75, hy - s * .85, hx + s * 1.3, hy + s * .1, hx, hy + s * .9)
    h.lineWidth = 28; h.lineJoin = 'round'; h.strokeStyle = '#000'; h.stroke()
    const dr = random(91)
    const bottom = 132 + size * .42
    drips = Array.from({ length: 7 }, (_, i) => {
      const inLeft = i % 2 === 0 || !right
      const base = inLeft ? (right ? 128 : 256) : 384
      return { x: base + (dr() - .5) * Math.min(200, size * Math.max(1, (inLeft ? left : right).length)), y: bottom, len: 22 + dr() * 70, speed: 7 + dr() * 10 }
    })
  }
  drawFrostMasks()
  function paintFrost(time) {
    const e = time - frostT, p = Math.min(1, e / 2.4)
    // 1. 墨迹层：手指抹过的地方
    ic.globalCompositeOperation = 'source-over'
    ic.clearRect(0, 0, 512, 512)
    const pn = Math.min(1, p / .7), ph = Math.max(0, (p - .7) / .3)
    ic.save(); ic.beginPath(); ic.rect(0, 0, pn * 512, 250); ic.clip(); ic.drawImage(nameMask, 0, 0); ic.restore()
    if (ph > 0) { ic.save(); ic.beginPath(); ic.rect(0, 262, 512, ph * 200 + 30); ic.clip(); ic.drawImage(heartMask, 0, 0); ic.restore() }
    const age = e - 2.4
    if (age > 0) {
      ic.lineCap = 'round'; ic.lineWidth = 6; ic.strokeStyle = '#000'
      for (const d of drips) { ic.beginPath(); ic.moveTo(d.x, d.y); ic.lineTo(d.x, Math.min(250, d.y + Math.min(d.len, age * d.speed))); ic.stroke() }
    }
    // 抹开的玻璃透出外面的夜色：深蓝、略带一点室内暖光
    ic.globalCompositeOperation = 'source-in'
    const g = ic.createLinearGradient(0, 0, 0, 512)
    g.addColorStop(0, '#16263a'); g.addColorStop(.6, '#1d2a3c'); g.addColorStop(1, '#2b2a33')
    ic.fillStyle = g
    ic.fillRect(0, 0, 512, 512)
    // 2. 合成：霜 → 抹痕边缘的湿润晕 → 清晰的深色笔画
    fc.globalCompositeOperation = 'source-over'
    fc.clearRect(0, 0, 512, 512)
    fc.drawImage(frostBase, 0, 0)
    fc.save(); fc.filter = 'blur(7px)'; fc.globalAlpha = .45; fc.drawImage(inkCanvas, 0, 0); fc.restore()
    fc.globalAlpha = .94
    fc.drawImage(inkCanvas, 0, 0)
    fc.globalAlpha = 1
    const refill = (e - 26) / 12
    if (refill > 0) { fc.globalAlpha = Math.min(1, refill); fc.drawImage(frostBase, 0, 0); fc.globalAlpha = 1; if (refill >= 1) frostT = -1 }
    frostMap.needsUpdate = true
  }
  register('frost', pane, '窗上的霜 · 哈口气', { dir: [-1, .08, .35], dist: 2.3, fov: 20, at: [W / 2 - .05, .86, 0] })
  // 窗台（向室内伸出）与窗外积雪
  block(windowGroup, .2, .036, wz * 2 + .2, darkWood, W / 2 - WALL - .08, wy0 + .018, 0, { r: .01 })
  block(windowGroup, .1, .03, wz * 2 + .06, snow, W / 2 + .03, wy0 + .02, 0, { r: .014 })
  const sillTop = wy0 + .036

  // ---------- 屋顶：左坡覆雪，右坡开玻璃天窗 ----------
  const roofL = (W / 2 + OVER) / Math.cos(SLOPE)
  const depth = D + FRONT + BACK
  const zc = (FRONT - BACK) / 2
  let skylightFrame = null
  function slope(side) {
    const g = new T.Group()
    g.position.set(0, H + RISE, zc)
    g.rotation.z = side > 0 ? -SLOPE : Math.PI + SLOPE
    if (side < 0) g.scale.y = -1
    root.add(g)
    const piece = (x0, x1, z0, z1, snowy) => {
      const lx = (x0 + x1) / 2, lz = (z0 + z1) / 2, sx = x1 - x0, sz = z1 - z0
      block(g, sx, .032, sz, pine[1], lx, .016, lz, { r: .008 })
      block(g, sx, .055, sz, shingle, lx, .06, lz, { r: .012 })
      if (snowy) block(g, sx - .02, .05, sz - .03, snow, lx + .01, .105, lz, { r: .024 })
    }
    if (side > 0) {
      piece(0, roofL, -depth / 2, depth / 2, true)
      // 檐口垂雪
      block(g, .1, .06, depth - .04, snow, roofL - .02, .07, 0, { r: .028, ry: 0 })
    } else {
      const s0 = roofL * .2, s1 = roofL * .64, h0 = -.5, h1 = .52
      piece(s1, roofL, -depth / 2, depth / 2, false)
      piece(0, s0, -depth / 2, depth / 2, false)
      piece(s0, s1, h1, depth / 2, false)
      piece(s0, s1, -depth / 2, h0, false)
      block(g, roofL - s1 - .04, .04, depth - .05, snow, (s1 + roofL) / 2 + .03, .1, 0, { r: .02 })
      block(g, s0 - .06, .035, depth - .08, snow, s0 / 2, .1, 0, { r: .016 })
      // 天窗：黄铜窗框 + 玻璃
      const frame = new T.Group()
      g.add(frame)
      block(frame, s1 - s0, .05, .035, brassDark, (s0 + s1) / 2, .07, h0 + .017, { r: .01 })
      block(frame, s1 - s0, .05, .035, brassDark, (s0 + s1) / 2, .07, h1 - .017, { r: .01 })
      block(frame, .035, .05, h1 - h0, brassDark, s0 + .017, .07, (h0 + h1) / 2, { r: .01 })
      block(frame, .035, .05, h1 - h0, brassDark, s1 - .017, .07, (h0 + h1) / 2, { r: .01 })
      block(frame, .02, .035, h1 - h0, brass, (s0 + s1) / 2, .07, (h0 + h1) / 2, { r: .006 })
      const glass = new T.Mesh(keep(new T.PlaneGeometry(s1 - s0 - .05, h1 - h0 - .05)), skyGlass)
      glass.rotation.x = -Math.PI / 2
      glass.position.set((s0 + s1) / 2, .06, (h0 + h1) / 2)
      frame.add(glass)
      skylightFrame = frame
    }
    // 椽子
    for (let k = 0; k <= 5; k++) {
      const z = -depth / 2 + .04 + k * (depth - .08) / 5
      block(g, roofL, .07, .06, beam, roofL / 2, -.035, z, { r: .012 })
    }
    return g
  }
  slope(-1)
  slope(1)
  // 从屋里抬头：镜头钻到前檐下，透过天窗看外面的极光
  register('skylight', skylightFrame, '玻璃天窗 · 看极光', { dir: [.2, -1.1, 1.0], dist: 1.9, fov: 56, at: [-.6, H + RISE * .55, 0], inside: true })
  block(root, .12, .12, depth + .02, beam, 0, H + RISE - .02, zc, { r: .025 })
  block(root, .2, .09, depth + .04, snow, 0, H + RISE + .1, zc, { r: .04 })
  // 烟囱
  const chimneyX = -.75, chimneyZ = -.74
  const roofAt = x => H + RISE * (1 - Math.abs(x) / (W / 2))
  const chimneyTop = roofAt(chimneyX) + .62
  block(root, .34, .7, .34, stone, chimneyX, chimneyTop - .35, chimneyZ, { r: .02 })
  block(root, .42, .06, .42, beam, chimneyX, chimneyTop + .03, chimneyZ, { r: .015 })
  block(root, .36, .06, .36, snow, chimneyX, chimneyTop + .085, chimneyZ, { r: .03 })

  // ---------- 壁炉 ----------
  const hearth = new T.Group()
  root.add(hearth)
  const fx = -.75, backZ = -D / 2 + WALL
  block(hearth, 1.16, .05, .5, stone, fx, .025, backZ + .25, { r: .015 })
  for (const s of [-1, 1]) block(hearth, .26, .9, .34, stone, fx + s * .35, .05 + .45, backZ + .17, { r: .03 })
  block(hearth, .46, .34, .34, stone, fx, .05 + .9 - .17, backZ + .17, { r: .03 })
  block(hearth, .46, .56, .03, firebox, fx, .05 + .28, backZ + .015, { r: .005, cast: false })
  for (const s of [-1, 1]) block(hearth, .02, .5, .3, firebox, fx + s * .215, .05 + .26, backZ + .16, { r: .004, cast: false })
  block(hearth, .44, .02, .3, soot, fx, .056, backZ + .17, { r: .004, cast: false })
  const emberMat = keep(new T.MeshBasicMaterial({ color: '#ff6a2a', toneMapped: false }))
  const embers = []
  for (let k = 0; k < 9; k++) {
    const e = mesh(rbox(.03 + (k % 3) * .008, .014, .022, .004), emberMat, false)
    e.position.set(fx - .12 + k * .03, .072, backZ + .14 + (k % 2) * .06)
    e.rotation.y = k * .9
    hearth.add(e)
    embers.push(e)
  }
  block(hearth, 1.2, .07, .44, darkWood, fx, .05 + .9 + .035, backZ + .2, { r: .02 })
  block(hearth, .58, roofAt(fx) - 1.02, .22, stone, fx, 1.02 + (roofAt(fx) - 1.02) / 2, backZ + .11, { r: .02 })
  // 柴堆
  const logGeo = keep(new T.CylinderGeometry(.035, .04, .32, 10))
  for (const [x, y, z, ry] of [[-.07, .1, -.02, .25], [.07, .1, .01, -.2], [0, .16, 0, 1.45]]) {
    const log = mesh(logGeo, bark)
    log.rotation.set(0, ry, Math.PI / 2)
    log.position.set(fx + x, y, backZ + .18 + z)
    hearth.add(log)
  }
  // 铸铁柴架
  block(hearth, .34, .02, .02, wire, fx, .085, backZ + .29, { r: .005 })
  const flames = []
  for (let k = 0; k < 3; k++) {
    const m = new T.Mesh(keep(new T.PlaneGeometry(.34, .42)), keep(flameMaterial(k * 1.7 + .3)))
    m.position.set(fx + (k - 1) * .05, .07 + .21, backZ + .19)
    m.rotation.y = (k - 1) * .9
    m.renderOrder = 3
    hearth.add(m)
    flames.push(m)
  }
  const ember = new T.Mesh(keep(new T.PlaneGeometry(.5, .32)), keep(new T.MeshBasicMaterial({
    map: halo, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, color: '#ff8a40',
  })))
  ember.rotation.x = -Math.PI / 2
  ember.position.set(fx, .058, backZ + .26)
  hearth.add(ember)
  const fireLight = new T.PointLight('#ff8a3c', 0, 4.2, 2)
  fireLight.position.set(fx, .36, backZ + .46)
  root.add(fireLight)
  // 火星
  const sparkCount = 36
  const sparkGeo = keep(new T.BufferGeometry())
  const sparkPos = new Float32Array(sparkCount * 3), sparkLife = new Float32Array(sparkCount), sparkVel = new Float32Array(sparkCount * 3)
  sparkGeo.setAttribute('position', new T.BufferAttribute(sparkPos, 3))
  const sparks = new T.Points(sparkGeo, keep(new T.PointsMaterial({
    color: '#ffb35c', size: .025, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  })))
  sparks.frustumCulled = false
  hearth.add(sparks)
  sparkLife.fill(0)
  // 壁炉台：常青花环与两支烛台
  const garlandCurve = new T.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    return new T.Vector3(fx - .58 + t * 1.16, 1.0 - Math.sin(t * Math.PI * 3) ** 2 * .06 - .01, backZ + .41)
  }))
  hearth.add(mesh(keep(new T.TubeGeometry(garlandCurve, 64, .026, 7, false)), needles))
  const berryGeo = keep(new T.SphereGeometry(.013, 8, 6))
  for (let i = 0; i < 14; i++) {
    const p = garlandCurve.getPoint((i + .5) / 14)
    const b = mesh(berryGeo, berryGloss, false)
    b.position.copy(p).add(new T.Vector3(0, .01 * Math.sin(i * 3), .02))
    hearth.add(b)
  }
  const candleFlames = []
  for (const s of [-1, 1]) {
    const x = fx + s * .44, y = 1.02
    const holder = mesh(keep(new T.CylinderGeometry(.03, .045, .03, 14)), brass)
    holder.position.set(x, y + .015, backZ + .2)
    const stem = mesh(keep(new T.CylinderGeometry(.012, .018, .09, 10)), brass)
    stem.position.set(x, y + .075, backZ + .2)
    const cup = mesh(keep(new T.CylinderGeometry(.022, .014, .02, 12)), brass)
    cup.position.set(x, y + .13, backZ + .2)
    const wax = mesh(keep(new T.CylinderGeometry(.013, .013, .1, 10)), candle)
    wax.position.set(x, y + .19, backZ + .2)
    const flame = new T.Mesh(keep(new T.SphereGeometry(.009, 8, 8)), glowWhite)
    flame.scale.set(1, 2.2, 1)
    flame.position.set(x, y + .258, backZ + .2)
    hearth.add(holder, stem, cup, wax, flame)
    candleFlames.push(flame)
  }
  register('fire', hearth, '壁炉 · 拨一拨火', { dir: [.42, .22, 1], dist: 4.4, fov: 19, at: [fx, .55, backZ + .3] })

  // ---------- 小圣诞树（右后角）----------
  const tree = new T.Group()
  tree.position.set(.9, 0, -.44)
  root.add(tree)
  const crateTex = woodTexture({ base: '#9a6a42', dark: '#4a2a15', light: '#d0a070', seed: 91, lines: 160, planks: 3, repeat: [1, 1] })
  const crate = standard({ color: '#c4946a', map: crateTex.map, bumpMap: crateTex.bump, bumpScale: 2, roughness: .8 })
  block(tree, .32, .2, .32, crate, 0, .1, 0, { r: .02 })
  const trunk = mesh(keep(new T.CylinderGeometry(.032, .04, .22, 8)), bark)
  trunk.position.y = .3
  tree.add(trunk)
  // 层叠下垂的枝层：每层是一圈“枝指”，内深外浅，枝梢带一点霜
  const tiers = 7, tierStep = .1375, tierH = .36
  const tierR = k => .44 * (1 - k / tiers) + .05
  const tierY = k => .26 + k * tierStep
  const deep = new T.Color('#04100a'), mid = new T.Color('#0d2a1b'), tip = new T.Color('#1f4a33'), frostC = new T.Color('#8fa79a')
  // 枝叶几乎不反射环境光，否则会泛出一层灰白
  const boughMat = standard({ vertexColors: true, color: '#b4cbbb', bumpMap: needleTex.bump, bumpScale: 2.5, roughness: 1, envMapIntensity: .12, side: T.DoubleSide })
  for (let k = 0; k < tiers; k++) {
    const radius = tierR(k), fingers = 9 + Math.round(radius * 18)
    const geo = keep(new T.ConeGeometry(radius, tierH, fingers * 4, 5, true))
    const p = geo.attributes.position, colors = []
    const phase = k * 1.7
    const c = new T.Color()
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const t = (tierH / 2 - y) / tierH
      const a = Math.atan2(z, x)
      const finger = Math.pow(Math.abs(Math.cos(a * fingers / 2 + phase)), .7)
      const spread = 1 + .2 * finger * t + .04 * Math.sin(a * 5 + k)
      const droop = (.07 * finger + .03) * t * t
      p.setXYZ(i, x * spread, y - droop, z * spread)
      c.copy(deep).lerp(mid, Math.min(1, t * 1.3)).lerp(tip, Math.max(0, t - .55) * 2 * finger)
      if (t > .78 && finger > .85) c.lerp(frostC, .22 * (t - .78) / .22)
      colors.push(c.r, c.g, c.b)
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const cone = mesh(geo, boughMat)
    cone.position.y = tierY(k) + tierH / 2
    cone.rotation.y = k * .7
    tree.add(cone)
  }
  // 树冠外轮廓：用于把灯珠和挂饰贴在枝层表面
  const envelope = y => {
    let r = 0
    for (let k = 0; k < tiers; k++) {
      const top = tierY(k) + tierH, bottom = tierY(k)
      if (y >= bottom - .02 && y <= top) r = Math.max(r, tierR(k) * Math.min(1, (top - y) / tierH) * 1.12)
    }
    return r
  }
  const treeTop = tierY(tiers - 1) + tierH
  const starShape = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? .03 : .075, a = Math.PI / 2 + i * Math.PI / 5
    i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  starShape.closePath()
  const starMat = standard({ color: '#f3cf7d', metalness: .8, roughness: .25, emissive: '#ffc35a', emissiveIntensity: .2 })
  const topStar = mesh(keep(new T.ExtrudeGeometry(starShape, { depth: .014, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 2 })), starMat)
  topStar.position.set(0, treeTop + .05, 0)
  tree.add(topStar)
  const bulbCount = lite ? 40 : 76
  const bulbs = new T.InstancedMesh(keep(new T.SphereGeometry(.016, 10, 8)), keep(new T.MeshBasicMaterial({ toneMapped: false })), bulbCount)
  const bulbBase = []
  {
    const m = new T.Matrix4()
    for (let i = 0; i < bulbCount; i++) {
      const t = (i + .5) / bulbCount
      const y = .3 + t * (treeTop - .38)
      const a = t * TAU * 7.4
      const r = envelope(y) + .005
      m.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r)
      bulbs.setMatrixAt(i, m)
      bulbs.setColorAt(i, new T.Color('#000'))
      bulbBase.push({ t, a })
    }
  }
  // 挂饰：莓果红、黄铜金、奶油白的小玻璃球，各带一个黄铜挂帽
  const baubleCount = lite ? 14 : 24
  const baubles = new T.InstancedMesh(keep(new T.SphereGeometry(.027, 16, 12)), keep(new T.MeshPhysicalMaterial({
    color: '#ffffff', roughness: .18, metalness: .35, clearcoat: 1, clearcoatRoughness: .06,
  })), baubleCount)
  const caps = new T.InstancedMesh(keep(new T.CylinderGeometry(.008, .008, .012, 8)), brass, baubleCount)
  {
    const m = new T.Matrix4(), rng = random(313)
    const tones = ['#a3213a', '#c99a45', '#efe2c4', '#7e1a2c', '#d8b265']
    for (let i = 0; i < baubleCount; i++) {
      const y = .34 + (i + rng() * .6) / baubleCount * (treeTop - .5)
      const a = i * 2.399963 + rng() * .4
      const r = envelope(y) * .96
      m.makeTranslation(Math.cos(a) * r, y - .02, Math.sin(a) * r)
      baubles.setMatrixAt(i, m)
      baubles.setColorAt(i, new T.Color(tones[i % tones.length]))
      m.makeTranslation(Math.cos(a) * r, y + .008, Math.sin(a) * r)
      caps.setMatrixAt(i, m)
    }
    baubles.castShadow = true
  }
  tree.add(baubles, caps)
  tree.add(bulbs)
  // 复用星光粒子：小树周围的细碎星尘，终章时绽放
  const dustRng = random(901)
  const dustRows = Array.from({ length: lite ? 60 : 140 }, () => {
    const y = .3 + dustRng() * (treeTop - .2)
    const r = (.45 * (1 - (y - .26) / (treeTop - .2)) + .1) * (.7 + dustRng() * .5)
    const a = dustRng() * TAU
    const target = new T.Vector3((dustRng() - .5) * 2.4, dustRng() * 1.6 - .2, (dustRng() - .2) * 1.8)
    const tint = new T.Color(['#ffd98a', '#ffe9c4', '#ff8f8f', '#a6f0d8'][Math.floor(dustRng() * 4)]).multiplyScalar(.25 + dustRng() * .5)
    return {
      position: [Math.cos(a) * r, y, Math.sin(a) * r], drift: target.toArray(), color: tint.toArray(),
      seed: dustRng(), size: .4 + dustRng() * 1.4, kind: dustRng() > .9 ? .6 : 0,
    }
  })
  const dust = makePoints(dustRows)
  keep(dust.geometry); keep(dust.material)
  tree.add(dust)
  // 树下礼物
  const giftDefs = [[-.36, .52, .2, .14, .2, '#a3253a', '#f1d28b'], [-.02, .3, .16, .11, .16, '#2d5d4a', '#f3ead6'], [-.46, .06, .12, .18, .12, '#efe0c0', '#a3253a']]
  // 第一个红礼盒可以拆开：盒盖绕后沿掀起，里面升起一只小铜铃
  const giftGroup = new T.Group()
  tree.add(giftGroup)
  let giftLid = null, giftBell = null, giftBellHalo = null, bellY0 = 0
  giftDefs.forEach(([x, z, w, h, d, color, ribbon], gi) => {
    const boxMat = standard({ color, roughness: .55 })
    const ribbonMat = standard({ color: ribbon, roughness: .35, metalness: ribbon === '#f1d28b' ? .6 : 0 })
    const g = new T.Group()
    g.position.set(x, 0, z)
    g.rotation.y = x * 2
    giftGroup.add(g)
    const bodyH = gi === 0 ? h - .03 : h
    block(g, w, bodyH, d, boxMat, 0, bodyH / 2, 0, { r: .008 })
    block(g, w + .004, bodyH + .004, .022, ribbonMat, 0, bodyH / 2, 0, { r: .004 })
    block(g, .022, bodyH + .004, d + .004, ribbonMat, 0, bodyH / 2, 0, { r: .004 })
    let top = g, bowY = h + .012, bowZ = 0
    if (gi === 0) {
      const lid = new T.Group()
      lid.position.set(0, bodyH, -d / 2)
      g.add(lid)
      block(lid, w + .012, .032, d + .012, boxMat, 0, .016, d / 2, { r: .008 })
      block(lid, w + .016, .034, .024, ribbonMat, 0, .016, d / 2, { r: .004 })
      block(lid, .024, .034, d + .016, ribbonMat, 0, .016, d / 2, { r: .004 })
      top = lid; bowY = .046; bowZ = d / 2
      giftLid = lid
      const bell = new T.Group()
      bellY0 = bodyH - .06
      bell.position.set(0, bellY0, 0)
      g.add(bell)
      const profile = [[0, .052], [.008, .052], [.012, .046], [.016, .032], [.02, .014], [.028, .002], [.031, -.004], [0, -.004]].map(([px, py]) => new T.Vector2(px, py))
      bell.add(mesh(keep(new T.LatheGeometry(profile, 24)), brass))
      const loop = mesh(keep(new T.TorusGeometry(.008, .0025, 6, 14)), brass)
      loop.position.y = .058
      bell.add(loop)
      const clapper = mesh(keep(new T.SphereGeometry(.006, 8, 6)), brassDark)
      clapper.position.y = -.008
      bell.add(clapper)
      block(bell, .006, .03, .004, berry, 0, .075, 0, { r: .002 })
      giftBellHalo = new T.Sprite(keep(new T.SpriteMaterial({ map: halo, color: '#ffd28a', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, opacity: 0 })))
      giftBellHalo.scale.setScalar(.22)
      giftBellHalo.position.y = .025
      bell.add(giftBellHalo)
      bell.visible = false
      giftBell = bell
    }
    for (const s of [-1, 1]) {
      const bow = mesh(keep(new T.TorusGeometry(.022, .007, 6, 14)), ribbonMat)
      bow.position.set(s * .016, bowY, bowZ)
      bow.rotation.set(Math.PI / 2, s * .6, 0)
      top.add(bow)
    }
  })
  let giftOpened = false, giftLevel = 0, bellRing = 0
  blob(tree, -.1, .1, 1.05, .9)
  const treeLight = new T.PointLight('#ffc983', 0, 2.6, 2)
  treeLight.position.set(-.7, .95, .75)
  tree.add(treeLight)
  register('tree', tree, '小圣诞树 · 换一种灯光', { dir: [-.22, .18, 1], dist: 4.6, fov: 20, at: [.9, .78, -.44] })
  register('gifts', giftGroup, '树下的礼物 · 拆一个', { dir: [-.3, .32, 1], dist: 1.6, fov: 26, at: [.54, .2, .08] })

  // ---------- 扶手椅、毛毯、靠垫 ----------
  const chair = new T.Group()
  chair.position.set(-.64, 0, .56)
  chair.rotation.y = .38
  root.add(chair)
  for (const [x, z] of [[-.26, -.22], [.26, -.22], [-.26, .22], [.26, .22]]) block(chair, .05, .12, .05, darkWood, x, .06, z, { r: .012 })
  block(chair, .64, .16, .56, plaidMat, 0, .2, 0, { r: .05 })
  block(chair, .5, .09, .46, plaidMat, 0, .32, .03, { r: .04 })
  block(chair, .64, .52, .14, plaidMat, 0, .5, -.22, { r: .06, rx: -.12 })
  for (const s of [-1, 1]) block(chair, .12, .24, .58, plaidMat, s * .3, .37, .0, { r: .05 })
  block(chair, .66, .03, .26, knitMat, .02, .73, -.18, { r: .012, rx: -.25 })
  block(chair, .62, .24, .03, knitMat, .02, .6, -.29, { r: .012, rx: -.12 })
  block(chair, .28, .22, .08, knitGreenMat, -.1, .47, -.1, { r: .035, rx: -.2, rz: .12 })
  blob(chair, 0, 0, .9, .8)

  // ---------- 小圆桌、热可可、信封 ----------
  const sideTable = new T.Group()
  sideTable.position.set(-.08, 0, .74)
  root.add(sideTable)
  const top = mesh(keep(new T.CylinderGeometry(.17, .17, .03, 32)), darkWood)
  top.position.y = .42
  const post = mesh(keep(new T.CylinderGeometry(.022, .03, .4, 12)), darkWood)
  post.position.y = .21
  sideTable.add(top, post)
  for (let k = 0; k < 3; k++) {
    const a = k * TAU / 3
    block(sideTable, .16, .02, .03, darkWood, Math.cos(a) * .07, .012, Math.sin(a) * .07, { r: .008, ry: -a })
  }
  blob(sideTable, 0, 0, .5, .5)
  const mug = new T.Group()
  mug.position.set(.1, .435, -.1)
  sideTable.add(mug)
  const cupGeo = keep(new T.CylinderGeometry(.032, .028, .07, 20, 1, true))
  const cupMesh = mesh(cupGeo, ceramic)
  cupMesh.material = ceramic
  cupMesh.position.y = .035
  const cupBottom = mesh(keep(new T.CircleGeometry(.028, 20)), ceramic)
  cupBottom.rotation.x = -Math.PI / 2
  cupBottom.position.y = .002
  const drink = mesh(keep(new T.CircleGeometry(.03, 20)), cocoa, false)
  drink.rotation.x = -Math.PI / 2
  drink.position.y = .058
  const handle = mesh(keep(new T.TorusGeometry(.02, .006, 8, 16, Math.PI)), ceramic)
  handle.position.set(.034, .036, 0)
  handle.rotation.z = -Math.PI / 2
  mug.add(cupMesh, cupBottom, drink, handle)
  const steam = []
  for (let k = 0; k < 2; k++) {
    const s = new T.Mesh(keep(new T.PlaneGeometry(.07, .2)), keep(wispMaterial(k * 3.1)))
    s.position.set((k - .5) * .015, .17, 0)
    s.renderOrder = 4
    mug.add(s)
    steam.push(s)
  }
  const letter = new T.Group()
  letter.position.set(-.05, .437, .05)
  letter.rotation.y = .4
  sideTable.add(letter)
  block(letter, .17, .006, .11, paperMat, 0, .003, 0, { r: .002 })
  const flapShape = new T.Shape()
  flapShape.moveTo(-.085, .055); flapShape.lineTo(.085, .055); flapShape.lineTo(0, -.005); flapShape.closePath()
  const flap = mesh(keep(new T.ShapeGeometry(flapShape)), paperMat, false)
  flap.rotation.x = -Math.PI / 2
  flap.position.y = .0065
  letter.add(flap)
  const seal = mesh(keep(new T.CylinderGeometry(.016, .017, .006, 16)), sealMat)
  seal.position.set(0, .009, .005)
  letter.add(seal)
  register('letter', letter, '桌上的信', { dir: [-.1, .75, 1], dist: 3.4, fov: 15, at: [-.12, .45, .78] }, [.22, .08, .16, 0, .03, 0])

  // ---------- 编织地毯 ----------
  const rug = mesh(keep(new T.CircleGeometry(.6, 64)), rugMat, false)
  rug.rotation.x = -Math.PI / 2
  rug.scale.set(1.3, 1, 1)
  rug.position.set(.08, .004, .18)
  root.add(rug)

  // ---------- 矮柜与八音盒（右前）----------
  const cabinet = new T.Group()
  cabinet.position.set(W / 2 - WALL - .19, 0, .68)
  root.add(cabinet)
  block(cabinet, .36, .5, .5, darkWood, 0, .25, 0, { r: .02 })
  for (const y of [.16, .36]) {
    block(cabinet, .012, .15, .44, darkWood, -.185, y, 0, { r: .004 })
    const knob = mesh(keep(new T.SphereGeometry(.014, 10, 8)), brass)
    knob.position.set(-.195, y, 0)
    cabinet.add(knob)
  }
  blob(cabinet, 0, 0, .52, .62)
  const music = new T.Group()
  music.position.set(W / 2 - WALL - .2, .5, .66)
  music.rotation.y = -Math.PI / 2
  root.add(music)
  const rose = standard({ color: '#6b2f2a', roughness: .35, map: darkWoodTex.map })
  block(music, .2, .085, .14, rose, 0, .0425, 0, { r: .01 })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(music, .025, .087, .025, brass, sx * .09, .0435, sz * .06, { r: .006 })
  const lidPivot = new T.Group()
  lidPivot.position.set(0, .085, -.07)
  music.add(lidPivot)
  block(lidPivot, .2, .022, .14, rose, 0, .011, .07, { r: .008 })
  const lidInlay = mesh(keep(new T.CircleGeometry(.03, 5)), brass, false)
  lidInlay.rotation.x = -Math.PI / 2
  lidInlay.position.set(0, .0225, .07)
  lidPivot.add(lidInlay)
  const drum = mesh(keep(new T.CylinderGeometry(.018, .018, .12, 16)), brass)
  drum.rotation.z = Math.PI / 2
  drum.position.set(0, .07, -.02)
  music.add(drum)
  block(music, .13, .006, .04, brassDark, 0, .079, .025, { r: .002 })
  const figure = new T.Group()
  figure.position.set(0, .088, .035)
  music.add(figure)
  const pin = mesh(keep(new T.CylinderGeometry(.003, .003, .04, 6)), brass)
  pin.position.y = .02
  const flake = new T.Group()
  flake.position.y = .045
  for (let k = 0; k < 3; k++) block(flake, .05, .006, .006, brass, 0, 0, 0, { r: .002, rz: k * Math.PI / 3 })
  figure.add(pin, flake)
  const crank = new T.Group()
  crank.position.set(.105, .045, 0)
  music.add(crank)
  block(crank, .012, .012, .012, brass, 0, 0, 0, { r: .003 })
  block(crank, .006, .04, .006, brass, .008, .018, 0, { r: .002 })
  register('musicbox', music, '八音盒', { dir: [-.5, .42, 1], dist: 3.6, fov: 14, at: [1.2, .6, .66] }, [.3, .2, .26, 0, .08, 0])

  // ---------- 窗台上的留灯 ----------
  const lantern = new T.Group()
  lantern.position.set(W / 2 - WALL - .07, sillTop, 0)
  root.add(lantern)
  const lanternBase = mesh(keep(new T.CylinderGeometry(.06, .066, .022, 4)), brass)
  lanternBase.rotation.y = Math.PI / 4
  lanternBase.position.y = .011
  lantern.add(lanternBase)
  const lglass = mesh(keep(new T.CylinderGeometry(.052, .052, .15, 4, 1, true)), lanternGlass, false)
  lglass.rotation.y = Math.PI / 4
  lglass.position.y = .098
  lantern.add(lglass)
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2
    block(lantern, .01, .16, .01, brass, Math.cos(a) * .052, .1, Math.sin(a) * .052, { r: .003 })
  }
  const roof = mesh(keep(new T.ConeGeometry(.07, .06, 4)), brass)
  roof.rotation.y = Math.PI / 4
  roof.position.y = .205
  const ring = mesh(keep(new T.TorusGeometry(.02, .004, 8, 18)), brass)
  ring.position.y = .248
  lantern.add(roof, ring)
  const lanternCandle = mesh(keep(new T.CylinderGeometry(.02, .02, .065, 14)), candle)
  lanternCandle.position.y = .055
  lantern.add(lanternCandle)
  const lanternFlame = new T.Mesh(keep(new T.SphereGeometry(.011, 10, 10)), keep(new T.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false })))
  lanternFlame.position.y = .104
  lanternFlame.scale.set(1, 2.3, 1)
  lantern.add(lanternFlame)
  const lanternHalo = new T.Sprite(keep(new T.SpriteMaterial({ map: halo, color: lampColors.amber, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, opacity: 0 })))
  lanternHalo.scale.setScalar(.5)
  lanternHalo.position.y = .105
  lantern.add(lanternHalo)
  const lanternLight = new T.PointLight(lampColors.amber, 0, 3.8, 2)
  lanternLight.position.set(-.12, .13, 0)
  lantern.add(lanternLight)
  register('lantern', lantern, '窗台的灯', { dir: [-.1, .18, 1], dist: 3.3, fov: 15, at: [W / 2 - .24, sillTop + .14, 0] }, [.3, .36, .4, -.04, .14, 0])

  // ---------- 串灯（沿前檐、后墙与屋脊）----------
  const strands = [
    [new T.Vector3(-W / 2 + .1, H - .1, D / 2 - .14), new T.Vector3(W / 2 - .1, H - .1, D / 2 - .14), .09, 20],
    [new T.Vector3(-W / 2 + .14, H - .04, -D / 2 + WALL + .03), new T.Vector3(W / 2 - .14, H - .04, -D / 2 + WALL + .03), .12, 20],
    [new T.Vector3(0, H + RISE - .14, -D / 2 + .1), new T.Vector3(0, H + RISE - .14, D / 2), .1, 14],
  ]
  const stringBulbs = []
  for (const [a, b, sag, count] of strands) {
    const curve = new T.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => {
      const t = i / 11
      return a.clone().lerp(b, t).add(new T.Vector3(0, -sag * 4 * t * (1 - t), 0))
    }))
    root.add(mesh(keep(new T.TubeGeometry(curve, 48, .003, 4, false)), wire, false))
    for (let i = 0; i < count; i++) stringBulbs.push(curve.getPoint((i + .5) / count))
  }
  const lights = new T.InstancedMesh(keep(new T.SphereGeometry(.014, 8, 6)), keep(new T.MeshBasicMaterial({ toneMapped: false })), stringBulbs.length)
  {
    const m = new T.Matrix4()
    stringBulbs.forEach((p, i) => { m.makeTranslation(p.x, p.y - .012, p.z); lights.setMatrixAt(i, m); lights.setColorAt(i, new T.Color('#000')) })
  }
  root.add(lights)
  const roomLight = new T.PointLight('#ffd29a', 0, 5, 2)
  roomLight.position.set(0, H + .3, .25)
  root.add(roomLight)

  // ---------- 屋外：雪地暖光、脚印、小松树、烟 ----------
  const exterior = new T.Group()
  root.add(exterior)
  const snowY = -.2
  const spillMat = keep(new T.MeshBasicMaterial({ map: spillTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, opacity: 0, color: lampColors.amber }))
  const sideSpill = new T.Mesh(keep(new T.PlaneGeometry(1.4, 1.1)), spillMat)
  sideSpill.rotation.x = -Math.PI / 2
  sideSpill.position.set(W / 2 + .55, snowY + .06, 0)
  const frontSpillMat = keep(spillMat.clone())
  frontSpillMat.color.set('#ffc47e')
  const frontSpill = new T.Mesh(keep(new T.PlaneGeometry(2.6, 1.2)), frontSpillMat)
  frontSpill.rotation.x = -Math.PI / 2
  frontSpill.position.set(0, snowY + .06, D / 2 + .55)
  exterior.add(sideSpill, frontSpill)
  const printMat = keep(new T.MeshBasicMaterial({ map: blobTex, color: '#6f86ad', transparent: true, opacity: .42, depthWrite: false }))
  const printGeo = keep(new T.PlaneGeometry(.05, .09))
  // 门前的路和脚印改由 yard.js 统一铺设
  void printGeo; void printMat
  const pineMat = standard({ color: '#9fbfaa', map: needleTex.map, bumpMap: needleTex.bump, bumpScale: 3, roughness: .85 })
  function smallPine(x, z, s) {
    const g = new T.Group()
    g.position.set(x, snowY - .02, z)
    g.scale.setScalar(s)
    for (let k = 0; k < 4; k++) {
      const r = .32 * (1 - k / 4) + .05
      const c = mesh(keep(new T.ConeGeometry(r, .34, 12)), pineMat)
      c.position.y = .12 + k * .15 + .17
      g.add(c)
      const cap = mesh(keep(new T.ConeGeometry(r * .78, .12, 12)), snow, false)
      cap.position.y = .12 + k * .15 + .3
      g.add(cap)
    }
    const st = mesh(keep(new T.CylinderGeometry(.025, .035, .16, 6)), bark)
    st.position.y = .08
    g.add(st)
    exterior.add(g)
    return g
  }
  // 左后方那棵大一点的松树可以摇：树身晃动，枝上的积雪簌簌落下
  const shakeTree = smallPine(-2.05, -.42, 1.25)
  smallPine(-1.62, .78, .62)
  smallPine(1.8, -.74, .82)
  smallPine(1.84, .6, .56)
  register('pine', shakeTree, '门外的松树 · 摇一摇', null, [.8, .95, .8, 0, .45, 0])
  const puffCount = 90
  const puffPos = new Float32Array(puffCount * 3), puffVel = new Float32Array(puffCount * 3), puffLife = new Float32Array(puffCount)
  const puffGeo = keep(new T.BufferGeometry())
  puffGeo.setAttribute('position', new T.BufferAttribute(puffPos, 3))
  const puff = new T.Points(puffGeo, keep(new T.PointsMaterial({ color: '#f2f6ff', size: .028, transparent: true, opacity: .9, depthWrite: false })))
  puff.frustumCulled = false
  exterior.add(puff)
  puffPos.fill(-50)
  let pineWobble = 0
  function shakePine(power = 1) {
    pineWobble = Math.min(1.5, pineWobble + power)
    const s = shakeTree.scale.x, base = shakeTree.position
    for (let i = 0; i < puffCount; i++) {
      const k = Math.random()
      const y = .2 + k * .55
      const r = (.36 * (1 - k) + .05) * s * (.6 + Math.random() * .5)
      const a = Math.random() * TAU
      puffPos[i * 3] = base.x + Math.cos(a) * r
      puffPos[i * 3 + 1] = base.y + y * s
      puffPos[i * 3 + 2] = base.z + Math.sin(a) * r
      puffVel[i * 3] = Math.cos(a) * (.15 + Math.random() * .25)
      puffVel[i * 3 + 1] = Math.random() * .35
      puffVel[i * 3 + 2] = Math.sin(a) * (.15 + Math.random() * .25)
      puffLife[i] = .9 + Math.random() * 1.1
    }
  }
  const smokeMats = [], smokes = []
  for (let k = 0; k < 2; k++) {
    const mat = keep(wispMaterial(k * 2.3 + 5))
    const sm = new T.Mesh(keep(new T.PlaneGeometry(.4, 1.1)), mat)
    sm.position.set(chimneyX + k * .05, chimneyTop + .62, chimneyZ)
    sm.rotation.y = k * 1.2
    sm.renderOrder = 4
    exterior.add(sm)
    smokeMats.push(mat)
    smokes.push(sm)
  }

  // ---------- 相框挂位：后墙四、左墙三、右墙一 ----------
  const back = -D / 2 + WALL + .03, left = -W / 2 + WALL + .03, right = W / 2 - WALL - .03
  const slots = [
    [-.22, 1.07, back, 0], [.12, 1.12, back, 0], [-.06, .76, back, 0], [.27, .8, back, 0],
    [left, 1.0, -.46, Math.PI / 2], [left, 1.08, -.04, Math.PI / 2], [left, 1.03, .4, Math.PI / 2],
    [right, 1.02, .68, -Math.PI / 2],
  ].map(([x, y, z, ry]) => ({ position: new T.Vector3(x, y, z), quaternion: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), ry) }))

  // ---------- 壁炉上方的老挂钟：点一下，指针转到十二点，敲十二下 ----------
  const clock = new T.Group()
  clock.position.set(fx, 1.44, backZ + .222)
  root.add(clock)
  {
    const rim = mesh(keep(new T.CylinderGeometry(.105, .105, .035, 40)), darkWood)
    rim.rotation.x = Math.PI / 2; rim.position.z = .017; clock.add(rim)
    const bezel = mesh(keep(new T.TorusGeometry(.092, .008, 8, 40)), brass)
    bezel.position.z = .036; clock.add(bezel)
    const face = mesh(keep(new T.CircleGeometry(.088, 40)), standard({ color: '#efe3c6', map: paper.map, roughness: .6, emissive: '#ffcf8a', emissiveIntensity: .05 }), false)
    face.position.z = .0355; clock.add(face)
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU
      block(clock, .005, i % 3 ? .011 : .02, .002, wire, Math.sin(a) * .074, Math.cos(a) * .074, .037, { r: .001, rz: -a, cast: false })
    }
  }
  const hourHand = new T.Group(), minuteHand = new T.Group()
  hourHand.position.z = .038; minuteHand.position.z = .04
  clock.add(hourHand, minuteHand)
  block(hourHand, .009, .05, .003, wire, 0, .02, 0, { r: .002, cast: false })
  block(minuteHand, .005, .074, .003, wire, 0, .031, 0, { r: .002, cast: false })
  { const cap = mesh(keep(new T.CylinderGeometry(.008, .008, .006, 12)), brass, false); cap.rotation.x = Math.PI / 2; cap.position.z = .043; clock.add(cap) }
  const pendulum = new T.Group()
  pendulum.position.set(0, -.1, .012)
  clock.add(pendulum)
  block(pendulum, .005, .12, .004, brassDark, 0, -.06, 0, { r: .001 })
  { const bob = mesh(keep(new T.CylinderGeometry(.022, .022, .008, 20)), brass); bob.rotation.x = Math.PI / 2; bob.position.y = -.125; pendulum.add(bob) }
  register('clock', clock, '老挂钟 · 看看几点了', { dir: [.18, -.04, 1], dist: 1.25, fov: 26, at: [fx, 1.38, backZ + .25] }, [.26, .42, .1, 0, -.06, .04])
  let clockPending = false, clockStart = -1, clockDm = 0, clockDh = 0

  // ---------- 屋顶下挂着的纸星星灯：点一下转起来，满屋墙上都是小星星 ----------
  const slx = .2, sly = 1.66, slz = .2
  const starLamp = new T.Group()
  starLamp.position.set(slx, sly, slz)
  root.add(starLamp)
  {
    const ridgeY = H + RISE - .08
    const cord = mesh(keep(new T.CylinderGeometry(.003, .003, ridgeY - sly, 4)), wire, false)
    cord.position.y = (ridgeY - sly) / 2
    starLamp.add(cord)
  }
  const starOutline = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? .045 : .1, a = Math.PI / 2 + i * Math.PI / 5
    i ? starOutline.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starOutline.moveTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  starOutline.closePath()
  const paperStarMat = standard({ color: '#f2dcb2', roughness: .85, emissive: '#ffb45c', emissiveIntensity: 0, side: T.DoubleSide })
  const paperStarGeo = keep(new T.ExtrudeGeometry(starOutline, { depth: .035, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 }))
  paperStarGeo.center()
  const paperStar = mesh(paperStarGeo, paperStarMat)
  starLamp.add(paperStar)
  block(starLamp, .008, .06, .008, berry, 0, -.13, 0, { r: .003 })
  register('starlamp', starLamp, '纸星星灯 · 转一转', null, [.26, .3, .26, 0, -.02, 0])
  const projN = lite ? 90 : 170
  const projDirs = [], projPos = new Float32Array(projN * 3).fill(-50), projSeed = new Float32Array(projN)
  {
    const rr = random(512)
    for (let i = 0; i < projN; i++) {
      const u = rr() * 2 - 1, a = rr() * TAU, s = Math.sqrt(1 - u * u)
      const v = new T.Vector3(Math.cos(a) * s, u * .9, Math.sin(a) * s).normalize()
      projDirs.push(v); projSeed[i] = rr()
    }
  }
  const projGeo = keep(new T.BufferGeometry())
  projGeo.setAttribute('position', new T.BufferAttribute(projPos, 3))
  projGeo.setAttribute('seed', new T.BufferAttribute(projSeed, 1))
  const projMat = keep(new T.ShaderMaterial({
    uniforms: { on: { value: 0 }, time: { value: 0 }, viewH: { value: 800 } },
    vertexShader: `uniform float on; uniform float time; uniform float viewH; attribute float seed; varying float vA; varying float vRot;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vA=on*(.6+.4*sin(time*2.+seed*40.)); vRot=seed*6.28+time*.4;
        gl_PointSize=clamp((.065+seed*.06)*projectionMatrix[1][1]*viewH*.5/max(.05,-mv.z),2.,90.); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; varying float vRot;
      void main(){ vec2 p=gl_PointCoord*2.-1.; float a=atan(p.y,p.x)+vRot; float r=length(p);
        float rs=mix(.42,1.,pow(abs(cos(2.5*a)),4.)); float s=1.-smoothstep(rs-.2,rs,r); float o=s*vA; if(o<.02)discard;
        gl_FragColor=vec4(vec3(1.,.82,.5)*1.15,o); }`,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  }))
  const proj = new T.Points(projGeo, projMat)
  proj.frustumCulled = false
  root.add(proj)
  let starOn = false, starLevel = 0
  const roofC = H + RISE - .03, roofK = RISE / (W / 2)
  const inXmin = -W / 2 + WALL, inXmax = W / 2 - WALL, inZmin = -D / 2 + WALL, inZmax = D / 2
  function castStar(dx, dy, dz, i) {
    let best = Infinity, front = false
    const test = (t, f = false) => { if (t > .02 && t < best) { best = t; front = f } }
    if (dy < 0) test(-sly / dy)
    if (dx < 0) { const t = (inXmin - slx) / dx; if (sly + t * dy < H) test(t) }
    if (dx > 0) { const t = (inXmax - slx) / dx; if (sly + t * dy < H) test(t) }
    if (dz < 0) { const t = (inZmin - slz) / dz, x = slx + t * dx; if (sly + t * dy < roofC - roofK * Math.abs(x)) test(t) }
    if (dz > 0) test((inZmax - slz) / dz, true)
    { const den = dy + roofK * dx; if (den > 1e-4) { const t = (roofC - roofK * slx - sly) / den; if (slx + t * dx >= 0) test(t) } }
    { const den = dy - roofK * dx; if (den > 1e-4) { const t = (roofC + roofK * slx - sly) / den; if (slx + t * dx < 0) test(t) } }
    if (front || best === Infinity) { projPos[i * 3 + 1] = -50; return }
    const t = best - .012
    projPos[i * 3] = slx + dx * t; projPos[i * 3 + 1] = sly + dy * t; projPos[i * 3 + 2] = slz + dz * t
  }

  // ---------- 屋檐下的冰柱：敲一下，叮叮当当响一串 ----------
  const icicles = new T.Group()
  root.add(icicles)
  const icicleList = []
  {
    const eaveX = W / 2 + OVER - .04, eaveY = H + RISE - (W / 2 + OVER - .04) * Math.tan(SLOPE) - .015
    const ir = random(271)
    const iceGeo = keep(new T.ConeGeometry(1, 1, 7))
    iceGeo.rotateX(Math.PI); iceGeo.translate(0, -.5, 0)
    for (const sx of [-1, 1]) {
      const row = []
      for (let i = 0; i < 9; i++) {
        const z = -D / 2 - BACK + .2 + i * (D + FRONT + BACK - .35) / 8 + (ir() - .5) * .08
        const len = .08 + Math.pow(ir(), 1.5) * .22, rad = .016 + ir() * .012
        const mat = standard({ color: '#d9ecff', roughness: .12, metalness: .05, transparent: true, opacity: .82, emissive: '#cfe6ff', emissiveIntensity: 0 })
        const ice = mesh(iceGeo, mat, true)
        ice.scale.set(rad, len, rad)
        ice.position.set(sx * eaveX, eaveY, z)
        icicles.add(ice)
        row.push({ ice, mat })
      }
      icicleList.push(...(sx < 0 ? row : row.reverse()))
      const proxy = new T.Mesh(keep(new T.BoxGeometry(.2, .32, D + FRONT + BACK)), hitMat)
      proxy.position.set(sx * eaveX, eaveY - .1, zc)
      icicles.add(proxy)
    }
  }
  register('icicles', icicles, '屋檐下的冰柱 · 敲一敲', null)
  let icPending = false, icStart = -1

  // ---------- 热可可：点一下冒出一小团心形热气（小彩蛋，不计星） ----------
  const heartCanvas = document.createElement('canvas')
  heartCanvas.width = heartCanvas.height = 128
  {
    const h = heartCanvas.getContext('2d'), hx = 64, hy = 62, s = 34
    h.shadowColor = 'rgba(255,255,255,.9)'; h.shadowBlur = 14; h.fillStyle = 'rgba(255,255,255,.85)'
    h.beginPath(); h.moveTo(hx, hy + s * .9)
    h.bezierCurveTo(hx - s * 1.3, hy + s * .1, hx - s * .75, hy - s * .85, hx, hy - s * .3)
    h.bezierCurveTo(hx + s * .75, hy - s * .85, hx + s * 1.3, hy + s * .1, hx, hy + s * .9)
    h.fill()
  }
  const heartMap = keep(new T.CanvasTexture(heartCanvas))
  heartMap.colorSpace = T.SRGBColorSpace
  const heartSprite = new T.Sprite(keep(new T.SpriteMaterial({ map: heartMap, color: '#fff3e6', transparent: true, depthWrite: false, opacity: 0 })))
  heartSprite.scale.setScalar(.06)
  mug.add(heartSprite)
  register('cocoa', mug, '热可可', null, [.1, .14, .1, 0, .05, 0])
  let sipPending = false, sipT = -1

  // ---------- 扶手椅：点一下坐进去，盖着毯子看门外的雪 ----------
  register('armchair', chair, '扶手椅 · 坐一会儿', null)

  // ---------- 后墙上的降临历：二十四扇小门，过去的日子已经开过，今天这一格等你来开 ----------
  const calendarDay = () => { const now = new Date(); return now.getMonth() === 11 ? Math.min(25, now.getDate()) : 0 }
  const calendar = new T.Group()
  calendar.position.set(.18, .42, -D / 2 + WALL + .012)
  root.add(calendar)
  const calCols = 6, calRows = 4, cellW = .052, cellH = .066
  const calW = calCols * cellW + .03, calH = calRows * cellH + .05
  block(calendar, calW, calH, .02, standard({ color: '#7d2230', roughness: .6 }), 0, 0, .01, { r: .006 })
  block(calendar, calW + .016, .022, .028, darkWood, 0, calH / 2 + .008, .014, { r: .006 })
  block(calendar, calW + .016, .016, .024, darkWood, 0, -calH / 2 - .004, .012, { r: .005 })
  const atlas = document.createElement('canvas')
  atlas.width = 384; atlas.height = 256
  {
    const a = atlas.getContext('2d')
    for (let i = 0; i < 24; i++) {
      const cx = (i % 6) * 64, cy = Math.floor(i / 6) * 64
      a.fillStyle = i % 3 === 1 ? '#2f5a46' : '#efe2c4'
      a.fillRect(cx, cy, 64, 64)
      a.strokeStyle = '#c99a52'; a.lineWidth = 3; a.strokeRect(cx + 4, cy + 4, 56, 56)
      a.fillStyle = i % 3 === 1 ? '#f2dcb0' : '#8a1f2e'
      a.font = `700 30px ${frostFont}`; a.textAlign = 'center'; a.textBaseline = 'middle'
      a.fillText(String(i + 1), cx + 32, cy + 35)
    }
  }
  const calTex = keep(new T.CanvasTexture(atlas))
  calTex.colorSpace = T.SRGBColorSpace
  const doorFaceMat = standard({ map: calTex, roughness: .7 })
  const doorEdgeMat = standard({ color: '#d9c7a2', roughness: .7 })
  const treatGeo = keep(new T.SphereGeometry(.008, 10, 8))
  const treatMat = standard({ color: '#e8bf6a', metalness: .6, roughness: .3, emissive: '#ffb84d', emissiveIntensity: .25 })
  const todayMat = standard({ color: '#ffe2a0', metalness: .3, roughness: .3, emissive: '#ffb84d', emissiveIntensity: 0 })
  const calDoors = []
  const dw = cellW - .008, dh = cellH - .01
  const calOrder = Array.from({ length: 24 }, (_, i) => i)
  { const r = random(2412); for (let i = 23; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [calOrder[i], calOrder[j]] = [calOrder[j], calOrder[i]] } }
  const today0 = calendarDay()
  for (let i = 0; i < 24; i++) {
    const n = calOrder[i] + 1, col = i % calCols, row = Math.floor(i / calCols)
    const cx = -calW / 2 + .015 + cellW * (col + .5), cy = calH / 2 - .03 - cellH * (row + .5)
    const pivot = new T.Group()
    pivot.position.set(cx - dw / 2, cy, .022)
    calendar.add(pivot)
    block(pivot, dw, dh, .005, doorEdgeMat, dw / 2, 0, .0025, { r: .0015, cast: false })
    const faceGeo = keep(new T.PlaneGeometry(dw * .92, dh * .92))
    {
      const uv = faceGeo.attributes.uv, u0 = (n - 1) % 6 / 6, v1 = 1 - Math.floor((n - 1) / 6) / 4
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) / 6, v1 - (1 - uv.getY(k)) / 4)
    }
    const face = new T.Mesh(faceGeo, doorFaceMat)
    face.position.set(dw / 2, 0, .0052)
    pivot.add(face)
    const treat = mesh(treatGeo, n === Math.max(1, Math.min(24, today0)) ? todayMat : treatMat, false)
    treat.position.set(cx, cy, .014)
    calendar.add(treat)
    const open = n < today0 || today0 === 25 ? 1 : 0
    calDoors.push({ pivot, n, open, target: open })
  }
  register('calendar', calendar, '降临历 · 开今天这一格', { dir: [0, .08, 1], dist: 1.1, fov: 24, at: [.18, .42, -.84] }, [calW + .04, calH + .04, .08, 0, 0, .03])
  let calGlow = 0

  // ---------- 阁楼：屋脊下半层小阁楼，一架木梯爬上去 ----------
  // 范围：x ∈ [-.42, .45]（避开左边烟囱和右边小树），z ∈ [-.88, -.15]，地板面 y = 1.55
  const loftY = 1.55, lx0 = -.42, lx1 = .45, lz0 = -D / 2 + WALL + .02, lz1 = -.15
  const loft = new T.Group()
  root.add(loft)
  {
    const lw = lx1 - lx0, ld = lz1 - lz0, cx = (lx0 + lx1) / 2, cz = (lz0 + lz1) / 2
    block(loft, lw, .045, ld, floor, cx, loftY - .0225, cz, { r: .006 })
    block(loft, lw + .02, .08, .06, beam, cx, loftY - .07, lz1 - .03, { r: .012 })
    block(loft, lw, .05, .04, beam, cx, loftY - .06, lz0 + .02, { r: .01 })
    for (let k = 1; k < 4; k++) block(loft, .045, .06, ld - .06, beam, lx0 + lw * k / 4, loftY - .07, cz, { r: .01 })
    for (const x of [lx0 + .03, lx1 - .03]) {
      block(loft, .06, loftY - .05, .06, beam, x, (loftY - .05) / 2, lz1 - .03, { r: .014 })
      // 斜撑
      block(loft, .035, .26, .035, beam, x, loftY - .17, lz1 - .12, { r: .008, rx: .75 })
    }
    // 栏杆（留出梯子口）
    const railY = loftY + .13
    for (const x of [lx0 + .02, -.15, .12, .43]) block(loft, .022, .14, .022, darkWood, x, loftY + .07, lz1 - .015, { r: .005 })
    block(loft, .17 - lx0 - .02, .025, .03, darkWood, (lx0 + .02 + .14) / 2, railY, lz1 - .015, { r: .006 })
    block(loft, .025, .025, ld - .04, darkWood, lx0 + .02, railY, cz, { r: .006 })
    for (const z of [cz - .15, cz + .15]) block(loft, .022, .14, .022, darkWood, lx0 + .02, loftY + .07, z, { r: .005 })
    // 小床垫、被子、枕头
    block(loft, .5, .06, .34, knitMat, -.15, loftY + .03, -.62, { r: .025 })
    block(loft, .38, .035, .35, plaidMat, -.08, loftY + .07, -.61, { r: .02, rz: .02 })
    block(loft, .16, .06, .1, cream, -.33, loftY + .085, -.68, { r: .03, ry: .2 })
    block(loft, .12, .05, .08, knitGreenMat, -.31, loftY + .08, -.52, { r: .025, ry: -.3 })
  }
  // 后山墙上的圆窗：窗外是极光夜空
  const roundWin = new T.Group()
  roundWin.position.set(.04, loftY + .33, -D / 2 + WALL + .006)
  root.add(roundWin)
  {
    const sky = document.createElement('canvas')
    sky.width = sky.height = 256
    const c = sky.getContext('2d'), r = random(808)
    const g = c.createLinearGradient(0, 0, 0, 256)
    g.addColorStop(0, '#071428'); g.addColorStop(.7, '#123049'); g.addColorStop(1, '#2a4a5a')
    c.fillStyle = g; c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 6; i++) {
      const ag = c.createLinearGradient(0, 40 + i * 6, 0, 150)
      ag.addColorStop(0, 'rgba(60,255,170,0)'); ag.addColorStop(.5, `rgba(60,255,170,${.12 + i * .03})`); ag.addColorStop(1, 'rgba(120,80,255,0)')
      c.fillStyle = ag
      c.beginPath(); c.moveTo(0, 90 + i * 8)
      for (let x = 0; x <= 256; x += 16) c.lineTo(x, 70 + i * 9 + Math.sin(x * .03 + i) * 22)
      c.lineTo(256, 160); c.lineTo(0, 160); c.closePath(); c.fill()
    }
    for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,255,255,${.3 + r() * .7})`; c.fillRect(r() * 256, r() * 170, 1.4, 1.4) }
    c.fillStyle = '#0b1a24'
    for (let x = -10; x < 270; x += 14 + r() * 10) { const th = 30 + r() * 40; c.beginPath(); c.moveTo(x, 256 - 40 - th); c.lineTo(x - 12, 256 - 30); c.lineTo(x + 12, 256 - 30); c.closePath(); c.fill() }
    c.fillRect(0, 226, 256, 30)
    const map = keep(new T.CanvasTexture(sky)); map.colorSpace = T.SRGBColorSpace
    const disc = new T.Mesh(keep(new T.CircleGeometry(.14, 40)), keep(new T.MeshBasicMaterial({ map, toneMapped: false })))
    roundWin.add(disc)
    const ringMesh = mesh(keep(new T.TorusGeometry(.145, .018, 10, 40)), darkWood)
    ringMesh.position.z = .006; roundWin.add(ringMesh)
    block(roundWin, .012, .28, .01, darkWood, 0, 0, .008, { r: .003 })
    block(roundWin, .28, .012, .01, darkWood, 0, 0, .008, { r: .003 })
  }
  // 木梯
  const ladder = new T.Group()
  {
    const bx = .29, bz = .12, tz = lz1, topY = loftY + .1
    const len = Math.hypot(topY, bz - tz), tilt = Math.atan2(bz - tz, topY)
    ladder.position.set(bx, topY / 2, (bz + tz) / 2)
    ladder.rotation.x = -tilt
    root.add(ladder)
    for (const s of [-1, 1]) block(ladder, .028, len, .03, darkWood, s * .085, 0, 0, { r: .008 })
    for (let k = 1; k < 8; k++) block(ladder, .17, .02, .022, darkWood, 0, -len / 2 + k * len / 8, 0, { r: .006 })
  }
  register('attic', ladder, '木梯 · 爬上阁楼', null, [.26, 1.7, .14, 0, 0, 0])
  // 阁楼小灯
  const loftLight = new T.PointLight('#ffc27a', 0, 1.4, 2)
  loftLight.position.set(.3, loftY + .2, -.66)
  root.add(loftLight)

  // ---------- 星星罐：圆窗下的玻璃罐，拧开盖子，一罐小星星飘满阁楼 ----------
  const jar = new T.Group()
  jar.position.set(.3, loftY, -.7)
  root.add(jar)
  block(jar, .12, .07, .1, darkWood, 0, .035, 0, { r: .01 })
  const jarGlass = mesh(keep(new T.CylinderGeometry(.034, .034, .085, 20, 1, true)), keep(new T.MeshStandardMaterial({
    color: '#cfe6f5', transparent: true, opacity: .32, roughness: .1, depthWrite: false, side: T.DoubleSide,
  })), false)
  jarGlass.position.y = .07 + .0425
  jar.add(jarGlass)
  const jarLid = new T.Group()
  jarLid.position.set(.034, .155, 0)
  jar.add(jarLid)
  { const l = mesh(keep(new T.CylinderGeometry(.037, .037, .016, 20)), brass); l.position.set(-.034, .008, 0); jarLid.add(l) }
  const jarGlow = new T.Sprite(keep(new T.SpriteMaterial({ map: halo, color: '#ffd68a', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, opacity: .5 })))
  jarGlow.scale.setScalar(.16)
  jarGlow.position.y = .11
  jar.add(jarGlow)
  register('starjar', jar, '星星罐 · 拧开看看', null, [.14, .2, .14, 0, .09, 0])
  const jarN = lite ? 40 : 70
  const jarPos = new Float32Array(jarN * 3).fill(-50), jarCol = new Float32Array(jarN * 3), jarVel = new Float32Array(jarN * 3), jarLife = new Float32Array(jarN), jarSeed = new Float32Array(jarN)
  const jarGeo = keep(new T.BufferGeometry())
  jarGeo.setAttribute('position', new T.BufferAttribute(jarPos, 3))
  jarGeo.setAttribute('color', new T.BufferAttribute(jarCol, 3))
  const jarPts = new T.Points(jarGeo, keep(new T.PointsMaterial({ map: halo, size: .075, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })))
  jarPts.frustumCulled = false
  root.add(jarPts)
  let jarOpen = 0, jarPending = false, jarAlive = false
  function releaseJar() {
    for (let i = 0; i < jarN; i++) {
      jarPos[i * 3] = jar.position.x + (Math.random() - .5) * .04
      jarPos[i * 3 + 1] = jar.position.y + .14
      jarPos[i * 3 + 2] = jar.position.z + (Math.random() - .5) * .04
      const a = Math.random() * TAU, sp = .05 + Math.random() * .12
      jarVel[i * 3] = Math.cos(a) * sp; jarVel[i * 3 + 1] = .08 + Math.random() * .18; jarVel[i * 3 + 2] = Math.sin(a) * sp + .05
      jarLife[i] = 10 + Math.random() * 8 + i * .03
      jarSeed[i] = Math.random() * 100
    }
    jarAlive = true
  }

  // ---------- 动画状态 ----------
  const flicker = (t, s) => .82 + .1 * Math.sin(t * 11 + s) + .06 * Math.sin(t * 23.7 + s * 2) + .04 * Math.sin(t * 5.3 + s)
  const colorTmp = new T.Color()
  const treePalettes = [
    ['#ffcf73', '#ffe6b0', '#ffb347', '#fff4d6'],
    ['#ff4f63', '#fff1dc', '#ff8a7a', '#ffe1c4'],
    ['#52f2c2', '#6ec8ff', '#b28cff', '#7dffb1'],
  ]
  let lidOpen = 0, sparkClock = 0, sparkSpawn = 0, dustSpread = 0

  function update(s) {
    const { time, dt, warmth, lantern: lamp, fire, music: playing, audio, treeMode, finale, reduce } = s
    // 摇松树
    pineWobble = Math.max(0, pineWobble - dt * 1.1)
    shakeTree.rotation.z = Math.sin(time * 17) * .06 * pineWobble
    shakeTree.rotation.x = Math.cos(time * 13) * .035 * pineWobble
    let alive = false
    for (let i = 0; i < puffCount; i++) {
      if (puffLife[i] <= 0) continue
      alive = true
      puffLife[i] -= dt
      puffVel[i * 3 + 1] -= dt * 1.4
      puffPos[i * 3] += puffVel[i * 3] * dt
      puffPos[i * 3 + 1] = Math.max(snowY, puffPos[i * 3 + 1] + puffVel[i * 3 + 1] * dt)
      puffPos[i * 3 + 2] += puffVel[i * 3 + 2] * dt
      if (puffLife[i] <= 0) puffPos[i * 3 + 1] = -50
    }
    if (alive) puffGeo.attributes.position.needsUpdate = true
    // 窗上的霜
    if (frostPending) { frostPending = false; frostT = time }
    if (frostT >= 0 && (time - frostT < 2.6 || ++frostTick % 3 === 0)) paintFrost(time)
    // 老挂钟
    {
      const now = new Date()
      const mReal = (now.getMinutes() + now.getSeconds() / 60) / 60 * TAU
      const hReal = ((now.getHours() % 12) + now.getMinutes() / 60) / 12 * TAU
      if (clockPending) {
        clockPending = false; clockStart = time
        clockDm = (TAU - mReal) + TAU * 2
        clockDh = (TAU - hReal) % TAU
      }
      let om = 0, oh = 0, swing = .1
      if (clockStart >= 0) {
        const e = time - clockStart, sm = x => T.MathUtils.smootherstep(x, 0, 1)
        const cm = Math.ceil(clockDm / TAU + .001) * TAU, ch = Math.ceil(clockDh / TAU + .001) * TAU
        if (e < 2.2) { om = clockDm * sm(e / 2.2); oh = clockDh * sm(e / 2.2) }
        else if (e < 10.2) { om = clockDm; oh = clockDh; swing = .26 }
        else { const k = sm((e - 10.2) / 1.6); om = clockDm + (cm - clockDm) * k; oh = clockDh + (ch - clockDh) * k }
        if (e > 11.8) clockStart = -1
      }
      minuteHand.rotation.z = -(mReal + om)
      hourHand.rotation.z = -(hReal + oh)
      pendulum.rotation.z = reduce ? 0 : Math.sin(time * TAU / 1.4) * swing
    }
    // 纸星星灯
    starLevel = T.MathUtils.damp(starLevel, starOn ? 1 : 0, 2.5, dt)
    paperStar.rotation.y += dt * (.25 + starLevel * 1.1)
    paperStarMat.emissiveIntensity = warmth * .35 + starLevel * 1.3
    projMat.uniforms.on.value = starLevel
    projMat.uniforms.time.value = time
    if (s.viewH) projMat.uniforms.viewH.value = s.viewH
    proj.visible = starLevel > .01
    if (proj.visible) {
      const a = time * .22, ca = Math.cos(a), sa = Math.sin(a)
      for (let i = 0; i < projN; i++) {
        const d = projDirs[i]
        castStar(d.x * ca - d.z * sa, d.y, d.x * sa + d.z * ca, i)
      }
      projGeo.attributes.position.needsUpdate = true
    }
    // 冰柱
    if (icPending) { icPending = false; icStart = time }
    for (let i = 0; i < icicleList.length; i++) {
      const { ice, mat } = icicleList[i]
      const tt = icStart < 0 ? -1 : time - icStart - i * .09
      const glow = tt > 0 ? Math.exp(-tt * 3) : 0
      mat.emissiveIntensity = glow * 1.6
      ice.rotation.z = Math.sin(Math.max(0, tt) * 30) * .1 * glow
    }
    if (icStart >= 0 && time - icStart > icicleList.length * .09 + 2) icStart = -1
    // 阁楼小灯与星星罐
    loftLight.intensity = Math.max(0, warmth - .06) * .7
    if (jarPending) { jarPending = false; jarOpen = 1; releaseJar() }
    jarLid.rotation.z = T.MathUtils.damp(jarLid.rotation.z, jarOpen ? -2.2 : 0, 5, dt)
    jarGlow.material.opacity = jarAlive ? .15 : .35 + .15 * Math.sin(time * 2)
    if (jarAlive) {
      let any = false
      for (let i = 0; i < jarN; i++) {
        if (jarLife[i] <= 0) continue
        any = true
        jarLife[i] -= dt
        const k = i * 3, sd = jarSeed[i]
        jarVel[k] += Math.sin(time * .9 + sd) * .02 * dt
        jarVel[k + 2] += Math.cos(time * .7 + sd * 1.3) * .02 * dt
        jarVel[k + 1] += (Math.sin(time * 1.3 + sd) * .015 - .004) * dt
        for (const j of [0, 1, 2]) jarVel[k + j] *= 1 - dt * .25
        jarPos[k] += jarVel[k] * dt; jarPos[k + 1] += jarVel[k + 1] * dt; jarPos[k + 2] += jarVel[k + 2] * dt
        const ceil = roofAt(jarPos[k]) - .14
        if (jarPos[k + 1] > ceil) { jarPos[k + 1] = ceil; jarVel[k + 1] = -Math.abs(jarVel[k + 1]) * .5 }
        if (jarPos[k + 1] < .25) jarVel[k + 1] = Math.abs(jarVel[k + 1])
        jarPos[k] = Math.max(-W / 2 + WALL + .05, Math.min(W / 2 - WALL - .05, jarPos[k]))
        jarPos[k + 2] = Math.max(-D / 2 + WALL + .05, Math.min(D / 2 - .05, jarPos[k + 2]))
        const fade = Math.min(1, jarLife[i] / 2.5) * Math.min(1, (18 - jarLife[i]) * 2), tw = .7 + .3 * Math.sin(time * 6 + sd)
        jarCol[k] = 1 * fade * tw; jarCol[k + 1] = .82 * fade * tw; jarCol[k + 2] = .5 * fade * tw
        if (jarLife[i] <= 0) jarPos[k + 1] = -50
      }
      jarGeo.attributes.position.needsUpdate = true
      jarGeo.attributes.color.needsUpdate = true
      if (!any) { jarAlive = false; jarOpen = 0 }
    }
    // 礼盒与铜铃
    giftLevel = T.MathUtils.damp(giftLevel, giftOpened ? 1 : 0, 3, dt)
    bellRing = Math.max(0, bellRing - dt * .7)
    if (giftLid) {
      giftLid.rotation.x = -giftLevel * 1.95
      const k = T.MathUtils.smoothstep(giftLevel, .25, 1)
      giftBell.visible = giftLevel > .05
      giftBell.position.y = bellY0 + k * .14
      giftBell.rotation.z = Math.sin(time * 16) * .35 * bellRing + Math.sin(time * 1.3) * .05 * k
      giftBellHalo.material.opacity = k * (.25 + bellRing * .5)
    }
    // 降临历
    calGlow = Math.max(0, calGlow - dt * .25)
    for (const door of calDoors) {
      door.open = T.MathUtils.damp(door.open, door.target, 4, dt)
      door.pivot.rotation.y = -door.open * 1.9
    }
    todayMat.emissiveIntensity = .3 + calGlow * 2.5 + .25 * Math.sin(time * 3)
    // 热可可
    if (sipPending) { sipPending = false; sipT = time }
    if (sipT >= 0) {
      const e = time - sipT, k = e / 3
      heartSprite.position.set(Math.sin(e * 2) * .012, .09 + k * .2, 0)
      heartSprite.material.opacity = Math.sin(Math.min(1, k) * Math.PI) * .85
      heartSprite.scale.setScalar(.05 + k * .05)
      if (k >= 1) { sipT = -1; heartSprite.material.opacity = 0 }
    }
    // 炉火
    for (const f of flames) {
      f.material.uniforms.time.value = time
      f.material.uniforms.power.value = .18 + fire * .9
    }
    ember.material.opacity = .25 + fire * .55
    const ff = flicker(time, 1)
    fireLight.intensity = (.2 + fire * 4.2) * ff
    firebox.emissiveIntensity = fire * .9 * ff
    emberMat.color.setRGB(1, .32 + .1 * Math.sin(time * 3.1), .1).multiplyScalar(.5 + fire * .9 * ff)
    // 火星：拨火时喷发
    sparkClock += dt
    if (s.stoke > .05) sparkSpawn += dt * 40 * s.stoke
    for (let i = 0; i < sparkCount; i++) {
      if (sparkLife[i] <= 0 && sparkSpawn >= 1) {
        sparkSpawn -= 1
        sparkLife[i] = .8 + Math.random() * .9
        sparkPos[i * 3] = fx + (Math.random() - .5) * .2
        sparkPos[i * 3 + 1] = .14
        sparkPos[i * 3 + 2] = backZ + .2 + (Math.random() - .5) * .1
        sparkVel[i * 3] = (Math.random() - .5) * .25
        sparkVel[i * 3 + 1] = .5 + Math.random() * .6
        sparkVel[i * 3 + 2] = Math.random() * .25
      }
      if (sparkLife[i] > 0) {
        sparkLife[i] -= dt
        sparkPos[i * 3] += sparkVel[i * 3] * dt + Math.sin(time * 9 + i) * .002
        sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt
        sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt
        sparkVel[i * 3 + 1] *= .985
      } else sparkPos[i * 3 + 1] = -10
    }
    sparkSpawn = Math.min(sparkSpawn, 6)
    sparkGeo.attributes.position.needsUpdate = true
    for (const m of smokeMats) { m.uniforms.time.value = time; m.uniforms.amount.value = .12 + fire * .22 }
    for (const sm of smokes) sm.lookAt(s.camera.position.x, sm.position.y + root.position.y, s.camera.position.z)
    for (const [i, c] of candleFlames.entries()) {
      c.visible = warmth > .3
      c.scale.set(1, 2.2 * flicker(time, i * 4), 1)
    }
    candle.emissiveIntensity = warmth * .35
    // 留灯
    const f = flicker(time, 7)
    lanternFlame.visible = lamp > .02
    lanternFlame.scale.set(lamp, 2.3 * lamp * f, lamp)
    // 站到窗边时，灯的光晕会盖住窗上的字：靠近时把光晕收淡
    lantern.getWorldPosition(tmp)
    const lanternNear = T.MathUtils.smoothstep(s.camera.position.distanceTo(tmp), .7, 1.8)
    lanternHalo.material.opacity = lamp * .14 * f * (.2 + .8 * lanternNear)
    lanternHalo.scale.setScalar(.42 + lamp * .12)
    lanternLight.intensity = lamp * 1.1 * f
    lanternGlass.emissiveIntensity = lamp * .45
    windowGlass.emissiveIntensity = lamp * .06
    spillMat.opacity = lamp * .5 * f
    frontSpillMat.opacity = warmth * .32
    // 房间串灯：依次亮起
    const n = stringBulbs.length
    for (let i = 0; i < n; i++) {
      const on = T.MathUtils.smoothstep(warmth, .15 + i / n * .55, .3 + i / n * .55)
      const tw = reduce ? 1 : .78 + .22 * Math.sin(time * 2.2 + i * 1.7) + audio * .4
      colorTmp.set(i % 3 === 0 ? '#ffd28a' : i % 3 === 1 ? '#fff0cf' : '#ffb565').multiplyScalar(.012 + on * tw * 1.9)
      lights.setColorAt(i, colorTmp)
    }
    lights.instanceColor.needsUpdate = true
    roomLight.intensity = Math.max(0, warmth - .06) * (4.2 + audio * 1.2)
    // 小树
    const palette = treePalettes[treeMode % treePalettes.length]
    for (let i = 0; i < bulbCount; i++) {
      const { t, a } = bulbBase[i]
      let k
      if (treeMode === 0) k = .7 + .3 * Math.sin(time * 1.6 + i * 2.3)
      else if (treeMode === 1) k = (Math.floor(time * 2.4 + i) % 2) ? 1 : .25
      else k = .55 + .45 * Math.sin(time * 2.2 - t * 9)
      if (reduce) k = .9
      const on = T.MathUtils.smoothstep(warmth, .35 + t * .4, .5 + t * .4)
      if (treeMode === 2) colorTmp.set(palette[0]).lerp(colorTmp.clone().set(palette[2]), .5 + .5 * Math.sin(t * 6 - time * 1.3 + a))
      else colorTmp.set(palette[i % palette.length])
      colorTmp.multiplyScalar(.012 + on * k * (1.6 + audio * .5) + finale * .6)
      bulbs.setColorAt(i, colorTmp)
    }
    bulbs.instanceColor.needsUpdate = true
    treeLight.color.set(palette[0])
    treeLight.intensity = Math.max(0, warmth - .06) * .9
    starMat.emissiveIntensity = .2 + warmth * 1.6 + finale * 1.5
    topStar.rotation.y = time * .4
    dustSpread = T.MathUtils.damp(dustSpread, Math.max(finale, s.treeBurst), 3.5, dt)
    const du = dust.material.uniforms
    du.time.value = time; du.spread.value = dustSpread; du.pixels.value = s.pixels; du.audio.value = audio
    dust.visible = warmth > .2
    // 八音盒
    lidOpen = T.MathUtils.damp(lidOpen, playing ? 1 : 0, 4, dt)
    lidPivot.rotation.x = -lidOpen * 1.2
    if (playing && !reduce) { drum.rotation.x += dt * 1.6; flake.rotation.y += dt * 2.4; crank.rotation.x += dt * 1.1 }
    figure.position.y = .07 + lidOpen * .025
    figure.visible = lidOpen > .05
    // 热可可与信
    for (const st of steam) { st.material.uniforms.time.value = time; st.material.uniforms.amount.value = warmth; st.lookAt(s.camera.position.x, st.getWorldPosition(tmp).y, s.camera.position.z) }
    const glow = s.letterHint ? (.5 + .5 * Math.sin(time * 3)) : 0
    sealMat.emissiveIntensity = glow * .7
    paperMat.emissiveIntensity = glow * .04
  }
  const tmp = new T.Vector3()

  return {
    root, interactables, slots, skylight: skylightFrame,
    anchors: { lantern, letter, music, hearth, tree, pine: shakeTree },
    stoke() { sparkSpawn += 12 },
    shakePine,
    strikeClock() { clockPending = true },
    writeFrost() { frostPending = true },
    setFrostText(text) { if (text !== frostText) { frostText = text; drawFrostMasks() } },
    toggleStarLamp() { starOn = !starOn; return starOn },
    ringIcicles() { icPending = true; return icicleList.length },
    sipCocoa() { sipPending = true },
    openStarJar() { if (jarAlive) return false; jarPending = true; return true },
    openGift() {
      bellRing = 1
      if (!giftOpened) { giftOpened = true; return 'opened' }
      return 'ring'
    },
    openCalendar() {
      const day = calendarDay()
      if (day === 25) { for (const d of calDoors) d.target = 1; calGlow = 1; return { day, n: 24, opening: true } }
      const n = day || 1
      const door = calDoors.find(d => d.n === n)
      const opening = door.target < .5
      door.target = opening ? 1 : 0
      if (opening) calGlow = 1
      return { day, n, opening }
    },
    setLamp(color) {
      const c = lampColors[color] || lampColors.amber
      lanternGlass.color.set(c); lanternGlass.emissive.set(c)
      lanternHalo.material.color.set(c)
      lanternLight.color.set(c)
      spillMat.color.set(c)
      windowGlass.emissive.set(c)
    },
    update,
    dispose() {
      for (const item of disposables) item.dispose?.()
      geoCache.clear()
    },
  }
}
