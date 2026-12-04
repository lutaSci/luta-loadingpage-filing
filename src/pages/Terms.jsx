import { useEffect } from 'react';
import content from '../content/terms.md?raw'
import { Link } from 'react-router-dom';
import PaperDocument from '../components/PaperDocument';
import { useLanguage } from '../contexts/LanguageContext';
import { applyStandaloneDocumentMetadata, STANDALONE_DOCUMENT_SEO } from '../lib/marketingSeo.js';

const Terms = () => {
    const { currentLanguage } = useLanguage();
    // 动态更新页面标题与 self-canonical，避免继承首页 shell。
    useEffect(() => {
        const titles = {
            zh: STANDALONE_DOCUMENT_SEO['/terms'].title,
            zhTW: '使用協議 - 汝塔APP',
            en: 'Terms of Service - LUTA APP',
            ja: '利用規約 - LUTA APP',
            ko: '이용약관 - LUTA APP'
        };
        const descriptions = {
            zh: STANDALONE_DOCUMENT_SEO['/terms'].description,
            zhTW: '汝塔 LUTA 使用協議。',
            en: 'LUTA terms of service.',
            ja: 'LUTA 利用規約。',
            ko: 'LUTA 이용약관.'
        };
        const title = titles[currentLanguage] || titles.zh;
        applyStandaloneDocumentMetadata({
            path: '/terms',
            title,
            description: descriptions[currentLanguage] || descriptions.zh,
        });
    }, [currentLanguage]);

    const getTitle = () => {
        const titles = {
            zh: '用户服务协议',
            zhTW: '使用協議',
            en: 'Terms of Service',
            ja: '利用規約',
            ko: '이용약관'
        };
        return titles[currentLanguage] || titles.zh;
    };

    return (
        <PaperDocument
            title={getTitle()}
            content={content}
            headerAction={<Link className="underline" to="/tw/terms">臺灣版</Link>}
        />
    );
};

export default Terms;
