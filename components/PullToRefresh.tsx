"use client";

/**
 * Pull-to-refresh for the standalone PWA.
 *
 * Native swipe-down-to-refresh is unavailable when the app runs in
 * `display: standalone` (iOS Safari never has it, Android Chrome disables
 * it), so this recreates the gesture: pulling down while the page is at the
 * top grows an indicator at the top of the page, pushing the content down,
 * and releasing past the threshold reloads the page. Reload picks up fresh
 * Supabase data on relaunch.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const THRESHOLD = 70; // pull distance (px) that triggers a refresh
const MAX_PULL = 110; // clamp so the rubber band doesn't stretch forever
const DAMPING = 0.45; // drag moves slower than the finger, like native

export function PullToRefresh({ children }: { children: ReactNode }) {
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const pullingRef = useRef(false);
  const pullDistance = useRef(0);

  useEffect(() => {
    function onTouchStart(e: TouchEvent) {
      setStart({ x: e.touches[0].clientX, y: e.touches[0].clientY });
    }

    function onTouchMove(e: TouchEvent) {
      if (!start || refreshing) return;
      const dy = e.touches[0].clientY - start.y;
      const dx = e.touches[0].clientX - start.x;

      // A sideways swipe (e.g. the horizontally scrolling game strip)
      // should never trigger a refresh.
      if (Math.abs(dx) > Math.abs(dy)) {
        setStart(null);
        return;
      }

      // Only engage while the page is at the top and the finger is
      // moving down; otherwise let native scrolling handle it.
      if (window.scrollY > 0 || dy <= 0) {
        if (pullingRef.current) {
          pullingRef.current = false;
          pullDistance.current = 0;
          setDragging(false);
          setPull(0);
        }
        return;
      }

      pullingRef.current = true;
      // Stop iOS rubber-band scrolling so the indicator is the only
      // thing reacting to the pull.
      e.preventDefault();
      pullDistance.current = Math.min(dy * DAMPING, MAX_PULL);
      setDragging(true);
      setPull(pullDistance.current);
    }

    function onTouchEnd() {
      if (pullingRef.current && !refreshing) {
        setDragging(false);
        if (pullDistance.current >= THRESHOLD) {
          setRefreshing(true);
          setPull(THRESHOLD);
          // Brief pause so the spinner is visible before the page reloads.
          setTimeout(() => window.location.reload(), 300);
        } else {
          setPull(0);
        }
      }
      setStart(null);
      pullingRef.current = false;
      pullDistance.current = 0;
    }

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd);
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
    };
  }, [start, refreshing]);

  const indicator: CSSProperties = {
    height: refreshing ? THRESHOLD : pull,
    transition: dragging ? "none" : "height 0.2s ease-out",
  };
  const ready = pull >= THRESHOLD && !refreshing;

  return (
    <>
      <div className="flex justify-center overflow-hidden" style={indicator} aria-hidden="true">
        <span
          role="status"
          className={`mt-2 inline-block h-6 w-6 rounded-full border-2 border-b-transparent ${
            ready || refreshing ? "animate-spin" : ""
          }`}
          style={{
            borderColor: ready || refreshing ? "var(--link)" : "var(--grey5)",
            opacity: pull / THRESHOLD,
            transition: dragging ? "opacity 0.1s linear" : "opacity 0.2s ease-out",
          }}
        />
      </div>
      {children}
    </>
  );
}
