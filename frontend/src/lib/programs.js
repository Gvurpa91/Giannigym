// Ready-made programs: fixed weekly plans for a given goal, each tied to the research it
// follows.
//
// Unlike the program builder, nothing here is generated: every exercise, set count, rep
// range and progression rule is written out by hand, so the plan a person picks is exactly
// the plan described. Applying one is the ordinary plan-import path (parsePlan → mergePlan),
// the same as a shared plan file.
//
// Every exercise carries up to 3 alternatives (`alt`) for when its machine is taken.
//
// The text fields are English source strings looked up through t(). `refs` are citations
// and stay as written in every language. Claims in `evidence` must stay within what the
// cited sources say: the sources are named so a reader can check them.

import { t } from './i18n.js'
import { suggestedRest } from './rest.js'

/* ------------------------------ exercise helpers ------------------------------ */
// Linear: fixed reps, weight goes up whenever every set is completed.
const L = (id, sets, reps, alt = [], o = {}) => ({ id, sets, reps, prog: 'linear', ...(alt.length ? { alt } : {}), ...o })
// Double progression: work from `lo` up to `hi` reps at the same weight, then add load.
const D = (id, sets, lo, hi, alt = [], o = {}) => ({ id, sets, reps: hi, repsMin: lo, prog: 'double', ...(alt.length ? { alt } : {}), ...o })
// Timed hold.
const H = (id, sets, sec, alt = []) => ({ id, sets, mode: 'time', sec, prog: 'time', ...(alt.length ? { alt } : {}) })
// Steady cardio.
const K = (id, min, speed, alt = []) => ({ id, sets: 1, mode: 'cardio', min, speed, ...(alt.length ? { alt } : {}) })
// Superset partners share a group id and sit next to each other.
const ss = (sg, ...ex) => ex.map(e => ({ ...e, sg }))

/* ------------------------------ citations ------------------------------ */
const REF = {
  acsm: 'American College of Sports Medicine (2009). Progression models in resistance training for healthy adults. Medicine & Science in Sports & Exercise.',
  freq: 'Schoenfeld, Ogborn & Krieger (2016). Effects of resistance training frequency on measures of muscle hypertrophy: a systematic review and meta-analysis. Sports Medicine.',
  volume: 'Schoenfeld, Ogborn & Krieger (2017). Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. Journal of Sports Sciences.',
  load: 'Schoenfeld, Grgic, Ogborn & Krieger (2017). Strength and hypertrophy adaptations between low- vs. high-load resistance training: a systematic review and meta-analysis. Journal of Strength and Conditioning Research.',
  trained: 'Schoenfeld, Contreras, Krieger et al. (2019). Resistance training volume enhances muscle hypertrophy but not strength in trained men. Medicine & Science in Sports & Exercise.',
  failure: 'Refalo, Helms, Trexler, Hamilton & Fyfe (2023). Influence of resistance training proximity-to-failure on skeletal muscle hypertrophy: a systematic review with meta-analysis. Sports Medicine.',
  weightloss: 'Donnelly et al. (2009). Appropriate physical activity intervention strategies for weight loss and prevention of weight regain for adults. ACSM position stand. Medicine & Science in Sports & Exercise.',
  who: 'World Health Organization (2020). WHO guidelines on physical activity and sedentary behaviour.',
  time: 'Iversen, Norum, Schoenfeld & Fimland (2021). No time to lift? Designing time-efficient training programs for strength and hypertrophy: a narrative review. Sports Medicine.'
}

