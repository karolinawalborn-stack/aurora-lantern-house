// 把当前画面排成一张纸质明信片：留白边框 + 底部手写感的落款 + 邮戳
const serif = '"Noto Serif SC","Songti SC","STSong","SimSun",serif'

export async function makePostcard({ image, to, from, message }) {
  const picture = new Image()
  picture.src = image
  await picture.decode()
  const w = picture.naturalWidth, h = picture.naturalHeight
  const pad = Math.round(w * .03), band = Math.round(h * .2)
  const canvas = document.createElement('canvas')
  canvas.width = w + pad * 2
  canvas.height = h + pad * 2 + band
  const c = canvas.getContext('2d')
  c.fillStyle = '#f3ead8'
  c.fillRect(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < 2400; i++) {
    c.fillStyle = Math.random() < .5 ? 'rgba(120,90,50,.05)' : 'rgba(255,255,255,.25)'
    c.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1 + Math.random() * 2, 1)
  }
  c.drawImage(picture, pad, pad)
  c.strokeStyle = 'rgba(90,64,36,.35)'
  c.lineWidth = Math.max(1, w / 1200)
  c.strokeRect(pad, pad, w, h)
  const top = h + pad * 2
  const title = '外面很冷，这里有一盏为你留的灯。'
  c.textBaseline = 'middle'
  c.fillStyle = '#3b2a1b'
  c.font = `600 ${Math.round(band * .2)}px ${serif}`
  c.fillText(title, pad, top + band * .32)
  c.fillStyle = '#7a5a3c'
  c.font = `500 ${Math.round(band * .12)}px ${serif}`
  const signature = [to ? `给 ${to}` : '', from ? `${from} 留` : ''].filter(Boolean).join('　·　') || '极光留灯屋'
  c.fillText(signature, pad, top + band * .62)
  if (message) {
    c.fillStyle = 'rgba(90,66,42,.75)'
    c.font = `400 ${Math.round(band * .095)}px ${serif}`
    const line = message.length > 38 ? message.slice(0, 37) + '…' : message
    c.fillText(line, pad, top + band * .84)
  }
  // 邮戳
  const r = band * .36, cx = canvas.width - pad - r * 1.15, cy = top + band * .5
  c.save()
  c.translate(cx, cy)
  c.rotate(-.12)
  c.strokeStyle = 'rgba(158,36,52,.78)'
  c.fillStyle = 'rgba(158,36,52,.78)'
  c.lineWidth = Math.max(2, band * .018)
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke()
  c.beginPath(); c.arc(0, 0, r * .8, 0, Math.PI * 2); c.stroke()
  c.textAlign = 'center'
  c.font = `600 ${Math.round(r * .24)}px ${serif}`
  c.fillText('极光留灯屋', 0, -r * .14)
  c.font = `500 ${Math.round(r * .2)}px ${serif}`
  const now = new Date()
  c.fillText(`${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`, 0, r * .3)
  c.restore()
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .92))
}
