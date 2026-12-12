import React from 'react';
import type { AppTab, LanguageCode } from '../../types';
import { getTranslations } from '../../i18n';
import { MaterialIcon } from '../common/MaterialIcon';

interface MobileBottomNavProps {
  activeTab: AppTab;
  language: LanguageCode;
  onSelectTab: (tab: AppTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  language,
  onSelectTab,
}) => {
  const tr = getTranslations(language);

  const mobileTabs: { tab: AppTab; label: string; icon: string }[] = [
    { tab: 'Dashboard', label: tr.nav.dashboard, icon: 'dashboard' },
    { tab: 'Irrigation Management', label: tr.nav.irrigation, icon: 'water_drop' },
    { tab: 'Fertilizer Management', label: tr.nav.fertilizer, icon: 'science' },
    { tab: 'Crop Protection', label: tr.nav.protection, icon: 'photo_camera' },
    { tab: 'Residue Management', label: tr.nav.residue, icon: 'recycling' },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed bottom-0 left-0 w-full z-40 grid grid-cols-5 items-center px-1 pt-2 safe-area-bottom md:hidden bg-surface-container-lowest/95 backdrop-blur-md shadow-organic-md border-t border-outline-variant"
    >
      {mobileTabs.map((item) => {
        const isActive = activeTab === item.tab;
        return (
          <button
            key={item.tab}
            type="button"
            onClick={() => onSelectTab(item.tab)}
            className={`flex flex-col items-center justify-center min-h-[48px] px-1 py-1.5 transition-all duration-150 active:scale-95 ${
              isActive
                ? 'bg-secondary-container text-on-secondary-container rounded-xl font-bold'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface rounded-xl'
            }`}
          >
            <MaterialIcon
              name={item.icon}
              filled={isActive}
              className="text-xl"
            />
            <span className="text-[10px] font-medium mt-0.5 truncate max-w-full">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
