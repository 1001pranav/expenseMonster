import { GOAL_REMINDER_HOUR, computeGoalReminders, remindDates } from '../goalReminders';
import { planGoal, retirementInputOf } from '../goals';
import { planRetirement } from '../retirement';
import { goal } from './fixtures';

const TODAY = '2026-12-01';
const m = (p: number) => `₹${p / 100}`;
const run = (goals: ReturnType<typeof goal>[], over: Partial<Parameters<typeof computeGoalReminders>[0]> = {}) => computeGoalReminders({ goals, summaries: [], today: TODAY, nowHour: 8, money: m, ...over });

describe('remindDates', () => {
  it('lists the days in the next 60 days that fall on that day of a month', () => {
    // 60 days from 1 Dec is 30 Jan.
    expect(remindDates(15, TODAY, 8)).toEqual(['2026-12-15', '2027-01-15']);
    expect(remindDates(5, TODAY, 8)).toEqual(['2026-12-05', '2027-01-05']);
  });

  it('includes today until the reminder hour, then not', () => {
    expect(remindDates(1, TODAY, 8)).toEqual(['2026-12-01', '2027-01-01']);
    expect(remindDates(1, TODAY, GOAL_REMINDER_HOUR)).toEqual(['2027-01-01']);
    expect(remindDates(1, TODAY, 23)).toEqual(['2027-01-01']);
  });

  it('uses the last day of a short month', () => {
    expect(remindDates(31, TODAY, 8)).toEqual(['2026-12-31']);
    // From 10 Jan: 30 Jan, then February has no 30th, so the 28th.
    expect(remindDates(30, '2027-01-10', 8)).toEqual(['2027-01-30', '2027-02-28']);
  });

  it('never goes past the horizon or before today', () => {
    for (let day = 1; day <= 31; day++) {
      for (const d of remindDates(day, TODAY, 8)) {
        expect(d >= TODAY).toBe(true);
        expect(d <= '2027-01-30').toBe(true);
      }
    }
  });
});

