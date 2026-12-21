# Woodview Butchery

Mobile-first ordering website and administration portal, built with Angular, TypeScript, Tailwind CSS and Supabase.

## Local development

```powershell
cd frontend
npm ci
npm start
```

Open http://localhost:4200. Run `npm run build` and `npm test -- --watch=false` before integrating feature changes.

## Architecture

- `frontend/src/app/core` contains shared infrastructure, application-wide services and guards.
- `frontend/src/app/shared` contains reusable UI components and utilities.
- `frontend/src/app/features` contains feature-specific domain models, application logic, data access and presentation.
- `supabase` contains database migrations and server-side functions as backend features are added.

Feature dependencies point toward domain contracts. Presentation components use application services and data access is implemented behind those contracts. Shared order operations and pricing validation belong on the server.

## Branches

`main` is the production branch. `development` is the integration branch. Feature branches are created from `development` and integrated after validation; releases to `main` are managed by the owner.

