const { ObjectId } = require('mongodb')
const { ApiError } = require('../errors')

const DUPLICATE_KEY = 11000

const toUser = (document) => {
    if (!document) {
        return undefined
    }
    const { _id, ...fields } = document
    return { id: _id.toString(), ...fields }
}

const conflictOnDuplicate = (err) => {
    // The unique index decides, so two sign-ups at the same moment cannot both win.
    throw err.code === DUPLICATE_KEY ? new ApiError(409, 'CONFLICT', 'This email address is already registered.') : err
}

const createUserRepository = (db) => {
    const users = db.collection('users')
    return {
        findByEmail: async (email) => toUser(await users.findOne({ email })),

        findById: async (id) => (/^[0-9a-f]{24}$/.test(id) ? toUser(await users.findOne({ _id: new ObjectId(id) })) : undefined),

        create: async ({ name, email, mobile, preferences, passwordHash, role = 'customer' }) => {
            const now = new Date()
            const document = { name, email, mobile, preferences, passwordHash, role, createdAt: now, updatedAt: now }
            await users.insertOne(document).catch(conflictOnDuplicate)
            return toUser(document)
        },

        update: async (id, changes) =>
            toUser(
                await users
                    .findOneAndUpdate(
                        { _id: new ObjectId(id) },
                        { $set: { ...changes, updatedAt: new Date() } },
                        { returnDocument: 'after' },
                    )
                    .catch(conflictOnDuplicate),
            ),
    }
}

module.exports = { createUserRepository }
