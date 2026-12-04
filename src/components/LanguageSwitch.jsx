import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLanguage } from '../contexts/LanguageContext';
import { Globe } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MARKETING_LOCALE_REGISTRY } from '../lib/marketingLocales.js';
import { localizedPageHref } from '../lib/pageLocale.js';

const LanguageSwitch = () => {
    const { currentLanguage, changeLanguage } = useLanguage();
    const [isOpen, setIsOpen] = useState(false);

    const navigate = useNavigate();
    const triggerRef = useRef(null);
    const languages = MARKETING_LOCALE_REGISTRY.map(locale => ({ code: locale.languageKey, name: locale.label }));
    useEffect(() => {
        if (!isOpen) return;
        const close = event => {
            if (event.key === 'Escape') { setIsOpen(false); triggerRef.current?.focus(); }
        };
        document.addEventListener('keydown', close);
        return () => document.removeEventListener('keydown', close);
    }, [isOpen]);

    const currentLang = languages.find(lang => lang.code === currentLanguage);

    return (
        <div className="relative">
            <motion.button
                ref={triggerRef}
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="flex min-h-11 items-center space-x-2 px-3 py-2 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 hover:bg-white/20 transition-colors duration-300"
                aria-label={currentLanguage === 'zhTW' ? '選擇語言' : '选择语言'}
                aria-expanded={isOpen}
                aria-haspopup="menu"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
            >
                <Globe className="w-4 h-4 text-white/70" />
                <span className="text-white/70 text-sm font-medium">
                    {currentLang?.name}
                </span>
                <motion.div
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={{ duration: 0.2 }}
                    className="text-white/50"
                >
                    ▼
                </motion.div>
            </motion.button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        role="menu"
                        initial={{ opacity: 0, y: -10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                        className="absolute top-full mt-2 right-0 min-w-[140px] bg-white/15 backdrop-blur-md rounded-lg border border-white/20 shadow-lg overflow-hidden z-50"
                    >
                        {languages.map((language) => (
                            <motion.button
                                key={language.code}
                                type="button"
                                role="menuitemradio"
                                aria-checked={currentLanguage === language.code}
                                onClick={() => {
                                    changeLanguage(language.code);
                                    const href = window.location.pathname + window.location.search + window.location.hash;
                                    const target = localizedPageHref(href, language.code);
                                    if (window.location.pathname === '/install') {
                                        window.history.replaceState(window.history.state, '', target);
                                    } else navigate(target, { replace: true });
                                    triggerRef.current?.focus();
                                    setIsOpen(false);
                                }}
                                className={`flex min-h-11 w-full items-center space-x-2 px-4 py-2 text-left hover:bg-white/20 transition-colors duration-200 ${currentLanguage === language.code
                                    ? 'bg-white/25 text-white'
                                    : 'text-white/80'
                                    }`}
                                whileHover={{ backgroundColor: 'rgba(255, 255, 255, 0.2)' }}
                            >
                                <span className="text-sm font-medium">{language.name}</span>
                                {currentLanguage === language.code && (
                                    <motion.div
                                        initial={{ scale: 0 }}
                                        animate={{ scale: 1 }}
                                        className="ml-auto w-2 h-2 bg-white rounded-full"
                                    />
                                )}
                            </motion.button>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 点击外部关闭下拉菜单 */}
            {isOpen && (
                <div
                    className="fixed inset-0 z-[-1]"
                    onClick={() => setIsOpen(false)}
                />
            )}
        </div>
    );
};

export default LanguageSwitch;