/* ------------------------------ the programs ------------------------------ */
// goal and level use the builder's vocabularies (GOALS, EXPERIENCE), so the labels are shared.
export const PROGRAMS = [
  {
    key: 'beginner3', goal: 'general', level: 'new',
    name: 'Beginner full body',
    summary: 'Three full-body sessions a week on machines and dumbbells. Easy to learn, and every muscle is trained three times.',
    evidence: 'Follows the ACSM guidance for beginners: whole-body sessions 2–3 times a week, 8–12 reps per set, and more weight as you get stronger.',
    refs: [REF.acsm],
    week: { 1: 'a', 3: 'b', 5: 'c' },
    routines: [
      { key: 'a', name: 'Full body A', emoji: 'figureStrength', ex: [
        D('1760', 3, 8, 12, ['0739', '0413', '0534']),
        D('0289', 3, 8, 12, ['0577', '0662']),
        D('2330', 3, 8, 12, ['0579', '0017']),
        D('1459', 2, 10, 12, ['0586', '0489']),
        D('0334', 2, 12, 15, ['0178']),
        D('0276', 2, 10, 12, ['0274'])
      ] },
      { key: 'b', name: 'Full body B', emoji: 'barbell', ex: [
        D('0739', 3, 10, 12, ['2287', '1760']),
        D('0861', 3, 10, 12, ['1350', '0292']),
        D('0405', 3, 8, 12, ['0603', '0426']),
        D('0599', 2, 10, 12, ['0586', '1459']),
        D('0241', 2, 10, 15, ['0194', '0430']),
        H('2135', 2, 30)
      ] },
      { key: 'c', name: 'Full body C', emoji: 'dumbbell', ex: [
        D('0431', 3, 8, 10, ['0336', '0410']),
        D('0314', 3, 8, 12, ['0577', '0289']),
        D('0292', 3, 10, 12, ['1350', '0861']),
        D('1409', 3, 10, 12, ['1459', '0489']),
        D('0294', 2, 10, 15, ['0313', '0447']),
        D('0605', 2, 12, 15, ['0594', '1379'])
      ] }
    ]
  },
  {
    key: 'fullbody2plus1', goal: 'muscle', level: 'returning',
    name: 'Full body 2 + 1 bonus',
    summary: 'Two full-body days carry the week; a lighter third day adds volume when you have time for it.',
    evidence: 'Every muscle is trained at least twice a week, which a meta-analysis linked to more growth than once a week. The bonus day raises weekly sets per muscle, and more weekly sets went with more growth in the volume meta-analysis.',
    refs: [REF.freq, REF.volume],
    week: { 1: 'a', 4: 'b', 6: 'c' },
    routines: [
      { key: 'a', name: 'Full body A', emoji: 'figureStrength', ex: [
        D('0043', 4, 6, 8, ['0770', '0739', '1760']),
        D('0025', 4, 6, 8, ['0289', '0748', '0577']),
        D('0027', 3, 8, 10, ['0293', '0861', '1350']),
        D('1459', 3, 8, 10, ['0085', '0599']),
        D('0405', 3, 8, 12, ['0603', '0426']),
        ...ss('a1', D('0294', 2, 10, 12, ['0447', '0313']), D('0241', 2, 10, 12, ['0194', '0430'])),
        H('2135', 3, 45, ['0276'])
      ] },
      { key: 'b', name: 'Full body B', emoji: 'barbell', ex: [
        D('0032', 3, 4, 6, ['0811', '0085']),
        D('2330', 4, 6, 10, ['0652', '0579', '0017']),
        D('0314', 3, 8, 10, ['0047', '0577']),
        D('0410', 3, 8, 10, ['0336', '0431', '0743']),
        D('0861', 3, 10, 12, ['1350', '0292']),
        D('0334', 3, 12, 15, ['0178']),
        D('0586', 3, 10, 12, ['0599']),
        D('0605', 3, 10, 15, ['0594', '0738'])
      ] },
      { key: 'c', name: 'Full body C', emoji: 'dumbbell', ex: [
        D('0739', 3, 10, 12, ['2287', '0743']),
        D('0577', 3, 10, 12, ['0251', '0289']),
        D('0579', 3, 10, 12, ['2330', '0017']),
        D('1409', 3, 10, 12, ['1459', '0489']),
        D('0203', 3, 12, 15, ['2292', '0380']),
        ...ss('c1', D('0313', 3, 10, 12, ['0080', '0294']), D('0194', 3, 10, 12, ['0430', '0241'])),
        D('0175', 3, 12, 15, ['0472', '0276'])
      ] }
    ]
  },
  {
    key: 'strength5x5', goal: 'strength', level: 'returning',
    name: 'Strength 5 × 5',
    summary: 'Squat every session plus the big barbell lifts in sets of 5, with weight added every time you complete all the reps.',
    evidence: 'Heavy sets of about 5 reps build maximal strength better than light loads, while muscle growth is similar across loads (load meta-analysis). The weight goes up whenever you complete all the reps: progressive overload, the principle ACSM puts at the base of any strength program.',
    refs: [REF.load, REF.acsm],
    week: { 1: 'a', 3: 'b', 5: 'c' },
    routines: [
      { key: 'a', name: 'Full body A', emoji: 'barbell', ex: [
        L('0043', 5, 5, ['0770', '0042']),
        L('0025', 5, 5, ['0748', '0289']),
        L('0027', 5, 5, ['0293', '1350']),
        D('0203', 3, 12, 15, ['2292']),
        H('2135', 3, 45, ['0276'])
      ] },
      { key: 'b', name: 'Full body B', emoji: 'figureStrength', ex: [
        L('0043', 5, 5, ['0770', '0042']),
        L('0091', 5, 5, ['0426', '0766']),
        L('0032', 3, 5, ['0811']),
        D('2330', 3, 6, 8, ['0652', '0579']),
        D('0472', 3, 8, 12, ['0175'])
      ] },
      { key: 'c', name: 'Full body C', emoji: 'kettlebell', ex: [
        L('0043', 5, 5, ['0770', '0042']),
        L('0025', 5, 5, ['0748', '0289']),
        D('0085', 3, 6, 8, ['1459']),
        D('0292', 3, 8, 10, ['0861', '1350']),
        D('0060', 3, 8, 10, ['0814', '0241'])
      ] }
    ]
  },
  {
    key: 'upperlower4', goal: 'muscle', level: 'returning',
    name: 'Upper / lower hypertrophy',
    summary: 'Four sessions with every muscle trained twice a week: heavy compounds first, higher-rep work after.',
    evidence: 'Weekly sets are one of the main levers for growth: in the volume meta-analysis more sets per muscle went with more growth. Sets end 1–2 reps short of failure: a 2023 meta-analysis found only a trivial extra benefit from going all the way to failure.',
    refs: [REF.volume, REF.failure, REF.freq],
    week: { 1: 'a', 2: 'b', 4: 'c', 5: 'd' },
    routines: [
      { key: 'a', name: 'Upper A', emoji: 'arm', ex: [
        D('0025', 4, 6, 8, ['0289', '0748']),
        D('0027', 4, 6, 10, ['0293', '1350']),
        D('0405', 3, 8, 12, ['0603', '0091']),
        D('2330', 3, 8, 12, ['0579', '0017']),
        D('0334', 3, 12, 15, ['0178']),
        ...ss('a1', D('0447', 3, 8, 12, ['0031', '0294']), D('0241', 3, 10, 12, ['0194']))
      ] },
      { key: 'b', name: 'Lower A', emoji: 'legs', ex: [
        D('0043', 4, 6, 8, ['0770', '0743']),
        D('0085', 3, 8, 10, ['1459']),
        D('0739', 3, 10, 12, ['2287', '0760']),
        D('0599', 3, 10, 12, ['0586']),
        D('0605', 4, 10, 15, ['0738', '0594']),
        D('0175', 3, 12, 15, ['0472'])
      ] },
      { key: 'c', name: 'Upper B', emoji: 'pullup', ex: [
        D('0652', 4, 6, 10, ['2330', '0017', '0579']),
        D('0314', 4, 8, 10, ['0047', '0577']),
        D('0861', 3, 10, 12, ['1350', '0292']),
        D('0251', 3, 8, 12, ['0577', '0289']),
        D('0203', 3, 12, 15, ['2292', '0380']),
        ...ss('c1', D('0313', 3, 10, 12, ['0080']), D('0194', 3, 10, 12, ['0430']))
      ] },
      { key: 'd', name: 'Lower B', emoji: 'kettlebell', ex: [
        D('0032', 3, 4, 6, ['0811']),
        D('0410', 3, 8, 10, ['0336', '0431']),
        D('0585', 3, 12, 15),
        D('0586', 3, 10, 12, ['0599']),
        D('1409', 3, 8, 12, ['1459']),
        D('0594', 3, 12, 15, ['1379'])
      ] }
    ]
  },
  {
    key: 'ppl6', goal: 'muscle', level: 'regular',
    name: 'Push / pull / legs ×2',
    summary: 'Six days for experienced lifters: every muscle twice a week with high weekly volume.',
    evidence: 'In trained men, more weekly sets produced more muscle growth while strength gains were similar (Schoenfeld et al., 2019). Splitting the week by movement fits that volume into sessions of about an hour.',
    refs: [REF.trained, REF.freq],
    week: { 1: 'a', 2: 'b', 3: 'c', 4: 'd', 5: 'e', 6: 'f' },
    routines: [
      { key: 'a', name: 'Push', emoji: 'figureStrength', ex: [
        D('0025', 4, 5, 8, ['0289', '0748']),
        D('0405', 3, 8, 10, ['0603', '0091']),
        D('0314', 3, 8, 12, ['0047', '0577']),
        D('0334', 4, 12, 15, ['0178']),
        D('0241', 3, 10, 12, ['0814']),
        D('0194', 3, 10, 12, ['0430'])
      ] },
      { key: 'b', name: 'Pull', emoji: 'pullup', ex: [
        D('0027', 4, 6, 8, ['0293', '1350']),
        D('0652', 3, 6, 10, ['2330', '0017']),
        D('0861', 3, 10, 12, ['1350']),
        D('0203', 3, 12, 15, ['2292']),
        D('0447', 3, 8, 12, ['0031']),
        D('0313', 3, 10, 12, ['0165'])
      ] },
      { key: 'c', name: 'Legs', emoji: 'legs', ex: [
        D('0043', 4, 5, 8, ['0770', '0743']),
        D('0085', 3, 8, 10, ['1459']),
        D('0739', 3, 10, 12, ['2287']),
        D('0599', 3, 10, 12, ['0586']),
        D('0605', 4, 10, 15, ['0738'])
      ] },
      { key: 'd', name: 'Push B', emoji: 'dumbbell', ex: [
        D('0091', 4, 5, 8, ['0426', '0766']),
        D('0047', 3, 6, 10, ['0314', '0748']),
        D('0577', 3, 10, 12, ['0251', '0289']),
        D('0178', 4, 12, 15, ['0334']),
        D('0814', 3, 8, 12, ['0019', '0241']),
        D('0060', 3, 10, 12, ['0430'])
      ] },
      { key: 'e', name: 'Pull B', emoji: 'barbell', ex: [
        D('2330', 4, 8, 12, ['0579', '0652']),
        D('0292', 3, 8, 12, ['1350', '0293']),
        D('0238', 3, 12, 15),
        D('2292', 3, 12, 15, ['0380', '0203']),
        D('0031', 3, 8, 12, ['0447']),
        D('0080', 3, 10, 12, ['0429'])
      ] },
      { key: 'f', name: 'Legs B', emoji: 'kettlebell', ex: [
        D('0032', 3, 4, 6, ['0811']),
        D('0410', 3, 8, 10, ['0336', '0431']),
        D('0585', 3, 12, 15),
        D('0586', 3, 10, 12, ['0599']),
        D('0594', 4, 12, 15, ['1379']),
        D('0472', 3, 10, 15, ['0175'])
      ] }
    ]
  },
  {
    key: 'fatloss3', goal: 'fatloss', level: 'new',
    name: 'Fat loss: weights + cardio',
    summary: 'Three full-body sessions with supersets and a cardio finisher. Walk on the other days.',
    evidence: 'Fat loss comes from an energy deficit: diet does most of the work, and activity adds to it and helps keep the weight off. ACSM reports that under 150 minutes of activity a week does little for weight loss and that more minutes bring more loss, so add walks on rest days. Weights add little to the loss itself, but may help you keep muscle and lose more fat.',
    refs: [REF.weightloss, REF.who],
    week: { 1: 'a', 3: 'b', 5: 'c' },
    routines: [
      { key: 'a', name: 'Full body A', emoji: 'figureStrength', ex: [
        D('1760', 3, 10, 12, ['0739', '0413']),
        ...ss('a1', D('0289', 3, 10, 12, ['0577', '0662']), D('0292', 3, 10, 12, ['0861', '1350'])),
        ...ss('a2', D('1459', 3, 10, 12, ['0599']), D('0334', 3, 12, 15, ['0178'])),
        K('2138', 12, 20, ['3666', '0685'])
      ] },
      { key: 'b', name: 'Full body B', emoji: 'kettlebell', ex: [
        D('0739', 3, 10, 12, ['2287', '1760']),
        ...ss('b1', D('2330', 3, 10, 12, ['0579']), D('0405', 3, 10, 12, ['0603'])),
        ...ss('b2', D('1460', 3, 10, 12, ['0336', '0431']), D('0276', 3, 10, 12, ['0274'])),
        K('3666', 15, 5, ['2138'])
      ] },
      { key: 'c', name: 'Full body C', emoji: 'dumbbell', ex: [
        D('0300', 3, 8, 10, ['0811', '1459']),
        ...ss('c1', D('0314', 3, 10, 12, ['0577']), D('0861', 3, 10, 12, ['1350'])),
        ...ss('c2', D('0549', 3, 12, 15, ['1409']), H('2135', 3, 30, ['0276'])),
        K('2138', 12, 20, ['3666', '0685'])
      ] }
    ]
  },
  {
    key: 'minimal2', goal: 'general', level: 'new',
    name: 'Minimal effective dose',
    summary: 'Two short sessions built on supersets: little time, and still enough to build strength and muscle.',
    evidence: 'A review of time-efficient training recommends multi-joint exercises through a full range of motion, at least 4 weekly sets per muscle at 6–15 reps, and supersets, which roughly halve session time for the same volume.',
    refs: [REF.time],
    week: { 1: 'a', 4: 'b' },
    routines: [
      { key: 'a', name: 'Full body A', emoji: 'figureStrength', ex: [
        D('0739', 3, 8, 12, ['1760', '2287']),
        ...ss('a1', D('0577', 3, 8, 12, ['0289']), D('2330', 3, 8, 12, ['0579'])),
        ...ss('a2', D('1459', 2, 8, 12, ['0599']), D('0405', 2, 8, 12, ['0603']))
      ] },
      { key: 'b', name: 'Full body B', emoji: 'barbell', ex: [
        D('0410', 3, 8, 10, ['0431', '0336']),
        ...ss('b1', D('0314', 3, 8, 12, ['0577']), D('0861', 3, 8, 12, ['1350'])),
        ...ss('b2', D('0599', 2, 10, 12, ['0586']), H('2135', 2, 45, ['0276']))
      ] }
    ]
  },
  {
    key: 'homedb3', goal: 'general', level: 'new',
    name: 'Home: dumbbells only',
    summary: 'Three full-body sessions with a pair of adjustable dumbbells and a bench.',
    evidence: 'Muscle growth is similar across a wide range of loads when sets end close to failure, so dumbbells are enough: when the weights run out, use the top of the rep range and stop 1–2 reps short of failure.',
    refs: [REF.load, REF.failure],
    week: { 1: 'a', 3: 'b', 5: 'c' },
    routines: [
      { key: 'a', name: 'Full body A', emoji: 'dumbbell', ex: [
        D('1760', 3, 10, 15, ['0413']),
        D('0289', 3, 8, 12, ['0662']),
        D('0292', 3, 8, 12, ['0293']),
        D('1459', 3, 10, 12, ['1757']),
        D('0334', 2, 12, 15),
        D('0276', 2, 10, 12, ['0274'])
      ] },
      { key: 'b', name: 'Full body B', emoji: 'figureStrength', ex: [
        D('0410', 3, 8, 12, ['0336', '0431']),
        D('0426', 3, 8, 12, ['0405']),
        D('0293', 3, 10, 12, ['0292']),
        D('1757', 3, 8, 10, ['1459']),
        D('0662', 3, 8, 15, ['0493']),
        D('0313', 2, 10, 12, ['0294'])
      ] },
      { key: 'c', name: 'Full body C', emoji: 'arm', ex: [
        D('0336', 3, 10, 12, ['0431', '0410']),
        D('0314', 3, 8, 12, ['0662']),
        D('2292', 3, 12, 15, ['0380']),
        D('0300', 3, 8, 12, ['1459']),
        D('0430', 2, 10, 12, ['0129']),
        D('1379', 3, 12, 15)
      ] }
    ]
  },
  {
    key: 'endurance3', goal: 'endurance', level: 'new',
    name: 'Muscular endurance circuit',
    summary: 'Three sessions of paired exercises at 15–20 reps with short rests, finished with steady cardio.',
    evidence: 'For local muscular endurance ACSM recommends light to moderate loads lifted for many reps with short rests. The cardio at the end counts toward the 150–300 weekly minutes of moderate activity the WHO recommends.',
    refs: [REF.acsm, REF.who],
    week: { 1: 'a', 3: 'b', 5: 'c' },
    routines: [
      { key: 'a', name: 'Full body A', emoji: 'figureStrength', ex: [
        ...ss('a1', D('1760', 3, 15, 20, ['0739']), D('0662', 3, 10, 20, ['0493'])),
        ...ss('a2', D('0861', 3, 15, 20, ['1350']), D('0405', 3, 12, 15, ['0603'])),
        ...ss('a3', D('0549', 3, 15, 20, ['1409']), D('0276', 3, 12, 15)),
        K('2138', 15, 20, ['3666', '0685'])
      ] },
      { key: 'b', name: 'Full body B', emoji: 'kettlebell', ex: [
        ...ss('b1', D('0739', 3, 15, 20, ['2287']), D('2330', 3, 15, 20, ['0579'])),
        ...ss('b2', D('1460', 3, 12, 15, ['0336']), D('0289', 3, 15, 20, ['0577'])),
        ...ss('b3', D('0599', 3, 15, 20, ['0586']), D('0175', 3, 15, 20, ['0274'])),
        K('3666', 15, 5, ['2138'])
      ] },
      { key: 'c', name: 'Full body C', emoji: 'dumbbell', ex: [
        ...ss('c1', D('0431', 3, 12, 15, ['0336']), D('0314', 3, 15, 20, ['0577'])),
        ...ss('c2', D('0293', 3, 15, 20, ['0861']), D('0334', 3, 15, 20, ['0178'])),
        ...ss('c3', D('1459', 3, 15, 20, ['0599']), D('0472', 3, 10, 15, ['0175'])),
        K('2138', 15, 20, ['3666', '0685'])
      ] }
    ]
  }
]

export const programByKey = key => PROGRAMS.find(p => p.key === key) || null

/** Days a week the program trains. */
export const daysOf = p => Object.keys(p.week).length

/** The program as a plan file, ready for parsePlan → mergePlan. Names are translated now. */
export function programToPlanFile(p) {
  return {
    opengym_plan: 1,
    name: t(p.name),
    week: Object.fromEntries(Object.entries(p.week).map(([d, k]) => [d, 'p-' + k])),
    customEx: [],
    routines: p.routines.map(r => ({
      id: 'p-' + r.key,
      name: t(r.name),
      emoji: r.emoji,
      ex: r.ex.map(e => {
        const rest = e.rest || suggestedRest(e)
        return { ...e, ...(rest ? { rest } : {}), ...(e.alt ? { alt: [...e.alt] } : {}) }
      })
    }))
  }
}
