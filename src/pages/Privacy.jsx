import { useEffect } from 'react';
import content from '../content/privacy.md?raw'
import { Link } from 'react-router-dom';
import PaperDocument from '../components/PaperDocument';
import { useLanguage } from '../contexts/LanguageContext';
import { requestMeasurementConsentSettings } from '../lib/measurementConsent.js';
import { applyStandaloneDocumentMetadata, STANDALONE_DOCUMENT_SEO } from '../lib/marketingSeo.js';

const Privacy = () => {
    const { currentLanguage } = useLanguage();
    // 动态更新页面标题与 self-canonical，避免继承首页 shell。
    useEffect(() => {
        const titles = {
            zh: STANDALONE_DOCUMENT_SEO['/privacy'].title,
            zhTW: '隱私政策 - 汝塔APP',
            en: 'Privacy Policy - LUTA APP',
            ja: 'プライバシーポリシー - LUTA APP',
            ko: '개인정보 보호정책 - LUTA APP'
        };
        const descriptions = {
            zh: STANDALONE_DOCUMENT_SEO['/privacy'].description,
            zhTW: '汝塔 LUTA 隱私政策。',
            en: 'LUTA privacy policy.',
            ja: 'LUTA プライバシーポリシー。',
            ko: 'LUTA 개인정보 보호정책.'
        };
        const title = titles[currentLanguage] || titles.zh;
        applyStandaloneDocumentMetadata({
            path: '/privacy',
            title,
            description: descriptions[currentLanguage] || descriptions.zh,
        });
    }, [currentLanguage]);

    const getTitle = () => {
        const titles = {
            zh: '隐私政策',
            zhTW: '隱私政策',
            en: 'Privacy Policy',
            ja: 'プライバシーポリシー',
            ko: '개인정보 보호정책'
        };
        return titles[currentLanguage] || titles.zh;
    };

    const getMeasurementSettingsLabel = () => {
        const labels = {
            zh: '广告测量设置',
            zhTW: '廣告衡量設定',
            en: 'Ad measurement settings',
            ja: '広告測定設定',
            ko: '광고 측정 설정'
        };
        return labels[currentLanguage] || labels.zh;
    };

    return (
        <PaperDocument
            title={getTitle()}
            content={content}
            headerAction={(
                <div className="flex flex-wrap items-center gap-4">
                    <Link className="underline" to="/tw/privacy">臺灣版</Link>
                    <button
                        type="button"
                        className="min-h-11 rounded-xl border border-emerald-700 bg-white/70 px-4 text-sm font-semibold text-emerald-800 transition hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300"
                        onClick={() => requestMeasurementConsentSettings()}
                    >
                        {getMeasurementSettingsLabel()}
                    </button>
                </div>
            )}
        />
    );
};

export default Privacy;
