// Keep the database initialization credentials and the API connection in sync.
// Compose supplies raw values; URL-encode each field, never an entire URL.
function databaseUrlFrom(env, host = 'db', port = 5432) {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  const [user, password, database] = ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB'].map(key => {
    if (!env[key]) throw new Error(`Missing ${key} for the API database connection`);
    return encodeURIComponent(env[key]);
  });
  return `postgresql://${user}:${password}@${host}:${port}/${database}`;
}

module.exports = databaseUrlFrom;
if (require.main === module) {
  try {
    // Only the startup command substitution consumes this; do not log it.
    process.stdout.write(databaseUrlFrom(process.env));
  } catch (error) {
    console.error(error instanceof URIError ? 'Invalid API database connection fields' : error.message);
    process.exitCode = 1;
  }
}
