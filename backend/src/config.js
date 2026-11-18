// config.js: the ONE place where the backend reads settings.
// Values come from the .env file (loaded by Node's built-in --env-file flag),
// so no password is ever written inside the code.

// readSetting: returns an environment variable, or a default if one is given.
// Why: if a required setting is missing we want a clear error at startup,
// not a confusing failure later when the database is first used.
function readSetting(name, defaultValue) {
  const value = process.env[name];
  if (value !== undefined && value !== '') return value;
  if (defaultValue !== undefined) return defaultValue;
  throw new Error(`Missing setting ${name}. Copy .env.example to .env and fill it in.`);
}

export const config = {
  port: Number(readSetting('PORT', '4000')),
  // Time zone used to decide which calendar day a trip belongs to (search by date).
  timezone: readSetting('APP_TIMEZONE', 'Asia/Kolkata'),
  // Login tokens (JWT): signed with this secret; valid for this long.
  // No default for the secret: a guessable secret would let anyone forge logins.
  jwtSecret: readSetting('JWT_SECRET'),
  jwtExpiresIn: readSetting('JWT_EXPIRES_IN', '8h'),
  db: {
    host: readSetting('DB_HOST', 'localhost'),
    port: Number(readSetting('DB_PORT', '5432')),
    user: readSetting('POSTGRES_USER'),
    password: readSetting('POSTGRES_PASSWORD'),
    database: readSetting('POSTGRES_DB'),
  },
};
