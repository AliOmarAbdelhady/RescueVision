import { hashFile } from "@rescuevision/api/src/sha256";

addEventListener("message", (event: MessageEvent<{ id: number; file: File }>) => {
  const { id, file } = event.data;
  hashFile(file, new AbortController().signal).then(
    digest => { postMessage({ id, digest }); },
    () => { postMessage({ id }); },
  );
});
