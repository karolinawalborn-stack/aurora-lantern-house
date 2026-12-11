import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, VolumeX } from 'lucide-react'
import { random } from './random'

// 开场：深蓝雪夜 + 一点远处的暖光，先说那句话，再推门进去
export function Intro({ to, from, gift, blocked, onUnlock, onReveal, onFinish }) {
  const canvasRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [closing, setClosing] = useState(false)
  const timers = useRef([])
  const didClose = useRef(false)
  const callbacks = useRef(null)
  callbacks.current = { onUnlock, onReveal, onFinish }
  function finish(skip = false) {
    if (didClose.current) return
    didClose.current = true
    callbacks.current.onUnlock()
    callbacks.current.onReveal()
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (skip || reduce) { callbacks.current.onFinish(); return }
    setClosing(true)
    timers.current.push(setTimeout(() => callbacks.current.onFinish(), 1500))
  }
  useEffect(() => {
    const canvas = canvasRef.current, context = canvas.getContext('2d')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0, height = 0, scale = 1, frame = 0, pointerX = 0, pointerY = 0
    const start = performance.now(), rng = random(6196)
    const flakes = Array.from({ length: 220 }, () => ({
      x: rng(), y: rng(), depth: rng(), speed: .2 + rng() * .6, phase: rng() * Math.PI * 2, size: .5 + Math.pow(rng(), 4) * 4,
    }))
    function size() {
      width = canvas.clientWidth
      height = canvas.clientHeight
      scale = Math.min(1.65, devicePixelRatio)
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      context.setTransform(scale, 0, 0, scale, 0, 0)
      if (reduced) paint(start)
    }
    function paint(now) {
      if (!width || !height) return
      const time = (now - start) / 1000
      context.clearRect(0, 0, width, height)
      // 远处的一点暖光：随时间慢慢亮起
      const glow = Math.min(1, time / 3.2)
      const gx = width * .5, gy = height * .64
      const g = context.createRadialGradient(gx, gy, 0, gx, gy, Math.min(width, height) * .42)
      g.addColorStop(0, `rgba(255,190,110,${.36 * glow})`)
      g.addColorStop(.18, `rgba(255,150,70,${.13 * glow})`)
      g.addColorStop(1, 'rgba(255,140,60,0)')
      context.fillStyle = g
      context.fillRect(0, 0, width, height)
      context.fillStyle = `rgba(255,222,170,${.95 * glow})`
      context.beginPath()
      context.arc(gx, gy, 3.2 + Math.sin(time * 6) * .25, 0, Math.PI * 2)
      context.fill()
      for (const p of flakes) {
        const x = p.x * width + pointerX * p.depth * 24 + Math.sin(time * .3 + p.phase) * 14
        const y = ((p.y + time * p.speed * .03) % 1) * height + pointerY * p.depth * 14
        context.fillStyle = '#dbeaff'
        context.globalAlpha = (.18 + p.depth * .6) * (.7 + .3 * Math.sin(time * .8 + p.phase))
        context.beginPath()
        context.arc(x, y, p.size * (.4 + p.depth * .7), 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
      if (!reduced) frame = requestAnimationFrame(paint)
    }
    function pointer(event) {
      pointerX = event.clientX / innerWidth - .5
      pointerY = event.clientY / innerHeight - .5
    }
    window.addEventListener('resize', size)
    window.addEventListener('pointermove', pointer)
    size()
    if (!reduced) frame = requestAnimationFrame(paint)
    timers.current.push(setTimeout(() => setReady(true), reduced ? 600 : 3600))
    return () => {
      window.removeEventListener('resize', size)
      window.removeEventListener('pointermove', pointer)
      cancelAnimationFrame(frame)
      timers.current.forEach(clearTimeout)
    }
  }, [])
  const lead = gift ? `${from || '有人'} 为${to ? ' ' + to + ' ' : '你'}留了一盏灯` : (to ? `给 ${to}` : '')
  return <section className={'intro ' + (closing ? 'intro-closing' : '')} aria-label="开场"
    onClick={() => { if (ready) finish() }}>
    <canvas ref={canvasRef} aria-hidden="true" />
    <div className="intro-brand">极光留灯屋</div>
    <button className="intro-skip" onClick={event => { event.stopPropagation(); finish(true) }}>跳过 <ChevronRight size={15} /></button>
    <div className="intro-copy">
      {lead && <p className="intro-lead">{lead}</p>}
      <h1><span>外面很冷，</span><span>这里有一盏为你留的灯。</span></h1>
    </div>
    <div className="intro-enter">
      {ready && <button onClick={event => { event.stopPropagation(); finish() }}>
        {blocked && <VolumeX size={16} />}
        {blocked ? '推门进去（会开启音乐）' : '推门进去'}<ArrowRight size={16} />
      </button>}
    </div>
    <p className="intro-credit">作者：川野 · 抖音号：83462624018</p>
  </section>
}
