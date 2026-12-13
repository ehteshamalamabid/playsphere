import app from './app.js';
import { env } from './app/config/env.js';

app.listen(env.port, () => {
  console.log(`PlaySphere API listening on http://localhost:${env.port}`);
});
