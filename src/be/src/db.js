// Connection to PostgreSQL. DATABASE_URL comes from docker/compose.yaml.
import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
