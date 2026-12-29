# Build Chathub Release Signed APK on GitHub

Chathub is configured with **Capacitor** and **GitHub Actions** to build a **release-signed Android APK (`Chathub-Release-Signed.apk`)** automatically on GitHub — no Android Studio needed.

## Quick Steps (Works Immediately, No Secrets Required)
1. Push/sync this project to your GitHub repository.
2. Open your repository on GitHub and go to the **Actions** tab.
3. Click **Build Chathub Release Signed APK** on the left (it also runs automatically on every push to `main`).
4. Click **Run workflow** (optional: set a version name like `1.0.0`).
5. When it finishes with a green checkmark (about 3–5 minutes), scroll to **Artifacts** and download **`Chathub-Release-Signed-APK`**.
6. Unzip it on your Android phone and tap **`Chathub-Release-Signed.apk`** to install.

If you have not added keystore secrets, the workflow automatically creates a fresh 2048-bit RSA release signing key, signs the APK with v1 + v2 signatures, verifies it with `apksigner`, and deletes the key afterward.

## Optional: Use Your Own Permanent Keystore (Recommended for Play Store & Updates)
To sign every future version with the **same** key (so phones update smoothly without uninstalling):

1. Generate a keystore once on any computer with Java installed:
   ```bash
   keytool -genkeypair -v -keystore chathub-release.keystore -alias chathub-release -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Base64-encode it:
   - macOS/Linux: `base64 -w 0 chathub-release.keystore` (on macOS use `base64 -i chathub-release.keystore | tr -d '\n'`)
   - Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("chathub-release.keystore"))`
3. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `ANDROID_KEYSTORE_BASE64` — the Base64 string above
   - `ANDROID_KEYSTORE_PASSWORD` — your keystore password
   - `ANDROID_KEY_ALIAS` — `chathub-release`
   - `ANDROID_KEY_PASSWORD` — your key password
4. *(Optional)* Add `VITE_API_BASE_URL` pointing to your live published Chathub server URL so `chathub.ai` connects inside the APK.

**Keep `chathub-release.keystore` and its passwords backed up safely** — never commit the keystore file into your repository.
