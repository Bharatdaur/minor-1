const WIDTH = 1200
const HEIGHT = 1500
const DISPLAY = '"Bricolage Grotesque Variable", system-ui, sans-serif'
const TEXT = '"Instrument Sans Variable", system-ui, sans-serif'

async function loadImage(src: string) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}

/** Draws the visitor's island on a night sky and downloads it. Everything stays in the browser. */
export async function savePostcard(island: HTMLCanvasElement | null, trees: number) {
  const [picture] = await Promise.all([
    island ?? loadImage('/island/tonight.webp'),
    document.fonts.load(`700 84px ${DISPLAY}`),
    document.fonts.load(`400 40px ${TEXT}`),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const draw = canvas.getContext('2d')
  if (!draw) throw new Error('No 2D canvas')

  draw.fillStyle = '#16324a'
  draw.fillRect(0, 0, WIDTH, HEIGHT)
  draw.fillStyle = '#dfeaf2'
  for (let i = 0; i < 70; i++) {
    draw.beginPath()
    draw.arc((i * 733) % WIDTH, (i * 419) % 1120, 1 + (i % 3) * 0.7, 0, Math.PI * 2)
    draw.fill()
  }
  draw.fillStyle = '#e9f0f5'
  draw.beginPath()
  draw.arc(1010, 170, 62, 0, Math.PI * 2)
  draw.fill()
  draw.drawImage(picture, 0, 50, WIDTH, WIDTH)

  draw.fillStyle = '#ffffff'
  draw.textAlign = 'center'
  draw.font = `700 84px ${DISPLAY}`
  draw.fillText('My EcoQuest island', WIDTH / 2, 1318)
  draw.font = `400 40px ${TEXT}`
  const line = trees > 0 ? `I planted ${trees} ${trees === 1 ? 'tree' : 'trees'} here.` : 'Help the planet. Grow your island.'
  draw.fillText(line, WIDTH / 2, 1392)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('No picture'))), 'image/png')
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'my-ecoquest-island.png'
  link.click()
  // Give the browser time to start the download before releasing the picture.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
