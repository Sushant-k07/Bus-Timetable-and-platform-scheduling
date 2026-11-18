// use-test-db.js: loaded before every test process (see "test" in package.json).
// Points the backend at a separate database "<POSTGRES_DB>_test", so running
// the tests never deletes the data you use while developing.
// The guard stops "_test" being added twice (test files inherit this env).

if (process.env.POSTGRES_DB && !process.env.POSTGRES_DB.endsWith('_test')) {
  process.env.POSTGRES_DB = `${process.env.POSTGRES_DB}_test`;
}
