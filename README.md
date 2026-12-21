# Woodview Butchery

Mobile-first ordering website and administration portal, built with Angular, TypeScript, Tailwind CSS and Supabase.

## Local development

```powershell
cd frontend
npm ci
npm start
```

Open http://localhost:4200. Run `npm run build` and `npm test -- --watch=false` before integrating feature changes.

## Backend configuration

Run `supabase start` from the repository root with the Supabase CLI and a running Docker engine. Migrations and the representative POC catalogue are applied automatically on the first start. Copy `frontend/public/config.example.json` to `frontend/public/config.json` and fill in the Supabase API URL and public publishable/anon key from the CLI output or project settings. Keep server credentials in the backend environment.

Create an admin user in Supabase Auth, then grant that user admin access using the SQL editor:

```sql
insert into public.admin_users (user_id)
values ('YOUR_AUTH_USER_UUID');
```

Database migration tests are available with `npm ci` and `npm test` in the `supabase` directory.

Without a local configuration file, the public storefront displays the representative sample catalogue. Run `npm run export:preview` in `supabase` to regenerate the preview from the seed data. A configured Supabase connection is required for live orders and admin operations.

## Architecture

- `frontend/src/app/core` contains shared infrastructure, application-wide services and guards.
- `frontend/src/app/shared` contains reusable UI components and utilities.
- `frontend/src/app/features` contains feature-specific domain models, application logic, data access and presentation.
- `supabase` contains database migrations and server-side functions as backend features are added.

Feature dependencies point toward domain contracts. Presentation components use application services and data access is implemented behind those contracts. Shared order operations and pricing validation belong on the server.

## Branches

`main` is the production branch. `development` is the integration branch. Feature branches are created from `development` and integrated after validation; releases to `main` are managed by the owner.

