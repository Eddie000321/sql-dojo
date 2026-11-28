// SQL Dojo 앱 아이콘을 그립니다: 파란 판 위의 데이터베이스 원통에 검은 띠를 맨 모양.
//   swift make-icon.swift <만들 .iconset 폴더>
import AppKit

guard CommandLine.arguments.count == 2 else {
    FileHandle.standardError.write(Data("usage: swift make-icon.swift <out.iconset>\n".utf8))
    exit(2)
}
let outDir = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try? FileManager.default.removeItem(at: outDir)
try FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)

let space = CGColorSpaceCreateDeviceRGB()
func rgb(_ hex: UInt32, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: space, components: [CGFloat((hex >> 16) & 0xff) / 255, CGFloat((hex >> 8) & 0xff) / 255, CGFloat(hex & 0xff) / 255, alpha])!
}

/// 1024×1024 기준 좌표(왼쪽 위가 원점)로 그립니다.
func draw(_ ctx: CGContext, pixels: CGFloat) {
    let scale = pixels / 1024
    ctx.scaleBy(x: scale, y: scale)
    ctx.translateBy(x: 0, y: 1024)
    ctx.scaleBy(x: 1, y: -1)

    // 바탕 판
    let plate = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 186, cornerHeight: 186, transform: nil)
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -14 * scale), blur: 30 * scale, color: rgb(0x000000, 0.32))
    ctx.addPath(plate)
    ctx.setFillColor(rgb(0x2a55c0))
    ctx.fillPath()
    ctx.restoreGState()
    ctx.saveGState()
    ctx.addPath(plate)
    ctx.clip()
    let plateGradient = CGGradient(colorsSpace: space, colors: [rgb(0x4477ea), rgb(0x1a3690)] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(plateGradient, start: CGPoint(x: 512, y: 100), end: CGPoint(x: 512, y: 924), options: [])
    ctx.restoreGState()

    // 원통
    let cx: CGFloat = 512, rx: CGFloat = 232, ry: CGFloat = 72
    let top: CGFloat = 322, bottom: CGFloat = 688
    /// 타원의 앞쪽(아래쪽) 반: 왼쪽 → 오른쪽
    func frontArc(_ cy: CGFloat) -> [CGPoint] {
        (0...64).map { i in
            let angle = CGFloat.pi * (1 - CGFloat(i) / 64)
            return CGPoint(x: cx + rx * cos(angle), y: cy + ry * sin(angle))
        }
    }
    func polygon(_ points: [CGPoint]) -> CGPath {
        let path = CGMutablePath()
        path.move(to: points[0])
        for point in points.dropFirst() { path.addLine(to: point) }
        path.closeSubpath()
        return path
    }
    let body = polygon([CGPoint(x: cx - rx, y: top)] + frontArc(bottom) + [CGPoint(x: cx + rx, y: top)])

    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -10 * scale), blur: 26 * scale, color: rgb(0x0a1a4a, 0.45))
    ctx.addPath(body)
    ctx.setFillColor(rgb(0xffffff))
    ctx.fillPath()
    ctx.restoreGState()
    ctx.saveGState()
    ctx.addPath(body)
    ctx.clip()
    let bodyGradient = CGGradient(colorsSpace: space, colors: [rgb(0xffffff), rgb(0xf3f6fd), rgb(0xcfd9f1)] as CFArray, locations: [0, 0.45, 1])!
    ctx.drawLinearGradient(bodyGradient, start: CGPoint(x: cx - rx, y: 0), end: CGPoint(x: cx + rx, y: 0), options: [])
    ctx.restoreGState()

    // 원통의 고리 선
    ctx.setLineCap(.round)
    ctx.setLineWidth(12)
    ctx.setStrokeColor(rgb(0xb3c1e6))
    ctx.addLines(between: Array(frontArc(404)[2...62]))
    ctx.strokePath()

    // 검은 띠
    let beltTop: CGFloat = 470, beltBottom: CGFloat = 560
    let belt = polygon(frontArc(beltBottom) + frontArc(beltTop).reversed())
    ctx.addPath(belt)
    ctx.setFillColor(rgb(0x151922))
    ctx.fillPath()
    ctx.setLineWidth(6)
    ctx.setStrokeColor(rgb(0x3a4356))
    ctx.addLines(between: Array(frontArc(beltTop + 14)[5...59]))
    ctx.strokePath()

    // 띠의 두 끝과 매듭
    let knotY = (beltTop + beltBottom) / 2 + ry
    ctx.setLineCap(.butt)
    ctx.setLineWidth(60)
    ctx.setStrokeColor(rgb(0x151922))
    ctx.move(to: CGPoint(x: 490, y: knotY + 30))
    ctx.addLine(to: CGPoint(x: 432, y: knotY + 150))
    ctx.move(to: CGPoint(x: 534, y: knotY + 30))
    ctx.addLine(to: CGPoint(x: 600, y: knotY + 142))
    ctx.strokePath()
    let knot = CGPath(roundedRect: CGRect(x: cx - 64, y: knotY - 58, width: 128, height: 116), cornerWidth: 26, cornerHeight: 26, transform: nil)
    ctx.addPath(knot)
    ctx.setFillColor(rgb(0x151922))
    ctx.fillPath()
    ctx.addPath(knot)
    ctx.setLineWidth(6)
    ctx.setStrokeColor(rgb(0x3a4356))
    ctx.strokePath()

    // 윗면
    let lid = CGRect(x: cx - rx, y: top - ry, width: rx * 2, height: ry * 2)
    ctx.setFillColor(rgb(0xf7f9fe))
    ctx.fillEllipse(in: lid)
    ctx.setLineWidth(10)
    ctx.setStrokeColor(rgb(0xc1cdec))
    ctx.strokeEllipse(in: lid.insetBy(dx: 5, dy: 5))
}

let sizes: [(String, Int)] = [
    ("icon_16x16", 16), ("icon_16x16@2x", 32), ("icon_32x32", 32), ("icon_32x32@2x", 64),
    ("icon_128x128", 128), ("icon_128x128@2x", 256), ("icon_256x256", 256), ("icon_256x256@2x", 512),
    ("icon_512x512", 512), ("icon_512x512@2x", 1024),
]
for (name, pixels) in sizes {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
                               hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let context = NSGraphicsContext(bitmapImageRep: rep)!
    draw(context.cgContext, pixels: CGFloat(pixels))
    context.flushGraphics()
    try rep.representation(using: .png, properties: [:])!.write(to: outDir.appendingPathComponent(name + ".png"))
}
print("icon: \(sizes.count) sizes → \(outDir.path)")
