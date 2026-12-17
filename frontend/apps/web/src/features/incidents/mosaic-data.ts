import { fromArrayBuffer, type GeoTIFFImage } from "geotiff";
import type { CanvasSourceSpecification } from "maplibre-gl";
import type { Source } from "./tiles";

function corners(image: GeoTIFFImage): CanvasSourceSpecification["coordinates"] | undefined {
  const keys = image.getGeoKeys();
  if (keys?.GeographicTypeGeoKey !== 4326 || keys.ProjectedCSTypeGeoKey !== undefined ||
    image.getFileDirectory().hasTag("ModelTransformation")) return;
  const [dx = 0, dy = 0] = image.getResolution();
  const [w = NaN, s = NaN, e = NaN, n = NaN] = image.getBoundingBox();
  if (!(dx > 0 && dy < 0 && w >= -180 && e <= 180 && s >= -85 && n <= 85 &&
    w < e && s < n && e - w <= 1 && n - s <= 1)) return;
  return [[w, n], [e, n], [e, s], [w, s]];
}

export async function decodeMosaic(source: Source, signal: AbortSignal) {
  if (source.size > 64 * 1024 * 1024) throw new Error("Large orthomosaic");
  const tiff = await fromArrayBuffer(await source.read(0, source.size), signal);
  try {
    const image = await tiff.getImage();
    const width = image.getWidth(), height = image.getHeight();
    const channels = image.getSamplesPerPixel();
    const directory = image.getFileDirectory();
    if (width < 1 || height < 1 || width * height > 16 * 1024 * 1024 ||
      image.getTileWidth() * image.getTileHeight() > 16 * 1024 * 1024 ||
      (channels !== 3 && channels !== 4) || directory.getValue("PhotometricInterpretation") !== 2 ||
      (await directory.loadValue("Orientation") ?? 1) !== 1) throw new Error("Unsupported orthomosaic");
    for (let i = 0; i < channels; i++) {
      if (image.getBitsPerSample(i) !== 8 || image.getSampleFormat(i) !== 1) throw new Error("Unsupported samples");
    }
    const scale = Math.max(width / 2048, height / 2048, 1);
    const w = Math.ceil(width / scale), h = Math.ceil(height / scale);
    const pixels = await image.readRasters({ interleave: true, width: w, height: h, signal });
    signal.throwIfAborted();
    if (!(pixels instanceof Uint8Array) || pixels.length !== w * h * channels) throw new Error("Invalid samples");
    const alpha = channels === 4 && directory.getValue("ExtraSamples")?.[0] === 2;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0, j = 0; j < data.length; i += channels, j += 4) {
      data[j] = pixels[i] ?? 0;
      data[j + 1] = pixels[i + 1] ?? 0;
      data[j + 2] = pixels[i + 2] ?? 0;
      data[j + 3] = alpha ? pixels[i + 3] ?? 0 : 255;
    }
    return { w, h, data, coordinates: corners(image) };
  } finally {
    await tiff.close();
  }
}
