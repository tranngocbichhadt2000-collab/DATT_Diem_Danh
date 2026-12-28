import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connectDb } from './db.js';
import { startSessionTimer } from './modules/sessions/service.js';

try {
  const config = loadConfig();
  await connectDb(config.mongoUri);
  startSessionTimer(() => new Date());
  createApp({ config }).listen(config.port, '0.0.0.0', (error) => {
    if (error) {
      console.error(`Cannot listen on port ${config.port}: ${error.message}`);
      process.exit(1);
    }
    console.log(`Server ready at http://localhost:${config.port}`);
  });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
