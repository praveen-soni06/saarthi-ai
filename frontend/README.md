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

Tailwind CSS v4 is enabled through the Vite plugin. Authentication, group management, expenses, and live bus data are UI scaffolds and need service integrations before production use.
