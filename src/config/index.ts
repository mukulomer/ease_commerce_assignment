import dotenv from 'dotenv';
dotenv.config();

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

export const config = {
  port: parseInt(process.env['PORT'] ?? '3000', 10),
  databaseUrl: requireEnv('DATABASE_URL'),
  redisUrl: requireEnv('REDIS_URL'),
  urbanebolt: {
    baseUrl: requireEnv('URBANEBOLT_BASE_URL'),
    username: requireEnv('URBANEBOLT_USERNAME'),
    password: requireEnv('URBANEBOLT_PASSWORD'),
    customerCode: requireEnv('URBANEBOLT_CUSTOMER_CODE'),
  },
  retry: {
    attempts: parseInt(process.env['RETRY_ATTEMPTS'] ?? '3', 10),
    delayMs: parseInt(process.env['RETRY_DELAY_MS'] ?? '500', 10),
  },
  bulk: {
    concurrency: parseInt(process.env['BULK_WORKER_CONCURRENCY'] ?? '10', 10),
  },
};
