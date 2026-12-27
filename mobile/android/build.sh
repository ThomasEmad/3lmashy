#!/usr/bin/env bash
# Builds the Android shell for عالماشي without Gradle: aapt2, javac, d8,
# zipalign, apksigner - all from the Android SDK build-tools.
#
# The signing key is NOT in this repo. Keep it somewhere safe (losing it means
# every future update has to be a fresh install): pass its path and password
# through KEYSTORE and KEYSTORE_PASS.
set -euo pipefail

: "${ANDROID_HOME:?set ANDROID_HOME}"
: "${JAVA_HOME:?set JAVA_HOME (17)}"
: "${KEYSTORE:?path to the release keystore}"
: "${KEYSTORE_PASS:?keystore password}"

BT="$ANDROID_HOME/build-tools/34.0.0"
AJ="$ANDROID_HOME/platforms/android-34/android.jar"
OUT="${OUT:-build}"

rm -rf "$OUT" && mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex"

"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$AJ" --manifest AndroidManifest.xml \
  --java "$OUT/gen" "$OUT/res.zip"

javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$AJ" -d "$OUT/classes" \
  $(find "$OUT/gen" src -name "*.java")

"$BT/d8" --lib "$AJ" --min-api 24 --output "$OUT/dex" \
  $(find "$OUT/classes" -name "*.class")

python3 - "$OUT" <<'PY'
import shutil, sys, zipfile
out = sys.argv[1]
shutil.copy(f"{out}/base.apk", f"{out}/unsigned.apk")
with zipfile.ZipFile(f"{out}/unsigned.apk", "a", zipfile.ZIP_DEFLATED) as z:
    z.write(f"{out}/dex/classes.dex", "classes.dex")
PY

"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "env:KEYSTORE_PASS" \
  --ks-key-alias 3lmashy --key-pass "env:KEYSTORE_PASS" \
  --out "$OUT/3lmashy.apk" "$OUT/aligned.apk"

"$BT/apksigner" verify --print-certs "$OUT/3lmashy.apk"
echo "built $OUT/3lmashy.apk"
