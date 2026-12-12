import React from 'react';
import type { AppTab, FarmerProfile, LanguageCode } from '../../types';
import { getTranslations } from '../../i18n';
import { MaterialIcon } from '../common/MaterialIcon';

interface SidebarProps {
  activeTab: AppTab;
  farmer: FarmerProfile | null;
  language: LanguageCode;
  onSelectTab: (tab: AppTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  farmer,
  language,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
}) => {
  const tr = getTranslations(language);

  const navItems: { tab: AppTab; label: string; icon: string }[] = [
    { tab: 'Dashboard', label: tr.nav.dashboard, icon: 'dashboard' },
    { tab: 'Irrigation Management', label: tr.nav.irrigation, icon: 'water_drop' },
    { tab: 'Fertilizer Management', label: tr.nav.fertilizer, icon: 'science' },
    { tab: 'Crop Protection', label: tr.nav.protection, icon: 'photo_camera' },
    { tab: 'Residue Management', label: tr.nav.residue, icon: 'recycling' },
  ];

  const handleNavClick = (tab: AppTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full p-4 bg-surface-container-low">
      <div className="flex flex-col gap-5 overflow-y-auto">
        <div className="flex items-center justify-between px-2 py-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center font-bold text-sm">
              EW
            </div>
            <div>
              <div className="text-label-md font-extrabold text-primary leading-tight">
                EARTHWORM 2.0
              </div>
              <div className="text-label-sm text-on-surface-variant">
                {tr.common.appSubtitle}
              </div>
            </div>
          </div>
          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="md:hidden touch-target flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high"
            >
              <MaterialIcon name="close" className="text-2xl" />
            </button>
          )}
        </div>

        <nav aria-label="Main navigation" className="flex flex-col gap-1.5">
          {navItems.map((item) => {
            const isActive = activeTab === item.tab;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => handleNavClick(item.tab)}
                className={`touch-target w-full flex items-center gap-3 px-3 py-3 text-label-md rounded-xl transition-all text-left ${
                  isActive
                    ? 'bg-secondary-container text-on-secondary-container font-bold shadow-sm'
                    : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`}
              >
                <MaterialIcon
                  name={item.icon}
                  filled={isActive}
                  className="text-xl shrink-0"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {farmer && (
        <div className="pt-3 border-t border-outline-variant px-2">
          <div className="text-label-md font-bold text-on-surface truncate">
            {farmer.name}
          </div>
          <div className="text-label-sm text-on-surface-variant truncate">
            {farmer.village}, {farmer.district}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className="hidden md:flex flex-col w-64 h-full border-r border-outline-variant shrink-0">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            className="fixed inset-0 bg-on-surface/45 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[85vw] h-full shadow-organic-md z-10 border-r border-outline-variant">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
