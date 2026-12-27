const { hostname } = require('os')
const { log } = require('../log')

const SERVICE_NAME = 'user-service'

const registrationBody = (config, id) => ({
    ID: id,
    Name: SERVICE_NAME,
    Address: config.serviceAddress,
    Port: config.servicePort,
    Tags: ['javascript', 'express', 'users', 'metrics'],
    Meta: { version: '1.0.0', metrics_path: '/metrics' },
    Check: {
        Name: 'user-service ready',
        HTTP: `http://${config.serviceAddress}:${config.servicePort}/ready`,
        Method: 'GET',
        Interval: '10s',
        Timeout: '3s',
        DeregisterCriticalServiceAfter: '1m',
    },
})

/**
 * Registers the service in Consul and keeps trying in the background while Consul is
 * not up. Returns the function that deregisters it on shutdown.
 */
const registerWithConsul = (config) => {
    if (!config.consulUrl) {
        return async () => undefined
    }
    const id = `${SERVICE_NAME}-${hostname()}`
    const put = async (path, body) => {
        const response = await fetch(`${config.consulUrl}/v1/agent/service/${path}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(3000),
        })
        if (!response.ok) {
            throw new Error(`Consul answered ${response.status}`)
        }
    }

    let registered = false
    let timer
    const attempt = async (delaySeconds) => {
        try {
            await put('register', registrationBody(config, id))
            registered = true
            log('info', `registered with Consul as ${id}`)
        } catch {
            const next = Math.min(delaySeconds * 2, 30)
            log('warn', `Consul not reachable, trying again in ${next} s`)
            timer = setTimeout(() => void attempt(next), next * 1000)
            timer.unref()
        }
    }
    void attempt(1)

    return async () => {
        clearTimeout(timer)
        if (registered) {
            await put(`deregister/${id}`).catch(() => log('warn', 'could not deregister from Consul'))
        }
    }
}

module.exports = { registerWithConsul }
