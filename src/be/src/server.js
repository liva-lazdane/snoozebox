// Starts the backend and listens on port 3000.
import { app } from './app.js';

const PORT = 3000;

app.listen(PORT, () => {
  console.log(`SnoozeBox API is running on port ${PORT}`);
});
