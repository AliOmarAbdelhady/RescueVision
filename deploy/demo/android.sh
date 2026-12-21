#!/usr/bin/env bash
# Build an emulator APK that trusts this demo's public certificate on localhost only.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
home=${RV_DEMO_HOME:-$HOME/.rescuevision-demo}
ca=$home/caddy/caddy/pki/authorities/local/root.crt
[[ -s $ca ]] || { echo "Start deploy/demo/demo.sh up first" >&2; exit 1; }
export NODE_ENV=production EXPO_PUBLIC_API_URL=https://localhost:8443 EXPO_PUBLIC_STORAGE_ORIGIN=https://localhost:8443
cd "$root/frontend/apps/mobile"
if [[ ! -x android/gradlew ]]; then pnpm exec expo prebuild --platform android --no-install; fi
cd android

# Refuse to overlay any existing release source set. Keep the production
# manifest untouched, including if Gradle fails or the build is interrupted.
overlay=app/src/release
mkdir "$overlay" || { echo "Release source set already exists. Use a fresh generated Android project." >&2; exit 1; }
cleanup() {
  rm -f "$overlay/AndroidManifest.xml" "$overlay/res/xml/rv_demo.xml" "$overlay/res/raw/rv_demo_ca.crt"
  rmdir "$overlay/res/raw" "$overlay/res/xml" "$overlay/res" "$overlay"
}
trap cleanup EXIT
mkdir -p "$overlay/res/raw" "$overlay/res/xml"
cp "$ca" "$overlay/res/raw/rv_demo_ca.crt"
cat > "$overlay/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:networkSecurityConfig="@xml/rv_demo" />
</manifest>
XML
cat > "$overlay/res/xml/rv_demo.xml" <<'XML'
<network-security-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain includeSubdomains="false">localhost</domain>
    <trust-anchors><certificates src="@raw/rv_demo_ca" /></trust-anchors>
  </domain-config>
</network-security-config>
XML
./gradlew :app:assembleRelease "-PreactNativeArchitectures=${RV_ANDROID_ABI:-arm64-v8a}" --max-workers=2
cp app/build/outputs/apk/release/app-release.apk "$home/RescueVision-demo.apk"
echo "$home/RescueVision-demo.apk"
