import 'server-only';

export class DatabaseError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DatabaseError';
    this.code = code;
  }
}

export type DatabaseConfig = { uri: string; database: string };

export function readDatabaseConfig(env = process.env, purpose: 'runtime' | 'migration' = 'runtime'): DatabaseConfig {
  const variable = purpose === 'migration' ? 'MONGODB_MIGRATION_URI' : 'MONGODB_URI';
  const uri = env[variable]?.trim();
  const database = env.MONGODB_DATABASE?.trim();
  if (!uri || !database) {
    const file = purpose === 'migration' ? '.env.db-migration' : '.env.local';
    throw new DatabaseError('DB_CONFIG_MISSING', 'Set ' + variable + ' and MONGODB_DATABASE in ' + file + '.');
  }
  if (!/^mongodb(?:\+srv)?:\/\//.test(uri)) throw new DatabaseError('DB_CONFIG_INVALID', variable + ' must be a MongoDB URI.');
  if (!/^[a-z][a-z0-9_]{2,62}$/.test(database) || ['admin', 'config', 'local'].includes(database))
    throw new DatabaseError('DB_CONFIG_INVALID', 'Use an explicit application database name (3–63 lowercase letters, digits or underscores).');
  return { uri, database };
}
