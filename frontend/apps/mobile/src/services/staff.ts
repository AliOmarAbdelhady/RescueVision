import { fetch as stream } from "expo/fetch";
import { staffSession } from "@rescuevision/api";
import { staffCredentials, origin } from "./credentials";

export const staff = origin
  ? staffSession(origin, staffCredentials, undefined, request => stream(request.url, {
      headers: request.headers, credentials: "omit", redirect: "error", signal: request.signal,
    }))
  : null;
