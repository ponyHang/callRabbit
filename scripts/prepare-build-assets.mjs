import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')
const buildDir = path.join(rootDir, 'build')

const palette = {
  navy: { r: 12, g: 22, b: 39, a: 255 },
  slate: { r: 25, g: 42, b: 72, a: 255 },
  mint: { r: 38, g: 208, b: 124, a: 255 },
  aqua: { r: 34, g: 197, b: 182, a: 255 },
  white: { r: 244, g: 247, b: 251, a: 255 },
  ink: { r: 10, g: 16, b: 28, a: 255 }
}

main()

function main() {
  ensureDir(buildDir)

  const sourcePng = path.join(rootDir, 'resources', 'assets', 'GoRabbitLogo.png')
  const targetPng = path.join(buildDir, 'icon.png')
  if (fs.existsSync(sourcePng)) {
    fs.copyFileSync(sourcePng, targetPng)
  }

  const iconCanvas = createCanvas(256, 256)
  renderIcon(iconCanvas)
  writeIco(path.join(buildDir, 'icon.ico'), iconCanvas)

  const headerCanvas = createCanvas(150, 57, palette.navy)
  renderHeader(headerCanvas)
  writeBmp24(path.join(buildDir, 'installerHeader.bmp'), headerCanvas)

  const sidebarCanvas = createCanvas(164, 314, palette.navy)
  renderSidebar(sidebarCanvas)
  writeBmp24(path.join(buildDir, 'installerSidebar.bmp'), sidebarCanvas)

  console.log('[prepare-build-assets] generated build/icon.ico, build/icon.png, build/installerHeader.bmp, build/installerSidebar.bmp')
}

function createCanvas(width, height, background = { r: 0, g: 0, b: 0, a: 0 }) {
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      setPixel(pixels, width, x, y, background)
    }
  }
  return { width, height, pixels }
}

function renderIcon(canvas) {
  fillRoundedRect(canvas, 18, 18, 220, 220, 52, { r: 11, g: 24, b: 42, a: 255 })
  fillVerticalGradient(canvas, 24, 24, 208, 208, { r: 15, g: 35, b: 61, a: 255 }, { r: 31, g: 63, b: 102, a: 255 })
  fillCircle(canvas, 70, 70, 56, { r: 38, g: 208, b: 124, a: 72 })
  fillCircle(canvas, 186, 182, 64, { r: 34, g: 197, b: 182, a: 48 })
  fillEllipse(canvas, 92, 76, 28, 54, palette.mint)
  fillEllipse(canvas, 164, 76, 28, 54, palette.aqua)
  fillCircle(canvas, 128, 142, 64, palette.white)
  fillCircle(canvas, 112, 136, 8, palette.ink)
  fillCircle(canvas, 144, 136, 8, palette.ink)
  fillRoundedRect(canvas, 108, 172, 40, 12, 6, { r: 27, g: 191, b: 132, a: 255 })
  fillCircle(canvas, 128, 158, 10, { r: 27, g: 191, b: 132, a: 255 })
}

function renderHeader(canvas) {
  fillVerticalGradient(canvas, 0, 0, canvas.width, canvas.height, palette.navy, palette.slate)
  fillCircle(canvas, 24, 18, 22, { r: 38, g: 208, b: 124, a: 72 })
  fillCircle(canvas, 130, 12, 20, { r: 34, g: 197, b: 182, a: 56 })
  fillCircle(canvas, 142, 46, 24, { r: 38, g: 208, b: 124, a: 42 })
  drawMiniLogo(canvas, 12, 10, 38)
  drawSegmentedBar(canvas, 60, 34, 78, 10, 6, 3)
}

function renderSidebar(canvas) {
  fillVerticalGradient(canvas, 0, 0, canvas.width, canvas.height, palette.navy, { r: 17, g: 34, b: 58, a: 255 })
  fillCircle(canvas, 28, 44, 42, { r: 38, g: 208, b: 124, a: 66 })
  fillCircle(canvas, 132, 72, 56, { r: 34, g: 197, b: 182, a: 42 })
  fillCircle(canvas, 112, 250, 68, { r: 38, g: 208, b: 124, a: 34 })
  fillRoundedRect(canvas, 22, 28, 120, 120, 28, { r: 13, g: 28, b: 46, a: 232 })
  drawMiniLogo(canvas, 44, 46, 76)
  drawSegmentedBar(canvas, 22, 192, 120, 14, 7, 4)
  fillRoundedRect(canvas, 22, 228, 84, 10, 5, { r: 244, g: 247, b: 251, a: 36 })
  fillRoundedRect(canvas, 22, 246, 108, 10, 5, { r: 244, g: 247, b: 251, a: 28 })
  fillRoundedRect(canvas, 22, 264, 72, 10, 5, { r: 244, g: 247, b: 251, a: 24 })
}

