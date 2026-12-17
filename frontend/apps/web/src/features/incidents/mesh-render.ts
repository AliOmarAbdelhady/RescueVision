import { Box3, HemisphereLight, LoadingManager, Mesh, PerspectiveCamera, Scene, Sphere, Texture, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { z } from "zod";
import { palette } from "../map/palette";

const local = z.object({ uri: z.never().optional() });
const profile = z.object({
  buffers: z.array(local).length(1),
  images: z.array(local.extend({ bufferView: z.int().nonnegative() })).max(32).optional(),
  nodes: z.array(z.unknown()).max(4096),
  accessors: z.array(z.object({ count: z.int().positive().max(4000000), sparse: z.never().optional() })).max(8192),
  extensionsRequired: z.array(z.string()).max(0).optional(),
});

export function validateTile(bytes: ArrayBuffer) {
  const header = new DataView(bytes);
  const size = header.getUint32(12, true);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) !== bytes.byteLength || header.getUint32(16, true) !== 0x4e4f534a ||
    size > 1024 * 1024 || size + 20 > bytes.byteLength) throw new Error("Invalid GLB");
  profile.parse(JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, size))));
}

export async function drawTile(canvas: HTMLCanvasElement, bytes: ArrayBuffer, signal: AbortSignal) {
  validateTile(bytes);
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (!url.startsWith("blob:")) throw new Error("External resource");
    return url;
  });
  const model = await new GLTFLoader(manager).parseAsync(bytes, "");
  function isMesh(value: unknown): value is Mesh { return value instanceof Mesh; }
  function release() {
    model.scene.traverse(mesh => {
      if (!isMesh(mesh)) return;
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value instanceof Texture) {
            const bitmap: unknown = value.image;
            if (typeof ImageBitmap !== "undefined" && bitmap instanceof ImageBitmap) bitmap.close();
            value.dispose();
          }
        }
        material.dispose();
      }
    });
  }
  let renderer: WebGLRenderer | undefined;
  let controls: OrbitControls | undefined;
  let observer: ResizeObserver | undefined;
  function dispose() {
    observer?.disconnect();
    controls?.dispose();
    renderer?.dispose();
    release();
  }
  try {
    signal.throwIfAborted();
    const { center, radius } = new Box3().setFromObject(model.scene).getBoundingSphere(new Sphere());
    if (!(radius > 0 && Number.isFinite(radius))) throw new Error("Empty tile");
    const surface = new WebGLRenderer({ canvas, antialias: true });
    renderer = surface;
    const colors = palette(canvas.closest<HTMLElement>("[data-theme]")?.dataset.theme);
    surface.setClearColor(colors.surface);
    const scene = new Scene();
    scene.add(model.scene, new HemisphereLight(colors.ink, colors.ink, 2));
    const camera = new PerspectiveCamera(45, 1, radius / 1000, radius * 100);
    camera.position.copy(center);
    camera.position.z += radius * 3;
    const orbit = new OrbitControls(camera, canvas);
    controls = orbit;
    orbit.target.copy(center);
    orbit.minDistance = radius / 10;
    orbit.maxDistance = radius * 20;
    orbit.enablePan = false;
    orbit.update();
    const draw = () => { surface.render(scene, camera); };
    const resize = () => {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      surface.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
    };
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    orbit.addEventListener("change", draw);
    resize();
    return { dispose, rotate: () => {
      camera.position.sub(center).applyAxisAngle(camera.up, Math.PI / 4).add(center);
      orbit.update();
    }, zoom: (scale: number) => {
      camera.position.sub(center).multiplyScalar(scale).add(center);
      orbit.update();
    } };
  } catch (error) {
    dispose();
    throw error;
  }
}
