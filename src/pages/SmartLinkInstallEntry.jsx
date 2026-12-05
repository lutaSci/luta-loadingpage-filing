import Install from './Install.jsx'
import InstallLanding from './MarketingLanding.jsx'
import { useLanguage } from '../contexts/LanguageContext.jsx'
import { useSmartLinkJourney } from '../contexts/SmartLinkJourneyContext.jsx'

export default function SmartLinkInstallEntry() {
    const { usesHomepageSurface } = useSmartLinkJourney()
    const { currentLanguage } = useLanguage()
    return usesHomepageSurface ? <InstallLanding locale={currentLanguage === 'zhTW' ? 'zh-tw' : 'zh-cn'} /> : <Install />
}
