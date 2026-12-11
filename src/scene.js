import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { Pass } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { makeSky } from './sky'
import { random } from './random'
import { makeGallery } from './gallery'
import { makeCabin, lampColors } from './cabin'
import { makeYard } from './yard'

const TAU = Math.PI * 2
const damp = (a, b, speed, dt) => T.MathUtils.damp(a, b, speed, dt)
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
export const SECRET_IDS = ['lantern', 'letter', 'fire', 'tree', 'musicbox', 'skylight', 'pine', 'photo', 'frost', 'clock', 'starlamp', 'icicles', 'armchair', 'gifts', 'calendar', 'attic', 'starjar']

class WorldPass extends Pass {
  constructor(sky, scene, camera) {
    super()
    this.sky = sky
    this.scene = scene
    this.camera = camera
    this.needsSwap = false
  }
  render(renderer, writeBuffer, readBuffer) {
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
    renderer.clear()
    renderer.render(this.sky.scene, this.sky.camera)
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
  }
}

// 前景飘雪：沿用 aurora-noel 的雪花着色器，加入雪量控制
const snowVertex = `
  uniform float time; uniform float pixels; uniform float amount;
  attribute float seed; attribute float size;
  varying float vAlpha;
  void main(){
    vec3 p=position;
    p.y=mod(p.y-time*(.36+seed*.77)+32.,28.)-6.;
    p.x+=sin(time*.5+seed*37.+p.y*.32)*(.38+seed*.5);
    p.z+=cos(time*.39+seed*41.)*.53;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    vAlpha=smoothstep(2.5,8.,-mv.z)*(.24+seed*.61)*smoothstep(-5.5,-2.,p.y)*step(seed,amount);
    gl_PointSize=clamp(size*pixels*38./max(2.,-mv.z),1.,12.);
    gl_Position=projectionMatrix*mv;
  }
`
const snowFragment = `
  varying float vAlpha;
  void main(){
    float r=length(gl_PointCoord-.5);
    float a=(1.-smoothstep(.07,.48,r))*vAlpha;
    if(a<.018)discard;
    gl_FragColor=vec4(.7,.84,1.,a);
    #include <colorspace_fragment>
  }
`
const bokehVertex = `
  uniform float time; uniform float pixels; uniform float amount;
  attribute float seed;
  varying float vAlpha; varying float vSeed;
  void main(){
    vec3 p=position;
    p.y=mod(p.y-time*(.12+seed*.18),9.)-1.;
    p.x+=sin(time*.21+seed*20.)*.5;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    vSeed=seed;
    vAlpha=(.012+seed*.03)*smoothstep(.6,2.2,-mv.z)*(1.-smoothstep(7.,11.,-mv.z))*step(seed,amount);
    gl_PointSize=clamp((30.+seed*70.)*pixels/max(1.,-mv.z)*3.,4.,160.);
    gl_Position=projectionMatrix*mv;
  }
`
const bokehFragment = `
  varying float vAlpha; varying float vSeed;
  void main(){
    float r=length(gl_PointCoord-.5);
    float a=exp(-r*r*16.)*vAlpha;
    if(a<.004)discard;
    gl_FragColor=vec4(mix(vec3(.75,.86,1.),vec3(1.,.88,.7),vSeed*.4),a);
  }
`

function snowfall(lite) {
  const rng = random(4817), points = [], sizes = [], seeds = []
  for (let i = 0; i < (lite ? 500 : 1600); i++) {
    const angle = rng() * TAU, r = 4 + Math.sqrt(rng()) * 26
    points.push(Math.cos(angle) * r, rng() * 28, Math.sin(angle) * r)
    sizes.push(.85 + Math.pow(rng(), 4) * 4.3)
    seeds.push(rng())
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('seed', new T.Float32BufferAttribute(seeds, 1))
  geo.setAttribute('size', new T.Float32BufferAttribute(sizes, 1))
  const snow = new T.Points(geo, new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, pixels: { value: 1 }, amount: { value: .7 } },
    vertexShader: snowVertex, fragmentShader: snowFragment, transparent: true, depthWrite: false, toneMapped: false,
  }))
  snow.frustumCulled = false
  return snow
}

function bokeh(lite) {
  const rng = random(733), points = [], seeds = []
  for (let i = 0; i < (lite ? 8 : 18); i++) {
    points.push((rng() - .5) * 18, rng() * 9, 5 + rng() * 9)
    seeds.push(rng())
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('seed', new T.Float32BufferAttribute(seeds, 1))
  const points3 = new T.Points(geo, new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, pixels: { value: 1 }, amount: { value: .7 } },
    vertexShader: bokehVertex, fragmentShader: bokehFragment, transparent: true, depthWrite: false, toneMapped: false,
  }))
  points3.frustumCulled = false
  points3.renderOrder = 20
  return points3
}

