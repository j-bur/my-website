import { useState, useMemo, useCallback } from 'react';
import { useSiphonStore } from '../../store';
import { EchoManifoldDeck } from './EchoManifoldDeck';
import { WildSurgeDeck } from './WildSurgeDeck';
import { PhaseAbilities } from './PhaseAbilities';
import { ActiveEffectsPanel } from './ActiveEffectsPanel';
import { ResourceDisplay } from './ResourceDisplay';
import { SelectedDeck } from './SelectedDeck';
import { HandArea } from './HandArea';
import { LongRestDialog } from './LongRestDialog';
import { ShortRestDialog } from './ShortRestDialog';
import { AlliesPanel } from './AlliesPanel';
import { AllyBestowmentView } from './AllyBestowmentView';
import { Grimoire } from './Grimoire';
import { ActivationToast } from './ActivationToast';
import type { ActivationToastData } from './ActivationToast';

export function CombatHUD() {
  const [showLongRest, setShowLongRest] = useState(false);
  const [showShortRest, setShowShortRest] = useState(false);
  const [selectedAllyId, setSelectedAllyId] = useState<string | null>(null);
  const [hoveredAllyId, setHoveredAllyId] = useState<string | null>(null);
  const [pendingWarps, setPendingWarps] = useState(0);
  const [activationToast, setActivationToast] = useState<ActivationToastData | null>(null);
  const [autoActivatePreviewId, setAutoActivatePreviewId] = useState<string | null>(null);
  const [manifoldExpanded, setManifoldExpanded] = useState(false);

  const handleAutoActivated = useCallback((data: ActivationToastData) => {
    setActivationToast(data);
  }, []);

  const handleAutoActivatePreview = useCallback((featureId: string | null) => {
    setAutoActivatePreviewId(featureId);
  }, []);

  const allies = useSiphonStore((s) => s.allies);
  const hoveredAlly = useMemo(
    () => (hoveredAllyId ? allies.find((a) => a.id === hoveredAllyId) ?? null : null),
    [hoveredAllyId, allies]
  );

  const handleWarpTriggered = useCallback(() => {
    setPendingWarps((c) => c + 1);
  }, []);

  const handleWarpDismiss = useCallback(() => {
    setPendingWarps((c) => Math.max(0, c - 1));
  }, []);

  return (
    <div
      className="grid gap-4 p-4 h-screen w-full overflow-hidden"
      style={{
        gridTemplateColumns: '260px 1fr 260px',
        gridTemplateRows: '1fr auto auto',
        gridTemplateAreas: `
          "deck    effects  right"
          "deck    allies   right"
          "deck    hand     right"
        `,
      }}
    >
      {/* Left Column: Selected Deck (spans all rows, bottom-aligned) */}
      <div style={{ gridArea: 'deck' }} className="flex flex-col min-h-0">
        <SelectedDeck
          onWarpTriggered={handleWarpTriggered}
          onAutoActivated={handleAutoActivated}
          selectedAllyId={selectedAllyId}
          onAllyBestowed={() => setSelectedAllyId(null)}
        />
      </div>

      {/* Center: Active Effects */}
      <div style={{ gridArea: 'effects' }} className="min-h-0 relative">
        <ActiveEffectsPanel onWarpTriggered={handleWarpTriggered} autoActivatePreviewId={autoActivatePreviewId} />
        {activationToast && (
          <ActivationToast
            {...activationToast}
            onDismiss={() => setActivationToast(null)}
          />
        )}
      </div>

      {/* Allies row */}
      <div style={{ gridArea: 'allies' }}>
        <AlliesPanel
          selectedAllyId={selectedAllyId}
          onSelectAlly={setSelectedAllyId}
          onHoverAlly={setHoveredAllyId}
        />
      </div>

      {/* Center bottom: Hand */}
      <div style={{ gridArea: 'hand' }}>
        <HandArea
          onWarpTriggered={handleWarpTriggered}
          onAutoActivated={handleAutoActivated}
          onAutoActivatePreview={handleAutoActivatePreview}
          selectedAllyId={selectedAllyId}
          onAllyBestowed={() => setSelectedAllyId(null)}
        />
      </div>

      {/* Right Sidebar */}
      <div
        style={{ gridArea: 'right' }}
        className="flex flex-col gap-4 min-h-0"
      >
        <ResourceDisplay />
        <WildSurgeDeck pendingWarps={pendingWarps} onDismissWarp={handleWarpDismiss} />
        <EchoManifoldDeck onExpandChange={setManifoldExpanded} />
        {!manifoldExpanded && <PhaseAbilities />}
        <div className="flex flex-col gap-2 mt-auto">
          <button
            className="px-3 py-1.5 text-xs rounded border border-siphon-border text-text-muted hover:border-siphon-accent/50 hover:text-siphon-accent transition-colors"
            onClick={() => setShowShortRest(true)}
          >
            Short Rest
          </button>
          <button
            className="px-3 py-1.5 text-xs rounded border border-siphon-border text-text-muted hover:border-siphon-accent/50 hover:text-siphon-accent transition-colors"
            onClick={() => setShowLongRest(true)}
          >
            Long Rest
          </button>
        </div>
        <Grimoire />
      </div>

      {/* Rest Dialogs */}
      {showLongRest && (
        <LongRestDialog onClose={() => setShowLongRest(false)} />
      )}
      {showShortRest && (
        <ShortRestDialog onClose={() => setShowShortRest(false)} />
      )}

      {/* Ally Bestowment View overlay */}
      {hoveredAlly && (
        <AllyBestowmentView
          allyId={hoveredAlly.id}
          allyName={hoveredAlly.name}
          onDismiss={() => setHoveredAllyId(null)}
        />
      )}
    </div>
  );
}
