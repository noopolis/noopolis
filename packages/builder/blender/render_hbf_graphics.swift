// Renders crisp antialiased retina PNG signage, shop fascias, hanging banners, info pillars,
// departure board, Bahnhofsuhr clock, and portal lettering using macOS CoreGraphics + DIN Alternate.
import AppKit
import CoreGraphics
import Foundation

let args = CommandLine.arguments
let outDir = args.count > 1 ? args[1] : (NSTemporaryDirectory() as NSString).appendingPathComponent("berlin-hbf-tex/gen")
let hiRes = !(args.contains("--phone"))
try FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)

func makeCtx(_ w: Int, _ h: Int) -> (CGContext, NSBitmapImageRep) {
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
  )!
  rep.size = NSSize(width: w, height: h)
  let nsCtx = NSGraphicsContext(bitmapImageRep: rep)!
  nsCtx.imageInterpolation = .high
  NSGraphicsContext.current = nsCtx
  let cg = nsCtx.cgContext
  cg.setAllowsAntialiasing(true)
  cg.setShouldAntialias(true)
  cg.setAllowsFontSmoothing(true)
  cg.setShouldSmoothFonts(true)
  return (cg, rep)
}

func savePNG(_ rep: NSBitmapImageRep, _ name: String) {
  let data = rep.representation(using: .png, properties: [:])!
  let path = (outDir as NSString).appendingPathComponent("\(name)_\(rep.pixelsWide)x\(rep.pixelsHigh).png")
  try! data.write(to: URL(fileURLWithPath: path))
}

func font(_ size: CGFloat, bold: Bool = true) -> NSFont {
  if bold, let f = NSFont(name: "DIN Alternate", size: size) { return f }
  if let f = NSFont(name: bold ? "HelveticaNeue-Bold" : "HelveticaNeue-Medium", size: size) { return f }
  return NSFont.systemFont(ofSize: size, weight: bold ? .bold : .medium)
}

func color(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1.0) -> NSColor {
  NSColor(deviceRed: r, green: g, blue: b, alpha: a)
}

func fill(_ cg: CGContext, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ c: NSColor) {
  cg.setFillColor(c.cgColor)
  cg.fill(CGRect(x: x, y: y, width: w, height: h))
}

func drawStr(_ text: String, x: CGFloat, y: CGFloat, size: CGFloat, col: NSColor, bold: Bool = true, align: NSTextAlignment = .left, width: CGFloat = 0, kern: CGFloat = 0) {
  let style = NSMutableParagraphStyle()
  style.alignment = align
  let attrs: [NSAttributedString.Key: Any] = [
    .font: font(size, bold: bold),
    .foregroundColor: col,
    .paragraphStyle: style,
    .kern: kern,
  ]
  let s = NSAttributedString(string: text, attributes: attrs)
  if width > 0 {
    s.draw(in: CGRect(x: x, y: y, width: width, height: size * 1.4))
  } else {
    s.draw(at: NSPoint(x: x, y: y))
  }
}

