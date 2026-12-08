// Rodada 22: detector de rosto por quadro com o framework Vision da Apple (Mac, local, sem custo). Lê um vídeo, amostra N quadros por segundo e escreve em JSON, por quadro, a caixa
// do rosto, a dos olhos (com as sobrancelhas) e a da boca, em coordenadas NORMALIZADAS do quadro original (0 a 1, origem no canto superior esquerdo).
// Uso: swiftc -O tools/rosto-vision.swift -o /tmp/rosto-vision && /tmp/rosto-vision <video> <quadros_por_segundo> > saida.json
// Só o Mac tem Vision: no servidor Linux o mesmo contrato (RostoAmostra em src/lib/video/rosto-quadros.ts) precisa de outro detector (ONNX), ainda não feito.
import AVFoundation
import Vision
import Foundation

let args = CommandLine.arguments
guard args.count >= 3, let fps = Double(args[2]), fps > 0 else {
    FileHandle.standardError.write("uso: rosto-vision <video> <quadros_por_segundo>\n".data(using: .utf8)!)
    exit(2)
}
let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
let gerador = AVAssetImageGenerator(asset: asset)
gerador.appliesPreferredTrackTransform = true
gerador.requestedTimeToleranceBefore = .zero
gerador.requestedTimeToleranceAfter = .zero
gerador.maximumSize = CGSize(width: 960, height: 960)
let duracao = CMTimeGetSeconds(asset.duration)

func caixa(_ pontos: [CGPoint]?, _ rosto: CGRect, _ img: CGSize) -> [String: Double]? {
    guard let p = pontos, !p.isEmpty else { return nil }
    // Os pontos do landmark são normalizados DENTRO da caixa do rosto (origem embaixo à esquerda).
    let xs = p.map { rosto.origin.x + $0.x * rosto.size.width }
    let ys = p.map { rosto.origin.y + $0.y * rosto.size.height }
    let x0 = xs.min()!, x1 = xs.max()!, y0 = ys.min()!, y1 = ys.max()!
    return ["x": x0, "y": 1 - y1, "w": x1 - x0, "h": y1 - y0]
}

var saida: [[String: Any]] = []
var t = 0.0
while t < duracao {
    let tempo = CMTime(seconds: t, preferredTimescale: 600)
    if let cg = try? gerador.copyCGImage(at: tempo, actualTime: nil) {
        let req = VNDetectFaceLandmarksRequest()
        let h = VNImageRequestHandler(cgImage: cg, options: [:])
        try? h.perform([req])
        var rostos: [[String: Any]] = []
        for obs in (req.results ?? []) {
            let r = obs.boundingBox
            let tam = CGSize(width: cg.width, height: cg.height)
            var item: [String: Any] = ["rosto": ["x": r.origin.x, "y": 1 - r.origin.y - r.size.height, "w": r.size.width, "h": r.size.height]]
            let l = obs.landmarks
            let olhosPts = (l?.leftEye?.normalizedPoints ?? []) + (l?.rightEye?.normalizedPoints ?? []) + (l?.leftEyebrow?.normalizedPoints ?? []) + (l?.rightEyebrow?.normalizedPoints ?? [])
            if let o = caixa(olhosPts, r, tam) { item["olhos"] = o }
            if let b = caixa(l?.outerLips?.normalizedPoints, r, tam) { item["boca"] = b }
            rostos.append(item)
        }
        saida.append(["t_ms": Int(t * 1000), "rostos": rostos])
    }
    t += 1.0 / fps
}
let dados = try JSONSerialization.data(withJSONObject: ["quadros_por_segundo": fps, "amostras": saida], options: [])
FileHandle.standardOutput.write(dados)
