import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import facilityRoutes from './routes/facility.routes';
import authRoutes from './routes/auth.routes';
import bookingRoutes from './routes/booking.routes';

dotenv.config();

const app: Application = express();
const PORT = process.env.PORT || 5000;

// Middleware-uri globale
app.use(cors());
app.use(express.json());

// Rute principale API
app.use('/api/v1/facilities', facilityRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1', bookingRoutes);

// Endpoint verificare stare server (Health check)
app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'OK', timestamp: new Date() });
});

// Pornire server
app.listen(PORT, () => {
    console.log(`[SERVER] Rulează pe http://localhost:${PORT}`);
    console.log(`[API] Endpoint facilități: http://localhost:${PORT}/api/v1/facilities`);
    console.log(`[API] Endpoint autentificare: http://localhost:${PORT}/api/v1/auth`);
});
