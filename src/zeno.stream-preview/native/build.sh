#!/bin/sh
# Rebuilds ../plugin.jar. On Ubuntu: apt install default-jdk-headless dalvik-exchange libandroid-23-java
# stubs/ only holds the signatures of Valenced, Kotlin and Xposed: the app has the real ones, they are never packaged.
set -e
cd "$(dirname "$0")"
OUT=$(mktemp -d)
javac -nowarn -source 8 -target 8 -bootclasspath "${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}" -d "$OUT/stubs" $(find stubs -name '*.java')
javac -nowarn -source 8 -target 8 -bootclasspath "${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}" -cp "$OUT/stubs" -d "$OUT/classes" zeno/streampreview/*.java
(cd "$OUT/classes" && java -cp /usr/share/java/com.android.dx.jar com.android.dx.command.Main --dex --min-sdk-version=24 --output="$OUT/plugin.jar" .)
cp "$OUT/plugin.jar" ../plugin.jar
rm -r "$OUT"
