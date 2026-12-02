/* eslint-disable no-console */
import { Server } from 'http';
import mongoose from 'mongoose';
import config from './app/config';
import app from './app';
import seedAdmin from './app/db/seedAdmin';
import runMigrations from './app/db/migrations';
import { initializeSocket } from './app/socket/socket';
import startSchedulers from './app/jobs';

let server: Server;

async function main() {
  await mongoose.connect(config.database_url);
  console.log('Database connected');
  await runMigrations();

  server = app.listen(config.port, () => {
    console.log(`Health Vault API listening on port ${config.port}`);
  });
  initializeSocket(server);
  await seedAdmin();
  startSchedulers();
}

main().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});

const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`);
  if (server) {
    server.close(() => {
      mongoose.connection.close(false).finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10000).unref();
  } else {
    process.exit(0);
  }
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// log, but keep serving other requests
process.on('unhandledRejection', (err) => {
  console.error('Unhandled promise rejection:', err);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception, exiting:', err);
  process.exit(1);
});
