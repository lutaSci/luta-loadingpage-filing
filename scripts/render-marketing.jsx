import * as readings from '../src/site/edition.js'
import { renderView } from './render-view.jsx'
export { renderDocument } from './render-view.jsx'
export {
    applyRuntimeCatalog,
    bookSchema,
    editions,
    getCatalogEntries,
    loadCatalog,
    loadEdition,
    readingAlternates,
    readingPages,
    setRuntimeBookLoader,
} from '../src/site/edition.js'
export { fetchEditionCards } from '../src/site/reflectionArchive.js'

export function renderMarketing(content, pathname, page = 'home', initialCards = null) {
    return renderView(content, pathname, page, initialCards, readings)
}
