/**
 * Competency checklist: which skills each exercise can evidence. Wording follows common
 * vocational unit structures (e.g. Kenya TVET CDACC / KNQF level 3–4 welding, motor-vehicle
 * mechanics and electrical installation units); the exact unit codes must be filled in by the
 * institute (verified=false), so the checklist is editable in the instructor area.
 */
export interface Competency {
  id: string;
  trade: 'welding' | 'torque' | 'tester';
  labelKey: string;
  /** minimum overall score in an evidencing attempt */
  threshold: number;
  /** a cursor-mode attempt can evidence this (procedure / recognition) */
  cursorOk: boolean;
  /** verdicts that must not be present in the evidencing attempt */
  blockers: string[];
  unitCode: string; // to be filled in by the institute
  verified: false;
}

export const COMPETENCIES: Competency[] = [
  { id: 'weld.setup', trade: 'welding', labelKey: 'comp.weld.setup', threshold: 60, cursorOk: true, blockers: [], unitCode: '', verified: false },
  { id: 'weld.strike', trade: 'welding', labelKey: 'comp.weld.strike', threshold: 50, cursorOk: false, blockers: ['stuck', 'strikeOutside'], unitCode: '', verified: false },
  { id: 'weld.arcLength', trade: 'welding', labelKey: 'comp.weld.arcLength', threshold: 70, cursorOk: false, blockers: ['arcTooLong', 'arcTooShort'], unitCode: '', verified: false },
  { id: 'weld.travel', trade: 'welding', labelKey: 'comp.weld.travel', threshold: 70, cursorOk: false, blockers: ['tooFast', 'tooSlow'], unitCode: '', verified: false },
  { id: 'weld.angles', trade: 'welding', labelKey: 'comp.weld.angles', threshold: 70, cursorOk: false, blockers: ['wrongAngle'], unitCode: '', verified: false },
  { id: 'weld.fillet', trade: 'welding', labelKey: 'comp.weld.fillet', threshold: 75, cursorOk: false, blockers: ['arcBreaks', 'incomplete'], unitCode: '', verified: false },
  { id: 'torque.sequence', trade: 'torque', labelKey: 'comp.torque.sequence', threshold: 60, cursorOk: true, blockers: ['wrongOrder'], unitCode: '', verified: false },
  { id: 'torque.value', trade: 'torque', labelKey: 'comp.torque.value', threshold: 70, cursorOk: false, blockers: ['overTorque', 'underTorque'], unitCode: '', verified: false },
  { id: 'torque.technique', trade: 'torque', labelKey: 'comp.torque.technique', threshold: 70, cursorOk: false, blockers: ['jerky'], unitCode: '', verified: false },
  { id: 'torque.angle', trade: 'torque', labelKey: 'comp.torque.angle', threshold: 70, cursorOk: false, blockers: ['angleShort', 'angleOver'], unitCode: '', verified: false },
  { id: 'elec.prove', trade: 'tester', labelKey: 'comp.elec.prove', threshold: 100, cursorOk: true, blockers: ['notProvedBefore', 'notProvedAfter'], unitCode: '', verified: false },
  { id: 'elec.isolation', trade: 'tester', labelKey: 'comp.elec.isolation', threshold: 100, cursorOk: true, blockers: ['wrongOrder', 'skipped', 'fail'], unitCode: '', verified: false },
  { id: 'elec.recognise', trade: 'tester', labelKey: 'comp.elec.recognise', threshold: 100, cursorOk: true, blockers: ['fail'], unitCode: '', verified: false },
];

export interface AttemptLike {
  exerciseId: string;
  inputClass: 'hardware' | 'cursor';
  simulated: boolean;
  result: { overall: number; verdicts: string[] } | null;
  startedAt: number;
  id: string;
}

export interface CompetencyStatus {
  comp: Competency;
  met: boolean;
  /** best evidencing attempt */
  evidence: AttemptLike | null;
  /** met only through simulated or cursor attempts */
  simulatedOnly: boolean;
}

/** Evaluate the checklist for one learner from their attempts. */
export function evaluateCompetencies(attempts: AttemptLike[], skillsOf: (exerciseId: string) => string[], comps: Competency[] = COMPETENCIES): CompetencyStatus[] {
  return comps.map((comp) => {
    const ok = attempts.filter(
      (a) =>
        a.result &&
        skillsOf(a.exerciseId).includes(comp.id) &&
        a.result.overall >= comp.threshold &&
        !comp.blockers.some((b) => a.result!.verdicts.includes(b)) &&
        (a.inputClass === 'hardware' || comp.cursorOk),
    );
    const real = ok.filter((a) => !a.simulated && a.inputClass === 'hardware');
    const best = (list: AttemptLike[]) => list.reduce<AttemptLike | null>((b, a) => (!b || a.result!.overall > b.result!.overall ? a : b), null);
    const ev = best(real) ?? best(ok);
    return { comp, met: ok.length > 0, evidence: ev, simulatedOnly: ok.length > 0 && real.length === 0 };
  });
}
