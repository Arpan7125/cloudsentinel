import { useReducedMotion } from 'framer-motion';
import type { Transition, Variants } from 'framer-motion';

/**
 * Shared motion vocabulary.
 *
 * Durations and easings mirror the tokens in styles/tokens.css so CSS
 * transitions and Framer Motion animations move at the same speed.
 *
 * Every helper takes `reduced` (from `useReducedMotion()`) and collapses to an
 * opacity-only or instant variant when the user has asked for reduced motion.
 * No component should build its own transform animation without going through
 * one of these.
 */

export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
export const EASE_STANDARD = [0.4, 0, 0.2, 1] as const;

export const DURATION = {
  fast: 0.15,
  base: 0.22,
  slow: 0.32,
} as const;

const instant: Transition = { duration: 0 };

/** Page-level enter/exit used by the route transition wrapper. */
export function pageVariants(reduced: boolean): Variants {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: DURATION.fast } },
      exit: { opacity: 0, transition: { duration: DURATION.fast } },
    };
  }
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE_OUT } },
    exit: { opacity: 0, y: -4, transition: { duration: DURATION.fast, ease: EASE_STANDARD } },
  };
}

/** Staggered container for grids of cards. */
export function listVariants(reduced: boolean): Variants {
  return {
    initial: {},
    animate: {
      transition: reduced ? instant : { staggerChildren: 0.04, delayChildren: 0.02 },
    },
  };
}

/** Individual card entering as part of a staggered grid. */
export function cardVariants(reduced: boolean): Variants {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: DURATION.fast } },
    };
  }
  return {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE_OUT } },
  };
}

/**
 * Hover/press feedback for interactive cards.
 *
 * Returns an empty object under reduced motion so the card simply does not
 * move; the border and shadow change is handled in CSS, which stays available.
 */
export function useCardInteraction() {
  const reduced = useReducedMotion();
  if (reduced) return {};
  return {
    whileHover: { y: -3, transition: { duration: DURATION.fast, ease: EASE_OUT } },
    whileTap: { y: -1, transition: { duration: 0.1 } },
  };
}

/** Alert/banner entry. */
export function alertVariants(reduced: boolean): Variants {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: DURATION.fast } },
      exit: { opacity: 0, transition: { duration: DURATION.fast } },
    };
  }
  return {
    initial: { opacity: 0, y: -8, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1, transition: { duration: DURATION.base, ease: EASE_OUT } },
    exit: { opacity: 0, y: -8, scale: 0.98, transition: { duration: DURATION.fast } },
  };
}

/** Console transcript lines appearing one after another. */
export function transcriptLineVariants(reduced: boolean): Variants {
  if (reduced) {
    return { initial: { opacity: 0 }, animate: { opacity: 1, transition: { duration: 0.1 } } };
  }
  return {
    initial: { opacity: 0, x: -6 },
    animate: { opacity: 1, x: 0, transition: { duration: DURATION.fast, ease: EASE_OUT } },
  };
}
