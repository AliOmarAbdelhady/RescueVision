import { fetch as stream } from "expo/fetch";
import { staffSession } from "@rescuevision/api";
import { credentials, origin } from "./credentials";

export const staff = origin
  ? staffSession(origin, credentials("staff"), undefined, request => stream(request.url, {
      headers: request.headers, credentials: "omit", redirect: "error", signal: request.signal,
    }))
  : null;
