// Scoped to one browser tab. Never use this flag to grant access or bypass consent.
const key = 'luta.measurement.run.v1'
const prefix = '#luta-test='
const lifetime = 15 * 60_000
const activationWindow = 2 * 60_000

function valid(id, now, ttl) {
    if (typeof id !== 'string' || !/^\d{13}-[0-9a-f]{16}$/.test(id)) return false
    const age = now - Number(id.slice(0, 13))
    return age >= -30_000 && age < ttl
}

export function testProperties(w = globalThis.window, now = Date.now()) {
    if (w?.location?.origin !== 'https://lutaai.com') return {}
    try {
        const id = w.sessionStorage.getItem(key)
        if (valid(id, now, lifetime)) return { is_test_traffic: true, test_run_id: id }
        if (id) w.sessionStorage.removeItem(key)
    } catch { /* Storage restrictions must not block normal downloads. */ }
    return {}
}

// Consume only the dedicated fragment, before the router and attribution run.
// Invalid activations must not silently become unmarked production traffic.
export function consumeRun(w, now = Date.now()) {
    const { hash, origin, pathname, search } = w.location
    if (!hash.startsWith(prefix)) return 'normal'
    const id = hash.slice(prefix.length)
    try {
        w.history.replaceState(w.history.state, '', pathname + search)
        if (origin !== 'https://lutaai.com') return 'invalid'
        if (id === 'off') {
            w.sessionStorage.removeItem(key)
            return 'ended'
        }
        if (!valid(id, now, activationWindow)) return 'invalid'
        w.sessionStorage.setItem(key, id)
        if (testProperties(w, now).test_run_id === id) return 'active'
    } catch { /* Do not start analytics on a failed activation. */ }
    return 'invalid'
}

export function startMeasurementPage(w) {
    const result = consumeRun(w)
    if (result === 'normal' || result === 'active') return true
    w.document.body.textContent = result === 'ended'
        ? '本次測試已結束，請關閉此分頁。'
        : '測試未啟動，請重新產生連結並允許此分頁儲存資料。'
    return false
}
