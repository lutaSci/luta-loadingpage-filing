import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import PaperDocument from '../components/PaperDocument.jsx'
import privacy from '../content/taiwan/privacy_policy.md?raw'
import terms from '../content/taiwan/terms_of_service.md?raw'
import release from '../content/taiwan/release.json'
import { taiwanLegalNotice } from '../lib/taiwanLegal.js'
import { applyStandaloneDocumentMetadata, STANDALONE_DOCUMENT_SEO } from '../lib/marketingSeo.js'
import { requestMeasurementConsentSettings } from '../lib/measurementConsent.js'

export default function TaiwanLegal({ documentType, includeBody = true }) {
    const isPrivacy = documentType === 'privacy'
    const title = isPrivacy ? '臺灣版隱私政策' : '臺灣版使用者服務協議'
    useEffect(() => {
        applyStandaloneDocumentMetadata({
            path: `/tw/${documentType}`,
            ...STANDALONE_DOCUMENT_SEO[`/tw/${documentType}`],
        })
    }, [documentType, title])
    return <PaperDocument
        title={title}
        content={includeBody ? `${taiwanLegalNotice(release)}\n\n${isPrivacy ? privacy : terms}` : ''}
        headerAction={<div className="flex flex-wrap items-center gap-4">
            <Link className="underline" to={`/${documentType}`}>原版本</Link>
            <Link className="underline" to={isPrivacy ? '/tw/terms' : '/tw/privacy'}>
                {isPrivacy ? '使用者服務協議' : '隱私政策'}
            </Link>
            {isPrivacy && <button type="button" className="min-h-11 underline"
                onClick={() => requestMeasurementConsentSettings()}>廣告衡量設定</button>}
        </div>}
    />
}