// 1. Round DB-style Bahnhofsuhr clock face (smooth bars, dark hands, red open-ring second hand)
func renderClock() {
  let s = hiRes ? 256 : 128
  let (cg, rep) = makeCtx(s, s)
  let f = CGFloat(s)
  let cx = f * 0.5, cy = f * 0.5, r = f * 0.48
  cg.setFillColor(color(0.11, 0.13, 0.16).cgColor)
  cg.fillEllipse(in: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
  let rf = f * 0.445
  cg.setFillColor(color(0.95, 0.96, 0.93).cgColor)
  cg.fillEllipse(in: CGRect(x: cx - rf, y: cy - rf, width: rf * 2, height: rf * 2))
  for k in 0..<60 {
    let ang = CGFloat(k) * .pi / 30.0
    let major = k % 5 == 0
    cg.saveGState()
    cg.translateBy(x: cx, y: cy)
    cg.rotate(by: -ang)
    let tw = major ? f * 0.028 : f * 0.010
    let tl = major ? f * 0.095 : f * 0.042
    fill(cg, -tw * 0.5, rf - tl - f * 0.025, tw, tl, color(0.06, 0.08, 0.11))
    cg.restoreGState()
  }
  // Hour hand (11:30), minute hand (30), red second hand with open ring
  for (deg, len, tail, w, c) in [
    (345.0, 0.25, 0.06, 0.030, color(0.06, 0.09, 0.14)),
    (180.0, 0.36, 0.08, 0.020, color(0.06, 0.09, 0.14)),
    (68.0, 0.33, 0.09, 0.009, color(0.84, 0.12, 0.10)),
  ] as [(CGFloat, CGFloat, CGFloat, CGFloat, NSColor)] {
    cg.saveGState()
    cg.translateBy(x: cx, y: cy)
    cg.rotate(by: -deg * .pi / 180.0)
    fill(cg, -w * f * 0.5, -tail * f, w * f, (len + tail) * f, c)
    if deg == 68.0 {
      let rr = f * 0.032
      cg.setStrokeColor(c.cgColor)
      cg.setLineWidth(f * 0.011)
      cg.strokeEllipse(in: CGRect(x: -rr, y: f * 0.24 - rr, width: rr * 2, height: rr * 2))
    }
    cg.restoreGState()
  }
  cg.setFillColor(color(0.08, 0.10, 0.13).cgColor)
  cg.fillEllipse(in: CGRect(x: cx - f * 0.028, y: cy - f * 0.028, width: f * 0.056, height: f * 0.056))
  savePNG(rep, "HbfClockFace")
}

// 2. Crisp high-contrast Main Hall departure board (real DIN typography, German umlauts)
func renderDepartureBoard() {
  let w = hiRes ? 1024 : 512, h = hiRes ? 512 : 256
  let sc: CGFloat = hiRes ? 1.0 : 0.5
  let (cg, rep) = makeCtx(w, h)
  fill(cg, 0, 0, CGFloat(w), CGFloat(h), color(0.035, 0.085, 0.24))
  fill(cg, 0, CGFloat(h) - 72 * sc, CGFloat(w), 72 * sc, color(0.020, 0.048, 0.15))
  fill(cg, 0, CGFloat(h) - 76 * sc, CGFloat(w), 4 * sc, color(0.32, 0.52, 0.80))
  drawStr("Abfahrt  Departures", x: 28 * sc, y: CGFloat(h) - 56 * sc, size: 34 * sc, col: color(0.97, 0.98, 1.0))
  drawStr("11:30", x: CGFloat(w) - 165 * sc, y: CGFloat(h) - 56 * sc, size: 34 * sc, col: color(0.99, 0.86, 0.28), align: .right, width: 135 * sc)
  let rows: [(String, String, String, String, NSColor, String?)] = [
    ("11:32", "S 7", "Ahrensfelde", "15", color(0.04, 0.48, 0.24), nil),
    ("11:34", "ICE 504", "München Hbf", "4", color(0.80, 0.09, 0.12), nil),
    ("11:36", "RE 1", "Frankfurt (Oder)", "12", color(0.80, 0.09, 0.12), nil),
    ("11:37", "S 5", "Strausberg Nord", "15", color(0.04, 0.48, 0.24), nil),
    ("11:40", "ICE 702", "Hamburg Hbf", "6", color(0.80, 0.09, 0.12), "+5 min"),
    ("11:42", "S 3", "Erkner", "16", color(0.04, 0.48, 0.24), nil),
    ("11:45", "RE 8", "Flughafen BER", "11", color(0.80, 0.09, 0.12), nil),
    ("11:48", "ICE 948", "Köln Hbf", "14", color(0.80, 0.09, 0.12), nil),
  ]
  for (i, row) in rows.enumerated() {
    let rowY = CGFloat(h) - CGFloat(132 + i * 52) * sc
    if i % 2 == 1 {
      fill(cg, 14 * sc, rowY - 6 * sc, CGFloat(w) - 28 * sc, 46 * sc, color(0.055, 0.12, 0.31))
    }
    drawStr(row.0, x: 26 * sc, y: rowY + 4 * sc, size: 28 * sc, col: row.5 != nil ? color(0.99, 0.86, 0.28) : color(0.96, 0.98, 1.0))
    fill(cg, 136 * sc, rowY + 1 * sc, 134 * sc, 34 * sc, row.4)
    drawStr(row.1, x: 142 * sc, y: rowY + 4 * sc, size: 25 * sc, col: color(0.98, 0.99, 1.0), align: .center, width: 122 * sc)
    drawStr(row.2, x: 294 * sc, y: rowY + 4 * sc, size: 28 * sc, col: color(0.96, 0.98, 1.0))
    if let d = row.5 {
      fill(cg, 718 * sc, rowY + 2 * sc, 114 * sc, 32 * sc, color(0.96, 0.97, 0.99))
      drawStr(d, x: 722 * sc, y: rowY + 5 * sc, size: 22 * sc, col: color(0.03, 0.07, 0.20), align: .center, width: 106 * sc)
    }
    drawStr("Gl. " + row.3, x: CGFloat(w) - 150 * sc, y: rowY + 4 * sc, size: 28 * sc, col: color(0.99, 0.86, 0.28), align: .right, width: 124 * sc)
  }
  savePNG(rep, "HbfDepartureBoard")
}

// 3. Luminous backlit cobalt-blue DB platform & overhead directional signs
func renderSign(_ name: String, _ left: String, _ mid: String, _ right: String, sbahn: Bool = false, ubahn: Bool = false) {
  let (cg, rep) = makeCtx(512, 128)
  fill(cg, 0, 0, 512, 128, color(0.07, 0.08, 0.38))
  fill(cg, 0, 120, 512, 8, color(0.88, 0.90, 0.96))
  fill(cg, 0, 0, 512, 6, color(0.80, 0.84, 0.92))
  drawStr(left, x: 18, y: 24, size: 58, col: color(0.98, 0.99, 1.0))
  drawStr(right, x: 374, y: 24, size: 58, col: color(0.98, 0.99, 1.0), align: .right, width: 120)
  var xMid: CGFloat = left.count > 3 ? 168 : 134
  if sbahn {
    cg.setFillColor(color(0.04, 0.48, 0.23).cgColor)
    cg.fillEllipse(in: CGRect(x: xMid, y: 38, width: 46, height: 46))
    drawStr("S", x: xMid, y: 41, size: 32, col: color(1, 1, 1), align: .center, width: 46)
    xMid += 54
  }
  if ubahn {
    fill(cg, xMid, 40, 42, 42, color(0.08, 0.30, 0.68))
    drawStr("U", x: xMid, y: 42, size: 30, col: color(1, 1, 1), align: .center, width: 42)
    xMid += 50
  }
  drawStr(mid, x: xMid, y: 40, size: 30, col: color(0.95, 0.97, 1.0))
  savePNG(rep, name)
}

// 4. Crisp backlit cobalt sector cube (A, C, E) and dark "H" marker
func renderSector(_ letter: String) {
  let (cg, rep) = makeCtx(128, 128)
  fill(cg, 0, 0, 128, 128, color(0.07, 0.08, 0.38))
  fill(cg, 0, 118, 128, 10, color(0.88, 0.90, 0.96))
  drawStr(letter, x: 0, y: 18, size: 84, col: color(0.98, 0.99, 1.0), align: .center, width: 128)
  savePNG(rep, "HbfSector_" + letter)
}

func renderHMarker() {
  let (cg, rep) = makeCtx(128, 256)
  fill(cg, 0, 0, 128, 256, color(0.08, 0.09, 0.11))
  fill(cg, 8, 8, 112, 240, color(0.94, 0.94, 0.92))
  fill(cg, 14, 14, 100, 176, color(0.08, 0.09, 0.11))
  drawStr("H", x: 0, y: 44, size: 112, col: color(0.97, 0.98, 1.0), align: .center, width: 128)
  drawStr("210 m", x: 0, y: 196, size: 28, col: color(0.10, 0.12, 0.14), align: .center, width: 128)
  savePNG(rep, "HbfHMarker")
}

// 5. Crisp white "Berlin Hauptbahnhof" portal glass lettering (transparent background, crisp subtle shadow)
func renderPortalHeader() {
  let w = hiRes ? 1024 : 512, h = hiRes ? 256 : 128
  let sc: CGFloat = hiRes ? 1.0 : 0.5
  let (cg, rep) = makeCtx(w, h)
  cg.clear(CGRect(x: 0, y: 0, width: w, height: h))
  drawStr("Berlin Hauptbahnhof", x: 4 * sc, y: 76 * sc, size: 88 * sc, col: color(0.02, 0.08, 0.10, 0.65), align: .center, width: CGFloat(w), kern: 2.0 * sc)
  drawStr("Berlin Hauptbahnhof", x: 0, y: 80 * sc, size: 88 * sc, col: color(0.99, 0.99, 1.0, 0.98), align: .center, width: CGFloat(w), kern: 2.0 * sc)
  savePNG(rep, "HbfPortalHeader")
}

// 6. Five distinct architectural shopfront fascias (own colour, own layout, ZERO real brands!)
func renderShopFascia(_ name: String, _ label: String, _ bg: NSColor, _ fg: NSColor, _ accent: NSColor, cross: Bool = false, sub: String = "", subCol: NSColor = color(0.86, 0.88, 0.90)) {
  let w = 512, h = 256
  let (cg, rep) = makeCtx(w, h)
  fill(cg, 0, 0, 512, 256, bg)
  fill(cg, 0, 242, 512, 14, color(0.24, 0.26, 0.29))
  fill(cg, 0, 0, 512, 20, accent)
  if cross {
    fill(cg, 24, 34, 464, 52, color(0.96, 0.97, 0.98))
    drawStr("A", x: 22, y: 118, size: 96, col: color(0.84, 0.10, 0.14))
    drawStr(label, x: 94, y: 132, size: 64, col: fg, kern: 1.5)
    fill(cg, 424, 154, 62, 20, color(0.08, 0.72, 0.26))
    fill(cg, 445, 133, 20, 62, color(0.08, 0.72, 0.26))
  } else {
    drawStr(label, x: 16, y: 116, size: 88, col: fg, align: .center, width: 480, kern: 3.0)
  }
  if !sub.isEmpty {
    drawStr(sub, x: 24, y: 42, size: 30, col: subCol, bold: false, align: .center, width: 464)
  }
  savePNG(rep, "Img_" + name)
}

// 7. Vertical hanging atrium banners with original artwork and invented text
func renderBanner(_ name: String, _ topBg: NSColor, _ midBg: NSColor, _ botBg: NSColor, _ shape1: NSColor, _ shape2: NSColor, _ line1: String, _ line2: String, _ foot: String) {
  let w = hiRes ? 384 : 192, h = hiRes ? 768 : 384
  let sc: CGFloat = hiRes ? 1.0 : 0.5
  let (cg, rep) = makeCtx(w, h)
  // Smooth bright vertical gradient bands (light sky-blue / warm sunny orange)
  for band in 0..<24 {
    let t = CGFloat(band) / 23.0
    var r1: CGFloat = 0, g1: CGFloat = 0, b1: CGFloat = 0, a1: CGFloat = 0
    var r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0, a2: CGFloat = 0
    topBg.getRed(&r1, green: &g1, blue: &b1, alpha: &a1)
    midBg.getRed(&r2, green: &g2, blue: &b2, alpha: &a2)
    let c = color(r2 + (r1 - r2) * t, g2 + (g1 - g2) * t, b2 + (b1 - b2) * t)
    fill(cg, 0, CGFloat(band) * (CGFloat(h) / 24.0), CGFloat(w), (CGFloat(h) / 24.0) + 2, c)
  }
  fill(cg, 0, 0, CGFloat(w), 310 * sc, botBg)
  // Bright geometric poster artwork on the lower half
  fill(cg, 38 * sc, 64 * sc, 308 * sc, 210 * sc, shape1)
  cg.setFillColor(shape2.cgColor)
  cg.fillEllipse(in: CGRect(x: 96 * sc, y: 100 * sc, width: 192 * sc, height: 140 * sc))
  drawStr(line1, x: 20 * sc, y: 610 * sc, size: 54 * sc, col: color(0.99, 0.99, 1.0), align: .center, width: CGFloat(w) - 40 * sc)
  drawStr(line2, x: 20 * sc, y: 538 * sc, size: 48 * sc, col: color(0.99, 0.99, 1.0), align: .center, width: CGFloat(w) - 40 * sc)
  drawStr(foot, x: 20 * sc, y: 18 * sc, size: 30 * sc, col: color(0.98, 0.98, 0.99), align: .center, width: CGFloat(w) - 40 * sc)
  savePNG(rep, name)
}

// 8. Orange-and-blue station Information pillar (luminous cobalt top + bright golden-orange panel!)
func renderInfoPillar(_ name: String, _ tracks: String) {
  let w = 256, h = 512
  let (cg, rep) = makeCtx(w, h)
  fill(cg, 0, 0, 256, 512, color(0.16, 0.18, 0.22))
  fill(cg, 10, 344, 236, 158, color(0.07, 0.08, 0.38))
  drawStr(tracks, x: 10, y: 404, size: 74, col: color(0.98, 0.99, 1.0), align: .center, width: 236)
  drawStr("→  Gleise", x: 10, y: 356, size: 28, col: color(0.88, 0.92, 1.0), align: .center, width: 236)
  // Timetable sheets behind glass: yellow head, then lines of small type in columns
  fill(cg, 14, 40, 228, 294, color(0.96, 0.66, 0.12))
  drawStr("Abfahrt", x: 24, y: 300, size: 24, col: color(0.10, 0.10, 0.12), align: .left, width: 120)
  drawStr("Departure", x: 128, y: 304, size: 15, col: color(0.20, 0.17, 0.10), bold: false, align: .right, width: 104)
  let towns = ["Hamburg", "Leipzig", "Rostock", "Dresden", "Cottbus", "Stralsund", "Hannover", "Eberswalde", "Potsdam", "Schwerin", "Magdeburg", "Erfurt"]
  for sheet in 0..<2 {
    let sx = CGFloat(22 + sheet * 108)
    fill(cg, sx, 50, 104, 244, color(0.99, 0.90, 0.60))
    for r in 0..<16 {
      let ry = CGFloat(280 - r * 15), k = r + sheet * 7
      if r % 5 == 0 { fill(cg, sx, ry - 2, 104, 14, color(0.93, 0.74, 0.28)) }
      drawStr(String(format: "%d:%02d", 6 + k % 16, (k * 17) % 60), x: sx + 3, y: ry, size: 10, col: color(0.12, 0.11, 0.10), align: .left, width: 30)
      drawStr(towns[(k * 5) % towns.count], x: sx + 34, y: ry, size: 9.5, col: color(0.18, 0.16, 0.14), bold: false, align: .left, width: 56)
      drawStr("\(1 + (k * 3) % 8)", x: sx + 88, y: ry, size: 10, col: color(0.75, 0.10, 0.12), align: .right, width: 13)
    }
  }
  savePNG(rep, name)
}

// 10. One atlas for the north hall: wide banner on top, eight letter signs below (invented names, clear background)
func renderHallSigns() {
  let sc: CGFloat = hiRes ? 1.0 : 0.5
  let (cg, rep) = makeCtx(hiRes ? 1024 : 512, hiRes ? 1024 : 512)
  cg.scaleBy(x: sc, y: sc)
  for k in 0..<16 { fill(cg, 0, 640 + CGFloat(k) * 24, 1024, 25, color(0.24 + CGFloat(k) * 0.012, 0.12 + CGFloat(k) * 0.004, 0.26 + CGFloat(k) * 0.010)) }
  fill(cg, 0, 512, 1024, 128, color(0.10, 0.12, 0.17))
  for (sx, sw, c) in [(60, 120, color(0.46, 0.10, 0.12)), (180, 60, color(0.72, 0.34, 0.10))] as [(CGFloat, CGFloat, NSColor)] { fill(cg, sx, 640, sw, 384, c) }
  cg.setFillColor(color(0.10, 0.12, 0.17).cgColor)
  cg.fillEllipse(in: CGRect(x: 330, y: 690, width: 290, height: 290))
  drawStr("SPREE", x: 330, y: 800, size: 78, col: color(0.92, 0.92, 0.90), align: .center, width: 290)
  drawStr("Stadt am Wasser", x: 660, y: 760, size: 42, col: color(0.94, 0.94, 0.92), bold: false)
  drawStr("Ausstellung, 2 km", x: 40, y: 556, size: 42, col: color(0.90, 0.90, 0.92), bold: false)
  drawStr("Haltestelle Spreeufer", x: 560, y: 556, size: 42, col: color(0.90, 0.90, 0.92), bold: false)
  func cell(_ i: Int) -> (CGFloat, CGFloat) { (CGFloat(i % 2) * 512, 384 - CGFloat(i / 2) * 128) }
  let red = color(0.84, 0.07, 0.12), white = color(0.96, 0.97, 0.98)
  var (x, y) = cell(0)
  drawStr("A", x: x + 14, y: y + 4, size: 104, col: red)
  drawStr("APOTHEKE", x: x + 96, y: y + 24, size: 66, col: red)
  for box in [CGRect(x: x + 418, y: y + 46, width: 84, height: 30), CGRect(x: x + 445, y: y + 19, width: 30, height: 84)] { fill(cg, box.minX, box.minY, box.width, box.height, color(0.08, 0.74, 0.26)) }
  (x, y) = cell(1); fill(cg, x + 4, y + 20, 504, 88, white)
  drawStr("Gesundheit an der Spree", x: x + 4, y: y + 40, size: 40, col: color(0.16, 0.44, 0.62), bold: false, align: .center, width: 504)
  (x, y) = cell(2); drawStr("MARKTHALLE", x: x + 6, y: y + 26, size: 74, col: red, align: .center, width: 500)
  (x, y) = cell(3); fill(cg, x + 4, y + 2, 504, 124, color(0.03, 0.03, 0.035))
  drawStr("Hanna & Fritz", x: x + 6, y: y + 38, size: 74, col: white, align: .center, width: 500)
  drawStr("SUPPEN  SALATE  LIMONADE", x: x + 6, y: y + 4, size: 28, col: color(0.93, 0.86, 0.16), align: .center, width: 500)
  (x, y) = cell(4); drawStr("KIEZLADEN", x: x + 6, y: y + 16, size: 94, col: color(0.12, 0.26, 0.78), align: .center, width: 500)
  (x, y) = cell(5); fill(cg, x + 4, y + 4, 504, 120, color(0.03, 0.03, 0.035))
  drawStr("LINDENHOF", x: x + 4, y: y + 30, size: 62, col: white, align: .center, width: 504, kern: 9)
  (x, y) = cell(6); fill(cg, x + 4, y + 4, 504, 120, color(0.03, 0.03, 0.035))
  for k in 0..<6 {
    let cx = x + 48 + CGFloat(k) * 84
    cg.setFillColor((k % 2 == 0 ? red : color(0.45, 0.90, 0.14)).cgColor)
    cg.fillEllipse(in: CGRect(x: cx - 15, y: y + 78, width: 30, height: 30))
    cg.move(to: CGPoint(x: cx, y: y + 80)); cg.addLine(to: CGPoint(x: cx - 32, y: y + 18)); cg.addLine(to: CGPoint(x: cx + 32, y: y + 18)); cg.fillPath()
  }
  (x, y) = cell(7); drawStr("Information", x: x + 6, y: y + 24, size: 80, col: color(0.22, 0.24, 0.27), align: .center, width: 500)
  savePNG(rep, "HbfHallSigns")
}

// 11. Four shop interiors seen through the glass: homeware, clothes, pharmacy, bakery
func renderShopInteriors() {
  let sc: CGFloat = hiRes ? 1.0 : 0.5
  let (cg, rep) = makeCtx(hiRes ? 1024 : 512, hiRes ? 512 : 256)
  cg.scaleBy(x: sc, y: sc)
  var seed: UInt64 = 20261
  func rnd() -> CGFloat { seed = seed &* 6364136223846793005 &+ 1442695040888963407; return CGFloat((seed >> 33) % 1000) / 1000 }
  let walls = [color(0.52, 0.33, 0.17), color(0.34, 0.29, 0.25), color(0.70, 0.72, 0.72), color(0.46, 0.29, 0.15)]
  let goods: [[NSColor]] = [
    [color(0.80, 0.14, 0.12), color(0.90, 0.66, 0.16), color(0.32, 0.62, 0.20), color(0.90, 0.86, 0.76), color(0.20, 0.36, 0.60)],
    [color(0.88, 0.86, 0.82), color(0.20, 0.22, 0.28), color(0.56, 0.18, 0.24), color(0.62, 0.56, 0.46), color(0.26, 0.38, 0.52)],
    [color(0.94, 0.95, 0.95), color(0.76, 0.12, 0.16), color(0.28, 0.60, 0.46), color(0.62, 0.78, 0.88), color(0.90, 0.80, 0.52)],
    [color(0.80, 0.54, 0.24), color(0.66, 0.38, 0.16), color(0.90, 0.74, 0.46), color(0.94, 0.90, 0.80), color(0.36, 0.22, 0.14)]]
  for i in 0..<4 {
    let x0 = CGFloat(i % 2) * 512, y0 = CGFloat(1 - i / 2) * 256
    fill(cg, x0, y0, 512, 256, walls[i])
    fill(cg, x0, y0 + 226, 512, 30, color(0.95, 0.86, 0.70))
    let rails = i == 1  // Clothes hang from two rails, other goods stand on five shelves
    for row in 0..<(rails ? 2 : 5) {
      let y = y0 + (rails ? 104 + CGFloat(row) * 112 : 8 + CGFloat(row) * 43)
      fill(cg, x0, y, 512, 4, rails ? color(0.70, 0.70, 0.70) : color(0.92, 0.82, 0.64))
      var x = x0 + 4
      while x < x0 + 496 {
        let w = 8 + rnd() * (i == 3 ? 18 : 12), h = rails ? 62 + rnd() * 24 : 12 + rnd() * 22
        if rnd() > 0.10 { fill(cg, x, rails ? y - h : y + 4, min(w, x0 + 510 - x), h, goods[i][Int(rnd() * 4.99)]) }
        x += w + 2
      }
    }
    for k in 0..<(rails ? 0 : 5) { fill(cg, x0 + CGFloat(k) * 127, y0, 4, 226, color(0.30, 0.24, 0.18)) }
  }
  savePNG(rep, "HbfShopInteriors")
}

// 9. Citylight posters (crisp vector posters, zero brands)
func renderPoster(_ name: String, _ bg: NSColor, _ accent: NSColor, _ title: String, _ sub: String) {
  let (cg, rep) = makeCtx(256, 384)
  fill(cg, 0, 0, 256, 384, bg)
  fill(cg, 18, 144, 220, 214, accent)
  cg.setFillColor(color(0.98, 0.96, 0.90).cgColor)
  cg.fillEllipse(in: CGRect(x: 68, y: 192, width: 120, height: 120))
  drawStr(title, x: 16, y: 78, size: 42, col: color(0.98, 0.98, 0.96), align: .center, width: 224)
  drawStr(sub, x: 16, y: 32, size: 26, col: color(0.98, 0.86, 0.38), align: .center, width: 224)
  savePNG(rep, name)
}

renderClock()
renderDepartureBoard()
renderSign("HbfSignSBahnImg", "15", "S-Bahn", "16", sbahn: true)
renderSign("HbfSignMain13Img", "13", "Fernbahn", "14")
renderSign("HbfSignMain11Img", "11", "Fernbahn", "12")
for low in [1, 3, 5, 7] { renderSign("HbfSignLow\(low)Img", "\(low)", "ICE  RE", "\(low + 1)") }
renderSign("HbfSignNameImg", "", "Berlin Hauptbahnhof", "")
renderSign("HbfSignDirImg", "1-4", "← Gleise →", "5-8", sbahn: true, ubahn: true)
renderSign("HbfSignUpperDirImg", "11-16", "Ausgang →", "", sbahn: true)
renderSector("A")
renderSector("C")
renderSector("E")
renderHMarker()
renderPortalHeader()

renderShopFascia("shop_apotheke", "APOTHEKE", color(0.88, 0.90, 0.92), color(0.84, 0.10, 0.14), color(0.08, 0.68, 0.26), cross: true, sub: "Gesundheit & Service", subCol: color(0.24, 0.30, 0.36))
renderShopFascia("shop_bakery", "BÄCKEREI", color(0.24, 0.16, 0.11), color(0.98, 0.84, 0.52), color(0.86, 0.54, 0.14), sub: "Frisch gebacken", subCol: color(0.92, 0.84, 0.72))
renderShopFascia("shop_flowers", "BLUMEN", color(0.11, 0.26, 0.18), color(0.96, 0.95, 0.90), color(0.84, 0.22, 0.24), sub: "Schnittblumen", subCol: color(0.82, 0.92, 0.84))
renderShopFascia("shop_presse", "PRESSE", color(0.10, 0.17, 0.32), color(0.97, 0.98, 1.0), color(0.26, 0.64, 0.92), sub: "Bücher & Reisen", subCol: color(0.76, 0.86, 0.96))
renderShopFascia("shop_drogerie", "DROGERIE", color(0.72, 0.13, 0.18), color(0.99, 0.98, 0.97), color(0.95, 0.86, 0.78), sub: "Pflege & Markt", subCol: color(0.98, 0.86, 0.86))
renderShopFascia("shop_cafe", "KAFFEE", color(0.16, 0.13, 0.12), color(0.98, 0.86, 0.36), color(0.88, 0.62, 0.16), sub: "Espresso & Snacks", subCol: color(0.86, 0.82, 0.76))

renderBanner("ImgBanner1", color(0.22, 0.56, 0.88), color(0.68, 0.86, 0.98), color(0.46, 0.76, 0.96), color(0.42, 0.20, 0.36), color(0.88, 0.48, 0.62), "BERLIN", "KONZERT", "MITTE  SAISON")
renderBanner("ImgBanner2", color(0.26, 0.48, 0.76), color(0.56, 0.74, 0.90), color(0.94, 0.58, 0.18), color(0.96, 0.64, 0.20), color(0.98, 0.84, 0.44), "MUSEUM", "INSEL", "TÄGLICH  10-18")
renderBanner("ImgBanner3", color(0.86, 0.82, 0.84), color(0.92, 0.86, 0.82), color(0.90, 0.46, 0.22), color(0.82, 0.34, 0.18), color(0.96, 0.76, 0.42), "SPREE", "KULTUR", "STADTRUNDFAHRT")

renderHallSigns()
renderShopInteriors()
renderInfoPillar("ImgInfo14", "1-4")
renderInfoPillar("ImgInfo78", "7-8")

renderPoster("ImgPoster1", color(0.09, 0.22, 0.42), color(0.88, 0.50, 0.14), "BERLIN", "KONZERT")
renderPoster("ImgPoster2", color(0.12, 0.34, 0.24), color(0.90, 0.74, 0.20), "MUSEUM", "MITTE")
renderPoster("ImgPoster3", color(0.48, 0.12, 0.18), color(0.16, 0.44, 0.68), "SPREE", "KULTUR")
print("Rendered all crisp DIN graphics into \(outDir)")
