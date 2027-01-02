import type { Config } from 'tailwindcss';

/**
 * Every scale below resolves to a CSS variable declared in src/styles/tokens.css.
 * No literal colour, radius, shadow, or font stack is defined here — if a value
 * is missing from the token file it should be added there, not inlined.
 */

/** Wraps a token so Tailwind can apply an opacity modifier to it. */
const withAlpha = (token: string) => `hsl(var(${token}) / <alpha-value>)`;

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
      colors: {
        canvas: withAlpha('--canvas'),
        surface: {
          DEFAULT: withAlpha('--surface'),
          sunken: withAlpha('--surface-sunken'),
          raised: withAlpha('--surface-raised'),
        },
        foreground: {
          DEFAULT: withAlpha('--foreground'),
          muted: withAlpha('--foreground-muted'),
          subtle: withAlpha('--foreground-subtle'),
        },
        border: {
          DEFAULT: withAlpha('--border'),
          strong: withAlpha('--border-strong'),
        },
        primary: {
          DEFAULT: withAlpha('--primary'),
          foreground: withAlpha('--primary-foreground'),
          soft: withAlpha('--primary-soft'),
        },
        accent: {
          DEFAULT: withAlpha('--accent'),
          foreground: withAlpha('--accent-foreground'),
        },
        success: { DEFAULT: withAlpha('--success'), soft: withAlpha('--success-soft') },
        warning: { DEFAULT: withAlpha('--warning'), soft: withAlpha('--warning-soft') },
        danger: { DEFAULT: withAlpha('--danger'), soft: withAlpha('--danger-soft') },
        info: { DEFAULT: withAlpha('--info'), soft: withAlpha('--info-soft') },
        neutral: { DEFAULT: withAlpha('--neutral'), soft: withAlpha('--neutral-soft') },
        sky: { DEFAULT: withAlpha('--sky'), ink: withAlpha('--sky-ink'), muted: withAlpha('--sky-muted') },
        part: {
          identity: withAlpha('--part-identity'),
          device: withAlpha('--part-device'),
          behaviour: withAlpha('--part-behaviour'),
          network: withAlpha('--part-network'),
        },
        severity: {
          critical: withAlpha('--severity-critical'),
          'critical-soft': withAlpha('--severity-critical-soft'),
          high: withAlpha('--severity-high'),
          'high-soft': withAlpha('--severity-high-soft'),
          medium: withAlpha('--severity-medium'),
          'medium-soft': withAlpha('--severity-medium-soft'),
          low: withAlpha('--severity-low'),
          'low-soft': withAlpha('--severity-low-soft'),
          info: withAlpha('--severity-info'),
          'info-soft': withAlpha('--severity-info-soft'),
        },

        // Aliases kept so the shadcn/ui primitives keep resolving. They point at
        // the same tokens as the names above; prefer the names above in new code.
        background: withAlpha('--canvas'),
        card: { DEFAULT: withAlpha('--surface'), foreground: withAlpha('--foreground') },
        popover: { DEFAULT: withAlpha('--surface-raised'), foreground: withAlpha('--foreground') },
        muted: { DEFAULT: withAlpha('--surface-sunken'), foreground: withAlpha('--foreground-muted') },
        secondary: { DEFAULT: withAlpha('--surface-sunken'), foreground: withAlpha('--foreground') },
        destructive: { DEFAULT: withAlpha('--danger'), foreground: withAlpha('--primary-foreground') },
        input: withAlpha('--border'),
        ring: withAlpha('--primary'),
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        card: 'var(--radius-card)',
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        card: 'var(--shadow-card)',
        raised: 'var(--shadow-raised)',
        overlay: 'var(--shadow-overlay)',
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard)',
        out: 'var(--ease-out)',
      },
      transitionDuration: {
        fast: 'var(--duration-fast)',
        base: 'var(--duration-base)',
        slow: 'var(--duration-slow)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down var(--duration-base) var(--ease-standard)',
        'accordion-up': 'accordion-up var(--duration-base) var(--ease-standard)',
        shimmer: 'shimmer 2s linear infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
