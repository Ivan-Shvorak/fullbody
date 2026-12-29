/* Базова програма і вправи. Змінене в самій апці (S.programs, S.exs) має перевагу над цим файлом.
   sets: підходи, reps: [мін, макс], rir: цільовий запас повторів, rest: відпочинок (с), inc: крок ваги (кг)
   perHand: вага однієї гантелі; bw: власна вага, у полі ваги лише додаткове обтяження
   main: основна група м'язів (підхід рахується за 1), sup: допоміжні (за 0,5) */
window.MUSCLES = [
  ["chest", "Грудні"], ["lats", "Широкі (спина)"], ["upper", "Верх спини"], ["triceps", "Трицепс"], ["biceps", "Біцепс"],
  ["hams", "Біцепс стегна"], ["quads", "Стегна"], ["glutes", "Сідниці"], ["calves", "Литки"],
  ["front", "Передня дельта"], ["side", "Середня дельта"], ["rear", "Задня дельта"], ["abs", "Прес"]
];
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
  bench:      { name: "Жим лежачи", icon: "barbell", sets: 4, reps: [4, 6], rir: 3, rest: 180, inc: 2.5, main: "chest", sup: ["triceps", "front"] },
  pushdown:   { name: "Трицепс на блоці", icon: "cable", sets: 4, reps: [10, 15], rir: 3, rest: 90, inc: 2.5, main: "triceps", sup: [] },
  inclineDb:  { name: "Жим гантель на похилій лавці", hint: "45°", icon: "dumbbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2, perHand: true, main: "chest", sup: ["triceps", "front"] },
  dbPress:    { name: "Жим гантель сидячи", icon: "dumbbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2, perHand: true, main: "front", sup: ["triceps", "side"] },
  cableCross: { name: "Арбалет на блоці", icon: "cable", sets: 4, reps: [12, 20], rir: 3, rest: 90, inc: 2.5, main: "rear", sup: ["upper"] },
  lateral:    { name: "Махи в сторони", icon: "dumbbell", sets: 4, reps: [12, 20], rir: 3, rest: 90, inc: 1, perHand: true, main: "side", sup: [] },
  squat:      { name: "Присідання", icon: "barbell", sets: 4, reps: [6, 10], rir: 3, rest: 180, inc: 2.5, main: "quads", sup: ["glutes"] },
  legPress:   { name: "Жим ногами", icon: "machine", sets: 4, reps: [10, 15], rir: 3, rest: 120, inc: 5, main: "quads", sup: ["glutes"] },
  legCurl:    { name: "Згинання ніг", icon: "machine", sets: 4, reps: [10, 15], rir: 3, rest: 90, inc: 2.5, main: "hams", sup: [] },
  gluteBridge: { name: "Сідничний міст", icon: "barbell", sets: 4, reps: [8, 12], rir: 3, rest: 120, inc: 2.5, main: "glutes", sup: ["hams"] },
  deadlift:   { name: "Станова тяга", icon: "barbell", sets: 4, reps: [4, 6], rir: 3, rest: 180, inc: 2.5, main: "glutes", sup: ["hams", "quads", "upper"] },
  pullup:     { name: "Підтягування", icon: "pullup", sets: 4, reps: [6, 12], rir: 3, rest: 120, inc: 2.5, bw: true, main: "lats", sup: ["biceps", "upper"] },
  dbCurl:     { name: "Підйом гантель на біцепс", icon: "dumbbell", sets: 4, reps: [8, 12], rir: 3, rest: 90, inc: 1, perHand: true, main: "biceps", sup: [] },
  rdl:        { name: "Мертва тяга", icon: "barbell", sets: 3, reps: [8, 12], rir: 3, rest: 120, inc: 2.5, main: "hams", sup: ["glutes"] },
  row:        { name: "Тяга горизонтальна", icon: "cable", sets: 3, reps: [8, 12], rir: 3, rest: 120, inc: 2.5, main: "upper", sup: ["lats", "biceps", "rear"] },
  calfRaise:  { name: "Підйом на литки", icon: "machine", sets: 4, reps: [10, 15], rir: 3, rest: 90, inc: 5, main: "calves", sup: [] },
  crunch:     { name: "Скручування на блоці", icon: "cable", sets: 4, reps: [10, 15], rir: 3, rest: 90, inc: 2.5, main: "abs", sup: [] }
};
