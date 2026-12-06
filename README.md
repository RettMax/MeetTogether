# MeetTogether

Responsive calendar coordination app using Firebase Authentication and Cloud Firestore, deployed via GitHub Pages.

## GitHub setup
1. Add repository secret `FIREBASE_AUTH` containing the Firebase web config as JSON, e.g. `{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}`. The build also accepts the object-literal shape copied from Firebase Console.
2. In Firebase Console, enable **Authentication → Email/Password**.
3. Create a Cloud Firestore database and publish `firestore.rules` from this repository in the Firestore Rules tab.
4. Add the GitHub Pages domain (for example `rettmax.github.io`) to Firebase Authentication → Settings → Authorized domains.
5. In GitHub, set Pages deployment source to **GitHub Actions**. Pushes to `main` deploy automatically.

## Features
- Email/password registration and login with Firebase Authentication
- User profiles stored in Firestore
- Group creation with generated invitation codes
- Cloud-saved private calendar events
- Busy intervals published separately from private event titles
- Group availability calculation for all / majority / at least 50%
- ICS import from Google Calendar, Apple Calendar and compatible Android calendar apps
- Shared group event proposals stored in Firestore

## Calendar provider sync
ICS import is implemented. Live Google Calendar synchronization requires an OAuth client ID, consent-screen configuration and Calendar API enablement. iCloud live synchronization requires a secure server-side CalDAV integration; never request or store users' Apple ID passwords in the browser. The `FIREBASE_AUTH` secret contains Firebase web-app config only and does not provide calendar provider credentials.

## Invite codes
Groups currently generate an invite code, but a polished join-by-code screen and trusted redemption endpoint are not yet wired into the main user interface. Production invite redemption should be implemented through a Cloud Function with validation, throttling and explicit consent. Avoid exposing arbitrary group membership updates to untrusted clients.

## Security
- Calendar event titles remain private under each user's own Firestore path.
- Group availability reads only date/start/end busy intervals.
- Review Firestore rules in the Rules Playground before inviting other users.
- Firebase web config is project-identifying configuration, not a server-side credential. Protect data with Firestore Rules, authorized domains, API key restrictions and App Check.
