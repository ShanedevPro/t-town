import { useTranslation } from 'react-i18next';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const selected = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh';
  return (
    <div
      className="entry-language-switch inline-flex border-[3px] border-[#24140d] bg-[#fff9dc] p-1 text-[#24140d]"
      aria-label={t('entry.language')}
    >
      {(['zh', 'en'] as const).map((language) => (
        <button
          key={language}
          type="button"
          lang={language}
          onClick={() => void i18n.changeLanguage(language)}
          aria-pressed={selected === language}
          className={`min-h-[44px] min-w-[44px] px-3 py-1 text-xs font-black outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] ${selected === language ? 'bg-[#dca82a]' : 'bg-transparent'}`}
        >
          {language === 'zh' ? '中文' : 'English'}
        </button>
      ))}
    </div>
  );
}
