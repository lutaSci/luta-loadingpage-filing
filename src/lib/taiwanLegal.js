export function taiwanLegalNotice(release, now = new Date()) {
    const date = release.effectiveDate
    const valid = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
        && !Number.isNaN(Date.parse(`${date}T00:00:00Z`))
        && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date
    if (!valid) {
        return `版本：${release.version}｜尚未生效。本頁為候選正文，現行條款請參閱原版本。`
    }
    if (now < new Date(`${date}T00:00:00+08:00`)) {
        return `版本：${release.version}｜預定於 ${date} 生效（台灣時間）。生效前請參閱原版本。`
    }
    return `版本：${release.version}｜生效日期：${date}`
}
