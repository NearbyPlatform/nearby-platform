#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
command -v xcrun >/dev/null
SDK="$(xcrun --sdk iphonesimulator --show-sdk-path)"
ARCH="$(uname -m)"
case "$ARCH" in arm64|x86_64) ;; *) echo 'Unsupported simulator architecture' >&2; exit 1;; esac
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/NearbyDev.app"
mkdir -p "$APP" dist/ios
cp apps/mobile/ios/Info.plist "$APP/Info.plist"
plutil -lint "$APP/Info.plist"
xcrun --sdk iphonesimulator swiftc -swift-version 5 -parse-as-library -O -target "$ARCH-apple-ios17.0-simulator" -sdk "$SDK" -framework SwiftUI apps/mobile/ios/NearbyDev.swift -o "$APP/NearbyDev"
codesign --force --sign - --timestamp=none "$APP"
codesign --verify --strict "$APP"
file "$APP/NearbyDev"
xcrun vtool -show-build "$APP/NearbyDev"
ditto -c -k --keepParent "$APP" "dist/ios/Nearby-iOS-Simulator-$ARCH.zip"
unzip -tq "dist/ios/Nearby-iOS-Simulator-$ARCH.zip"
shasum -a 256 "dist/ios/Nearby-iOS-Simulator-$ARCH.zip"
