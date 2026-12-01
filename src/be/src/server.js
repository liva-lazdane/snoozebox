// Starts the backend and listens on port 3000.
import { app } from './app.js';
import { config } from './config.js';

app.listen(config.port, () => {
  console.log(`SnoozeBox API is running on port ${config.port}`);
  if (config.devShowCodes) console.log('DEV_SHOW_CODES=true → SMS codes and reset links are sent to the browser (demo only)');
});
