# Velo Dev Beta (∞)

One Android app (`ks.dev.ksveloappsdevbeta.app`, version ∞) that contains **Velo Messenger** and **Velo Business**
(the real 4.0.0 web files). A round ∞ button on every screen opens the dev panel:

* switch between Messenger and Business (the app restarts; each keeps its own login, chats, cache and update files)
* see the Velo-Updates releases of the running app, including ones that are only scheduled, and apply them at once
* go back to the APK's own 4.0.0 files and test the update again

Built by `.github/workflows/build-dev-beta.yml` on every push to the `dev-beta` branch. Signing key: `keystore/` (private repo).
Google sign-in needs a `google-services.json` for this package (Firebase -> add the Android app with the SHA-1 shown in the build summary).
