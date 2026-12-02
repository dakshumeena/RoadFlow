# RoadFlow

## Run locally with Docker

From the directory containing `compose.yaml`, copy `.env.example` to `.env` and fill in the four empty values with strong, unique secrets. The root `.env` is for Compose. The application also supports its existing standalone setup with `backend/.env` and `frontend/.env`.

```powershell
Copy-Item .env.example .env
```

Start the stack, then create the initial admin. The seeder can be run again safely for the same email.

```powershell
docker compose up --build -d --wait
docker compose exec api node src/seeders/admin.seeder.js
```

Open [RoadFlow](http://localhost:8080) and sign in with the admin email and password from the root `.env`. Use `ROADFLOW_PORT` to select a different port.

The frontend and API share the same origin through Nginx. MySQL and the API are reachable on the Compose network. The MySQL volume starts with its own database and persists across `docker compose down` and subsequent starts. Existing local MySQL data requires an explicit export and import if you want it in Docker.

```powershell
docker compose ps
docker compose logs -f api
docker compose down
```
