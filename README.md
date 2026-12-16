# Campus Sports Booking – USV (Backend API)

Server REST API construit cu **Node.js**, **Express**, **TypeScript** și **Prisma ORM** peste **PostgreSQL (Supabase)**.

## Cerințe preliminare

- **Node.js** `v20.x` LTS sau `v22.x` (`npm 10+`)
- O bază de date **PostgreSQL** (recomandat: proiect Supabase)
- Pentru rularea testelor E2E din frontend, clonați `backend` și `frontend` ca **foldere surori** (ex. `C:\ip\backend` și `C:\ip\frontend`).

## Instalare și configurare

1. Clonați repository-ul și instalați dependențele:

```bash
git clone https://github.com/evrika123/backend.git
cd backend
npm install
```

2. Creați fișierul `.env` pornind de la șablon:

```bash
cp .env.example .env
```

Completați `DATABASE_URL` și `JWT_SECRET` (serverul nu pornește dacă lipsesc).

3. Inițializați baza de date în Supabase SQL Editor (sau `psql`):
   - **Pas 1 (structură + indecși + RLS):** rulați `prisma/schema.sql`.
   - **Pas 2 (date curate de producție, fără date de test):** rulați `prisma/seed_prod.sql`.
   - *(Opțional, doar pentru medii de test/demo)*: `prisma/seed_simulation.sql` conține date fictive de simulare.

4. Generați clientul Prisma și compilați TypeScript:

```bash
npx prisma generate
npm run build
```

## Pornire

- **Dezvoltare (auto-reload):** `npm run dev`
- **Producție:** `npm start`

Verificați disponibilitatea serverului la `GET http://localhost:5000/health`.

## Rute principale (`/api/v1`)

| Grup | Rute | Acces |
| :--- | :--- | :--- |
| Sistem | `GET /health` | Public |
| Autentificare | `POST /auth/login`, `GET /auth/users` | Public / `ADMIN` |
| Facilități | `GET /facilities`, `GET /facilities/:id`, `GET /facilities/:id/slots`, `GET /facilities/:id/weekly-slots` | Public |
| Facilități (CRUD) | `POST /facilities`, `PUT /facilities/:id`, `DELETE /facilities/:id` | `ADMIN` |
| Rezervări | `GET /bookings/my`, `GET /bookings`, `POST /bookings`, `PATCH /bookings/:id/cancel` | Autentificat / `STUDENT` / `ADMIN` |
| Recepție & No-Show | `POST /bookings/check-in`, `POST /bookings/:id/no-show`, `POST /bookings/auto-cancel-sweep` | `ADMIN` |
| Waitlist & Penalizări | `GET /waitlist/my`, `GET /waitlist`, `POST /waitlist`, `GET /penalties` | Autentificat / `STUDENT` / `ADMIN` |
| Blocaje didactice | `GET /academic-blocks`, `POST /academic-blocks`, `DELETE /academic-blocks/:id` | Public / `PROFESSOR`, `ADMIN` |
