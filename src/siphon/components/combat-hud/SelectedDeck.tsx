import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSiphonStore } from '../../store';
import { FEATURE_MAP, TRIGGERED_FEATURE_IDS, WHILE_SELECTED_FEATURE_IDS } from '../../data/featureConstants';
import { setCardDragData, setActiveDragData } from '../../types/dragData';
import { activateFeature } from '../../utils/activateFeature';
import { SiphonCard } from '../cards/SiphonCard';

interface SelectedDeckProps {
  onWarpTriggered?: () => void;
  onAutoActivated?: (data: { featureName: string; epSpent: number; focusGained: number }) => void;
  selectedAllyId?: string | null;
  onAllyBestowed?: () => void;
}

export function SelectedDeck({ onWarpTriggered, onAutoActivated, selectedAllyId, onAllyBestowed }: SelectedDeckProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [revealedCardId, setRevealedCardId] = useState<string | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const selectedCardIds = useSiphonStore((s) => s.selectedCardIds);
  const handCardIds = useSiphonStore((s) => s.handCardIds);
  const bestowToSelf = useSiphonStore((s) => s.bestowToSelf);
  const bestowToAlly = useSiphonStore((s) => s.bestowToAlly);
  const panelRef = useRef<HTMLDivElement>(null);

  // Compute deck cards: selected minus hand minus triggered
  const deckCards = useMemo(() => {
    const handSet = new Set(handCardIds);
    return selectedCardIds.filter(
      (id) => !handSet.has(id) && !TRIGGERED_FEATURE_IDS.has(id)
    );
  }, [selectedCardIds, handCardIds]);

  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isExpanded) {
        setIsExpanded(false);
      }
    },
    [isExpanded]
  );

  const handleClickOutside = useCallback(
    (e: MouseEvent) => {
      if (isExpanded && panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setIsExpanded(false);
      }
    },
    [isExpanded]
  );

  useEffect(() => {
    if (isExpanded) {
      document.addEventListener('keydown', handleEscape);
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExpanded, handleEscape, handleClickOutside]);

  const handleCardClick = (featureId: string) => {
    const feature = FEATURE_MAP.get(featureId);
    if (!feature) return;

    // If an ally is selected as bestow target
    if (selectedAllyId) {
      // RULE-ALLY-001: Special cost features cannot be bestowed to allies
      if (feature.isSpecialCost) return;

      bestowToAlly(featureId, selectedAllyId);
      onAllyBestowed?.();
      // Deck stays open after bestowing to ally
      return;
    }

    // Default: bestow to self
    bestowToSelf(featureId);
    // If no more deck cards after bestow, collapse
    if (deckCards.length <= 1) {
      setIsExpanded(false);
    }

    // Activation:None features auto-activate after bestow
    if (feature.activation === 'None') {
      const result = activateFeature(featureId);
      if (result) {
        onAutoActivated?.({
          featureName: feature.name,
          epSpent: result.effectiveCost,
          focusGained: result.focusGained,
        });
        if (result.warpTriggered) {
          onWarpTriggered?.();
        }
      }
    }
  };

  return (
    <div ref={panelRef} className="relative flex flex-col items-start h-full">
      {/* Expanded card fan (above the deck) */}
      {isExpanded && deckCards.length > 0 && (
        <div
          className={`flex-1 min-h-0 flex gap-2 flex-wrap content-start mb-2 p-2 border rounded-lg bg-siphon-bg/80 backdrop-blur-sm overflow-y-auto ${
            selectedAllyId ? 'border-ep-positive/50' : 'border-siphon-border/50'
          }`}
          role="list"
          aria-label="Selected deck cards"
        >
          {selectedAllyId && (
            <div className="w-full text-[10px] uppercase tracking-widest text-ep-positive mb-1">
              Click a card to bestow to ally
            </div>
          )}
          {deckCards.map((cardId) => {
            const feature = FEATURE_MAP.get(cardId);
            if (!feature) return null;
            const isWhileSelected = WHILE_SELECTED_FEATURE_IDS.has(cardId);
            const isSpecialCostBlocked = selectedAllyId != null && feature.isSpecialCost;
            const isUnplayable = isWhileSelected || isSpecialCostBlocked;
            const isDraggable = !isUnplayable;
            const dragData = { type: 'card' as const, featureId: cardId, source: 'deck' as const };
            const isHovered = hoveredCardId === cardId;
            const isRevealed = revealedCardId === cardId;
            return (
              <div
                key={cardId}
                className="relative"
                onMouseEnter={() => {
                  setHoveredCardId(cardId);
                  clearTimeout(revealTimerRef.current);
                  revealTimerRef.current = setTimeout(() => setRevealedCardId(cardId), 200);
                }}
                onMouseLeave={() => {
                  setHoveredCardId(null);
                  clearTimeout(revealTimerRef.current);
                  setRevealedCardId(null);
                }}
              >
                <SiphonCard
                  feature={feature}
                  compact={!isHovered}
                  isRaised={isHovered}
                  showDetails={isRevealed}
                  isUnplayable={isUnplayable}
                  onClick={isUnplayable ? undefined : () => handleCardClick(cardId)}
                  draggable={isDraggable}
                  onDragStart={(e) => {
                    setCardDragData(e.dataTransfer, dragData);
                    setActiveDragData(dragData);
                  }}
                  onDragEnd={() => {
                    setActiveDragData(null);
                  }}
                />
                {isSpecialCostBlocked && (
                  <div
                    className="absolute inset-0 flex items-end justify-center pb-1 pointer-events-none"
                    title="Cannot bestow to allies"
                  >
                    <span className="text-[9px] text-ep-negative bg-siphon-bg/90 px-1 rounded">
                      Cannot bestow to allies
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Deck icon */}
      <button
        className={`
          mt-auto w-28 h-36 border-2 rounded-lg flex flex-col items-center justify-center gap-1
          transition-all cursor-pointer
          ${isExpanded
            ? 'border-siphon-accent bg-siphon-accent/10'
            : 'border-siphon-border bg-card-bg hover:border-siphon-accent/60'
          }
        `}
        onClick={() => setIsExpanded(!isExpanded)}
        aria-label={`Selected deck: ${deckCards.length} cards${isExpanded ? ' (expanded)' : ''}`}
        aria-expanded={isExpanded}
      >
        <div className="text-[10px] uppercase tracking-widest text-text-muted">
          Selected
        </div>
        <div className="text-sm font-bold text-text-primary">
          Deck
        </div>
        <div className="text-lg font-bold tabular-nums text-siphon-accent">
          {deckCards.length}
        </div>
      </button>
    </div>
  );
}
