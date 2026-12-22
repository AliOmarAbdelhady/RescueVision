// Plays the public show from this device. The page saves the files (keep.ts);
// this only hands them out. Nothing of the console or the API is ever saved or answered here.
interface Waiting extends Event { waitUntil: (work: Promise<unknown>) => void }
interface Asked extends Waiting { request: Request; respondWith: (answer: Promise<Response>) => void }
interface Scope {
  location: Location; skipWaiting: () => Promise<void>; clients: { claim: () => Promise<void> };
  addEventListener: ((type: "install" | "activate", listen: (event: Waiting) => void) => void) & ((type: "fetch", listen: (event: Asked) => void) => void);
}
const worker = globalThis as unknown as Scope;
const saved = (path: string) => caches.match(path, { cacheName: "rv-show", ignoreVary: true });

worker.addEventListener("install", event => { event.waitUntil(worker.skipWaiting()); });
worker.addEventListener("activate", event => { event.waitUntil(worker.clients.claim()); });

// Newest first. The saved copy answers when there is no connection or it is very slow.
async function newest(request: Request, path: string) {
  const old = await saved(path);
  if (!old) return fetch(request);
  const late = new Promise<Response>(resolve => { setTimeout(resolve, 4000, old); });
  return Promise.race([fetch(request).then(answer => answer.ok ? answer : old, () => old), late]);
}

worker.addEventListener("fetch", event => {
  const { request } = event;
  const { origin, pathname, search } = new URL(request.url);
  if (request.method !== "GET" || origin !== worker.location.origin || search || request.headers.has("range")) return;
  if (request.mode === "navigate" && /^\/(about\/?|start\/?)?$/.test(pathname)) event.respondWith(newest(request, "/about"));
  // These names change with their content, so a saved one is always right. Other whole
  // files (the film, the PDFs) are large and not saved, so the browser gets them itself.
  else if (/^\/(assets|get\/(film|slides))\/.+/.test(pathname) && !/\/RescueVision-.+\.(mp4|pdf)$/.test(pathname)) {
    event.respondWith(saved(pathname).then(old => old ?? fetch(request)));
  } else if (/^\/[\w-]+\.\w+$/.test(pathname) || pathname === "/get/index.json") event.respondWith(newest(request, pathname));
});

export {};
