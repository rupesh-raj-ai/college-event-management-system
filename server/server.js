require('dotenv').config();
const express = require('express');
const authRoutes = require('./src/routes-auth');
const { router: eventRoutes } = require('./src/routes-events');
const registrationRoutes = require('./src/routes-registrations');

const path = require('path');
const app = express();
app.use(express.json());

app.get('/api', (req, res) => res.json({ status: 'College Event & Registration Management API running' }));
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api', registrationRoutes);

// Serve the built React frontend (client/dist) when it exists, so one Node
// process hosts the whole app. API routes above keep working unchanged.
const dist = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(dist));
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    return res.sendFile(path.join(dist, 'index.html'), (err) => { if (err) next(); });
  }
  next();
});

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
}

module.exports = app;
