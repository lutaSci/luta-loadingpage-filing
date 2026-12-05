import { MARKETING_LOCALE_REGISTRY } from './marketingLocales.js'

const ROOT_HOMEPAGE_BY_LANGUAGE = Object.freeze(Object.fromEntries(
    MARKETING_LOCALE_REGISTRY.map(locale => [
        locale.languageKey,
        Object.freeze({ experience: 'marketing', locale: locale.localeKey }),
    ]),
))

// The root and the two language URLs always share the same public site.
export function resolveRootHomepage(language) {
    return ROOT_HOMEPAGE_BY_LANGUAGE[language] || ROOT_HOMEPAGE_BY_LANGUAGE.zh
}
