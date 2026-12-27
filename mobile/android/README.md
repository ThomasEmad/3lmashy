# The Android app

The site is the product; this is the shell that puts it on a home screen. It is
one activity with a WebView pointed at `https://3lmashy.vercel.app`, black from
the first frame, no address bar, with a local Arabic page when the connection is
gone and external links (Google sign-in, a courier's tracking page) opening in
the phone's browser.

It is deliberately not a Trusted Web Activity yet: a TWA needs the site to serve
its manifest and an `assetlinks.json` carrying this app's signing certificate,
and until the frontend is deployed neither exists. When it is, a TWA is the
better shell because it shares Chrome's session and updates itself with the site.

## Build

No Gradle, no Play services, no accounts: `aapt2`, `javac`, `d8`, `zipalign` and
`apksigner` from the SDK build-tools.

    ANDROID_HOME=/path/to/sdk JAVA_HOME=/path/to/jdk17 \
    KEYSTORE=/path/to/3lmashy-release.jks KEYSTORE_PASS=... ./build.sh

The keystore stays out of the repository on purpose: it is the app's identity,
and anyone holding it can ship an update that Android will accept as ours.

## Installing

Download the APK, open it, and allow «تثبيت من مصادر غير معروفة» for whichever
app opens it. Android will warn that the app is from an unknown source; that is
what sideloading looks like, not a fault in the file.
