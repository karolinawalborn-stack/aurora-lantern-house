import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from './random'
import { woodTexture, snowTexture, needleTexture, knitTexture, radialTexture, plaqueCanvas, drawPlaque, drawPlaqueGlow } from './textures'

// 小屋所在的雪夜院子：起伏的雪地（中景）、墙根积雪、路边木牌、
// 周围的松林与远山剪影（远景）。小屋本身由 cabin.js 提供。
const TAU = Math.PI * 2
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// 小屋周围保持平坦，越远起伏越大
export function groundHeight(x, z) {
  const r = Math.hypot(x, z)
  const roll = .32 * Math.sin(x * .31 + 1.3) * Math.cos(z * .27 - .4) + .16 * Math.sin(x * .83 + z * .61) + .07 * Math.sin(x * 1.7 - z * 1.3)
  return roll * smooth(3.6, 10, r) + .9 * smooth(10, 34, r) * (.6 + .4 * Math.sin(Math.atan2(x, z) * 3 + .5))
}

const glintVertex = `uniform float time; uniform float pixels; attribute float seed; varying float vA;
  void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); float tw=pow(max(0.,sin(time*(1.5+seed*3.)+seed*60.)),18.);
  vA=tw*smoothstep(1.5,5.,-mv.z); gl_PointSize=(1.5+tw*3.)*pixels*16./max(1.,-mv.z)*1.5; gl_Position=projectionMatrix*mv; }`
const glintFragment = `uniform float warmth; varying float vA; void main(){ float d=length(gl_PointCoord-.5); float a=(1.-smoothstep(0.,.5,d))*vA;
  if(a<.02)discard; gl_FragColor=vec4(mix(vec3(.8,.9,1.),vec3(1.,.85,.6),warmth*.5),a); }`

const auroraVertex = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
const auroraFragment = `
  uniform float time; uniform float power;
  varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){
    float u=vUv.x, v=vUv.y;
    float fold=u+.03*sin(v*6.+time*.4)+.02*sin(u*20.+time*.3);
    float rays=pow(n(vec2(fold*42.+time*.22,v*1.5-time*.08)),1.8)*1.1+.35*n(vec2(fold*130.,time*.6));
    float edge=smoothstep(0.,.16,u)*smoothstep(1.,.8,u);
    float body=smoothstep(0.,.12,v)*pow(1.-v,1.4);
    float sweep=.55+.45*sin(u*7.-time*.35);
    vec3 col=mix(vec3(.08,1.,.6),vec3(.5,.24,1.),smoothstep(.25,.95,v));
    float a=rays*edge*body*sweep*power;
    gl_FragColor=vec4(col*a,a);
  }
`

