// The face finder, on a thread of its own. Starting it takes seconds, which the page used to spend standing still.
import { tf, env, nets, detectAllFaces, TinyFaceDetectorOptions, SsdMobilenetv1Options } from '@vladmandic/face-api'

// The library expects a page around it. Here it only gets numbers, so stand-ins are enough.
class None {}
const none = () => new None()
env.setEnv({ Canvas: None, CanvasRenderingContext2D: None, Image: None, Video: None, ImageData, createCanvasElement: none, createImageElement: none, createVideoElement: none, readFile: none, fetch: (...a) => fetch(...a) })
// On the processor: the same faces as on the graphics chip, found sooner, without the gigabyte that holds there.
tf.setWasmPaths('/faces/')
tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false)
const ready = tf.setBackend('wasm').then(() => tf.ready())

async function look(net, options, photo) {
  if (!net.isLoaded) await net.loadFromUri('/faces')
  const sheet = tf.browser.fromPixels(photo)
  try { return (await detectAllFaces(sheet, options)).map(({ box: { x, y, width, height } }) => ({ x, y, width, height })) } finally { sheet.dispose() }
}

onmessage = async ({ data: { id, photo } }) => {
  try {
    await ready
    // How far hair and hats reach above the box, in box heights; the second finder draws it tighter.
    let hair = 0.75
    let faces = await look(nets.tinyFaceDetector, new TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }), photo)
    if (!faces.length) {
      hair = 1.2
      faces = await look(nets.ssdMobilenetv1, new SsdMobilenetv1Options({ minConfidence: 0.25 }), photo) // slower, sharper
    }
    postMessage({ id, hair, faces })
  } catch (e) { postMessage({ id, error: String(e) }) }
}
