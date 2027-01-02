import { useId, useMemo, useState } from 'react';
import { HIGH_RISK, PARTS, pointsOf, roundingNote } from '@/lib/trust';
import { trustScore, type TrustInput, type TrustPart } from '../../../server/lib/trustScore.js';
import { cn } from '@/lib/utils';
import { TrustBalance } from './TrustBalance';

/** What a visitor can change about the made-up sign-in, and what that means to the scoring code. */
const CHOICES: Record<TrustPart, { question: string; options: Array<{ label: string; set: Partial<TrustInput> }> }> = {
  identity: {
    question: 'Second factor',
    options: [
      { label: 'App code', set: { mfaMethod: 'TOTP' } },
      { label: 'Text message', set: { mfaMethod: 'SMS' } },
      { label: 'None', set: { mfaMethod: 'none' } },
    ],
  },
  device: {
    question: 'Laptop',
    options: [
      { label: 'Healthy', set: { deviceStatus: 'compliant', edrActive: true, diskEncrypted: true } },
      { label: 'Not encrypted', set: { deviceStatus: 'non-compliant', edrActive: true, diskEncrypted: false } },
      { label: 'Unknown', set: { deviceStatus: 'non-compliant', edrActive: false, diskEncrypted: false } },
    ],
  },
  behavior: {
    question: 'Signed in',
    options: [
      { label: '11 am', set: { loginHour: 11, geoVelocity: 0 } },
      { label: '3 am', set: { loginHour: 3, geoVelocity: 0 } },
      { label: 'Two countries at once', set: { loginHour: 11, geoVelocity: 2400 } },
    ],
  },
  network: {
    question: 'Network',
    options: [
      { label: 'Office', set: { networkSegment: 'vpc' } },
      { label: 'VPN', set: { networkSegment: 'vpn' } },
      { label: 'Public', set: { networkSegment: 'internet' } },
    ],
  },
};

const START: Record<TrustPart, number> = { identity: 2, device: 0, behavior: 0, network: 2 };

/** A made-up sign-in on the balance, scored in the browser by the server's own formula. */
export function SignInScale() {
  const id = useId();
  const [picked, setPicked] = useState(START);

  const { total, points } = useMemo(() => {
    const now = Date.now();
    const session = PARTS.reduce<TrustInput>(
      (all, { key }) => ({ ...all, ...CHOICES[key].options[picked[key]].set }),
      {
        role: 'Viewer', createdAt: new Date(now).toISOString(), osPatch: 'current', ipReputation: 'clean',
        mfaMethod: 'none', deviceStatus: 'non-compliant', edrActive: false, diskEncrypted: false,
        geoVelocity: 0, loginHour: 11, networkSegment: 'internet',
      }
    );
    const scores = trustScore(session, now);
    return { total: scores.total, points: pointsOf(scores) };
  }, [picked]);

  return (
    <div className="min-w-0">
      <TrustBalance points={points} score={total} label="This sign-in" className="h-[300px] sm:h-[380px] lg:h-[clamp(300px,50vh,460px)]" />

      <p className="mt-4 text-base font-medium" role="status">
        {total < HIGH_RISK
          ? `${total} out of 100${roundingNote(points)}. Below ${HIGH_RISK}, so it is marked high risk.`
          : `${total} out of 100${roundingNote(points)}. Not below ${HIGH_RISK}, so it is not marked high risk.`}
      </p>

      <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {PARTS.map(({ key, label, most, swatch }) => (
          <fieldset key={key} className="min-w-0">
            <legend className="flex w-full items-center gap-2 text-sm">
              <span className={cn('h-3 w-3 shrink-0 rounded-full ring-1 ring-sky-ink/20', swatch)} aria-hidden="true" />
              <span className="font-medium">{CHOICES[key].question}</span>
              <span className="ml-auto tabular-nums text-sky-muted">{label} {points[key]} of {most}</span>
            </legend>
            <div className="choice mt-2">
              {CHOICES[key].options.map((option, i) => (
                <label key={option.label}>
                  <input
                    type="radio"
                    name={`${id}-${key}`}
                    checked={picked[key] === i}
                    onChange={() => setPicked((all) => ({ ...all, [key]: i }))}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </div>
  );
}
