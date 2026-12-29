#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [ -z "$SDK" ]; then echo 'Android SDK not configured' >&2; exit 1; fi
TOOLS="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
for f in "$TOOLS/aapt2" "$TOOLS/d8" "$TOOLS/zipalign" "$TOOLS/apksigner" "$ANDROID_JAR"; do
  if [ ! -e "$f" ]; then echo "Missing pinned SDK component: $f" >&2; exit 1; fi
done
for bin in javac jar keytool zip unzip; do command -v "$bin" >/dev/null; done
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/classes" "$WORK/dex" dist/android
SRC=apps/mobile/android/src/main
"$TOOLS/aapt2" compile --dir "$SRC/res" -o "$WORK/resources.zip"
"$TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$SRC/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 35 -o "$WORK/resources.apk" "$WORK/resources.zip"
javac --release 8 -classpath "$ANDROID_JAR" -d "$WORK/classes" "$SRC/java/com/nearby/pilot/MainActivity.java"
jar cf "$WORK/classes.jar" -C "$WORK/classes" .
"$TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$WORK/dex" "$WORK/classes.jar"
cp "$WORK/resources.apk" "$WORK/unsigned.apk"
zip -j -q "$WORK/unsigned.apk" "$WORK/dex/classes.dex"
"$TOOLS/zipalign" -f -p 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
# Ephemeral development signer only; not a release signing identity.
keytool -genkeypair -noprompt -keystore "$WORK/debug.jks" -storepass android -keypass android -alias nearbydev -keyalg RSA -keysize 2048 -validity 365 -dname "CN=Nearby Synthetic Development,O=Development,C=NG" >/dev/null 2>&1
"$TOOLS/apksigner" sign --ks "$WORK/debug.jks" --ks-pass pass:android --key-pass pass:android --out dist/android/Nearby-Android-Dev.apk "$WORK/aligned.apk"
"$TOOLS/apksigner" verify --verbose dist/android/Nearby-Android-Dev.apk
"$TOOLS/zipalign" -c -p 4 dist/android/Nearby-Android-Dev.apk
"$TOOLS/aapt2" dump badging dist/android/Nearby-Android-Dev.apk | grep "package: name='com.nearby.pilot'"
unzip -tq dist/android/Nearby-Android-Dev.apk
sha256sum dist/android/Nearby-Android-Dev.apk
