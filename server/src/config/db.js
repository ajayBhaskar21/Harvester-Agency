import mongoose from 'mongoose';

let memoryServer = null;

// Fix common copy/paste mistakes in the connection string, such as an extra
// slash before the database name (host//dbname) or a missing database name.
export function normalizeMongoUri(raw) {
  let uri = String(raw || '').trim();
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) return uri;
  const parts = uri.match(/^(mongodb(?:\+srv)?:\/\/[^/]+)\/+([^?]*)(\?.*)?$/);
  if (parts) {
    const [, base, dbPart, query = ''] = parts;
    const dbName = dbPart.replace(/^\/+/, '');
    uri = base + '/' + dbName + query;
  }
  const afterHost = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/);
  if (!afterHost || !afterHost[1]) {
    uri = uri.replace(/^(mongodb(?:\+srv)?:\/\/[^/]+)\/?(\?|$)/, '$1/harvester_agency$2');
  }
  return uri;
}

export function usingMemoryDb() {
  return Boolean(memoryServer);
}

export async function connectDB() {
  const uri = normalizeMongoUri(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/harvester_agency');
  const allowMemory = String(process.env.ALLOW_MEMORY_DB || 'true').toLowerCase() !== 'false';

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500 });
    console.log('[db] MongoDB connected:', uri.replace(/\/\/[^@]*@/, '//***@'));
  } catch (err) {
    if (!allowMemory) throw err;
    console.warn('[db] MongoDB not reachable (' + err.message + '). Starting in-memory MongoDB...');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri('harvester_agency');
    await mongoose.connect(memUri);
    console.log('[db] In-memory MongoDB started. Data is temporary and will be lost when the server stops.');
  }
}
