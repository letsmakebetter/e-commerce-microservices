const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')

const ROUNDS = 10

const hashPassword = (password) => bcrypt.hash(password, ROUNDS)

const verifyPassword = (password, hash) => bcrypt.compare(password, hash)

/** The gateway checks this token too, so both services share the secret. */
const createAccessToken = (user, config) =>
    jwt.sign({ type: 'access', role: user.role }, config.jwtSecret, {
        algorithm: 'HS256',
        subject: user.id,
        expiresIn: config.tokenMinutes * 60,
    })

/** The user id of a valid access token, otherwise undefined. */
const readAccessToken = (token, config) => {
    try {
        const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] })
        return payload.type === 'access' ? payload.sub : undefined
    } catch {
        return undefined
    }
}

module.exports = { hashPassword, verifyPassword, createAccessToken, readAccessToken }
