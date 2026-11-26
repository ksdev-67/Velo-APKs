#!/usr/bin/env python3
"""
Applies the Velo settings on top of a freshly generated Capacitor `android/` project.
(Already applied and committed - only needed if you ever delete android/ and run `npx cap add android` again.)

    python3 shared/tools/apply_android_config.py velo-msg
    python3 shared/tools/apply_android_config.py velo-bs

Sets: all permissions, OneSignal/Firebase hooks, fixed-key signing, versioning from CI, splash colours.
"""
import os
import re
import sys

app = sys.argv[1]
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
android = os.path.join(root, app, 'android')
main = os.path.join(android, 'app', 'src', 'main')


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def write(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        f.write(s)


# ---------------------------------------------------------------- AndroidManifest.xml
manifest_path = os.path.join(main, 'AndroidManifest.xml')
m = read(manifest_path)

PERMISSIONS = '''    <!-- ===== Permissions (everything Velo can use) ===== -->
    <!-- network -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <!-- calls, video, voice notes, photos -->
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <!-- headset / bluetooth audio during calls -->
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
    <!-- notifications, ringtone vibration, keep the screen/CPU on during a call -->
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <!-- photos / videos / audio / files (attachments, saving media, backups) -->
    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
    <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
    <uses-permission android:name="android.permission.READ_MEDIA_VISUAL_USER_SELECTED" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />

    <!-- hardware is optional, so the app still installs on phones/tablets without it -->
    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />
    <uses-feature android:name="android.hardware.bluetooth" android:required="false" />
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
'''

if 'android.permission.CAMERA' not in m:
    m = re.sub(r'\n\s*<!-- Permissions -->\s*\n\s*<uses-permission android:name="android.permission.INTERNET" />\s*\n', '\n' + PERMISSIONS, m)
    assert 'android.permission.CAMERA' in m, 'permissions block not applied'

m = m.replace('android:allowBackup="true"', 'android:allowBackup="false"')
if 'usesCleartextTraffic' not in m:
    m = m.replace('android:supportsRtl="true"', 'android:supportsRtl="true"\n        android:usesCleartextTraffic="false"\n        android:hardwareAccelerated="true"')
if 'windowSoftInputMode' not in m:
    m = m.replace('android:launchMode="singleTask"', 'android:launchMode="singleTask"\n            android:windowSoftInputMode="adjustResize"')
if 'suppressLaunchURLs' not in m:
    # a notification tap must open the app itself, never the browser (the push payload carries a web URL)
    m = m.replace('        <provider', '''        <!-- OneSignal: open the app (not the browser) when a notification is tapped -->
        <meta-data android:name="com.onesignal.suppressLaunchURLs" android:value="true" />

        <provider''', 1)
write(manifest_path, m)

# ---------------------------------------------------------------- variables.gradle  (native Google sign-in module)
vp = os.path.join(android, 'variables.gradle')
v = read(vp)
if 'rgcfaIncludeGoogle' not in v:
    v = v.rstrip().rstrip('}').rstrip() + "\n    // @capacitor-firebase/authentication: include the native Google sign-in (Credential Manager) code\n    rgcfaIncludeGoogle = true\n}\n"
write(vp, v)

# ---------------------------------------------------------------- gradle.properties
gp = os.path.join(android, 'gradle.properties')
g = read(gp)
g = re.sub(r'org\.gradle\.jvmargs=.*', 'org.gradle.jvmargs=-Xmx3072m -Dfile.encoding=UTF-8', g)
for line in ('org.gradle.caching=true', 'org.gradle.parallel=true', 'android.enableJetifier=false'):
    if line.split('=')[0] not in g:
        g = g.rstrip('\n') + '\n' + line + '\n'
write(gp, g)

# ---------------------------------------------------------------- app/build.gradle  (signing + versioning)
bp = os.path.join(android, 'app', 'build.gradle')
b = read(bp)
if 'veloSigning' not in b:
    b = b.replace('apply plugin: \'com.android.application\'\n', '''apply plugin: 'com.android.application'

// ---- Velo: signing --------------------------------------------------------------------------------
// Every build is signed with the SAME key, so the SHA-1 never changes and Google sign-in keeps working.
//  1) GitHub secrets (production key) -> the workflow exports VELO_KEYSTORE_PATH / _PASSWORD / VELO_KEY_ALIAS / VELO_KEY_PASSWORD
//  2) otherwise the key committed in ../keystore/ (signing.properties)
def veloSigning = {
    def env = System.getenv()
    if (env['VELO_KEYSTORE_PATH']) {
        return [file: new File(env['VELO_KEYSTORE_PATH']), storePassword: env['VELO_KEYSTORE_PASSWORD'],
                keyAlias: env['VELO_KEY_ALIAS'], keyPassword: env['VELO_KEY_PASSWORD']]
    }
    def pf = new File(rootProject.projectDir, '../keystore/signing.properties')
    if (pf.exists()) {
        def p = new Properties()
        pf.withInputStream { p.load(it) }
        return [file: new File(pf.parentFile, p['storeFile']), storePassword: p['storePassword'],
                keyAlias: p['keyAlias'], keyPassword: p['keyPassword']]
    }
    return null
}()
''', 1)
    b = b.replace('''        versionCode 1
        versionName "1.0"''', '''        // CI passes -PveloVersionCode=<run number> -PveloVersionName=1.0.<run number>
        versionCode (project.findProperty('veloVersionCode') ?: '1').toInteger()
        versionName (project.findProperty('veloVersionName') ?: '1.0.0')''')
    b = b.replace('''    buildTypes {
        release {
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }''', '''    signingConfigs {
        if (veloSigning) {
            velo {
                storeFile veloSigning.file
                storePassword veloSigning.storePassword
                keyAlias veloSigning.keyAlias
                keyPassword veloSigning.keyPassword
            }
        }
    }
    buildTypes {
        debug {
            if (veloSigning) signingConfig signingConfigs.velo
        }
        release {
            minifyEnabled false      // keep Firebase / OneSignal / Capacitor classes untouched
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
            if (veloSigning) signingConfig signingConfigs.velo
        }
    }
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }''')
    assert 'signingConfigs.velo' in b and 'veloVersionCode' in b, 'build.gradle patch failed'
write(bp, b)

# ---------------------------------------------------------------- colours + styles (dark window / splash)
cp = os.path.join(main, 'res', 'values', 'colors.xml')
write(cp, '''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#050914</color>
    <color name="colorPrimaryDark">#050914</color>
    <color name="colorAccent">#2F7BFF</color>
    <color name="velo_bg">#050914</color>
</resources>
''')
sp = os.path.join(main, 'res', 'values', 'styles.xml')
write(sp, '''<?xml version="1.0" encoding="utf-8"?>
<resources>

    <!-- Base application theme. -->
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
        <item name="android:windowBackground">@color/velo_bg</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">@color/velo_bg</item>
    </style>

    <!-- shown by Android while the app starts -->
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">@color/velo_bg</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/splash_icon</item>
    </style>
</resources>
''')
# the old light-blue launcher background colour is no longer used (icons ship their own background layer)
bgp = os.path.join(main, 'res', 'values', 'ic_launcher_background.xml')
if os.path.exists(bgp):
    os.remove(bgp)

print('android config applied for', app)
