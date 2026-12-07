// Shared by the browser and Nginx njs for the first HTML response.
function script(tag) {
    const parts = String(tag || '').trim().toLowerCase().replace(/_/g, '-').split('-')
    if (parts[0] !== 'zh') return ''
    if (parts.includes('hant')) return 'zh-tw'
    if (parts.includes('hans')) return 'zh-cn'
    if (parts.some(part => ['tw', 'hk', 'mo'].includes(part))) return 'zh-tw'
    if (parts.some(part => ['cn', 'sg', 'my'].includes(part))) return 'zh-cn'
    return ''
}

function preferred(header) {
    let selected = '', weight = 0
    const entries = String(header || '').split(',')
    for (let i = 0; i < entries.length; i++) {
        const parts = entries[i].trim().split(';')
        const locale = script(parts[0])
        const quality = parts.length === 1 ? 1 : Number(parts[1].trim().replace(/^q=/i, ''))
        if (locale && quality > weight && quality <= 1) {
            selected = locale
            weight = quality
        }
    }
    return selected
}

function rootLocale(r) {
    const explicit = r.variables.arg_locale || ''
    return script(explicit) || (explicit === 'zhTW' ? 'zh-tw' : explicit.toLowerCase() === 'zh' ? 'zh-cn' : '')
        || script(r.variables.cookie_luta_language)
        || preferred(r.headersIn['Accept-Language'])
        || 'zh-tw'
}

export default { script, preferred, rootLocale }
