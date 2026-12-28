# Rechenheld als iOS-App

Capacitor-Hülle um die Web-App. Alle Spieldateien liegen in der App, sie läuft offline. Die Quelle
bleibt der Code in `1x1-trainer/`, `knobel/`, `jumpnrun/` und `zahlenjagd/`; `kopiere-web.js` legt
ihn vor jedem Bau nach `www/`. Der Gruppen-Modus spricht mit demselben Server wie die Web-App.

Voraussetzungen: Mac mit Xcode 27, Node 24, in Xcode angemeldete Apple-ID, iPhone mit
Entwicklermodus. Die Team-ID steht nicht im Repo.

```bash
cd ios-app
npm ci
VERSION=$(node kopiere-web.js) && npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination "id=$IPHONE_UDID" -derivedDataPath build -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$TEAM_ID" MARKETING_VERSION="$VERSION" build
xcrun devicectl device install app --device "$IPHONE_UDID" build/Build/Products/Release-iphoneos/App.app
```

- Mit kostenloser Apple-ID läuft die App 7 Tage, danach neu bauen und darüber installieren. Der
  Spielstand bleibt, solange die App nicht gelöscht wird.
- Der Spielstand der Web-App kommt nicht von selbst mit: dort „Spielstand sichern“, hier
  beim ersten Start „Ich habe eine Sicherung“ oder in den Einstellungen „Spielstand wiederherstellen“.
- Neue Fassungen der Web-App erscheinen in der iOS-App erst nach einem neuen Bau.