function drawMiniLogo(canvas, left, top, size) {
  const earWidth = Math.round(size * 0.2)
  const earHeight = Math.round(size * 0.34)
  const headRadius = Math.round(size * 0.28)
  const centerX = left + Math.round(size * 0.5)
  const headY = top + Math.round(size * 0.63)

  fillEllipse(canvas, centerX - Math.round(size * 0.16), top + Math.round(size * 0.22), earWidth, earHeight, palette.mint)
  fillEllipse(canvas, centerX + Math.round(size * 0.16), top + Math.round(size * 0.22), earWidth, earHeight, palette.aqua)
  fillCircle(canvas, centerX, headY, headRadius, palette.white)
  fillCircle(canvas, centerX - Math.max(2, Math.round(size * 0.08)), headY - Math.max(3, Math.round(size * 0.06)), Math.max(2, Math.round(size * 0.04)), palette.ink)
  fillCircle(canvas, centerX + Math.max(2, Math.round(size * 0.08)), headY - Math.max(3, Math.round(size * 0.06)), Math.max(2, Math.round(size * 0.04)), palette.ink)
  fillCircle(canvas, centerX, headY + Math.max(2, Math.round(size * 0.06)), Math.max(3, Math.round(size * 0.05)), { r: 27, g: 191, b: 132, a: 255 })
}

function drawSegmentedBar(canvas, left, top, totalWidth, height, segments, gap) {
  const segmentWidth = Math.floor((totalWidth - gap * (segments - 1)) / segments)
  for (let index = 0; index < segments; index += 1) {
    const x = left + index * (segmentWidth + gap)
    const color = index % 2 === 0
      ? { r: 38, g: 208, b: 124, a: 212 }
      : { r: 34, g: 197, b: 182, a: 188 }
    fillRoundedRect(canvas, x, top, segmentWidth, height, Math.max(3, Math.floor(height / 2)), color)
  }
}

function fillVerticalGradient(canvas, left, top, width, height, start, end) {
  const bottom = Math.max(1, height - 1)
  for (let y = 0; y < height; y += 1) {
    const ratio = y / bottom
    const color = mixColor(start, end, ratio)
    for (let x = 0; x < width; x += 1) {
      blendPixel(canvas, left + x, top + y, color)
    }
  }
}

function fillRoundedRect(canvas, left, top, width, height, radius, color) {
  const right = left + width - 1
  const bottom = top + height - 1
  const effectiveRadius = Math.max(0, Math.min(radius, Math.floor(width / 2), Math.floor(height / 2)))

  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      if (pointInRoundedRect(x, y, left, top, right, bottom, effectiveRadius)) {
        blendPixel(canvas, x, y, color)
      }
    }
  }
}

function pointInRoundedRect(x, y, left, top, right, bottom, radius) {
  if (radius === 0) {
    return x >= left && x <= right && y >= top && y <= bottom
  }

  const innerLeft = left + radius
  const innerRight = right - radius
  const innerTop = top + radius
  const innerBottom = bottom - radius

  if (x >= innerLeft && x <= innerRight) return y >= top && y <= bottom
  if (y >= innerTop && y <= innerBottom) return x >= left && x <= right

  const cx = x < innerLeft ? innerLeft : innerRight
  const cy = y < innerTop ? innerTop : innerBottom
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}

function fillCircle(canvas, centerX, centerY, radius, color) {
  fillEllipse(canvas, centerX, centerY, radius, radius, color)
}

function fillEllipse(canvas, centerX, centerY, radiusX, radiusY, color) {
  const left = Math.floor(centerX - radiusX)
  const right = Math.ceil(centerX + radiusX)
  const top = Math.floor(centerY - radiusY)
  const bottom = Math.ceil(centerY + radiusY)
  const invRadiusX = 1 / Math.max(1, radiusX)
  const invRadiusY = 1 / Math.max(1, radiusY)

  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const dx = (x - centerX) * invRadiusX
      const dy = (y - centerY) * invRadiusY
      if (dx * dx + dy * dy <= 1) {
        blendPixel(canvas, x, y, color)
      }
    }
  }
}

function blendPixel(canvas, x, y, color) {
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return

  const index = (y * canvas.width + x) * 4
  const srcAlpha = (color.a ?? 255) / 255
  const dstAlpha = canvas.pixels[index + 3] / 255
  const outAlpha = srcAlpha + dstAlpha * (1 - srcAlpha)

  if (outAlpha === 0) return

  canvas.pixels[index] = Math.round(((color.r * srcAlpha) + (canvas.pixels[index] * dstAlpha * (1 - srcAlpha))) / outAlpha)
  canvas.pixels[index + 1] = Math.round(((color.g * srcAlpha) + (canvas.pixels[index + 1] * dstAlpha * (1 - srcAlpha))) / outAlpha)
  canvas.pixels[index + 2] = Math.round(((color.b * srcAlpha) + (canvas.pixels[index + 2] * dstAlpha * (1 - srcAlpha))) / outAlpha)
  canvas.pixels[index + 3] = Math.round(outAlpha * 255)
}

