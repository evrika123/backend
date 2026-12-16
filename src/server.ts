import 'dotenv/config';
import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import facilityRoutes from './routes/facility.routes';
import authRoutes from './routes/auth.routes';
import bookingRoutes from './routes/booking.routes';
import maintenanceRoutes from './routes/maintenance.routes';
import notificationRoutes from './routes/notification.routes';
import statsRoutes from './routes/stats.routes';
import { startAutoCancelJob } from './jobs/autoCancel.job';

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required for the Supabase PostgreSQL connection.');
}
if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required to sign and verify authentication tokens.');
}

const app: Application = express();
const PORT = process.env.PORT || 5000;

app.set('etag', false);

// Middleware-uri globale
app.use(cors());
app.use(express.json());
app.use('/api/v1', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
});

// Rute principale API
app.use('/api/v1/facilities', facilityRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/maintenance', maintenanceRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/stats', statsRoutes);
app.use('/api/v1', bookingRoutes);

// Endpoint verificare stare server (Health check)
app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'OK', timestamp: new Date() });
});

// Pornire server
app.listen(PORT, () => {
    startAutoCancelJob();
    console.log(`[SERVER] Rulează pe http://localhost:${PORT}`);
    console.log(`[API] Endpoint facilități: http://localhost:${PORT}/api/v1/facilities`);
    console.log(`[API] Endpoint autentificare: http://localhost:${PORT}/api/v1/auth`);
});