describe('goal reminders', () => {
  const school = goal({ id: 'school', name: 'School fees', remindDay: 5 });
  const need = planGoal(school, 0, TODAY)!.requiredMonthly!;

  it('says nothing for a goal that did not ask', () => {
    expect(run([goal({ remindDay: null })])).toEqual([]);
    expect(run([goal({ remindDay: 0 })])).toEqual([]);
    expect(run([goal({ remindDay: 32 })])).toEqual([]);
  });

  it('says nothing for a goal that is done or deleted', () => {
    expect(run([goal({ remindDay: 5, closed: 1 })])).toEqual([]);
    expect(run([goal({ remindDay: 5, deletedAt: '2026-01-01T00:00:00.000Z' })])).toEqual([]);
  });

  it('reminds each month to put aside what the goal needs when nothing is planned', () => {
    const r = run([school]);
    expect(r.map((x) => x.date)).toEqual(['2026-12-05', '2027-01-05']);
    expect(r[0]).toMatchObject({ title: `Put aside ₹${need / 100} for School fees`, hour: 9, href: '/goals/school', dueKey: 'goal:school', id: 'goal:school:2026-12-05' });
    expect(r[0].body).toContain('Saving');
  });

  it('asks for the planned saving when there is one', () => {
    const r = run([goal({ ...school, monthlySaving: 5_000_00 })]);
    expect(r[0].title).toBe('Put aside ₹5000 for School fees');
  });

  it('says nothing once the goal is funded, or has nothing left to do', () => {
    expect(run([goal({ ...school, savedSoFar: 10_00_000_00 })])).toEqual([]);
    expect(run([goal({ kind: 'emergency', name: 'Fund', targetDate: null, targetAmount: 3_00_000_00, savedSoFar: 3_00_000_00, remindDay: 5 })])).toEqual([]);
  });

  it('asks for a top-up on an emergency fund with no date', () => {
    const r = run([goal({ kind: 'emergency', name: 'Emergency fund', targetDate: null, targetAmount: 3_00_000_00, savedSoFar: 1_00_000_00, remindDay: 5 })]);
    expect(r[0].title).toBe('Top up Emergency fund');
    expect(r[0].body).toBe('₹100000 of ₹300000 so far (33%).');
  });

  it('asks to check on a goal whose date has passed', () => {
    const r = run([goal({ ...school, targetDate: '2026-06-01', savedSoFar: 3_00_000_00 })]);
    expect(r[0].title).toBe('Check on School fees');
    expect(r[0].body).toBe('The date has passed and ₹700000 is still missing.');
  });

  it('warns 3 months and 1 month ahead, but only when the goal is short', () => {
    const due = goal({ ...school, targetDate: '2027-03-01', monthlySaving: 100_00 });
    expect(planGoal(due, 0, TODAY)!.status).toBe('behind');
    const ids = run([due]).map((x) => x.id);
    // 90 days before 1 Mar is 1 Dec (today, before 9 am); 30 days before is 30 Jan.
    expect(ids).toContain('goal:school:ahead:90');
    expect(ids).toContain('goal:school:ahead:30');
    const ahead = run([due]).find((x) => x.id === 'goal:school:ahead:30')!;
    expect(ahead).toMatchObject({ date: '2027-01-30', title: 'School fees: 1 month to go' });
    // On track: no warning.
    const need2 = planGoal(goal({ ...school, targetDate: '2027-03-01' }), 0, TODAY)!.requiredMonthly!;
    const fine = run([goal({ ...school, targetDate: '2027-03-01', monthlySaving: need2 })]);
    expect(fine.map((x) => x.id).filter((id) => id.includes('ahead'))).toEqual([]);
  });

  it('does not warn ahead for a goal with no date, or whose date is out of range', () => {
    expect(run([goal({ ...school, targetDate: '2030-01-01' })]).map((x) => x.id).filter((id) => id.includes('ahead'))).toEqual([]);
  });

  it('skips today once the reminder hour has passed', () => {
    expect(run([goal({ ...school, remindDay: 1 })], { nowHour: 8 })[0].date).toBe('2026-12-01');
    expect(run([goal({ ...school, remindDay: 1 })], { nowHour: 10 })[0].date).toBe('2027-01-01');
  });

  it('lists goals soonest first, and no more than 30', () => {
    const goals = Array.from({ length: 20 }, (_, i) => goal({ ...school, id: `g${i}`, name: `Goal ${i}`, remindDay: (i % 28) + 1 }));
    const r = run(goals);
    expect(r.length).toBeLessThanOrEqual(30);
    expect(r.map((x) => x.date)).toEqual([...r.map((x) => x.date)].sort());
  });

  it('shortens a long name', () => {
    const r = run([goal({ ...school, name: 'x'.repeat(200) })]);
    expect(r[0].title.length).toBeLessThan(80);
  });

  it('formats amounts with the app’s formatter by default', () => {
    const r = computeGoalReminders({ goals: [goal({ ...school, monthlySaving: 5_000_00 })], summaries: [], today: TODAY, nowHour: 8 });
    expect(r[0].title).toBe('Put aside ₹5,000 for School fees');
  });
});

describe('retirement reminders', () => {
  const retire = (over = {}) => goal({ id: 'ret', kind: 'retirement', name: 'Retirement', targetAmount: null, targetDate: null, birthYear: 2026 - 34, retireAge: 60, monthlyNeed: 50_000_00, remindDay: 1, updatedAt: '2026-11-01T00:00:00.000Z', ...over });
  const need = planRetirement(retirementInputOf(retire(), 0, TODAY)!)!.requiredMonthly!;

  it('asks for what closes the gap when nothing is planned', () => {
    const r = run([retire()]);
    expect(r[0]).toMatchObject({ title: `Put aside ₹${need / 100} for retirement`, href: '/retirement?id=ret', date: '2026-12-01' });
    expect(r[0].body).toMatch(/^Still short by /);
    expect(r[0].body).not.toMatch(/over a year/);
  });

  it('says on track, and still reminds, when a saving is planned and enough', () => {
    const r = run([retire({ monthlySaving: need })]);
    expect(r[0].title).toBe(`Put aside ₹${need / 100} for retirement`);
    expect(r[0].body).toBe('On track.');
  });

  it('says nothing when on track with nothing planned (nothing to put aside)', () => {
    // Plenty already saved.
    expect(run([retire({ savedSoFar: 500_00_00_000 })])).toEqual([]);
  });

  it('says when the plan has not been looked at for a year', () => {
    expect(run([retire({ updatedAt: '2025-11-01T00:00:00.000Z' })])[0].body).toContain('over a year old');
    expect(run([retire({ updatedAt: '2025-12-02T00:00:00.000Z' })])[0].body).not.toContain('over a year old');
  });

  it('says nothing for a retirement plan without its details', () => {
    expect(run([retire({ monthlyNeed: null })])).toEqual([]);
  });
});
