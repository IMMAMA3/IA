from pathlib import Path

out = r'''const pick = (items) => items[Math.floor(Math.random() * items.length)];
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

'''
Path(r"C:\InfoActions\_g1.txt").write_text(out, encoding="utf-8")
print("ok")
