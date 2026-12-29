/* Базова програма і вправи. Змінене в самій апці (S.programs, S.exs) має перевагу над цим файлом.
   sets: підходи, reps: [мін, макс], rir: цільовий запас повторів, rest: відпочинок (с), inc: крок ваги (кг)
   perHand: вага однієї гантелі; bw: власна вага, у полі ваги лише додаткове обтяження */
window.PROGRAM = [
  { id: "A", name: "Тренування А", blocks: [
    { name: "Груди і трицепс", ex: ["bench", "pushdown", "inclineDb"] },
    { name: "Плечі", ex: ["dbPress", "cableCross", "lateral"] }
  ] },
  { id: "B", name: "Тренування Б", blocks: [
    { name: "Ноги", ex: ["squat", "legPress", "legCurl"] },
    { name: "Спина і біцепс", ex: ["deadlift", "pullup", "dbCurl", "rdl", "row"] }
  ] }
];

window.EX = {
  bench:      { name: "Жим лежачи", icon: "barbell", sets: 4, reps: [4, 6], rir: 3, rest: 180, inc: 2.5 },
  pushdown:   { name: "Трицепс на блоці", icon: "cable", sets: 4, reps: [10, 15], rir: 3, rest: 90, inc: 2.5 },
  inclineDb:  { name: "Жим гантель на похилій лавці", hint: "45°", icon: "dumbbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2, perHand: true },
  dbPress:    { name: "Жим гантель сидячи", icon: "dumbbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2, perHand: true },
  cableCross: { name: "Арбалет на блоці", icon: "cable", sets: 4, reps: [12, 20], rir: 3, rest: 90, inc: 2.5 },
  lateral:    { name: "Махи в сторони", icon: "dumbbell", sets: 4, reps: [12, 20], rir: 3, rest: 90, inc: 1, perHand: true },
  squat:      { name: "Присідання", icon: "barbell", sets: 4, reps: [6, 10], rir: 3, rest: 180, inc: 2.5 },
  legPress:   { name: "Жим ногами", icon: "machine", sets: 4, reps: [10, 15], rir: 3, rest: 120, inc: 5 },
  legCurl:    { name: "Згинання ніг", icon: "machine", sets: 4, reps: [10, 15], rir: 3, rest: 90, inc: 2.5 },
  gluteBridge: { name: "Сідничний міст", icon: "barbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2.5 },
  deadlift:   { name: "Станова тяга", icon: "barbell", sets: 4, reps: [4, 6], rir: 3, rest: 180, inc: 2.5 },
  pullup:     { name: "Підтягування", icon: "pullup", sets: 4, reps: [6, 12], rir: 3, rest: 120, inc: 2.5, bw: true },
  dbCurl:     { name: "Підйом гантель на біцепс", icon: "dumbbell", sets: 4, reps: [8, 12], rir: 3, rest: 90, inc: 1, perHand: true },
  rdl:        { name: "Мертва тяга", icon: "barbell", sets: 3, reps: [8, 12], rir: 3, rest: 120, inc: 2.5 },
  row:        { name: "Тяга горизонтальна", icon: "cable", sets: 3, reps: [8, 12], rir: 3, rest: 120, inc: 2.5 }
};