export function createWorld(element, options) {
  const { lite, hand, audio, onEvent = () => {}, overlay = {} } = options
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new T.WebGLRenderer({ alpha: false, antialias: lite, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  renderer.autoClear = false
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = !lite
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.domElement.setAttribute('role', 'img')
  renderer.domElement.setAttribute('aria-label', '雪夜里的微缩玻璃小屋，拖动旋转，滚动缩放，点击屋里的物件互动')
  element.append(renderer.domElement)

  const scene = new T.Scene()
  scene.fog = new T.Fog('#0c1b2b', 9, 42)
  const camera = new T.PerspectiveCamera(32, 1, .1, 140)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.enableDamping = !reduce
  controls.dampingFactor = .07
  controls.minDistance = 4.2
  controls.maxDistance = 16
  controls.minPolarAngle = 1.0
  controls.maxPolarAngle = 1.53
  controls.minAzimuthAngle = -1.05
  controls.maxAzimuthAngle = 1.05
  controls.rotateSpeed = .6
  // 默认机位：小屋占满画面，视平线略高于屋脊，林线与极光在屋顶上方
  const home = { target: new T.Vector3(.05, 1.86, .25), azimuth: -.32, polar: 1.48, distance: 8, fov: 32 }
  controls.target.copy(home.target)

  const sky = makeSky(lite, { terrain: false })
  const yard = makeYard({ lite })
  const cabin = makeCabin({ lite })
  // 小屋地基半埋进雪里：屋外雪面（cabin 局部 y=-.2）正好落在 y=0
  cabin.root.scale.setScalar(1.1)
  cabin.root.position.y = .22
  const world = new T.Group()
  world.add(yard.root, cabin.root)
  const gallery = makeGallery(reduce, renderer, { layout: cabin.slots, idleScale: .2, activeScale: .66, previewDistance: 3.6, shine: .2 })
  cabin.root.add(gallery.root)
  const snow = snowfall(lite)
  scene.add(world, snow)

  // 灯光：冷月光投射接地阴影，暖光只来自屋内与烛杯
  scene.add(new T.HemisphereLight('#7f9fcf', '#20150e', .55))
  const moon = new T.DirectionalLight('#a9c4ff', 1.35)
  moon.position.set(-7, 11, -5)
  moon.castShadow = true
  moon.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048)
  Object.assign(moon.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 34 })
  moon.shadow.bias = -.0004
  moon.shadow.normalBias = .02
  moon.shadow.radius = 3
  const key = new T.DirectionalLight('#ffd6a8', .3)
  key.position.set(-6, 5, 9)
  const rim = new T.DirectionalLight('#6fb4ff', .75)
  rim.position.set(5, 6, -8)
  scene.add(moon, key, rim)
  const generator = new T.PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const environment = generator.fromScene(studio, .04)
  scene.environment = environment.texture
  scene.environmentIntensity = .32
  studio.dispose()
  generator.dispose()

  const worldPass = new WorldPass(sky, scene, camera)
  const target = lite ? null : new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType })
  const composer = lite ? null : new EffectComposer(renderer, target)
  const bloom = lite ? null : new UnrealBloomPass(new T.Vector2(1, 1), .5, .55, .8)
  const output = lite ? null : new OutputPass()
  if (composer) { composer.addPass(worldPass); composer.addPass(bloom); composer.addPass(output) }

  // ---------- 拾取 ----------
  const ray = new T.Raycaster()
  const ndc = new T.Vector2()
  const labels = new Map()
  for (const item of [...cabin.interactables, ...yard.interactables]) labels.set(item.id, item)
  let solids = []
  function collectSolids() {
    solids = []
    // 只在小屋范围内做拾取与遮挡判断：雪地网格有四万多个三角面，逐帧求交太贵
    for (const item of yard.interactables) item.object.traverse(object => { if (object.isMesh) solids.push(object) })
    cabin.root.traverse(object => {
      if (!object.isMesh || object.isInstancedMesh && object.count > 60 || !object.visible) return
      if (object.userData.interactId || !object.material.transparent) solids.push(object)
    })
  }
  collectSolids()
  function inGallery(object) {
    for (let o = object; o; o = o.parent) if (o === gallery.root) return true
    return false
  }
  function pick(x, y) {
    ndc.set(x, y)
    ray.setFromCamera(ndc, camera)
    // 跳过隐藏中的物体（比如还没出场的狐狸）
    const hit = ray.intersectObjects(solids, false).find(h => { for (let o = h.object; o; o = o.parent) if (!o.visible) return false; return true })
    if (!hit) return null
    if (inGallery(hit.object)) {
      const id = gallery.hit(camera, x, y)
      return id ? { id: 'photo', photo: id, point: hit.point } : null
    }
    const id = hit.object.userData.interactId
    return id ? { id, point: hit.point } : null
  }

  // ---------- 状态 ----------
  let frameId = 0, prev = null, time = 0, pixels = 1, disposed = false, shadowTick = 0
  // 自适应画质：持续掉帧时逐级降低渲染分辨率
  let quality = 1, perfClock = 0, perfFrames = 0, perfGrace = 2.5
  function adapt(dt) {
    perfGrace -= dt
    if (perfGrace > 0) return
    perfClock += dt; perfFrames++
    if (perfClock < 2) return
    const fps = perfFrames / perfClock
    perfClock = 0; perfFrames = 0
    // 后台或失焦窗口会被浏览器节流，不能据此降画质
    const trusted = document.visibilityState === 'visible' && document.hasFocus()
    if (trusted && fps < 26 && quality > .6) { quality = Math.max(.6, quality - .2); resize(); perfGrace = 1 }
  }
  let lit = false, warmth = .06, lanternLevel = 0, fire = .2, stoke = 0, treeMode = 0, treeBurst = 0
  let music = false, surge = 0, shootT = -1, finale = 0, finaleOn = false, beacon = null, letterHint = false
  let snowAmount = .7, lamp = 'amber', cinema = false, cinemaClock = 0
  let focusState = null, anim = null, hovered = null
  const pointer = { x: 0, y: 0, active: false, dirty: false }
  const press = { x: 0, y: 0, time: 0, id: null }
  let lastHand = { gesture: 'idle', present: false }
  const tmp = new T.Vector3(), tmp2 = new T.Vector3()
  let gust = 0
  // ---------- 进屋：站在屋里，拖动环顾四周 ----------
  const insideSpots = {
    door: { pos: [.2, .74, .86], look: [-.15, .55, -.9] },
    hearth: { pos: [-.02, .64, .2], look: [-.75, .5, -.75] },
    window: { pos: [.3, .84, .42], look: [1.45, .98, -.02] },
    up: { pos: [-.25, .72, .25], look: [-.72, 1.85, 0] },
    // 坐进扶手椅：眼睛在椅背前，正对敞开的前面，看门外的雪
    chair: { pos: [-.64, .64, .56], look: [.1, .5, 2.42] },
    // 阁楼：跪坐在栏杆后面，俯看整个屋子和门外的雪
    attic: { pos: [-.16, 1.88, -.26], look: [-.45, .62, 1.0] },
  }
  let inside = null, outsideView = null, look = null
  function spotWorld(name) {
    const s = insideSpots[name] || insideSpots.door
    return { pos: cabin.root.localToWorld(new T.Vector3(...s.pos)), look: cabin.root.localToWorld(new T.Vector3(...s.look)) }
  }
  function setSpot(name) {
    if (!inside) return enterInside(name)
    if (name === 'attic') emit('discover', 'attic')
    const s = spotWorld(name)
    inside.ready = false
    inside.spot = name
    animateTo(s.pos, s.look, inside.fov, 1.2)
    anim.done = () => {
      const d = s.look.clone().sub(s.pos).normalize()
      Object.assign(inside, { pos: s.pos, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y), ready: true })
    }
    emit('inside', name)
  }
  function enterInside(name = 'door') {
    if (!lit) { emit('toast', '屋里还暗着，先点亮窗台上的那盏灯吧。'); emit('nudge', 'lantern'); return }
    if (cinema) return
    if (inside) return setSpot(name)
    if (focusState) { focusState = null; emit('focus', null) }
    gallery.release()
    outsideView = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov }
    controls.enabled = false
    inside = { spot: name, ready: false, fov: 62, yaw: 0, pitch: 0, pos: new T.Vector3() }
    gallery.setPreview(.78, .42)
    const s = spotWorld(name)
    animateTo(s.pos, s.look, 62, 1.9)
    anim.done = () => {
      const d = s.look.clone().sub(s.pos).normalize()
      Object.assign(inside, { pos: s.pos, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y), ready: true })
    }
    emit('inside', name)
  }
  function exitInside() {
    if (!inside) return
    inside = null
    gallery.release()
    gallery.setPreview(3.6, .66)
    const v = outsideView || { position: homePosition(), target: home.target.clone(), fov: home.fov }
    animateTo(v.position, v.target, v.fov, 1.6)
    anim.release = true
    emit('inside', null)
  }
  const lookDir = new T.Vector3()
  function applyInside(dt) {
    const p = inside.pitch, y = inside.yaw
    lookDir.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p))
    camera.position.copy(inside.pos)
    controls.target.copy(inside.pos).add(lookDir)
    camera.lookAt(controls.target)
    const f = damp(camera.fov, inside.fov, 8, dt)
    if (Math.abs(f - camera.fov) > .01) { camera.fov = f; camera.updateProjectionMatrix() }
  }
  // 点灯之后，狐狸和雪橇会隔一阵出现一次
  let foxTimer = 8, sleighTimer = 22, seenFox = false, seenSleigh = false
  function startSleigh() {
    if (!yard.startSleigh()) return
    emit('sleigh')
    if (!seenSleigh) { seenSleigh = true; emit('toast', '抬头看——一架雪橇正从极光前面飞过。') }
  }
  function startFox() {
    if (!yard.startFox()) return
    if (!seenFox) { seenFox = true; emit('toast', '有只小狐狸从林子里跑出来了，正往雪人那边去。') }
  }

  function emit(type, payload) { try { onEvent(type, payload) } catch (error) { console.error(error) } }
  function homePosition(out = new T.Vector3()) {
    return out.setFromSphericalCoords(home.distance, home.polar, home.azimuth).add(home.target)
  }
  function animateTo(position, targetPoint, fov, duration = 1.15, orbit = false) {
    anim = { from: camera.position.clone(), to: position.clone(), fromT: controls.target.clone(), toT: targetPoint.clone(), fromF: camera.fov, toF: fov, t: 0, duration: reduce ? .01 : duration }
    if (orbit) {
      // 绕目标走弧线：直线插值会从屋顶和松树里穿过去
      anim.s0 = new T.Spherical().setFromVector3(anim.from.clone().sub(anim.fromT))
      anim.s1 = new T.Spherical().setFromVector3(anim.to.clone().sub(anim.toT))
    }
    controls.enabled = false
  }
  const orbitTmp = new T.Spherical()
  function focus(id) {
    const item = labels.get(id)
    if (!item?.focus || inside) return
    const at = cabin.root.localToWorld(new T.Vector3(...item.focus.at))
    const dir = new T.Vector3(...item.focus.dir).normalize()
    const pos = at.clone().addScaledVector(dir, item.focus.dist)
    if (!focusState) focusState = { saved: { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov } }
    focusState.id = id
    animateTo(pos, at, item.focus.fov)
    emit('focus', id)
  }
  function exitFocus() {
    if (!focusState) return
    const { saved } = focusState
    focusState = null
    animateTo(saved.position, saved.target, saved.fov, 1)
    anim.release = true
    gallery.release()
    emit('focus', null)
  }
  function light() {
    if (lit) return
    lit = true
    surge = Math.max(surge, .6)
    emit('lit')
  }
  function shake(power = 1) {
    cabin.shakePine(power)
    gust = 1
    emit('discover', 'pine')
    emit('toast', '树枝上的积雪簌簌落下来，雪又下大了一点。')
  }
  function activate(hit) {
    if (!hit) {
      if (gallery.selected) gallery.release()
      return
    }
    const { id } = hit
    if (id === 'photo') {
      gallery.tap(camera, ndc.x, ndc.y)
      emit('discover', 'photo')
      return
    }
    if (id === 'lantern') {
      if (!lit) { light(); emit('toast', '灯亮了。外面很冷，这里有一盏为你留的灯。') }
      else { surge = Math.max(surge, .35); emit('toast', '这盏灯会一直亮着，等你回来。') }
      emit('discover', 'lantern')
      return
    }
    if (id === 'fox') {
      if (yard.pokeFox()) emit('toast', '狐狸一头扎进雪里，又甩甩脑袋跑开了。')
      return
    }
    if (id === 'snowman') {
      const kind = yard.pokeSnowman()
      emit('toast', ['雪人歪了歪脑袋。', '雪人朝你挥了挥树枝手。', '雪人晃了晃，胡萝卜鼻子还在。'][kind])
      return
    }
    if (!lit && id !== 'pine' && id !== 'icicles') {
      emit('toast', '屋里还暗着，先点亮窗台上的那盏灯吧。')
      emit('nudge', 'lantern')
      return
    }
    if (id === 'letter') { focus('letter'); emit('discover', 'letter'); emit('letter'); return }
    if (id === 'fire') {
      stoke = 1
      cabin.stoke()
      emit('discover', 'fire')
      emit('toast', '柴火噼啪一声，屋里又暖了一点。')
      return
    }
    if (id === 'tree') {
      treeMode = (treeMode + 1) % 3
      treeBurst = 1
      emit('discover', 'tree')
      emit('toast', ['小树换上了暖金色的灯。', '莓果红的灯开始一闪一闪。', '小树的灯变成了极光的颜色。'][treeMode])
      return
    }
    if (id === 'musicbox') { emit('discover', 'musicbox'); emit('music'); return }
    if (id === 'skylight') {
      surge = 1
      shootT = 0
      if (inside) setSpot('up')
      else focus('skylight')
      emit('discover', 'skylight')
      emit('toast', '抬头看，极光正从天窗上方流过。')
      return
    }
    if (id === 'pine') shake(1)
    if (id === 'icicles') {
      const count = cabin.ringIcicles()
      emit('discover', 'icicles')
      emit('chimes', { kind: 'icicle', count })
      emit('toast', '屋檐下的冰柱叮叮当当，响了一整串。')
    }
    if (id === 'clock') {
      cabin.strikeClock()
      emit('discover', 'clock')
      emit('chimes', { kind: 'bell', count: 12 })
      emit('toast', '老挂钟的指针转到了十二点，当、当、当……')
      focus('clock')
    }
    if (id === 'frost') {
      cabin.writeFrost()
      emit('discover', 'frost')
      emit('toast', '对着窗玻璃哈一口气，霜上慢慢显出了字。')
      focus('frost')
    }
    if (id === 'starlamp') {
      const on = cabin.toggleStarLamp()
      emit('discover', 'starlamp')
      emit('toast', on ? '纸星星灯转起来了，墙上、屋顶上，到处都是小星星。' : '星星灯慢慢停了下来。')
    }
    if (id === 'cocoa') {
      cabin.sipCocoa()
      emit('toast', '热可可还烫着，冒出一小团心形的热气。')
    }
    if (id === 'attic') {
      emit('discover', 'attic')
      emit('toast', '顺着木梯爬上阁楼。从这里往下看，炉火、小树、门外的雪都在脚下。')
      if (inside) setSpot('attic')
      else enterInside('attic')
    }
    if (id === 'starjar') {
      if (cabin.openStarJar()) {
        emit('discover', 'starjar')
        emit('chimes', { kind: 'icicle', count: 8 })
        emit('toast', '拧开星星罐，一罐小星星慢慢飘了出来，飘满了阁楼和屋顶。')
      }
    }
    if (id === 'armchair') {
      emit('discover', 'armchair')
      emit('toast', '在扶手椅里坐下来，盖好毯子，看外面的雪慢慢下。')
      if (inside) setSpot('chair')
      else enterInside('chair')
    }
    if (id === 'gifts') {
      const result = cabin.openGift()
      if (result === 'opened') {
        emit('discover', 'gifts')
        emit('chimes', { kind: 'handbell', count: 3 })
        emit('toast', '拆开了树下的红礼盒——里面是一只小铜铃，轻轻一晃就响。')
        focus('gifts')
      } else {
        emit('chimes', { kind: 'handbell', count: 2 })
        emit('toast', '小铜铃叮叮响了两声。')
      }
    }
    if (id === 'calendar') {
      const r = cabin.openCalendar()
      if (r.opening) {
        emit('discover', 'calendar')
        emit('chimes', { kind: 'handbell', count: 1 })
        emit('toast', r.day === 25 ? '二十四格全打开了——今天就是圣诞节。'
          : r.day === 0 ? '还没到十二月，先偷偷打开第一格吧。'
          : `降临历开到了第 ${r.n} 格，里面藏着一颗小金星。离圣诞还有 ${25 - r.day} 天。`)
        focus('calendar')
      } else emit('toast', '把今天这扇小门轻轻合上了。')
    }
  }

  // ---------- 输入 ----------
  const surface = renderer.domElement
  function coordinates(event) {
    const rect = surface.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    pointer.x = (event.clientX - rect.left) / rect.width * 2 - 1
    pointer.y = 1 - (event.clientY - rect.top) / rect.height * 2
    pointer.active = true
    pointer.dirty = true
    pointer.clientX = event.clientX - rect.left
    pointer.clientY = event.clientY - rect.top
  }
  const lookMove = event => {
    if (!inside?.ready || !look || event.pointerId !== press.id || anim) return
    const dx = event.clientX - look.x, dy = event.clientY - look.y
    look.x = event.clientX; look.y = event.clientY
    inside.yaw -= dx * .0045
    inside.pitch = T.MathUtils.clamp(inside.pitch + dy * .0045, -1.1, 1.3)
  }
  const wheel = event => {
    if (!inside) return
    event.preventDefault()
    inside.fov = T.MathUtils.clamp(inside.fov + event.deltaY * .03, 36, 80)
  }
  const down = event => {
    if (event.button !== 0) return
    look = { x: event.clientX, y: event.clientY }
    coordinates(event)
    Object.assign(press, { x: event.clientX, y: event.clientY, time: performance.now(), id: event.pointerId })
  }
  const up = event => {
    if (event.pointerId !== press.id) return
    press.id = null
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y)
    if (moved > 8 || performance.now() - press.time > 1200 || anim) return
    coordinates(event)
    if (cinema) return
    activate(pick(pointer.x, pointer.y))
  }
  const leave = () => { pointer.active = false; pointer.dirty = true }
  const keydown = event => {
    if (event.target?.closest?.('input,textarea')) return
    if (event.key === 'Escape') { if (focusState) exitFocus(); else if (inside) exitInside() }
    if (inside?.ready) {
      if (event.key === 'ArrowLeft') inside.yaw += .12
      if (event.key === 'ArrowRight') inside.yaw -= .12
      if (event.key === 'ArrowUp') inside.pitch = Math.min(1.3, inside.pitch + .1)
      if (event.key === 'ArrowDown') inside.pitch = Math.max(-1.1, inside.pitch - .1)
    }
  }
  surface.addEventListener('pointermove', coordinates)
  surface.addEventListener('pointerleave', leave)
  surface.addEventListener('pointerdown', down)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointermove', lookMove)
  surface.addEventListener('wheel', wheel, { passive: false })
  window.addEventListener('keydown', keydown)

  function resize() {
    const w = element.clientWidth, h = element.clientHeight
    if (!w || !h) return
    const ratio = w / h
    pixels = Math.max(.6, Math.min(lite ? 1 : 1.6, window.devicePixelRatio || 1) * quality)
    renderer.setPixelRatio(pixels)
    renderer.setSize(w, h, false)
    if (composer) { composer.setPixelRatio(pixels); composer.setSize(w, h) }
    sky.resize(w, h)
    camera.aspect = ratio
    const halfWidth = 2.75, halfHeight = 2.15
    const tan = Math.tan(T.MathUtils.degToRad(home.fov / 2))
    const needed = Math.max(halfHeight / tan, halfWidth / (tan * ratio))
    const first = !resize.done
    home.distance = Math.max(6.8, needed)
    controls.maxDistance = Math.max(16, home.distance * 1.6)
    if (first) {
      resize.done = true
      camera.fov = home.fov
      const start = homePosition()
      if (!reduce) {
        // 开场：先贴近那扇还暗着的窗，再沿弧线退后，露出整间小屋和身后的雪林
        const windowPoint = cabin.anchors.lantern.getWorldPosition(new T.Vector3())
        windowPoint.y += .12
        const near = new T.Vector3().setFromSphericalCoords(4.6, 1.4, 1.2).add(windowPoint)
        camera.position.copy(near)
        controls.target.copy(windowPoint)
        camera.fov = 20
        camera.lookAt(windowPoint)
        animateTo(start, home.target, home.fov, 7, true)
        anim.release = true
      } else {
        camera.position.copy(start)
      }
    }
    camera.updateProjectionMatrix()
    controls.update()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(element)
  resize()

  // ---------- 屏幕标注 ----------
  const tip = overlay.tip, mark = overlay.beacon
  function project(object, out) {
    object.getWorldPosition(tmp)
    tmp.y += .12
    tmp.project(camera)
    out.x = (tmp.x * .5 + .5) * element.clientWidth
    out.y = (-tmp.y * .5 + .5) * element.clientHeight
    out.visible = tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05
    return out
  }
  const screen = { x: 0, y: 0, visible: false }

  function updateHover() {
    if (!pointer.dirty) return
    pointer.dirty = false
    const hit = pointer.active && !anim && !cinema ? pick(pointer.x, pointer.y) : null
    const id = hit?.id ?? null
    hovered = id
    surface.style.cursor = id ? 'pointer' : 'grab'
    if (tip) {
      if (id) {
        tip.textContent = id === 'photo' ? '墙上的照片' : labels.get(id)?.label || ''
        tip.style.transform = `translate(${pointer.clientX + 16}px, ${pointer.clientY - 10}px)`
        tip.dataset.show = 'true'
      } else tip.dataset.show = 'false'
    }
  }

  function tick(now) {
    if (disposed) return
    frameId = requestAnimationFrame(tick)
    const dt = prev === null ? 1 / 60 : Math.min(.1, Math.max(0, (now - prev) / 1000))
    prev = now
    time += reduce ? dt * .25 : dt

    // 手势：食指移动 = 光标，捏合 = 点击，张开手掌 = 摇一摇门外的松树
    const current = hand?.current
    if (current?.present) {
      pointer.x = current.x * 2 - 1
      pointer.y = 1 - current.y * 2
      pointer.clientX = current.x * element.clientWidth
      pointer.clientY = current.y * element.clientHeight
      pointer.active = current.gesture !== 'fist'
      pointer.dirty = true
      if (current.gesture === 'pinch' && lastHand.gesture !== 'pinch') activate(pick(pointer.x, pointer.y))
      if (current.gesture === 'open' && lastHand.gesture !== 'open') shake(.8)
    }
    lastHand = current || lastHand

    // 相机动画
    if (anim) {
      anim.t = Math.min(1, anim.t + dt / anim.duration)
      const k = ease(anim.t)
      controls.target.lerpVectors(anim.fromT, anim.toT, k)
      if (anim.s0) {
        orbitTmp.set(
          T.MathUtils.lerp(anim.s0.radius, anim.s1.radius, k),
          T.MathUtils.lerp(anim.s0.phi, anim.s1.phi, k),
          T.MathUtils.lerp(anim.s0.theta, anim.s1.theta, k),
        )
        camera.position.setFromSpherical(orbitTmp).add(controls.target)
      } else camera.position.lerpVectors(anim.from, anim.to, k)
      camera.fov = T.MathUtils.lerp(anim.fromF, anim.toF, k)
      camera.updateProjectionMatrix()
      camera.lookAt(controls.target)
      if (anim.t >= 1) {
        const release = anim.release, done = anim.done
        anim = null
        if (release && !focusState && !cinema && !inside) controls.enabled = true
        done?.()
      }
    } else if (cinema) {
      cinemaClock += dt
      const az = home.azimuth + Math.sin(cinemaClock * .08) * .62
      const polar = 1.3 + Math.sin(cinemaClock * .083) * .1
      const dist = home.distance * (.9 + .1 * Math.sin(cinemaClock * .07))
      tmp2.setFromSphericalCoords(dist, polar, az).add(home.target)
      camera.position.lerp(tmp2, 1 - Math.exp(-dt * 1.4))
      controls.target.lerp(home.target, 1 - Math.exp(-dt * 2))
      camera.lookAt(controls.target)
    } else if (inside?.ready) applyInside(dt)
    else if (controls.enabled) controls.update()
    // 特写镜头时控制器停用：不能再调用 update，否则它会按最小距离、俯仰角限制把镜头推回去
    else camera.lookAt(controls.target)

    // 氛围状态
    warmth = damp(warmth, lit ? 1 : .06, lit ? .55 : 2, dt)
    lanternLevel = damp(lanternLevel, lit ? 1 : 0, 2.6, dt)
    stoke = Math.max(0, stoke - dt * .45)
    treeBurst = Math.max(0, treeBurst - dt * .7)
    fire = damp(fire, (lit ? .72 : .2) + stoke * .8, 3, dt)
    surge = Math.max(finaleOn ? .8 : 0, surge - dt * .16)
    finale = damp(finale, finaleOn ? 1 : 0, 1.2, dt)
    if (shootT >= 0) { shootT += dt / 1.6; if (shootT > 1) shootT = finaleOn && Math.random() < .5 ? 0 : -1 }
    const level = audio?.current || 0

    cabin.update({
      time, dt, warmth, lantern: lanternLevel, fire, stoke, music, audio: level, treeMode, treeBurst,
      finale, reduce, pixels, camera, letterHint, viewH: renderer.domElement.height,
    })
    if (lit && !reduce) {
      foxTimer -= dt; sleighTimer -= dt
      if (foxTimer <= 0) { foxTimer = 50 + Math.random() * 35; startFox() }
      if (sleighTimer <= 0) { sleighTimer = 70 + Math.random() * 40; startSleigh() }
    }
    yard.update({ time, dt, pixels, warmth, surge, camera })
    gust = Math.max(0, gust - dt * .3)
    snow.material.uniforms.amount.value = Math.min(1, snowAmount + gust * .45)
    gallery.frame(camera, { x: 0, y: 0, active: false, pinch: false, hand: false }, time, dt, 0)
    gallery.setTone(.3 + warmth * .52)
    snow.material.uniforms.time.value = time
    snow.material.uniforms.pixels.value = pixels
    sky.uniforms.time.value = time
    sky.uniforms.surge.value = surge
    sky.uniforms.shoot.value = shootT < 0 ? 0 : shootT
    key.intensity = .16 + warmth * .3
    // 阴影不必每帧重算：静态场景每 6 帧刷新一次
    renderer.shadowMap.needsUpdate = (++shadowTick % 6 === 0) || anim !== null
    adapt(dt)
    // 拉近看照片时金属相框会占满半个画面，暂时收起辉光，保证照片本身的颜色
    if (bloom) bloom.strength = damp(bloom.strength, gallery.selected ? .06 : .42 + warmth * .14 + finale * .2, 6, dt)

    updateHover()
    if (mark) {
      const anchor = beacon && cabin.anchors[beacon]
      if (anchor && !anim && !focusState && !cinema && !inside) {
        project(anchor, screen)
        mark.style.transform = `translate(${screen.x}px, ${screen.y}px)`
        mark.dataset.show = screen.visible ? 'true' : 'false'
      } else mark.dataset.show = 'false'
    }
    render()
  }
  function render() {
    if (composer) composer.render()
    else { worldPass.renderToScreen = true; worldPass.render(renderer, null, null) }
  }
  frameId = requestAnimationFrame(tick)

  return {
    setPhotos(items) { gallery.update(items.slice(0, cabin.slots.length)); collectSolids() },
    setLamp(color) { lamp = lampColors[color] ? color : 'amber'; cabin.setLamp(lamp) },
    setSnow(value) {
      snowAmount = value
      snow.material.uniforms.amount.value = value
    },
    setPlaque(options) { yard.setPlaque(options); cabin.setFrostText(options.name || '') },
    enterInside,
    exitInside,
    setSpot,
    get inside() { return inside?.spot ?? null },
    setMusic(value) { music = value },
    setBeacon(id) { beacon = id },
    setLetterHint(value) { letterHint = value },
    light,
    shake,
    fox: startFox,
    sleigh: startSleigh,
    focus,
    exitFocus,
    get lit() { return lit },
    get debug() { return { renderer, scene, camera, controls, composer, cabin, yard, gallery, pick, get busy() { return Boolean(anim) } } },
    setCinema(value) {
      if (cinema === value) return
      cinema = value
      if (value) {
        if (inside) { inside = null; gallery.setPreview(3.6, .66); emit('inside', null) }
        if (focusState) { focusState = null; emit('focus', null) }
        anim = null
        controls.enabled = false
        cinemaClock = 0
      } else controls.enabled = true
    },
    finale() {
      finaleOn = true
      setTimeout(startSleigh, 5200)
      shootT = 0
      treeBurst = 1
      if (!lit) light()
    },
    snapshot(scale = 2) {
      const w = element.clientWidth, h = element.clientHeight
      const ratio = Math.max(pixels, Math.min(2.6, pixels * scale, 3400 / Math.max(w, h)))
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
      if (composer) { composer.setPixelRatio(ratio); composer.setSize(w, h) }
      sky.resize(w, h)
      render()
      const url = surface.toDataURL('image/jpeg', .93)
      renderer.setPixelRatio(pixels)
      renderer.setSize(w, h, false)
      if (composer) { composer.setPixelRatio(pixels); composer.setSize(w, h) }
      render()
      return url
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frameId)
      observer.disconnect()
      controls.dispose()
      surface.removeEventListener('pointermove', coordinates)
      surface.removeEventListener('pointerleave', leave)
      surface.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointermove', lookMove)
      surface.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keydown)
      gallery.dispose()
      cabin.dispose()
      yard.dispose()
      sky.dispose()
      environment.dispose()
      snow.geometry.dispose(); snow.material.dispose()
      bloom?.dispose()
      output?.dispose()
      composer?.dispose()
      target?.dispose()
      renderer.dispose()
      surface.remove()
    },
  }
}
