const pick = (items) => items[Math.floor(Math.random() * items.length)];
const int = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const shuffled = (items) => [...items].sort(() => Math.random() - 0.5);

function subscriptBase(n) {
  const map = { "2": "₂", "8": "₈", "10": "₁₀", "16": "₁₆" };
  return String(n).split("").map((c) => map[c] || c).join("");
}

function toBase(n, base) {
  return Number(n).toString(base).toUpperCase();
}

function escapeHtmlPrompt(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------- Task 1 ----------
const WORDS_BY_LENGTH = {
  3: ["кот", "дом", "лес", "мяч", "сок", "шар", "нос", "рот", "суп", "рис"],
  4: ["река", "снег", "лист", "мост", "стол", "хлеб", "парк", "утро", "путь", "кран"],
  5: ["книга", "школа", "город", "лимон", "берег", "ветер", "кабан", "песок", "птица", "трава"],
  6: ["яблоко", "голубь", "малина", "курица", "огурец", "персик", "камень", "фонарь", "печать", "ландыш"],
  7: ["капуста", "груша", "самовар", "комната", "учебник", "тетрадь", "лампада", "морковь", "солнце", "автобус"],
  8: ["черника", "ежевика", "клубника", "ромашка", "учитель", "карандаш", "воробей", "самолёт", "картина", "телефон"],
  9: ["апельсин", "календарь", "компьютер", "блокнотик", "мандарин", "крокодил", "настолье", "пластилин", "скворечник", "черёмуха"],
  10: ["смородина", "фломастер", "велосипед", "фотоаппарат", "настольник", "радиоприём", "телескопик", "шоколадка", "картонная", "подсолнух"],
  11: ["клубничный", "абрикосовый", "пластиковый", "рисовальная", "персиковый", "лимонадный", "карандашик", "библиотека", "настольный", "акварельный"],
};

function generateTask1() {
  const availableLengths = Object.keys(WORDS_BY_LENGTH).map(Number).sort((a, b) => a - b);
  const count = int(7, 8);
  const chosenLengths = shuffled(availableLengths).slice(0, count).sort((a, b) => a - b);
  const words = chosenLengths.map((len) => pick(WORDS_BY_LENGTH[len]));

  const displayWords = shuffled(words);
  const removed = pick(words);
  const removedChars = removed.length + 2; // слово + ", "
  const bytesSaved = removedChars * 2; // Unicode 16 bit = 2 bytes
  const bitsSaved = bytesSaved * 8;
  const askBits = Math.random() < 0.5;
  const savedText = askBits ? `${bitsSaved} бит` : `${bytesSaved} байт`;
  const textList = displayWords.join(", ");

  const hintStep1 = askBits
    ? `1) Переведи биты в байты: ${bitsSaved} бит / 8 = ${bytesSaved} байт.`
    : `1) Возьми разницу в байтах: ${bytesSaved} байт.`;
  const hint = `${hintStep1}<br>2) В Unicode каждый символ = 2 байта, значит удалили ${bytesSaved} / 2 = ${removedChars} символов.<br>3) Из них 2 символа — запятая и пробел, значит в слове ${removedChars} − 2 = ${removed.length} букв. Найди в списке слово этой длины (оно единственное).`;

  return {
    number: 1,
    title: "Кодирование текстовой информации",
    prompt: `В кодировке Unicode каждый символ кодируется 16 битами.<br>Ученица написала текст (в нём нет лишних пробелов):<br><br>«Слова: ${escapeHtmlPrompt(textList)}».<br><br>Ученица удалила из списка одно слово, а также лишние запятую и пробел — два пробела не должны идти подряд.<br>При этом размер нового предложения в данной кодировке оказался на <b>${savedText}</b> меньше, чем размер исходного предложения. Напишите в ответе удалённое слово.`,
    answer: removed,
    answerType: "text",
    hint,
  };
}


// ---------- Task 2 ----------
function generateTask2() {
  const codeSets = [
    [
      { l: "А", c: ".-" },
      { l: "В", c: "-.." },
      { l: "Д", c: "...-" },
      { l: "О", c: "-" },
      { l: "Р", c: "..-" },
    ],
    [
      { l: "К", c: ".-" },
      { l: "Л", c: "-.." },
      { l: "М", c: "..-" },
      { l: "Н", c: "...-" },
      { l: "О", c: "-" },
    ],
    [
      { l: "А", c: "-" },
      { l: "Г", c: ".-" },
      { l: "И", c: "-.." },
      { l: "Н", c: "..-" },
      { l: "Р", c: "...-" },
    ],
    [
      { l: "Е", c: "." },
      { l: "К", c: "-." },
      { l: "Л", c: "..-" },
      { l: "М", c: "--" },
      { l: "О", c: "---" },
    ],
  ];
  const letters = shuffled(pick(codeSets));
  const wordLen = int(4, 6);
  const wordArr = Array.from({ length: wordLen }, () => pick(letters).l);
  const codeByL = Object.fromEntries(letters.map((x) => [x.l, x.c]));
  const encoded = wordArr.map((l) => codeByL[l]).join("");

  const table = `<table class="code-table"><thead><tr>${letters
    .map((x) => `<th>${escapeHtmlPrompt(x.l)}</th>`)
    .join("")}</tr></thead><tbody><tr>${letters
    .map((x) => `<td>${escapeHtmlPrompt(x.c)}</td>`)
    .join("")}</tr></tbody></table>`;
  const displayEncoded = encoded.split("").join(" ");

  return {
    number: 2,
    title: "Декодирование сообщения",
    prompt: `От разведчика была получена радиограмма:<br><div class="cipher-box">${escapeHtmlPrompt(displayEncoded)}</div><br>В этой радиограмме содержится последовательность букв, в которой встречаются только буквы из таблицы. Разделители букв были утрачены.<br>${table}<br>Расшифруйте радиограмму. Запишите в ответе расшифрованную последовательность букв.`,
    answer: wordArr.join(""),
    answerType: "text",
    hint: "1) Иди по сигналу слева направо и подбирай код из таблицы, который совпадает с началом оставшейся строки.<br>2) Когда нашёл букву — запиши её и убери использованные символы.<br>3) Повторяй, пока строка не закончится. Проверь, что каждая буква есть в таблице.",
  };
}

// ---------- Task 3 ----------
function generateTask3() {
  for (let tries = 0; tries < 300; tries += 1) {
    const A = int(2, 6);
    const C = int(1, 5);
    const B = C + int(1, 4);
    let ans = null;
    for (let x = 1; x <= 200; x += 1) {
      const expr = (x > A) || !((x < B) && (x > C));
      if (!expr) { ans = x; break; }
    }
    if (ans !== null && ans <= 20) {
      return {
        number: 3,
        title: "Истинность логического выражения",
        prompt: `Напишите наименьшее натуральное число <i>x</i>, для которого ложно высказывание:<br><code>(x &gt; ${A}) ИЛИ НЕ ((x &lt; ${B}) И (x &gt; ${C}))</code>.`,
        answer: String(ans),
        answerType: "number",
        hint: "1) «Ложно» для ИЛИ значит: обе части ложны.<br>2) Первая часть ложна, когда x ≤ " + A + ". Вторая «НЕ(...)» ложна, когда скобка истинна.<br>3) Скобка истинна, когда x < " + B + " И x > " + C + ". Найди наименьшее натуральное x, подходящее всем условиям.",
      };
    }
  }
  return {
    number: 3,
    title: "Истинность логического выражения",
    prompt: `Напишите наименьшее натуральное число <i>x</i>, для которого ложно высказывание:<br><code>(x &gt; 3) ИЛИ НЕ ((x &lt; 4) И (x &gt; 2))</code>.`,
    answer: "3",
    answerType: "number",
    hint: "1) «Ложно» для ИЛИ значит: обе части ложны.<br>2) Первая часть ложна, когда x ≤ 3. Вторая «НЕ(...)» ложна, когда скобка истинна.<br>3) Скобка истинна, когда x < 4 И x > 2. Найди наименьшее натуральное x, подходящее всем условиям.",
  };
}

// ---------- Task 4 ----------
function shortestPath(graph, start, end) {
  const n = graph.length;
  const dist = Array(n).fill(Infinity);
  const used = Array(n).fill(false);
  dist[start] = 0;
  for (let k = 0; k < n; k += 1) {
    let v = -1;
    for (let i = 0; i < n; i += 1) if (!used[i] && (v === -1 || dist[i] < dist[v])) v = i;
    if (v === -1 || dist[v] === Infinity) break;
    used[v] = true;
    for (let to = 0; to < n; to += 1) {
      const w = graph[v][to];
      if (w != null && dist[v] + w < dist[to]) dist[to] = dist[v] + w;
    }
  }
  return dist[end];
}

function generateTask4() {
  const names = ["A", "B", "C", "D", "E"];
  const endIdx = 4;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const g = Array.from({ length: 5 }, () => Array(5).fill(null));
    for (let i = 0; i < 5; i += 1) g[i][i] = 0;
    for (let i = 1; i < 5; i += 1) {
      const p = int(0, i - 1);
      const w = int(1, 8);
      g[i][p] = w; g[p][i] = w;
    }
    for (let i = 0; i < 5; i += 1) {
      for (let j = i + 1; j < 5; j += 1) {
        if (g[i][j] == null && Math.random() < 0.45) {
          const w = int(1, 10);
          g[i][j] = w; g[j][i] = w;
        }
      }
    }
    const ans = shortestPath(g, 0, endIdx);
    if (!Number.isFinite(ans) || ans <= 0) continue;
    const table = `<div class="table-scroll"><table class="data-table"><thead><tr><th></th>${names.map((n) => `<th>${n}</th>`).join("")}</tr></thead><tbody>${names.map((r, i) => `<tr><th>${r}</th>${names.map((_, j) => `<td>${g[i][j] == null ? "" : g[i][j]}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    return {
      number: 4,
      title: "Кратчайший путь в графе",
      prompt: `Между населёнными пунктами A, B, C, D, E построены дороги, протяжённость которых (в километрах) приведена в таблице.<br>${table}<br>Определите длину кратчайшего пути между пунктами A и E. Передвигаться можно только по дорогам, протяжённость которых указана в таблице. Каждый пункт можно посетить только один раз.`,
      answer: String(ans),
      answerType: "number",
      hint: "1) Выпиши все возможные пути из A в E, двигаясь только по указанным дорогам.<br>2) Для каждого пути сложи длины дорог.<br>3) Выбери путь с наименьшей суммой.",
    };
  }
  throw new Error("Task4 generation failed");
}

// ---------- Task 6 ----------
function generateTask6() {
  for (let tries = 0; tries < 400; tries += 1) {
    const useOr = Math.random() < 0.5;
    const Tconst = int(8, 14);
    const pairs = Array.from({ length: 9 }, () => [int(-12, 15), int(-12, 15)]);
    const evalProg = (A, s, t) => useOr ? ((s > A) || (t > Tconst)) : ((s < A) && (t < Tconst));
    const targetNo = int(3, 7);
    let candidates = [];
    for (let A = -20; A <= 20; A += 1) {
      let noCount = 0;
      for (const [s, t] of pairs) if (!evalProg(A, s, t)) noCount += 1;
      if (noCount === targetNo) candidates.push(A);
    }
    if (!candidates.length) continue;
    const ans = Math.max(...candidates);
    const condPy = useOr ? `(s > A) or (t > ${Tconst})` : `(s < A) and (t < ${Tconst})`;
    const condPas = useOr ? `(s > A) or (t > ${Tconst})` : `(s < A) and (t < ${Tconst})`;
    const condAlg = useOr ? `(s > A) или (t > ${Tconst})` : `(s < A) и (t < ${Tconst})`;
    const pairsText = pairs.map(([s, t]) => `(${s}, ${t})`).join("; ");
    const code =
`<pre class="python-code">алг
нач
  цел s, t, A
  ввод s
  ввод t
  ввод A
  если ${condAlg}
    то вывод "YES"
    иначе вывод "NO"
  все
кон

var s, t, A: integer;
begin
  readln(s); readln(t); readln(A);
  if ${condPas} then
    writeln("YES")
  else
    writeln("NO")
end.

s = int(input())
t = int(input())
A = int(input())
if ${condPy}:
    print("YES")
else:
    print("NO")</pre>`;
    return {
      number: 6,
      title: "Условный оператор",
      prompt: `Была написана программа, приведённая ниже на трёх языках программирования.<br>${code}<br>Было проведено 9 запусков программы, при которых в качестве значений переменных <i>s</i> и <i>t</i> вводились следующие пары чисел:<br><code class="sequence">${escapeHtmlPrompt(pairsText)}</code><br><br>Укажите наибольшее целое значение параметра <i>A</i>, при котором для указанных входных данных программа напечатает «NO» ровно <b>${targetNo}</b> раз.`,
      answer: String(ans),
      answerType: "number",
      hint: "1) Определи условие: при каком сравнении с A программа печатает YES/NO.<br>2) Для каждой пары (s,t) выясни, при каких A будет NO.<br>3) Подбери наибольшее целое A, чтобы NO получилось ровно нужное число раз.",
    };
  }
  return {
    number: 6,
    title: "Условный оператор",
    prompt: `Была написана программа.<br><pre class="python-code">s = int(input())
t = int(input())
A = int(input())
if (s > A) or (t > 12):
    print("YES")
else:
    print("NO")</pre>Было проведено 9 запусков: (13, 2); (11, 12); (-12, 12); (2, -2); (-10, -10); (6, -5); (2, 8); (9, 10); (1, 13).<br><br>Укажите наибольшее целое значение параметра <i>A</i>, при котором программа напечатает «NO» ровно 5 раз.`,
    answer: "2",
    answerType: "number",
    hint: "1) NO бывает, когда условие ложно: (s > A) ложно И (t > 12) ложно.<br>2) Для каждой пары проверь t>12 и определи, при каких A будет s>A ложно.<br>3) Найди наибольшее целое A, дающее ровно 5 раз NO.",
  };
}

// ---------- Task 7 ----------
function generateTask7() {
  const protocol = pick(["https", "http", "ftp"]);
  const hostBase = pick(["school", "exam", "info", "oge", "study", "test"]);
  const tld = pick(["ru", "org", "edu"]);
  const server = `${hostBase}.${tld}`;
  const fileName = pick(["task", "data", "index", "result", "file", "work"]);
  const ext = pick(["txt", "pdf", "doc", "html", "jpg"]);
  const frags = shuffled([
    { k: "proto", t: protocol },
    { k: "slashes", t: "://" },
    { k: "host", t: hostBase },
    { k: "tld", t: "." + tld },
    { k: "slash", t: "/" },
    { k: "name", t: fileName },
    { k: "dotext", t: "." + ext },
  ]);
  const orderMap = Object.fromEntries(frags.map((f, i) => [f.k, i + 1]));
  const answerSeq = ["proto", "slashes", "host", "tld", "slash", "name", "dotext"].map((k) => orderMap[k]).join("");
  const list = `<ol class="fragment-list">${frags.map((f, i) => `<li><b>${i + 1})</b> <code>${escapeHtmlPrompt(f.t)}</code></li>`).join("")}</ol>`;
  return {
    number: 7,
    title: "Адрес файла в сети Интернет",
    prompt: `Доступ к файлу <b>${escapeHtmlPrompt(fileName)}.${escapeHtmlPrompt(ext)}</b>, находящемуся на сервере <b>${escapeHtmlPrompt(server)}</b>, осуществляется по протоколу <b>${escapeHtmlPrompt(protocol)}</b>. Фрагменты адреса файла закодированы цифрами от 1 до 7. Запишите последовательность этих цифр, кодирующую адрес указанного файла в сети Интернет.<br>${list}`,
    answer: answerSeq,
    answerType: "text",
    hint: "1) Собери адрес по шаблону: протокол + :// + сервер + / + имя файла + .расширение.<br>2) Найди номер каждого фрагмента в списке.<br>3) Запиши номера в порядке сборки адреса (без пробелов).",
  };
}

// ---------- Task 8 ----------
function generateTask8() {
  for (let tries = 0; tries < 300; tries += 1) {
    const dzs = int(600, 1200); // D&(Z|S)
    const dz = int(300, dzs - 100); // D&Z
    const dzAndS = int(50, Math.min(dz - 30, 250)); // D&Z&S
    const ds = dzs - dz + dzAndS; // D&S
    if (ds <= 0 || ds > 2000) continue;
    const names = pick([
      ["Динамо", "Зенит", "Спартак"],
      ["ЦСКА", "Локомотив", "Торпедо"],
      ["Сокол", "Орёл", "Беркут"],
      ["Волга", "Нева", "Ока"],
    ]);
    const [A, B, C] = names;
    const rows = [
      [`${A} & (${B} | ${C})`, dzs],
      [`${A} & ${B}`, dz],
      [`${A} & ${B} & ${C}`, dzAndS],
    ];
    const table = `<div class="table-scroll"><table class="data-table"><thead><tr><th>Запрос</th><th>Найдено страниц (в тысячах)</th></tr></thead><tbody>${rows.map(([q, v]) => `<tr><td><code>${escapeHtmlPrompt(q)}</code></td><td>${v}</td></tr>`).join("")}</tbody></table></div>`;
    return {
      number: 8,
      title: "Запросы в поисковой системе",
      prompt: `В языке запросов поискового сервера для обозначения логической операции «ИЛИ» используется символ «|», а для обозначения логической операции «И» — символ «&amp;».<br>В таблице приведены запросы и количество найденных по ним страниц некоторого сегмента сети Интернет.<br>${table}<br>Какое количество страниц (в тысячах) будет найдено по запросу <code>${escapeHtmlPrompt(A)} &amp; ${escapeHtmlPrompt(C)}</code>?<br>Считается, что все запросы выполнялись практически одновременно, так что набор страниц, содержащих все искомые слова, не изменялся за время выполнения запросов.`,
      answer: String(ds),
      answerType: "number",
      hint: "1) Используй формулу кругов Эйлера: N(A&(B|C)) = N(A&B) + N(A&C) − N(A&B&C).<br>2) Подставь известные значения из таблицы.<br>3) Вырази N(A&C) и посчитай.",
    };
  }
  return {
    number: 8,
    title: "Запросы в поисковой системе",
    prompt: `В языке запросов поискового сервера для обозначения логической операции «ИЛИ» используется символ «|», а для обозначения логической операции «И» — символ «&amp;».<br><div class="table-scroll"><table class="data-table"><thead><tr><th>Запрос</th><th>Найдено страниц (в тысячах)</th></tr></thead><tbody><tr><td><code>Динамо &amp; (Зенит | Спартак)</code></td><td>840</td></tr><tr><td><code>Динамо &amp; Зенит</code></td><td>530</td></tr><tr><td><code>Динамо &amp; Зенит &amp; Спартак</code></td><td>130</td></tr></tbody></table></div>Какое количество страниц (в тысячах) будет найдено по запросу <code>Динамо &amp; Спартак</code>?`,
    answer: "440",
    answerType: "number",
    hint: "1) Формула: N(A&(B|C)) = N(A&B) + N(A&C) − N(A&B&C).<br>2) Подставь числа: 840 = 530 + N(A&C) − 130.<br>3) Найди N(A&C).",
  };
}

// ---------- Task 10 ----------
function generateTask10() {
  for (let tries = 0; tries < 400; tries += 1) {
    const bases = shuffled([2, 8, 16]).slice(0, 3);
    const nums = bases.map((b) => {
      const maxVal = b === 2 ? int(20, 63) : b === 8 ? int(20, 120) : int(20, 180);
      const val = int(10, maxVal);
      return { val, b, repr: toBase(val, b) };
    });
    const expr = nums.map((n) => `${n.repr}${subscriptBase(n.b)}`).join(" + ");
    const ans = nums.reduce((s, n) => s + n.val, 0);
    if (ans <= 0 || ans > 2000) continue;
    const reprs = nums.map((n) => n.repr);
    if (new Set(reprs).size !== reprs.length) continue;
    return {
      number: 10,
      title: "Системы счисления",
      prompt: `Среди приведённых ниже трёх чисел, записанных в различных системах счисления, найдите их сумму и запишите её в ответе в десятичной системе счисления. В ответе запишите только число, основание системы счисления указывать не нужно.<br><code class="sequence">${expr}</code>`,
      answer: String(ans),
      answerType: "number",
      hint: "1) Переведи каждое число в десятичную систему (умножай цифры на степени основания справа налево, начиная с 0).<br>2) Сложи полученные десятичные значения.<br>3) Запиши только сумму.",
    };
  }
  return {
    number: 10,
    title: "Системы счисления",
    prompt: `Среди приведённых ниже трёх чисел, записанных в различных системах счисления, найдите их сумму и запишите её в ответе в десятичной системе счисления.<br><code class="sequence">110111₂ + 1101₈ + 110₁₆</code>`,
    answer: "400",
    answerType: "number",
    hint: "1) Переведи каждое число в десятичную систему.<br>2) Сложи три десятичных числа.<br>3) Запиши только сумму.",
  };
}

export const ANSWER_COLUMNS = [1, 2, 3, 4, 6, 7, 8, 10];

export const TASK_META = {
  1: { number: 1, label: "№1 — Вес текста (Unicode)" },
  2: { number: 2, label: "№2 — Шифр/декодирование" },
  3: { number: 3, label: "№3 — Логические выражения" },
  4: { number: 4, label: "№4 — Графы/кратчайший путь" },
  6: { number: 6, label: "№6 — Условный оператор" },
  7: { number: 7, label: "№7 — Адрес в Интернете" },
  8: { number: 8, label: "№8 — Поисковые запросы" },
  10: { number: 10, label: "№10 — Системы счисления" },
};

export const factoryByNumber = {
  1: generateTask1,
  2: generateTask2,
  3: generateTask3,
  4: generateTask4,
  6: generateTask6,
  7: generateTask7,
  8: generateTask8,
  10: generateTask10,
};

const factories = [generateTask1, generateTask2, generateTask3, generateTask4, generateTask6, generateTask7, generateTask8, generateTask10];

export function createExam() {
  return factories.map((fn) => fn()).sort((a, b) => a.number - b.number);
}

export function createTopicPractice(taskNumber, count = 5) {
  const n = Number(taskNumber);
  const fn = factoryByNumber[n];
  if (!fn) throw new Error("Неизвестный номер задания.");
  const total = Math.min(10, Math.max(1, Number(count) || 5));
  return Array.from({ length: total }, (_, i) => {
    const q = fn();
    return { ...q, number: i + 1, sourceTask: n, title: `${q.title} (№${n})` };
  });
}

export function createMixedPractice(taskNumbers = [], countPerTask = 2) {
  const nums = (Array.isArray(taskNumbers) ? taskNumbers : [taskNumbers])
    .map((n) => Number(n))
    .filter((n) => factoryByNumber[n]);
  if (!nums.length) throw new Error("Выберите номера заданий.");
  const per = Math.min(5, Math.max(1, Number(countPerTask) || 2));
  const questions = [];
  for (const n of nums) {
    const fn = factoryByNumber[n];
    for (let i = 0; i < per; i += 1) {
      const q = fn();
      questions.push({ ...q, sourceTask: n, title: `${q.title} (№${n})` });
    }
  }
  return questions.slice(0, 15).map((q, i) => ({ ...q, number: i + 1 }));
}

function normalizeText(s) {
  return String(s ?? "")
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е")
    .replace(/[\u00A0\s]+/g, " ")
    .replace(/[«»„‟"'`]/g, "")
    .replace(/[.,;:!?()[\]{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeNumeric(s) {
  let t = String(s ?? "").trim().replace(/[\u00A0\s]+/g, "").replace(/,/g, ".");
  t = t.replace(/^[+]+/, "");
  if (/^-?\d+(?:\.\d+)?$/.test(t)) {
    const n = Number(t);
    if (Number.isFinite(n)) {
      if (Object.is(n, -0)) return "0";
      return String(n);
    }
  }
  return null;
}

export function normalizeAnswer(value) {
  const raw = String(value ?? "");
  const num = normalizeNumeric(raw);
  if (num !== null) return num;
  const text = normalizeText(raw);
  return text.replace(/\s+/g, "");
}

export function isAnswerCorrect(userValue, correctValue) {
  const userRaw = String(userValue ?? "").trim();
  const correctRaw = String(correctValue ?? "").trim();
  if (!userRaw) return false;

  const uNum = normalizeNumeric(userRaw);
  const cNum = normalizeNumeric(correctRaw);
  if (uNum !== null && cNum !== null) return uNum === cNum;

  const uText = normalizeText(userRaw);
  const cText = normalizeText(correctRaw);
  if (uText === cText) return true;

  const compact = (s) => normalizeText(s).replace(/[\s\-–—]+/g, "");
  if (compact(userRaw) === compact(correctRaw)) return true;

  if (/^\d+$/.test(uText.replace(/\s/g, "")) && /^\d+$/.test(cText.replace(/\s/g, ""))) {
    const ud = uText.replace(/\s/g, "").replace(/^0+(?=\d)/, "");
    const cd = cText.replace(/\s/g, "").replace(/^0+(?=\d)/, "");
    if (ud === cd) return true;
  }

  return false;
}
