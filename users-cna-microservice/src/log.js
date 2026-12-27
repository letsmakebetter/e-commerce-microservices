const SEVERITY = { debug: 0, info: 1, warn: 2, error: 3 }

/** One JSON line in the team's log format (docs/api-contracts/log-format.md). */
const log = (level, message, fields = {}) => {
    const minimum = SEVERITY[process.env.LOG_LEVEL] ?? SEVERITY.info
    if (process.env.NODE_ENV === 'test' || SEVERITY[level] < minimum) {
        return
    }
    console.log(JSON.stringify({ time: new Date().toISOString(), level, service: 'user-service', message, ...fields }))
}

module.exports = { log }
