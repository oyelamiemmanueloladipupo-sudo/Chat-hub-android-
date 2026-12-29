# Build Chathub Android APK on GitHub

Chathub is now configured with **Capacitor** and **GitHub Actions** so you can build an installable Android `.apk` directly on GitHub without installing Android Studio.

## Steps to Get Your APK
1. Push/sync this app to your GitHub repository.
2. Open your repository on GitHub and click the **Actions** tab.
3. Click **Build Chathub Android APK** on the left (it also runs automatically when you push to `main`).
4. If running manually, click **Run workflow**.
5. Once it finishes (green checkmark, about 3–5 minutes), scroll to **Artifacts** and download **`Chathub-Android-APK`**.
6. Unzip it on your Android phone and tap **`Chathub-Android.apk`** to install!

## Optional: Connect `chathub.ai` Inside the APK
If you publish Chathub online, add a GitHub repository secret:
- **Settings → Secrets and variables → Actions → New repository secret**
- Name: `VITE_API_BASE_URL`
- Value: your published Chathub app URL (e.g. `https://your-chathub-url.run.app`)

Then re-run the workflow so `chathub.ai` inside the APK connects directly to your live server.
