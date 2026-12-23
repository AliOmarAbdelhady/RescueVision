import { servedRoot } from "@rescuevision/api";

// Remembers only that somebody was signed in here, never who or how. The page uses it to choose
// what to show while the server answers: the console or the sign-in form. It gives no access.
const key = () => "rescuevision.signed" + servedRoot();

export function wasSigned() {
  try { return localStorage.getItem(key()) === "yes"; }
  catch { return false; }
}

export function noteSigned(signed: boolean) {
  try {
    if (signed) localStorage.setItem(key(), "yes");
    else localStorage.removeItem(key());
  } catch (error) {
    // Storage may be blocked. The sign-in form is then shown first, which is still correct.
    console.warn(error instanceof Error ? error.message : "storage");
  }
}
