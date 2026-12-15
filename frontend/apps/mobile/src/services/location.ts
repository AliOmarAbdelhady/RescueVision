import { Accuracy, getForegroundPermissionsAsync, getCurrentPositionAsync, requestForegroundPermissionsAsync } from "expo-location";

export async function foregroundFix() {
  const permission = await requestForegroundPermissionsAsync();
  if (!permission.granted) return null;
  const { coords, timestamp } = await getCurrentPositionAsync({ accuracy: Accuracy.High });
  return { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, timestamp };
}

export async function mayShare() {
  return (await getForegroundPermissionsAsync()).granted;
}
