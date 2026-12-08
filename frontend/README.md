# SAARTHI AI frontend

Responsive React + Vite frontend for the SAARTHI AI campus assistant. It includes a dashboard, campus AI chat, group list, expense tracker placeholder, bus tracking preview, and login/signup screens.

## Run locally

```sh
npm install
npm run dev
```

During local development, the frontend sends API requests to `http://localhost:8000`. In production it uses the same origin as the frontend by default, so the web server must route API paths to the backend. Set `VITE_API_URL` in a frontend `.env` file when the backend has a separate origin:

```sh
VITE_API_URL=http://localhost:8000
```

The backend's `ALLOWED_ORIGINS` setting must include the frontend origin when they are hosted separately.

## Firebase group chat

1. Create a Firebase project, add a web app, and create a Realtime Database.
2. In Firebase Authentication, enable the **Anonymous** sign-in provider.
3. Copy `frontend/.env.example` to `frontend/.env` and fill in the web app values from Firebase. Use the Realtime Database URL shown in the Firebase console.
4. In Realtime Database **Rules**, set these rules. Group membership is keyed by Firebase Auth UID; users can read their membership-filtered group list, read a group by its shared code, and add only themselves as a member:

```json
{
  "rules": {
    "groups": {
      ".read": "auth != null && query.orderByChild == 'members/' + auth.uid && query.equalTo == true",
      "$groupId": {
        ".read": "auth != null",
        ".write": "auth != null && !data.exists() && newData.child('adminId').val() == auth.uid && newData.child('members').child(auth.uid).val() == true",
        ".validate": "newData.hasChildren(['name', 'createdAt', 'createdBy']) && newData.child('name').isString() && newData.child('name').val().length > 0 && newData.child('name').val().length <= 60 && newData.child('createdAt').isNumber() && newData.child('createdBy').isString() && (!newData.child('adminId').exists() || newData.child('adminId').isString()) && (!newData.child('members').exists() || newData.child('members').hasChildren())",
        "members": {
          "$memberId": {
            ".write": "auth != null && auth.uid == $memberId && newData.val() == true && !data.exists() && root.child('groups').child($groupId).exists()",
            ".validate": "newData.val() == true"
          }
        }
      }
    },
    "messages": {
      "$groupId": {
        ".read": "auth != null && root.child('groups').child($groupId).child('members').child(auth.uid).val() == true",
        "$messageId": {
          ".write": "auth != null && !data.exists() && root.child('groups').child($groupId).child('members').child(auth.uid).val() == true && newData.child('senderId').val() == auth.uid",
          ".validate": "newData.hasChildren(['senderName', 'senderId', 'text', 'timestamp']) && newData.child('senderName').isString() && newData.child('senderName').val().length > 0 && newData.child('senderName').val().length <= 80 && newData.child('senderId').isString() && newData.child('text').isString() && newData.child('text').val().length > 0 && newData.child('text').val().length <= 2000 && newData.child('timestamp').isNumber()"
        }
      }
    }
  }
}
```

Restart `npm run dev` after setting `.env`. Until Firebase Authentication is connected to the app's account system, the app uses an anonymous Firebase UID for membership and the signed-in app profile's name for display. Older groups can be joined using their group ID; new groups show that ID as the shareable group code.

Tailwind CSS v4 is enabled through the Vite plugin. Expense management and live bus data are UI scaffolds and need service integrations before production use.
