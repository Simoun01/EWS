// Vercel serverless entry: every /api/* request (and POST /readings) is
// rewritten here by vercel.json and handled by the Express app.
import app from '../server.js';

export default app;
