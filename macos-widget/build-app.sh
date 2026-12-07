#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

APP_DIR="$SCRIPT_DIR/DayPulseWidget.app"
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources" "/tmp/daypulse-swift-cache"

echo "Compiling DayPulseWidget (arm64 macOS SwiftUI)..."
swiftc \
  -O \
  -module-cache-path /tmp/daypulse-swift-cache \
  -framework AppKit \
  -framework SwiftUI \
  -o "$APP_DIR/Contents/MacOS/DayPulseWidget" \
  "$SCRIPT_DIR/Sources/DayPulseWidget/main.swift"

cat > "$APP_DIR/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>DayPulseWidget</string>
  <key>CFBundleIdentifier</key>
  <string>com.daypulse.widget</string>
  <key>CFBundleName</key>
  <string>DayPulseWidget</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
EOF

echo "Built native macOS app bundle at: $APP_DIR"
echo "Run it with: open \"$APP_DIR\""
