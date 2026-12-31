import fs from 'node:fs';
import path from 'node:path';

const manifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.error('AndroidManifest.xml not found at', manifestPath);
  process.exit(1);
}

const REQUIRED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.USE_BIOMETRIC',
  'android.permission.USE_FINGERPRINT',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_AUDIO',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];

let manifest = fs.readFileSync(manifestPath, 'utf8');

const missingLines = REQUIRED_PERMISSIONS.filter((perm) => !manifest.includes(perm)).map((perm) => {
  if (perm === 'android.permission.READ_EXTERNAL_STORAGE' || perm === 'android.permission.WRITE_EXTERNAL_STORAGE') {
    return `    <uses-permission android:name="${perm}" android:maxSdkVersion="32" />`;
  }
  return `    <uses-permission android:name="${perm}" />`;
});

if (missingLines.length > 0) {
  manifest = manifest.replace(
    /<application\b/,
    `${missingLines.join('\n')}\n\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n\n    <application`,
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`Added ${missingLines.length} Android permissions to AndroidManifest.xml`);
} else {
  console.log('All required Android permissions already present.');
}

// Update strings.xml app name to Chathub
const stringsPath = path.resolve('android/app/src/main/res/values/strings.xml');
if (fs.existsSync(stringsPath)) {
  let stringsXml = fs.readFileSync(stringsPath, 'utf8');
  stringsXml = stringsXml
    .replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">Chathub</string>')
    .replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">Chathub</string>')
    .replace(/<string name="package_name">[^<]*<\/string>/, '<string name="package_name">com.emmanueltech.chathub</string>');
  fs.writeFileSync(stringsPath, stringsXml, 'utf8');
  console.log('Updated strings.xml with Chathub branding.');
}

// Update launcher icons from public/pwa-512x512.png and public/pwa-192x192.png if available
const resDir = path.resolve('android/app/src/main/res');
const icon512 = path.resolve('public/pwa-512x512.png');
const icon192 = path.resolve('public/pwa-192x192.png');

if (fs.existsSync(resDir) && fs.existsSync(icon512)) {
  const mipmaps = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const dir of mipmaps) {
    const targetDir = path.join(resDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    const src = dir === 'mipmap-mdpi' || dir === 'mipmap-hdpi' ? (fs.existsSync(icon192) ? icon192 : icon512) : icon512;
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher_round.png'));
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher_foreground.png'));
  }
  console.log('Copied Chathub app icons into Android mipmap directories.');
}

// Update adaptive icon background color to Chathub blue
const colorsPath = path.resolve('android/app/src/main/res/values/ic_launcher_background.xml');
if (fs.existsSync(colorsPath)) {
  let colorsXml = fs.readFileSync(colorsPath, 'utf8');
  colorsXml = colorsXml.replace(/#FFFFFF/gi, '#2563EB');
  fs.writeFileSync(colorsPath, colorsXml, 'utf8');
}

// Configure release signing & versioning in android/app/build.gradle
const appGradlePath = path.resolve('android/app/build.gradle');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');

  // Dynamic versionCode / versionName when passed from CI
  const verCode = process.env.CHATHUB_VERSION_CODE;
  const verName = process.env.CHATHUB_VERSION_NAME;
  if (verCode && /^\d+$/.test(verCode)) {
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${verCode}`);
  }
  if (verName && /^[0-9A-Za-z._-]+$/.test(verName)) {
    gradle = gradle.replace(/versionName\s+["'][^"']+["']/, `versionName "${verName}"`);
  }

  // Inject signingConfigs.release idempotently (reads strictly from env vars — no hardcoded secrets)
  if (!gradle.includes('CHATHUB_KEYSTORE_PATH')) {
    const signingBlock = `    signingConfigs {
        release {
            def ksPath = System.getenv("CHATHUB_KEYSTORE_PATH")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("CHATHUB_KEYSTORE_PASSWORD")
                keyAlias System.getenv("CHATHUB_KEY_ALIAS")
                keyPassword System.getenv("CHATHUB_KEY_PASSWORD")
                v1SigningEnabled true
                v2SigningEnabled true
            }
        }
    }
`;
    gradle = gradle.replace(/(\n\s*buildTypes\s*\{)/, `\n${signingBlock}$1`);
    gradle = gradle.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{)/,
      `$1\n            if (System.getenv("CHATHUB_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }`,
    );
  }

  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log('Configured release signing and versioning in android/app/build.gradle.');
}

// Configure @capgo/capacitor-social-login to bundle only Google Sign-In (keeps APK lean & clean)
const gradlePropsPath = path.resolve('android/gradle.properties');
if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, 'utf8');
  const flags = [
    ['socialLogin.google.include', 'true'],
    ['socialLogin.facebook.include', 'false'],
    ['socialLogin.apple.include', 'false'],
    ['socialLogin.twitter.include', 'false'],
  ];
  let updated = false;
  for (const [key, value] of flags) {
    const regex = new RegExp(`^${key.replace(/\./g, '\\.')}=.*$`, 'm');
    if (regex.test(props)) {
      const next = props.replace(regex, `${key}=${value}`);
      if (next !== props) {
        props = next;
        updated = true;
      }
    } else {
      props = `${props.trimEnd()}\n${key}=${value}\n`;
      updated = true;
    }
  }
  if (updated) {
    fs.writeFileSync(gradlePropsPath, props, 'utf8');
    console.log('Configured socialLogin Gradle flags (Google only) in android/gradle.properties.');
  }
}
