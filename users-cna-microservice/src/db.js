const { MongoClient } = require('mongodb')

/** Opens MongoDB and creates the indexes. Data that is already there is kept. */
const connectDatabase = async (config) => {
    const client = new MongoClient(config.mongoUrl, { serverSelectionTimeoutMS: 2000 })
    await client.connect()
    const db = client.db(config.mongoDatabase)
    await db.collection('users').createIndex({ email: 1 }, { unique: true })
    await db.collection('notifications').createIndex({ userId: 1, createdAt: -1 })
    return { client, db }
}

module.exports = { connectDatabase }
