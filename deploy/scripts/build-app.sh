#!/usr/bin/env bash
# Build the Android app or an over-the-air update from one checkout. Runs inside the
# React Native build image (deploy/scripts/publish.sh starts it), never on the host.
#   /src   the repository, read only      /work  a private build copy, kept for speed
#   /out   the published files            /keys  the signing key, read only
set -euo pipefail
umask 022
: "${RV_SITE:?}" "${RV_COMMIT:?}" "${RV_VERSION_CODE:?}"
export CI=1 NODE_ENV=production EXPO_NO_TELEMETRY=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export EXPO_PUBLIC_API_URL="$RV_SITE/demo" EXPO_PUBLIC_STORAGE_ORIGIN="$RV_SITE" EXPO_PUBLIC_PUSH_ENABLED=false
export GRADLE_USER_HOME=/work/gradle npm_config_store_dir=/work/pnpm-store
app=/work/frontend/apps/mobile

# Keep installed packages and the native project between builds; replace everything else.
mkdir -p /work/frontend
tar -C /src/frontend --exclude=node_modules --exclude=dist --exclude=.expo --exclude=./apps/mobile/android -cf - . | tar -C /work/frontend -xf -
cd /work/frontend
corepack enable
NODE_ENV=development pnpm install --frozen-lockfile --prod=false
cd "$app"

# The fingerprint covers everything native. The same one means installed apps can take
# this commit over the air; a new one needs a new APK. The generated project of an earlier
# build would count as native code, so it goes first.
rm -rf android
native=$(npx --no-install fingerprint fingerprint:generate --platform android | node -e '
  let text = ""; process.stdin.on("data", d => text += d).on("end", () => console.log(JSON.parse(text).hash))')
[[ $native =~ ^[0-9a-f]{40}$ ]] || { echo "no fingerprint" >&2; exit 1; }
runtime=$native
published=$(cat /out/android/current 2> /dev/null || true)
if [[ -n $published && -f /out/android/$published/native && $(< "/out/android/$published/native") == "$native" ]]; then
  runtime=$published
fi
export RV_RUNTIME_VERSION=$runtime
echo "runtime $runtime, build $RV_VERSION_CODE"

if [[ ! -s /out/android/$runtime/app.json ]]; then
  npx --no-install expo prebuild --platform android --no-install
  (cd android && ./gradlew :app:assembleRelease --no-daemon --max-workers=2 \
    -PreactNativeArchitectures=arm64-v8a,armeabi-v7a "-Dorg.gradle.jvmargs=-Xmx2560m -XX:MaxMetaspaceSize=1g")
  tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -1)
  stage=$(mktemp -d /out/android/.new.XXXXXX)
  "$tools/zipalign" -p -f 4 android/app/build/outputs/apk/release/app-release.apk /work/aligned.apk
  "$tools/apksigner" sign --ks /keys/release.jks --ks-key-alias rescuevision \
    --ks-pass file:/keys/password --out "$stage/RescueVision.apk" /work/aligned.apk
  "$tools/apksigner" verify "$stage/RescueVision.apk"
  rm -f "$stage"/*.idsig /work/aligned.apk
  version=$(node -p 'require("./app.json").expo.version')
  printf '{"version": "%s", "build": %d, "commit": "%s"}\n' "$version" "$RV_VERSION_CODE" "$RV_COMMIT" > "$stage/app.json"
  printf %s "$native" > "$stage/native"
  chmod 755 "$stage"
  mv "$stage" "/out/android/$runtime"
  printf %s "$runtime" > /out/android/current
else
  # Same native code: publish the new JavaScript and pictures for installed apps.
  rm -rf dist
  npx --no-install expo export --platform android --output-dir dist
  npx --no-install expo config --json --type public > /work/config.json
  node /src/deploy/scripts/update-manifest.mjs dist /work/config.json /out/updates "$RV_SITE/get/updates" "$runtime" android
fi
