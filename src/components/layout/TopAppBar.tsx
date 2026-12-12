import React, { useState } from 'react';
import type { AppTab, FarmerProfile, LanguageCode } from '../../types';
import { LANGUAGE_OPTIONS } from '../../data/earthwormData';
import { MaterialIcon } from '../common/MaterialIcon';

interface TopAppBarProps {
  farmer: FarmerProfile | null;
  onSelectTab: (tab: AppTab) => void;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  onOpenMobileDrawer: () => void;
}

export const TopAppBar: React.FC<TopAppBarProps> = ({
  farmer,
  onSelectTab,
  language,
  onChangeLanguage,
  onOpenMobileDrawer,
}) => {
  const [mobileLangOpen, setMobileLangOpen] = useState(false);

  const initials = farmer?.name
    ? farmer.name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('')
    : 'EW';

  return (
    <header className="bg-surface-container-lowest border-b border-outline-variant shadow-organic-sm sticky top-0 z-40 w-full">
      <div className="flex justify-between items-center w-full px-4 md:px-6 py-2.5 md:py-3 max-w-full">
        <div className="flex items-center gap-2.5 md:gap-4">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation menu"
            className="md:hidden touch-target flex items-center justify-center text-on-surface-variant hover:text-primary rounded-lg hover:bg-surface-container transition-colors"
          >
            <MaterialIcon name="menu" className="text-2xl" />
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('Dashboard')}
            className="flex items-center gap-2 text-left focus:outline-none"
          >
            <MaterialIcon
              name="eco"
              filled
              className="text-primary text-2xl md:text-3xl"
            />
            <span className="text-headline-sm font-headline-sm font-extrabold text-primary tracking-tight">
              EARTHWORM 2.0
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 relative">
          <select
            aria-label="Select language"
            value={language}
            onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
            className="hidden sm:block bg-surface-container-low border border-outline-variant text-on-surface text-label-md rounded-lg px-2.5 py-1.5 focus:ring-primary focus:border-primary"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="sm:hidden relative">
            <button
              type="button"
              aria-label="Language Selector"
              onClick={() => setMobileLangOpen((prev) => !prev)}
              className="touch-target flex items-center justify-center p-2 text-on-surface-variant hover:text-primary transition-all rounded-full hover:bg-surface-container"
            >
              <MaterialIcon name="language" className="text-2xl" />
            </button>
            {mobileLangOpen && (
              <div className="absolute right-0 mt-1 w-48 bg-surface-container-lowest border border-outline-variant rounded-xl shadow-organic-md py-1 z-50">
                {LANGUAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => {
                      onChangeLanguage(opt.code);
                      setMobileLangOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 text-label-md flex items-center justify-between hover:bg-surface-container-low ${
                      language === opt.code
                        ? 'text-primary font-bold bg-surface-container-low'
                        : 'text-on-surface'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {language === opt.code && (
                      <MaterialIcon
                        name="check"
                        className="text-base text-secondary"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {farmer && (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface">
              <span className="w-7 h-7 rounded-full bg-primary text-on-primary text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </span>
              <span className="hidden sm:inline text-label-md max-w-[140px] truncate font-medium">
                {farmer.name}
              </span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
