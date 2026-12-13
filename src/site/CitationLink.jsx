import { ArrowLink } from './SiteFrame.jsx'

export default function CitationLink({ question, citations, onReturn, title = false, children }) {
  const range = citations.find(item => item.anchor === 'cite-' + question.id)
  const target = title ? 'edition-title' : range?.anchor || question.target
  return (
    <ArrowLink
      href={'#' + target}
      onClick={event => {
        if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          onReturn(range, target)
        }
      }}
    >{children}</ArrowLink>
  )
}