function backdropTexture() {
  const w = 4096, h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const c = canvas.getContext('2d')
  const r = random(907)
  const ridge = (base, amp, color, snowColor, step) => {
    const pts = []
    for (let x = 0; x <= w; x += step * (.6 + r() * .8)) pts.push([x, base - amp * (.3 + r() * .7)])
    pts.push([w, pts[0][1]])
    c.fillStyle = color
    c.beginPath(); c.moveTo(0, h)
    for (const [x, y] of pts) c.lineTo(x, y)
    c.lineTo(w, h); c.closePath(); c.fill()
    c.fillStyle = snowColor
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]
      if (y0 < y1) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + (x1 - x0) * .35, y0 + (y1 - y0) * .35 + 6); c.lineTo(x0 + (x1 - x0) * .12, y0 + 18); c.closePath(); c.fill() }
    }
  }
  ridge(330, 250, '#243f55', 'rgba(170,195,215,.55)', 300)
  ridge(360, 150, '#1a3346', 'rgba(150,175,200,.42)', 190)
  // 松林剪影带
  c.fillStyle = '#0c1d29'
  c.fillRect(0, 380, w, h - 380)
  for (let x = 0; x < w; x += 5 + r() * 9) {
    const th = 40 + r() * 70, base = 392 + r() * 10, half = th * (.2 + r() * .1)
    c.beginPath(); c.moveTo(x, base - th)
    for (let k = 1; k <= 5; k++) { const t = k / 5; c.lineTo(x - half * t, base - th + th * t * .95); c.lineTo(x - half * t * .5, base - th + th * t * .95 - 4) }
    c.lineTo(x + half * .5, base - 4); c.lineTo(x + half, base); c.closePath(); c.fill()
  }
  const g = c.createLinearGradient(0, 380, 0, h)
  g.addColorStop(0, 'rgba(60,90,110,0)'); g.addColorStop(1, 'rgba(150,175,195,.25)')
  c.fillStyle = g; c.fillRect(0, 380, w, h - 380)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function makeYard({ lite = false } = {}) {
  const root = new T.Group()
  const disposables = new Set()
  const keep = item => { disposables.add(item); return item }

  // ---------- 雪地 ----------
  const snowTex = snowTexture({ repeat: [24, 24] })
  keep(snowTex.map); keep(snowTex.bump)
  const snowMat = keep(new T.MeshStandardMaterial({ color: '#b7c5d9', map: snowTex.map, bumpMap: snowTex.bump, bumpScale: 2.5, roughness: .9 }))
  const seg = lite ? 90 : 150
  const groundGeo = keep(new T.PlaneGeometry(96, 96, seg, seg))
  {
    const p = groundGeo.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, groundHeight(p.getX(i), -p.getY(i)))
    groundGeo.computeVertexNormals()
  }
  const ground = new T.Mesh(groundGeo, snowMat)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  root.add(ground)

  // 墙根积雪：压扁的雪丘半埋在地里，贴着石基
  const driftGeo = keep(new T.SphereGeometry(1, 32, 16))
  for (const [x, z, sx, sy, sz, ry] of [
    [-1.0, -1.5, 1.15, .36, .45, .08], [.75, -1.52, 1.25, .4, .46, -.05], [-2.06, -.55, .44, .34, .85, 0],
    [-2.04, .5, .4, .26, .6, .15], [2.06, -.65, .44, .36, .72, 0], [2.04, .62, .38, .24, .5, -.1],
    [-1.7, 1.5, .55, .16, .42, .6], [2.4, 1.55, .75, .2, .55, -.4], [-3.4, -1.6, 1.2, .34, .8, .5], [3.2, -2.4, 1.4, .4, .9, -.3],
  ]) {
    const drift = new T.Mesh(driftGeo, snowMat)
    drift.position.set(x, groundHeight(x, z) - sy * .35, z)
    drift.scale.set(sx, sy, sz)
    drift.rotation.y = ry
    drift.receiveShadow = true
    root.add(drift)
  }

  // ---------- 路边木牌 + 刻字铜牌（发现进度的八颗星） ----------
  const signWood = woodTexture({ base: '#5a3a24', dark: '#24140a', light: '#8a6040', seed: 141, lines: 180, knots: 2, repeat: [1, .4] })
  keep(signWood.map); keep(signWood.bump)
  const woodMat = keep(new T.MeshStandardMaterial({ color: '#9a7656', map: signWood.map, bumpMap: signWood.bump, bumpScale: 1.6, roughness: .78 }))
  const sign = new T.Group()
  const sx = 2.55, sz = 1.2
  sign.position.set(sx, groundHeight(sx, sz), sz)
  sign.rotation.y = -.42
  root.add(sign)
  const box = (w, h, d, mat, x, y, z, r = .015) => {
    const m = new T.Mesh(keep(new RoundedBoxGeometry(w, h, d, 2, r)), mat)
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true
    sign.add(m); return m
  }
  for (const s of [-1, 1]) box(.075, 1.0, .075, woodMat, s * .52, .4, -.02, .02)
  box(1.22, .4, .065, woodMat, 0, .74, 0, .02)
  box(1.26, .05, .13, snowMat, 0, .96, 0, .024)
  const plaqueTex = plaqueCanvas(), plaqueGlowTex = plaqueCanvas()
  const plaqueMap = keep(new T.CanvasTexture(plaqueTex))
  plaqueMap.colorSpace = T.SRGBColorSpace
  plaqueMap.anisotropy = 8
  const plaqueGlowMap = keep(new T.CanvasTexture(plaqueGlowTex))
  plaqueGlowMap.colorSpace = T.SRGBColorSpace
  const plaque = new T.Mesh(keep(new T.PlaneGeometry(1.08, .27)), keep(new T.MeshStandardMaterial({
    map: plaqueMap, metalness: .55, roughness: .34, emissive: '#ffffff', emissiveMap: plaqueGlowMap, emissiveIntensity: 1.6,
  })))
  plaque.position.set(0, .74, .035)
  sign.add(plaque)
  for (const s of [-1, 1]) {
    const nail = new T.Mesh(keep(new T.SphereGeometry(.012, 8, 6)), keep(new T.MeshStandardMaterial({ color: '#c99a52', metalness: 1, roughness: .3 })))
    nail.position.set(s * .52, .74, .04)
    sign.add(nail)
  }
  function setPlaque({ title = '极光留灯屋', subtitle = '外面很冷，这里有一盏为你留的灯', stars = 0 } = {}) {
    drawPlaque(plaqueTex, { title, subtitle, stars })
    drawPlaqueGlow(plaqueGlowTex, { stars })
    plaqueMap.needsUpdate = true
    plaqueGlowMap.needsUpdate = true
  }
  setPlaque()

  // ---------- 松林（中景与远景） ----------
  const needle = needleTexture()
  keep(needle.map); keep(needle.bump)
  const capMat = keep(new T.MeshStandardMaterial({ color: '#9aabc2', map: snowTex.map, roughness: .92 }))
  const treeMat = keep(new T.MeshStandardMaterial({ color: '#4c6658', map: needle.map, bumpMap: needle.bump, bumpScale: 2, roughness: .92 }))
  const parts = [], caps = []
  for (let k = 0; k < 4; k++) {
    const r = .62 * (1 - k / 4) + .12, hh = .75, y = .35 + k * .36
    const cone = new T.ConeGeometry(r, hh, 10, 1); cone.translate(0, y + hh / 2, 0); parts.push(cone)
    const cap = new T.ConeGeometry(r * .7, .2, 10, 1); cap.translate(0, y + hh - .02, 0); caps.push(cap)
  }
  const trunk = new T.CylinderGeometry(.06, .08, .4, 6); trunk.translate(0, .2, 0); parts.push(trunk)
  const treeGeo = keep(mergeGeometries(parts)), capGeo = keep(mergeGeometries(caps))
  for (const g of [...parts, ...caps]) g.dispose()
  // 远处的邻居：林间几户人家（坐标在镜头视野的左右两侧）
  const neighbors = [[-4.2, -15.5, .8, .5], [10.2, -9.8, .8, -.7], [5.6, -17.5, .7, .2]]
  const rng = random(2027)
  const spots = []
  const count = lite ? 45 : 85
  for (let tries = 0; spots.length < count && tries < count * 30; tries++) {
    const a = rng() * TAU, r = 6 + Math.pow(rng(), .7) * 24
    const x = Math.sin(a) * r, z = Math.cos(a) * r
    const theta = Math.abs(Math.atan2(x, z))
    // 镜头所在的前方扇区不种树；屋后留一道缺口，让极光从屋顶上方露出来
    if (theta < 1.5) continue
    if (theta > Math.PI - .55 && r < 20) continue
    if (spots.some(([px, pz, ps]) => Math.hypot(px - x, pz - z) < 1.3 * ps)) continue
    if (neighbors.some(([nx, nz]) => Math.hypot(nx - x, nz - z) < 3.2)) continue
    const s = r < 11 ? .85 + rng() * .5 : 1 + rng() * .8
    spots.push([x, z, s, rng() * TAU])
  }
  const trees = new T.InstancedMesh(treeGeo, treeMat, spots.length)
  const treeCaps = new T.InstancedMesh(capGeo, capMat, spots.length)
  {
    const m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), sc = new T.Vector3()
    spots.forEach(([x, z, s, ry], i) => {
      q.setFromAxisAngle(new T.Vector3(0, 1, 0), ry)
      m.compose(v.set(x, groundHeight(x, z) - .05, z), q, sc.set(s, s * (.9 + (i % 5) * .06), s))
      trees.setMatrixAt(i, m)
      treeCaps.setMatrixAt(i, m)
    })
  }
  root.add(trees, treeCaps)

  // ---------- 林间的邻居：你点亮自己的灯之后，它们的窗也一扇扇亮起来 ----------
  const neighborWindows = []
  const farHalo = keep(radialTexture([[0, 'rgba(255,214,150,1)'], [.2, 'rgba(255,170,90,.45)'], [1, 'rgba(255,120,40,0)']]))
  {
    const wallMat = keep(new T.MeshStandardMaterial({ color: '#3d2c22', roughness: .9 }))
    const roofMat = keep(new T.MeshStandardMaterial({ color: '#9aabc2', roughness: .92 }))
    const winGeo = keep(new T.PlaneGeometry(.26, .3))
    neighbors.forEach(([x, z, s, ry], n) => {
      const g = new T.Group()
      g.position.set(x, groundHeight(x, z) - .1, z)
      g.rotation.y = ry
      g.scale.setScalar(s * 1.5)
      root.add(g)
      const body = new T.Mesh(keep(new T.BoxGeometry(1.6, 1, 1.2)), wallMat)
      body.position.y = .5
      g.add(body)
      for (const side of [-1, 1]) {
        const slab = new T.Mesh(keep(new T.BoxGeometry(1.08, .09, 1.4)), roofMat)
        slab.position.set(side * .4, 1.27, 0)
        slab.rotation.z = side * -.62
        g.add(slab)
      }
      const chimney = new T.Mesh(keep(new T.BoxGeometry(.18, .5, .18)), wallMat)
      chimney.position.set(-.45, 1.45, -.2)
      g.add(chimney)
      const count = n === 0 ? 3 : 2
      for (let k = 0; k < count; k++) {
        const mat = keep(new T.MeshBasicMaterial({ color: '#000000', toneMapped: false }))
        const win = new T.Mesh(winGeo, mat)
        win.position.set(-.45 + k * (.9 / Math.max(1, count - 1)), .5, .605)
        g.add(win)
        const glow = new T.Sprite(keep(new T.SpriteMaterial({ map: farHalo, color: '#ffb25c', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, opacity: 0, fog: false })))
        glow.scale.setScalar(1.1)
        glow.position.set(win.position.x, .5, .7)
        g.add(glow)
        neighborWindows.push({ mat, glow, at: .62 + neighborWindows.length * .045, seed: neighborWindows.length * 2.7 })
      }
    })
  }

  // ---------- 远山与林线：一圈剪影，沉在雾里 ----------
  const backdrop = new T.Mesh(keep(new T.CylinderGeometry(36, 36, 12, 160, 1, true)), keep(new T.MeshBasicMaterial({
    map: keep(backdropTexture()), transparent: true, side: T.BackSide, depthWrite: false,
  })))
  backdrop.position.y = 3.4
  backdrop.renderOrder = -1
  root.add(backdrop)

  // ---------- 门前小路：被踩实的雪道 + 一串脚印 ----------
  const pathCurve = new T.CatmullRomCurve3([[.05, 1.65], [.12, 2.7], [-.35, 4.1], [-1.25, 5.8], [-2.5, 8.4]].map(([x, z]) => new T.Vector3(x, 0, z)))
  {
    const segs = 80, positions = [], uvs = [], index = []
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, p = pathCurve.getPoint(t), tan = pathCurve.getTangent(t)
      const half = .3 * (.85 + .15 * Math.sin(t * 11)) * (1 + t * .5)
      for (const side of [-1, 1]) {
        const x = p.x - tan.z * half * side, z = p.z + tan.x * half * side
        positions.push(x, groundHeight(x, z) + .012, z)
        uvs.push(side > 0 ? 1 : 0, t * 10)
      }
      if (i < segs) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const geo = keep(new T.BufferGeometry())
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    geo.setIndex(index)
    geo.computeVertexNormals()
    // 横向两侧渐隐，中间有被踩出的深浅斑驳
    const canvas = document.createElement('canvas')
    canvas.width = 64; canvas.height = 256
    const c = canvas.getContext('2d'), pr = random(66)
    const g = c.createLinearGradient(0, 0, 64, 0)
    g.addColorStop(0, '#000'); g.addColorStop(.28, '#999'); g.addColorStop(.5, '#fff'); g.addColorStop(.72, '#999'); g.addColorStop(1, '#000')
    c.fillStyle = g; c.fillRect(0, 0, 64, 256)
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(0,0,0,${pr() * .35})`; c.fillRect(8 + pr() * 48, pr() * 256, 3 + pr() * 6, 2 + pr() * 5) }
    const alpha = keep(new T.CanvasTexture(canvas))
    alpha.wrapT = T.RepeatWrapping
    const path = new T.Mesh(geo, keep(new T.MeshStandardMaterial({
      color: '#8293ad', roughness: .95, alphaMap: alpha, transparent: true, opacity: .75, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2,
    })))
    path.receiveShadow = true
    root.add(path)
    const printMat = keep(new T.MeshBasicMaterial({
      map: keep(radialTexture([[0, 'rgba(255,255,255,1)'], [.6, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']])),
      color: '#4f6386', transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    }))
    const printGeo = keep(new T.PlaneGeometry(.06, .11))
    for (let i = 0; i < 26; i++) {
      const t = .02 + i / 26 * .7, p = pathCurve.getPoint(t), tan = pathCurve.getTangent(t)
      const side = i % 2 ? 1 : -1
      const x = p.x - tan.z * .075 * side, z = p.z + tan.x * .075 * side
      const print = new T.Mesh(printGeo, printMat)
      print.rotation.set(-Math.PI / 2, 0, Math.atan2(tan.x, tan.z))
      print.position.set(x, groundHeight(x, z) + .02, z)
      root.add(print)
    }
  }

  // ---------- 路灯：两根木桩挑着小提灯，和窗台的灯一起亮 ----------
  const brass = keep(new T.MeshStandardMaterial({ color: '#c99a52', metalness: 1, roughness: .32 }))
  const halo = keep(radialTexture([[0, 'rgba(255,214,150,1)'], [.2, 'rgba(255,170,90,.45)'], [1, 'rgba(255,120,40,0)']]))
  const lampGlass = keep(new T.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb25c', emissiveIntensity: 0, transparent: true, opacity: .55, roughness: .2 }))
  const pathLamps = []
  // 一盏立在门廊右侧，一盏立在小路拐弯处
  for (const [x, z, ry] of [[1.55, 1.62, -.9], [-1.05, 3.6, .5]]) {
    const g = new T.Group()
    g.position.set(x, groundHeight(x, z), z)
    g.rotation.y = ry
    root.add(g)
    const part = (geo, mat, px, py, pz) => { const m = new T.Mesh(keep(geo), mat); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m }
    part(new RoundedBoxGeometry(.07, .9, .07, 2, .015), woodMat, 0, .42, 0)
    part(new RoundedBoxGeometry(.3, .045, .045, 2, .01), woodMat, .12, .82, 0)
    part(new T.SphereGeometry(.07, 12, 8), snowMat, 0, .87, 0).scale.set(1, .5, 1)
    part(new T.CylinderGeometry(.004, .004, .08, 4), brass, .22, .76, 0)
    part(new T.CylinderGeometry(.05, .055, .02, 4), brass, .22, .58, 0).rotation.y = Math.PI / 4
    const glassBox = part(new T.CylinderGeometry(.045, .045, .12, 4, 1, true), lampGlass, .22, .65, 0)
    glassBox.rotation.y = Math.PI / 4
    glassBox.castShadow = false
    part(new T.ConeGeometry(.06, .05, 4), brass, .22, .735, 0).rotation.y = Math.PI / 4
    const flame = part(new T.SphereGeometry(.012, 8, 8), keep(new T.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false })), .22, .64, 0)
    flame.scale.set(1, 2, 1)
    const glow = new T.Sprite(keep(new T.SpriteMaterial({ map: halo, color: '#ffb25c', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, opacity: 0 })))
    glow.scale.setScalar(.55)
    glow.position.set(.22, .64, 0)
    g.add(glow)
    const pool = new T.Mesh(keep(new T.PlaneGeometry(1.6, 1.6)), keep(new T.MeshBasicMaterial({
      map: halo, color: '#ff9d4a', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, opacity: 0,
    })))
    pool.rotation.x = -Math.PI / 2
    pool.position.set(.22, .03, 0)
    g.add(pool)
    pathLamps.push({ flame, glow, pool, seed: x * 9 })
  }

  // ---------- 木栅栏：半埋在雪里，桩头顶着雪帽 ----------
  {
    const picketGeo = keep(new RoundedBoxGeometry(.05, .46, .028, 2, .01))
    const postGeo = keep(new RoundedBoxGeometry(.075, .6, .075, 2, .016))
    const capGeo = keep(new T.SphereGeometry(.05, 10, 6))
    const runs = [
      [[-1.85, 1.5], [-2.9, 1.3], [-4.0, .55]],
      [[2.0, 1.72], [3.15, 1.82], [4.1, 1.05]],
    ]
    const pickets = [], posts = []
    const fr = random(515)
    for (const run of runs) {
      for (let k = 0; k < run.length - 1; k++) {
        const [x0, z0] = run[k], [x1, z1] = run[k + 1]
        const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0)
        posts.push([x0, z0, ang])
        if (k === run.length - 2) posts.push([x1, z1, ang])
        const n = Math.floor(len / .15)
        for (let i = 1; i < n; i++) {
          const t = i / n
          pickets.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, ang, (fr() - .5) * .08])
        }
        for (const h of [.16, .34]) {
          const rail = new T.Mesh(keep(new RoundedBoxGeometry(.035, .05, len, 2, .01)), woodMat)
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2
          rail.position.set(mx, groundHeight(mx, mz) + h, mz)
          rail.rotation.y = ang
          rail.castShadow = true
          root.add(rail)
          const ridge = new T.Mesh(keep(new RoundedBoxGeometry(.05, .03, len, 2, .012)), snowMat)
          ridge.position.set(mx, groundHeight(mx, mz) + h + .035, mz)
          ridge.rotation.y = ang
          root.add(ridge)
        }
      }
    }
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), one = new T.Vector3(1, 1, 1), sq = new T.Vector3(1, .55, 1)
    const pk = new T.InstancedMesh(picketGeo, woodMat, pickets.length)
    const pkCap = new T.InstancedMesh(capGeo, snowMat, pickets.length + posts.length)
    pickets.forEach(([x, z, ang, tilt], i) => {
      const y = groundHeight(x, z)
      q.setFromEuler(e.set(tilt, ang + Math.PI / 2, 0))
      pk.setMatrixAt(i, m.compose(v.set(x, y + .17, z), q, one))
      pkCap.setMatrixAt(i, m.compose(v.set(x, y + .41, z), q, sq.set(.6, .45, .6)))
    })
    const pt = new T.InstancedMesh(postGeo, woodMat, posts.length)
    posts.forEach(([x, z, ang], i) => {
      const y = groundHeight(x, z)
      q.setFromEuler(e.set(0, ang, 0))
      pt.setMatrixAt(i, m.compose(v.set(x, y + .24, z), q, one))
      pkCap.setMatrixAt(pickets.length + i, m.compose(v.set(x, y + .55, z), q, sq.set(1, .55, 1)))
    })
    pk.castShadow = pt.castShadow = true
    root.add(pk, pt, pkCap)
  }

  // ---------- 门边的雪人：戴绿色毛线帽、围莓果红围巾，可以戳一下 ----------
  const snowman = new T.Group()
  {
    const x = -3.0, z = -.8
    snowman.position.set(x, groundHeight(x, z) - .04, z)
    snowman.scale.setScalar(.85)
    snowman.rotation.y = .1
    root.add(snowman)
    const snowBall = keep(new T.MeshStandardMaterial({ color: '#d5deeb', map: snowTex.map, bumpMap: snowTex.bump, bumpScale: 3, roughness: .88 }))
    const coal = keep(new T.MeshStandardMaterial({ color: '#141414', roughness: .7 }))
    const twig = keep(new T.MeshStandardMaterial({ color: '#4a3220', roughness: .9 }))
    const scarfKnit = knitTexture({ base: '#9e2236', shade: '#6d1424', band: 'rgba(240,226,196,.7)', repeat: [3, 1] })
    keep(scarfKnit.map); keep(scarfKnit.bump)
    const scarfMat = keep(new T.MeshStandardMaterial({ color: '#ffffff', map: scarfKnit.map, bumpMap: scarfKnit.bump, bumpScale: 3, roughness: 1 }))
    const hatKnit = knitTexture({ base: '#3e6b55', shade: '#24443a', band: 'rgba(240,226,196,.7)', repeat: [3, 2] })
    keep(hatKnit.map); keep(hatKnit.bump)
    const hatMat = keep(new T.MeshStandardMaterial({ color: '#ffffff', map: hatKnit.map, bumpMap: hatKnit.bump, bumpScale: 3, roughness: 1 }))
    const add = (geo, mat, px, py, pz, parent = snowman) => { const o = new T.Mesh(keep(geo), mat); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o }
    add(new T.SphereGeometry(.34, 28, 18), snowBall, 0, .26, 0).scale.set(1, .86, 1)
    add(new T.SphereGeometry(.245, 28, 18), snowBall, 0, .7, 0).scale.set(1, .92, 1)
    const head = new T.Group()
    head.position.set(0, 1.0, 0)
    snowman.add(head)
    add(new T.SphereGeometry(.17, 24, 16), snowBall, 0, 0, 0, head)
    for (const s of [-1, 1]) add(new T.SphereGeometry(.018, 8, 6), coal, s * .06, .04, .155, head)
    const nose = add(new T.ConeGeometry(.025, .14, 10), keep(new T.MeshStandardMaterial({ color: '#d7712d', roughness: .6 })), 0, -.005, .22, head)
    nose.rotation.x = Math.PI / 2
    for (let k = 0; k < 5; k++) { const a = (k - 2) * .28; add(new T.SphereGeometry(.011, 6, 5), coal, Math.sin(a) * .1, -.075 - Math.cos(a) * .02 + .02, .14 + Math.cos(a) * .015, head) }
    const hat = new T.Group()
    hat.position.y = .1
    head.add(hat)
    add(new T.SphereGeometry(.15, 20, 12, 0, TAU, 0, Math.PI / 2), hatMat, 0, 0, 0, hat).scale.set(1, 1.15, 1)
    add(new T.TorusGeometry(.148, .03, 8, 24), hatMat, 0, .01, 0, hat).rotation.x = Math.PI / 2
    const pompom = add(new T.SphereGeometry(.045, 12, 10), keep(new T.MeshStandardMaterial({ color: '#efe2c4', roughness: 1 })), 0, .19, 0, hat)
    add(new T.TorusGeometry(.17, .045, 10, 28), scarfMat, 0, .87, 0).rotation.x = Math.PI / 2
    const tail = add(new RoundedBoxGeometry(.08, .26, .03, 2, .012), scarfMat, .1, .74, .17)
    tail.rotation.set(.25, -.4, .18)
    for (let k = 0; k < 3; k++) add(new T.SphereGeometry(.02, 8, 6), coal, 0, .58 + k * .1, .235 - Math.abs(k - 1) * .01)
    const arms = []
    for (const s of [-1, 1]) {
      const arm = new T.Group()
      arm.position.set(s * .22, .74, 0)
      arm.rotation.z = s * -1.05
      snowman.add(arm)
      add(new T.CylinderGeometry(.012, .016, .42, 5), twig, 0, .2, 0, arm)
      const fork = add(new T.CylinderGeometry(.007, .01, .12, 4), twig, s * .035, .34, 0, arm)
      fork.rotation.z = s * .7
      arms.push(arm)
    }
    const shadow = new T.Mesh(keep(new T.PlaneGeometry(1.1, 1.1)), keep(new T.MeshBasicMaterial({
      map: keep(radialTexture([[0, 'rgba(0,0,0,.45)'], [.6, 'rgba(0,0,0,.15)'], [1, 'rgba(0,0,0,0)']])), transparent: true, depthWrite: false,
    })))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = .05
    snowman.add(shadow)
    snowman.userData.parts = { head, hat, pompom, arms }
    snowman.traverse(o => { o.userData.interactId = 'snowman' })
  }
  let poke = 0, pokeKind = 0

  // ---------- 会动的惊喜 ①：林子里跑出来的小狐狸 ----------
  // 从左后方的林子小跑出来，在雪人旁停下嗅一嗅，从屋后绕过去，在右边回头看你一眼，再钻回林子
  const damp = T.MathUtils.damp
  const foxGroup = new T.Group()
  foxGroup.visible = false
  foxGroup.scale.setScalar(1.25)
  root.add(foxGroup)
  const fur = keep(new T.MeshStandardMaterial({ color: '#c0602a', roughness: .92 }))
  const furCream = keep(new T.MeshStandardMaterial({ color: '#efe4d2', roughness: .95 }))
  const furDark = keep(new T.MeshStandardMaterial({ color: '#2a1a12', roughness: .9 }))
  const ball = keep(new T.SphereGeometry(1, 16, 12))
  const foxPart = (parent, mat, sx, sy, sz, x, y, z) => {
    const m = new T.Mesh(ball, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m
  }
  const foxBody = new T.Group()
  foxGroup.add(foxBody)
  foxPart(foxBody, fur, .1, .1, .23, 0, .21, 0)
  foxPart(foxBody, furCream, .07, .075, .1, 0, .18, .15)
  const foxHead = new T.Group()
  foxHead.position.set(0, .29, .22)
  foxBody.add(foxHead)
  foxPart(foxHead, fur, .08, .075, .085, 0, 0, 0)
  foxPart(foxHead, furCream, .055, .04, .06, 0, -.025, .045)
  const snout = new T.Mesh(keep(new T.ConeGeometry(.035, .1, 10)), fur)
  snout.rotation.x = Math.PI / 2
  snout.position.set(0, -.01, .1)
  foxHead.add(snout)
  foxPart(foxHead, furDark, .014, .014, .014, 0, -.005, .15)
  const earGeo = keep(new T.ConeGeometry(.03, .085, 8)), earTipGeo = keep(new T.ConeGeometry(.016, .035, 8))
  for (const s of [-1, 1]) {
    foxPart(foxHead, furDark, .011, .011, .011, s * .035, .022, .065)
    const ear = new T.Mesh(earGeo, fur); ear.position.set(s * .045, .085, -.01); ear.rotation.z = s * -.25; foxHead.add(ear)
    const tip = new T.Mesh(earTipGeo, furDark); tip.position.set(s * .054, .122, -.01); tip.rotation.z = s * -.25; foxHead.add(tip)
  }
  const foxTail = new T.Group()
  foxTail.position.set(0, .24, -.19)
  foxBody.add(foxTail)
  foxPart(foxTail, fur, .072, .072, .2, 0, .045, -.13).rotation.x = -.5
  foxPart(foxTail, fur, .06, .06, .1, 0, .1, -.27).rotation.x = -.7
  foxPart(foxTail, furCream, .05, .05, .07, 0, .14, -.34)
  const legGeo = keep(new T.CylinderGeometry(.016, .013, .18, 6))
  const foxLegs = []
  for (const [x, z, front] of [[-.05, .14, true], [.05, .14, true], [-.05, -.14, false], [.05, -.14, false]]) {
    const pivot = new T.Group()
    pivot.position.set(x, .18, z)
    foxBody.add(pivot)
    const leg = new T.Mesh(legGeo, furDark); leg.position.y = -.09; leg.castShadow = true; pivot.add(leg)
    foxLegs.push({ pivot, front, diag: (x < 0) === front ? 0 : Math.PI })
  }
  const foxHit = new T.Mesh(keep(new T.BoxGeometry(.5, .5, .8)), keep(new T.MeshBasicMaterial({ visible: false })))
  foxHit.position.y = .24
  foxGroup.add(foxHit)
  foxGroup.traverse(o => { o.userData.interactId = 'fox' })

  const foxPts = [[-8.5, -6.5], [-5.6, -2.4], [-3.75, -.3], [-3.4, -1.75], [-1.9, -2.45], [0, -2.8], [2.4, -1.95], [3.45, -.6], [5.6, -1.4], [9, -6]]
  const foxPath = new T.CatmullRomCurve3(foxPts.map(([x, z]) => new T.Vector3(x, 0, z)))
  const foxLen = foxPath.getLength()
  const along = (x, z) => {
    let best = 0, bd = 1e9
    for (let i = 0; i <= 400; i++) { const p = foxPath.getPointAt(i / 400), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = i / 400 } }
    return best * foxLen
  }
  const foxStops = [{ d: along(-3.75, -.3), dur: 3, look: 'snowman' }, { d: along(3.45, -.6), dur: 2.6, look: 'camera' }]
  const fox = { active: false, d: 0, speed: 1.6, stop: -1, stopT: 0, passed: 0, pounce: 0, phase: 0, headYaw: 0, headPitch: 0 }

  // 狐狸留下的一串新脚印，二十秒后慢慢被雪盖住
  const pawGeo = keep(new T.CircleGeometry(.022, 8))
  pawGeo.rotateX(-Math.PI / 2)
  const pawMax = 140
  const paws = new T.InstancedMesh(pawGeo, keep(new T.MeshBasicMaterial({
    color: '#566b90', transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
  })), pawMax)
  paws.frustumCulled = false
  const pawBorn = new Float32Array(pawMax).fill(-999), pawPos = new Float32Array(pawMax * 3)
  let pawNext = 0, pawStep = 0, pawSide = 1
  const tmpM = new T.Matrix4(), tmpQ = new T.Quaternion(), tmpV = new T.Vector3(), tmpS = new T.Vector3()
  for (let i = 0; i < pawMax; i++) paws.setMatrixAt(i, tmpM.makeScale(0, 0, 0))
  root.add(paws)

  // 扑雪时溅起的雪沫
  const puffN = 50, puffP = new Float32Array(puffN * 3).fill(-50), puffV = new Float32Array(puffN * 3), puffL = new Float32Array(puffN)
  const puffGeo = keep(new T.BufferGeometry())
  puffGeo.setAttribute('position', new T.BufferAttribute(puffP, 3))
  const puff = new T.Points(puffGeo, keep(new T.PointsMaterial({ color: '#eef3ff', size: .03, transparent: true, opacity: .9, depthWrite: false })))
  puff.frustumCulled = false
  root.add(puff)
  function puffAt(p) {
    for (let i = 0; i < puffN; i++) {
      const a = Math.random() * TAU, r = Math.random() * .15
      puffP[i * 3] = p.x + Math.cos(a) * r; puffP[i * 3 + 1] = p.y + .05; puffP[i * 3 + 2] = p.z + Math.sin(a) * r
      puffV[i * 3] = Math.cos(a) * (.3 + Math.random() * .5); puffV[i * 3 + 1] = .6 + Math.random() * .8; puffV[i * 3 + 2] = Math.sin(a) * (.3 + Math.random() * .5)
      puffL[i] = .6 + Math.random() * .6
    }
  }

  // ---------- 会动的惊喜 ②：从极光前飞过的驯鹿雪橇（夜空里的剪影） ----------
  const sleigh = new T.Group()
  sleigh.visible = false
  root.add(sleigh)
  const sil = keep(new T.MeshBasicMaterial({ color: '#08111b', fog: false }))
  const rig = new T.Group()
  rig.scale.setScalar(2.2)
  sleigh.add(rig)
  const silBox = (parent, w, h, d, x, y, z, rx = 0, rz = 0) => {
    const m = new T.Mesh(keep(new T.BoxGeometry(w, h, d)), sil); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); parent.add(m); return m
  }
  const silBall = (parent, sx, sy, sz, x, y, z) => { const m = new T.Mesh(ball, sil); m.scale.set(sx, sy, sz); m.position.set(x, y, z); parent.add(m); return m }
  const deer = []
  for (const [x, z, ph] of [[-.2, 1.3, 0], [.2, 1.3, .5], [-.2, 2.15, 1.1], [.2, 2.15, 1.6]]) {
    const d = new T.Group()
    d.position.set(x, .05, z)
    rig.add(d)
    silBall(d, .11, .12, .28, 0, .05, 0)
    silBox(d, .07, .22, .08, 0, .2, .22, -.5)
    silBall(d, .06, .06, .12, 0, .32, .32)
    for (const s of [-1, 1]) {
      silBox(d, .012, .18, .012, s * .04, .42, .27, 0, s * -.5)
      silBox(d, .01, .09, .01, s * .085, .47, .3, 0, s * .4)
    }
    const legs = []
    for (const [lx, lz] of [[-.06, .17], [.06, .17], [-.06, -.17], [.06, -.17]]) {
      const pivot = new T.Group(); pivot.position.set(lx, -.02, lz); d.add(pivot)
      silBox(pivot, .025, .24, .025, 0, -.12, 0)
      legs.push({ pivot, front: lz > 0 })
    }
    deer.push({ legs, ph })
  }
  silBox(rig, .62, .26, .8, 0, 0, 0)
  silBox(rig, .62, .32, .12, 0, .2, -.36)
  const curl = new T.Mesh(keep(new T.TorusGeometry(.13, .035, 6, 12, Math.PI)), sil)
  curl.rotation.y = Math.PI / 2
  curl.position.set(0, .04, .42)
  rig.add(curl)
  for (const s of [-1, 1]) silBox(rig, .03, .03, 1.1, s * .26, -.2, .05)
  silBall(rig, .22, .22, .22, 0, .24, -.14)
  silBall(rig, .16, .2, .14, 0, .26, .1)
  silBall(rig, .09, .09, .09, 0, .5, .12)
  {
    const pts = []
    for (const x of [-.2, .2]) pts.push(new T.Vector3(x * .5, .08, .42), new T.Vector3(x, .3, 2.45))
    rig.add(new T.LineSegments(keep(new T.BufferGeometry().setFromPoints(pts)), keep(new T.LineBasicMaterial({ color: '#08111b', fog: false }))))
  }
  const sparkTex = keep(radialTexture([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]))
  const nose = new T.Sprite(keep(new T.SpriteMaterial({ map: sparkTex, color: '#ff4a3a', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, fog: false })))
  nose.scale.setScalar(.4)
  nose.position.set(-.2, .37, 2.6)
  const sleighLamp = new T.Sprite(keep(new T.SpriteMaterial({ map: sparkTex, color: '#ffc070', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, fog: false })))
  sleighLamp.scale.setScalar(.5)
  sleighLamp.position.set(.34, .22, .4)
  rig.add(nose, sleighLamp)
  const slPath = new T.CatmullRomCurve3([[-24, 5.6, -27], [-9, 6.4, -28], [7, 6.6, -26], [26, 5.7, -21]].map(([x, y, z]) => new T.Vector3(x, y, z)))
  const sl = { active: false, t: 0, dur: 12 }
  // 剪影身后一圈月白色的薄光，让雪橇在夜空里看得清
  const backGlow = new T.Sprite(keep(new T.SpriteMaterial({
    map: keep(radialTexture([[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']])),
    color: '#a9c8ff', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, fog: false, opacity: 0,
  })))
  backGlow.scale.set(11, 5.5, 1)
  backGlow.visible = false
  root.add(backGlow)
  // 雪橇身后拖着一道会慢慢熄灭的金色星屑
  const trailN = 420
  const trailP = new Float32Array(trailN * 3), trailB = new Float32Array(trailN).fill(-999)
  const trailGeo = keep(new T.BufferGeometry())
  trailGeo.setAttribute('position', new T.BufferAttribute(trailP, 3))
  trailGeo.setAttribute('born', new T.BufferAttribute(trailB, 1))
  const trailMat = keep(new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, pixels: { value: 1 } },
    vertexShader: `uniform float time; uniform float pixels; attribute float born; varying float vA;
      void main(){ float age=time-born; vec3 p=position; p.y-=age*.35;
        vA=clamp(1.-age/2.6,0.,1.)*(.6+.4*sin(born*90.+age*12.));
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=clamp((1.5+vA*3.)*pixels*90./max(1.,-mv.z),1.,12.); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); float a=(1.-smoothstep(0.,.5,d))*vA; if(a<.02)discard; gl_FragColor=vec4(1.,.86,.55,a); }`,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }))
  const trail = new T.Points(trailGeo, trailMat)
  trail.frustumCulled = false
  root.add(trail)
  let trailNext = 0

  function updateSurprises(time, dt, pixels, camera) {
    // 狐狸
    if (fox.active) {
      let moving = true, spd = fox.speed
      if (fox.pounce > 0) {
        fox.pounce -= dt; spd = 1.3
        if (fox.pounce <= 0) { fox.speed = 3.4; puffAt(foxGroup.position) }
      } else if (fox.stop >= 0) {
        fox.stopT -= dt; moving = false
        if (fox.stopT <= 0) fox.stop = -1
      }
      if (moving) {
        fox.d += dt * spd
        if (fox.passed < foxStops.length && fox.d >= foxStops[fox.passed].d) { fox.stop = fox.passed; fox.stopT = foxStops[fox.passed].dur; fox.passed++ }
      }
      if (fox.d >= foxLen) { fox.active = false; foxGroup.visible = false }
      else {
        const u = fox.d / foxLen, p = foxPath.getPointAt(u), tn = foxPath.getTangentAt(u)
        const k = fox.pounce > 0 ? 1 - fox.pounce / .75 : 0
        const jump = fox.pounce > 0 ? Math.sin(Math.PI * k) * .32 : 0
        foxGroup.position.set(p.x, groundHeight(p.x, p.z) + jump, p.z)
        const yaw = Math.atan2(tn.x, tn.z)
        foxGroup.rotation.y = yaw
        foxBody.rotation.x = fox.pounce > 0 ? (k - .35) * 1.3 : damp(foxBody.rotation.x, 0, 8, dt)
        if (moving && fox.pounce <= 0) fox.phase += dt * spd * 9
        for (const leg of foxLegs) {
          const target = fox.pounce > 0 ? (leg.front ? -.9 : .9) : moving ? Math.sin(fox.phase + leg.diag) * .6 : 0
          leg.pivot.rotation.x = fox.pounce > 0 || moving ? target : damp(leg.pivot.rotation.x, 0, 10, dt)
        }
        foxBody.position.y = moving && fox.pounce <= 0 ? Math.abs(Math.sin(fox.phase)) * .018 : 0
        let hy = 0, hp = 0
        if (fox.stop >= 0) {
          const look = foxStops[fox.stop].look
          const tx = look === 'snowman' ? snowman.position.x : camera.position.x
          const tz = look === 'snowman' ? snowman.position.z : camera.position.z
          let a = Math.atan2(tx - p.x, tz - p.z) - yaw
          a = Math.atan2(Math.sin(a), Math.cos(a))
          hy = Math.max(-1.1, Math.min(1.1, a))
          hp = look === 'snowman' ? .4 + Math.sin(time * 9) * .06 : -.12
        }
        fox.headYaw = damp(fox.headYaw, hy, 6, dt)
        fox.headPitch = damp(fox.headPitch, hp, 6, dt)
        foxHead.rotation.set(fox.headPitch, fox.headYaw, 0, 'YXZ')
        foxTail.rotation.y = Math.sin(time * (fox.stop >= 0 ? 3 : 7)) * (fox.stop >= 0 ? .35 : .15)
        foxTail.rotation.x = moving ? Math.sin(fox.phase * 2) * .08 : 0
        if (moving && fox.pounce <= 0) {
          pawStep += dt * spd
          if (pawStep > .17) {
            pawStep = 0; pawSide = -pawSide
            const i = pawNext++ % pawMax
            pawPos[i * 3] = p.x - tn.z * .04 * pawSide; pawPos[i * 3 + 2] = p.z + tn.x * .04 * pawSide
            pawPos[i * 3 + 1] = groundHeight(pawPos[i * 3], pawPos[i * 3 + 2]) + .015
            pawBorn[i] = time
          }
        }
      }
    }
    for (let i = 0; i < pawMax; i++) {
      const age = time - pawBorn[i]
      const s = age < 0 || age > 28 ? 0 : age < 20 ? 1 : 1 - (age - 20) / 8
      paws.setMatrixAt(i, tmpM.compose(tmpV.set(pawPos[i * 3], pawPos[i * 3 + 1], pawPos[i * 3 + 2]), tmpQ, tmpS.setScalar(s)))
    }
    paws.instanceMatrix.needsUpdate = true
    let alive = false
    for (let i = 0; i < puffN; i++) {
      if (puffL[i] <= 0) continue
      alive = true
      puffL[i] -= dt
      puffV[i * 3 + 1] -= dt * 2.2
      puffP[i * 3] += puffV[i * 3] * dt; puffP[i * 3 + 1] += puffV[i * 3 + 1] * dt; puffP[i * 3 + 2] += puffV[i * 3 + 2] * dt
      if (puffL[i] <= 0) puffP[i * 3 + 1] = -50
    }
    if (alive) puffGeo.attributes.position.needsUpdate = true
    // 雪橇
    trailMat.uniforms.time.value = time
    trailMat.uniforms.pixels.value = pixels
    if (sl.active) {
      sl.t += dt / sl.dur
      if (sl.t >= 1) { sl.active = false; sleigh.visible = false; backGlow.visible = false }
      else {
        const p = slPath.getPointAt(sl.t), tn = slPath.getTangentAt(sl.t)
        sleigh.position.copy(p)
        sleigh.position.y += Math.sin(time * 2.2) * .25
        sleigh.rotation.set(-Math.asin(tn.y) * .8 + Math.sin(time * 2.2 + 1) * .05, Math.atan2(tn.x, tn.z), Math.sin(time * 1.7) * .06, 'YXZ')
        for (const d of deer) for (const leg of d.legs) leg.pivot.rotation.x = Math.sin(time * 9 + d.ph + (leg.front ? 0 : Math.PI)) * .8
        nose.material.opacity = .75 + .25 * Math.sin(time * 6)
        backGlow.visible = true
        backGlow.position.copy(sleigh.position).sub(camera.position).normalize().multiplyScalar(4).add(sleigh.position)
        backGlow.position.y += .6
        backGlow.material.opacity = .2 * Math.min(1, sl.t * 8, (1 - sl.t) * 8)
        sleigh.updateMatrixWorld(true)
        for (let k = 0; k < 3; k++) {
          const i = trailNext++ % trailN
          sleigh.localToWorld(tmpV.set((Math.random() - .5) * .5, (Math.random() - .3) * .4, -.7))
          trailP[i * 3] = tmpV.x; trailP[i * 3 + 1] = tmpV.y; trailP[i * 3 + 2] = tmpV.z
          trailB[i] = time - Math.random() * dt
        }
        trailGeo.attributes.position.needsUpdate = true
        trailGeo.attributes.born.needsUpdate = true
      }
    }
  }

  // ---------- 头顶的极光幕：远景天空里也有极光，这一道专门给「透过天窗抬头看」 ----------
  const auroraGeo = keep(new T.PlaneGeometry(1, 1, 96, 6))
  {
    const p = auroraGeo.attributes.position, uv = auroraGeo.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i), v = uv.getY(i)
      const a = T.MathUtils.lerp(-1.25, 1.25, u)
      const radius = 11 - v * 2.5
      p.setXYZ(i, Math.sin(a) * radius - 1.2, 7.5 + v * 7 + Math.sin(u * 5 + .6) * .8, -Math.cos(a) * radius - 1)
    }
  }
  const auroraMat = keep(new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, power: { value: .8 } }, vertexShader: auroraVertex, fragmentShader: auroraFragment,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false, fog: false,
  }))
  const aurora = new T.Mesh(auroraGeo, auroraMat)
  aurora.frustumCulled = false
  root.add(aurora)

  // ---------- 雪面闪光 ----------
  const glintCount = lite ? 160 : 420
  const glintGeo = keep(new T.BufferGeometry())
  {
    const g = random(81), pos = [], seeds = []
    for (let i = 0; i < glintCount; i++) {
      const a = g() * TAU, r = 2.3 + Math.sqrt(g()) * 6
      const x = Math.sin(a) * r, z = Math.cos(a) * r
      pos.push(x, groundHeight(x, z) + .03, z)
      seeds.push(g())
    }
    glintGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    glintGeo.setAttribute('seed', new T.Float32BufferAttribute(seeds, 1))
  }
  const glintMat = keep(new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, pixels: { value: 1 }, warmth: { value: 0 } },
    vertexShader: glintVertex, fragmentShader: glintFragment,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  }))
  const glints = new T.Points(glintGeo, glintMat)
  glints.frustumCulled = false
  root.add(glints)

  return {
    root, setPlaque, sign,
    interactables: [
      { id: 'snowman', object: snowman, label: '门边的雪人 · 戳一下', focus: null },
      { id: 'fox', object: foxGroup, label: '小狐狸', focus: null },
    ],
    startFox() {
      if (fox.active) return false
      Object.assign(fox, { active: true, d: 0, speed: 1.6, stop: -1, stopT: 0, passed: 0, pounce: 0 })
      foxGroup.visible = true
      return true
    },
    pokeFox() {
      if (!fox.active || fox.pounce > 0) return false
      fox.pounce = .75; fox.stop = -1; fox.passed = foxStops.length
      return true
    },
    startSleigh() {
      if (sl.active) return false
      sl.active = true; sl.t = 0; sleigh.visible = true
      return true
    },
    get foxActive() { return fox.active },
    get sleighActive() { return sl.active },
    get sleighProgress() { return sl.t },
    pokeSnowman() { poke = 1; pokeKind = (pokeKind + 1) % 3; return pokeKind },
    update({ time, dt = 1 / 60, pixels, warmth, surge = 0, camera }) {
      if (camera) updateSurprises(time, dt, pixels, camera)
      const flick = s => .86 + .08 * Math.sin(time * 11 + s) + .06 * Math.sin(time * 23 + s * 2)
      for (const l of pathLamps) {
        const on = smooth(.35, .7, warmth), f = flick(l.seed)
        l.flame.visible = on > .02
        l.glow.material.opacity = on * .6 * f
        l.pool.material.opacity = on * .28 * f
      }
      lampGlass.emissiveIntensity = smooth(.35, .7, warmth) * .8
      for (const w of neighborWindows) {
        const on = smooth(w.at, w.at + .04, warmth) * flick(w.seed)
        w.mat.color.setRGB(1, .62, .3).multiplyScalar(.03 + on * 1.1)
        w.glow.material.opacity = on * .32
      }
      // 雪人被戳：歪头、帽子上的绒球弹一下，第二次挥手
      poke = Math.max(0, poke - dt * 1.2)
      const { head, hat, pompom, arms } = snowman.userData.parts
      const wob = Math.sin(time * 14) * poke
      head.rotation.z = pokeKind === 0 ? Math.sin(time * 6) * .22 * poke : wob * .05
      hat.position.y = .1 + Math.abs(Math.sin(time * 9)) * .05 * poke
      pompom.scale.setScalar(1 + Math.sin(time * 18) * .25 * poke)
      arms[1].rotation.z = -1.05 + (pokeKind === 1 ? Math.sin(time * 10) * .6 * poke - .5 * poke : 0)
      snowman.rotation.z = pokeKind === 2 ? wob * .04 : 0
      auroraMat.uniforms.time.value = time
      auroraMat.uniforms.power.value = 1 + surge * 1.3
      glintMat.uniforms.time.value = time
      glintMat.uniforms.pixels.value = pixels
      glintMat.uniforms.warmth.value = warmth
    },
    dispose() { for (const item of disposables) item.dispose?.() },
  }
}
