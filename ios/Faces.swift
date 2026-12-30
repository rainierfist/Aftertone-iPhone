import ImageIO
import Vision

/// Every face in a photo, in its pixels from the top left.
func faces(in photo: Data) throws -> [[String:Double]] {
    guard let file = CGImageSourceCreateWithData(photo as CFData,nil),
          let image = CGImageSourceCreateImageAtIndex(file,0,nil) else { throw URLError(.cannotDecodeContentData) }
    let request = VNDetectFaceRectanglesRequest()
    try VNImageRequestHandler(cgImage:image).perform([request])
    let w = Double(image.width), h = Double(image.height)
    return (request.results ?? []).map {
        let box = $0.boundingBox
        return ["x":box.minX * w,"y":(1 - box.maxY) * h,"width":box.width * w,"height":box.height * h]
    }
}
