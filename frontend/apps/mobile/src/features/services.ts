// The field features use these device adapters. Tests substitute them at this boundary.
export { demo as demoBuild, origin as apiRoot, site as serviceOrigin } from "../services/credentials";
export { foregroundFix, mayShare } from "../services/location";
export { deviceQueue } from "../services/outbox";
export { requestDevice, watchInbox } from "../services/notifications";
export { photoService, helpPhotoService, ingestPhotoService } from "../services/photos";
export type { Credentials } from "../services/credentials";
