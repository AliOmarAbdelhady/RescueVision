// The field features use these device adapters. Tests substitute them at this boundary.
export { foregroundFix, mayShare } from "../services/location";
export { deviceQueue } from "../services/outbox";
export { requestDevice, watchInbox } from "../services/notifications";
export { photoService } from "../services/photos";
