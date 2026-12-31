import React, { useState } from 'react';
import { CloudLightning, BatteryCharging, Droplets, ChevronRight } from 'lucide-react';
import PredictiveReserveCard from './PredictiveReserveCard';
import SurvivalRuntimeCard from './SurvivalRuntimeCard';
import CleaningAdvisorCard from './CleaningAdvisorCard';

const PANELS = [
  {
    id: 'reserve',
    label: 'Reserve Advisory',
    shortLabel: 'Reserve',
    icon: CloudLightning,
    accent: 'amber',
  },
  {
    id: 'survival',
    label: 'Outage Survival',
    shortLabel: 'Survival',
    icon: BatteryCharging,
    accent: 'blue',
  },
  {
    id: 'cleaning',
    label: 'Cleaning Advisor',
    shortLabel: 'Cleaning',
    icon: Droplets,
    accent: 'green',
  },
];

export default function SmartAdvisorsDeck({
  snapshot,
  onReserveApplied,
  onLoadShed,
}) {
  const [activeId, setActiveId] = useState('reserve');

  return (
    <section className="advisors-section" aria-label="Smart Energy Advisors">
      <div className="advisors-section-header">
        <h3 className="advisors-section-title">Smart Energy Advisors</h3>
        <span className="advisors-section-sub">
          Click any folded advisor tab to roll it open
        </span>
      </div>

      <div className="advisors-rug-deck" role="tablist" aria-label="Advisor panels">
        {PANELS.map((panel) => {
          const isOpen = activeId === panel.id;
          const Icon = panel.icon;

          return (
            <div
              key={panel.id}
              className={`rug-panel rug-${panel.accent} ${isOpen ? 'is-open' : 'is-folded'}`}
              role="tab"
              aria-selected={isOpen}
              tabIndex={isOpen ? -1 : 0}
              onClick={() => {
                if (!isOpen) setActiveId(panel.id);
              }}
              onKeyDown={(e) => {
                if (!isOpen && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setActiveId(panel.id);
                }
              }}
            >
              {/* Folded Spine (visible when collapsed) */}
              <div className="rug-spine" aria-hidden={isOpen}>
                <div className={`rug-spine-icon ${panel.accent}`}>
                  <Icon size={18} />
                </div>
                <span className="rug-spine-label">{panel.label}</span>
                <span className="rug-spine-chevron">
                  <ChevronRight size={15} />
                </span>
              </div>

              {/* Rolled-out Full Content (visible when open) */}
              <div className="rug-content" aria-hidden={!isOpen}>
                <div className="rug-content-inner">
                  {panel.id === 'reserve' && (
                    <PredictiveReserveCard
                      currentReserveSoc={snapshot?.specs?.batteryMinSoc}
                      onReserveApplied={onReserveApplied}
                    />
                  )}
                  {panel.id === 'survival' && (
                    <SurvivalRuntimeCard
                      frame={snapshot?.frame}
                      batteryMinSoc={snapshot?.specs?.batteryMinSoc}
                      onLoadShed={onLoadShed}
                    />
                  )}
                  {panel.id === 'cleaning' && (
                    <CleaningAdvisorCard
                      faultCode={snapshot?.config?.faultCode}
                      sunlightPct={snapshot?.frame?.sunlightPct}
                      generationW={snapshot?.frame?.generationW}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