function setPixel(pixels, width, x, y, color) {
  const index = (y * width + x) * 4
  pixels[index] = color.r
  pixels[index + 1] = color.g
  pixels[index + 2] = color.b
  pixels[index + 3] = color.a ?? 255
}

function mixColor(start, end, ratio) {
  const blend = Math.max(0, Math.min(1, ratio))
  return {
    r: Math.round(start.r + (end.r - start.r) * blend),
    g: Math.round(start.g + (end.g - start.g) * blend),
    b: Math.round(start.b + (end.b - start.b) * blend),
    a: Math.round((start.a ?? 255) + ((end.a ?? 255) - (start.a ?? 255)) * blend)
  }
}

function writeBmp24(filePath, canvas) {
  const rowSize = Math.ceil((canvas.width * 3) / 4) * 4
  const pixelArraySize = rowSize * canvas.height
  const fileHeaderSize = 14
  const dibHeaderSize = 40
  const pixelOffset = fileHeaderSize + dibHeaderSize
  const fileSize = pixelOffset + pixelArraySize
  const buffer = Buffer.alloc(fileSize)

  buffer.write('BM', 0, 2, 'ascii')
  buffer.writeUInt32LE(fileSize, 2)
  buffer.writeUInt32LE(pixelOffset, 10)
  buffer.writeUInt32LE(dibHeaderSize, 14)
  buffer.writeInt32LE(canvas.width, 18)
  buffer.writeInt32LE(canvas.height, 22)
  buffer.writeUInt16LE(1, 26)
  buffer.writeUInt16LE(24, 28)
  buffer.writeUInt32LE(pixelArraySize, 34)
  buffer.writeInt32LE(2835, 38)
  buffer.writeInt32LE(2835, 42)

  for (let y = 0; y < canvas.height; y += 1) {
    const sourceY = canvas.height - 1 - y
    const rowOffset = pixelOffset + y * rowSize
    for (let x = 0; x < canvas.width; x += 1) {
      const sourceIndex = (sourceY * canvas.width + x) * 4
      const targetIndex = rowOffset + x * 3
      buffer[targetIndex] = canvas.pixels[sourceIndex + 2]
      buffer[targetIndex + 1] = canvas.pixels[sourceIndex + 1]
      buffer[targetIndex + 2] = canvas.pixels[sourceIndex]
    }
  }

  fs.writeFileSync(filePath, buffer)
}

function writeIco(filePath, canvas) {
  const maskRowSize = Math.ceil(canvas.width / 32) * 4
  const maskSize = maskRowSize * canvas.height
  const bitmapHeaderSize = 40
  const pixelDataSize = canvas.width * canvas.height * 4
  const imageSize = bitmapHeaderSize + pixelDataSize + maskSize
  const iconDirSize = 6
  const entrySize = 16
  const imageOffset = iconDirSize + entrySize
  const buffer = Buffer.alloc(imageOffset + imageSize)

  buffer.writeUInt16LE(0, 0)
  buffer.writeUInt16LE(1, 2)
  buffer.writeUInt16LE(1, 4)

  buffer.writeUInt8(canvas.width >= 256 ? 0 : canvas.width, 6)
  buffer.writeUInt8(canvas.height >= 256 ? 0 : canvas.height, 7)
  buffer.writeUInt8(0, 8)
  buffer.writeUInt8(0, 9)
  buffer.writeUInt16LE(1, 10)
  buffer.writeUInt16LE(32, 12)
  buffer.writeUInt32LE(imageSize, 14)
  buffer.writeUInt32LE(imageOffset, 18)

  buffer.writeUInt32LE(bitmapHeaderSize, imageOffset)
  buffer.writeInt32LE(canvas.width, imageOffset + 4)
  buffer.writeInt32LE(canvas.height * 2, imageOffset + 8)
  buffer.writeUInt16LE(1, imageOffset + 12)
  buffer.writeUInt16LE(32, imageOffset + 14)
  buffer.writeUInt32LE(pixelDataSize + maskSize, imageOffset + 20)

  let pixelOffset = imageOffset + bitmapHeaderSize
  for (let y = 0; y < canvas.height; y += 1) {
    const sourceY = canvas.height - 1 - y
    for (let x = 0; x < canvas.width; x += 1) {
      const sourceIndex = (sourceY * canvas.width + x) * 4
      buffer[pixelOffset] = canvas.pixels[sourceIndex + 2]
      buffer[pixelOffset + 1] = canvas.pixels[sourceIndex + 1]
      buffer[pixelOffset + 2] = canvas.pixels[sourceIndex]
      buffer[pixelOffset + 3] = canvas.pixels[sourceIndex + 3]
      pixelOffset += 4
    }
  }

  fs.writeFileSync(filePath, buffer)
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true })
}
