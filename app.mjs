const byId = id => document.getElementById(id);
const controls = [byId('card-button'), byId('draw')];
const face = byId('face');
const date = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit'
});
const label = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
});
const storageError = 'Chưa thể lưu lá bài trên trình duyệt này. Vui lòng thử lại.';
const intro = 'Hãy để tinh thần thật thoải mái rồi tập trung nhìn vào lá bài và hỏi hôm nay vũ trụ gửi thông điệp nào cho mình.';
const deckError = 'Chưa thể tải bộ bài. Vui lòng thử lại.';
let busy = false;
let displayedDay;
let revealed = false;

function key(instant) {
  const parts = Object.fromEntries(date.formatToParts(instant).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join('-');
}

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tarot-moi-ngay', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('readings', { keyPath: 'day' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function reading(day, candidate) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      // Read and add in one read-write transaction. Other tabs wait for commit.
      const tx = db.transaction('readings', candidate ? 'readwrite' : 'readonly');
      const store = tx.objectStore('readings');
      const request = store.get(day);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      request.onsuccess = () => {
        result = request.result;
        if (!result && candidate) {
          result = candidate;
          store.add(candidate);
        }
      };
    });
  } finally {
    db.close();
  }
}

const requiredIds = [
  ...Array.from({ length: 22 }, (_, i) => 'major_' + String(i).padStart(2, '0')),
  ...['wands', 'cups', 'swords', 'pentacles'].flatMap(suit =>
    Array.from({ length: 14 }, (_, i) => suit + '_' + String(i + 1).padStart(2, '0')))
];

function validDeck(cards) {
  const nonempty = value => typeof value === 'string' && value.trim().length > 0;
  if (!Array.isArray(cards) || cards.length !== requiredIds.length) return false;
  const validCards = cards.every(card => card?.status === 'approved' &&
    [card.id, card.name, card.alt].every(nonempty) &&
    /^[0-9a-f]\/[0-9a-f]{2}\/RWS1909_[-_a-zA-Z0-9]+\.jpeg$/.test(card.image) &&
    [card.upright, card.reversed].every(content =>
      nonempty(content?.keywords) && nonempty(content?.message)));
  if (!validCards) return false;
  const ids = new Set(cards.map(card => card.id));
  return requiredIds.every(id => ids.has(id)) &&
    new Set(cards.map(card => card.image)).size === requiredIds.length;
}

async function loadDeck() {
  const response = await fetch(new URL('./deck-78.json', import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw Error(deckError);
  const cards = await response.json();
  if (!validDeck(cards)) throw Error(deckError);
  return cards;
}

function randomIndex(length) {
  const sample = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % length);
  do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
  return sample[0] % length;
}

// Original 1909 Roses & Lilies scans, indexed by the saved card ID.
const rwsImages = {
  major_00: '6/6e/RWS1909_-_00_Fool.jpeg',
  major_01: 'b/b0/RWS1909_-_01_Magician.jpeg',
  major_02: '2/26/RWS1909_-_02_High_Priestess.jpeg',
  major_03: '7/70/RWS1909_-_03_Empress.jpeg',
  major_04: 'b/b4/RWS1909_-_04_Emperor.jpeg',
  major_05: '7/70/RWS1909_-_05_Hierophant.jpeg',
  major_06: '8/87/RWS1909_-_06_Lovers.jpeg',
  major_07: 'a/aa/RWS1909_-_07_Chariot.jpeg',
  major_08: '2/29/RWS1909_-_08_Strength.jpeg',
  major_09: '2/28/RWS1909_-_09_Hermit.jpeg',
  major_10: '8/8a/RWS1909_-_10_Wheel_of_Fortune.jpeg',
  major_11: '4/4f/RWS1909_-_11_Justice.jpeg',
  major_12: 'a/ab/RWS1909_-_12_Hanged_Man.jpeg',
  major_13: 'e/e9/RWS1909_-_13_Death.jpeg',
  major_14: '9/9e/RWS1909_-_14_Temperance.jpeg',
  major_15: '2/26/RWS1909_-_15_Devil.jpeg',
  major_16: '2/2a/RWS1909_-_16_Tower.jpeg',
  major_17: '4/44/RWS1909_-_17_Star.jpeg',
  major_18: '3/3d/RWS1909_-_18_Moon.jpeg',
  major_19: 'e/e1/RWS1909_-_19_Sun.jpeg',
  major_20: '8/8b/RWS1909_-_20_Judgement.jpeg',
  major_21: 'a/a4/RWS1909_-_21_World.jpeg'
};

function illustrate(card, orientation) {
  const img = document.createElement('img');
  const fallback = byId('fallback');
  const location = card.image || rwsImages[card.id];

  byId('illustration')?.remove();
  fallback.textContent = card.name;
  fallback.hidden = false;

  if (!location) return;
  img.id = 'illustration';
  img.alt = (card.alt || card.name) + (orientation === 'reversed' ? ' (ngược)' : ' (xuôi)');
  img.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
  if (orientation === 'reversed') img.style.transform = 'rotate(180deg)';
  img.hidden = true;
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('load', () => {
    if (!img.isConnected) return;
    fallback.hidden = true;
    img.hidden = false;
  }, { once: true });
  face.prepend(img);
  img.src = 'https://upload.wikimedia.org/wikipedia/commons/' + location;
}

function showDay(day) {
  displayedDay = day;
  byId('day').dateTime = day;
  byId('day').textContent = label.format(new Date(day + 'T12:00:00+07:00'));
}

function showBack(day) {
  if (displayedDay === day && !revealed) return;
  showDay(day);
  revealed = false;
  face.hidden = true;
  byId('reading').hidden = true;
  byId('announcement').textContent = '';
  byId('intro').textContent = intro;
  controls.forEach(button => { button.hidden = false; });
  updateControls(false);
}

function showReading(result) {
  if (revealed && displayedDay === result.day) return;
  // Results saved by the original version had upright content only.
  const { card, day, orientation = 'upright' } = result;
  const direction = orientation === 'reversed' ? 'Lá ngược' : 'Lá xuôi';
  showDay(day);
  revealed = true;
  byId('intro').textContent = day === key(new Date())
    ? 'Bạn đã rút lá hôm nay.'
    : 'Bạn đã rút lá cho ngày này.';
  for (const field of ['name', 'english', 'message', 'keywords', 'action', 'question']) {
    const element = byId(field);
    element.textContent = card[field] || '';
    element.hidden = !card[field];
  }
  byId('question').parentElement.hidden = !card.question;
  controls.forEach(button => { button.hidden = true; });
  let orientationLabel = byId('orientation');
  if (!orientationLabel) {
    orientationLabel = document.createElement('p');
    orientationLabel.id = 'orientation';
    orientationLabel.style.color = 'var(--gold)';
    byId('english').after(orientationLabel);
  }
  orientationLabel.textContent = direction;
  illustrate(card, orientation);
  face.hidden = false;
  byId('reading').hidden = false;
  byId('name').focus({ preventScroll: true });
  byId('announcement').textContent = card.name + '. ' + direction + '. ' + card.message;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    face.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0deg)' }],
      { duration: 500, easing: 'ease-out' });
  }
}

function setError(message = '') {
  byId('error').textContent = message;
  byId('error').hidden = !message;
}

function lock(value) {
  busy = value;
  controls.forEach(button => { button.disabled = value; });
}

function refresh() {
  if (busy) return;
  const day = key(new Date());
  if (displayedDay === day) return;
  // Keep a reading accepted before midnight visible through its reveal.
  if (revealed && face.getAnimations().some(animation => animation.playState === 'running')) {
    byId('intro').textContent = 'Bạn đã rút lá cho ngày này.';
    return;
  }
  setError();
  showBack(day);
  lock(false);
}

function updateControls(hasReading) {
  const caption = hasReading ? 'Xem lại lá bài' : 'Lật lá bài';
  controls[0].setAttribute('aria-label', caption);
  controls[1].textContent = caption;
}

async function checkSavedReading() {
  if (busy) return;
  const day = key(new Date());
  try {
    const result = await reading(day);
    if (day === displayedDay && !revealed && !busy) updateControls(Boolean(result));
  } catch {
    // Show a storage error only when the user tries to open the card.
  }
}

function onReturn() {
  refresh();
  void checkSavedReading();
}

async function draw() {
  if (busy) return;
  const instant = new Date();
  const day = key(instant);
  lock(true);
  setError();
  showBack(day);
  try {
    const existing = await reading(day);
    if (existing) {
      showReading(existing);
      return;
    }
    let cards;
    try {
      cards = await loadDeck();
    } catch {
      setError(deckError);
      return;
    }
    const { upright, reversed, ...card } = cards[randomIndex(cards.length)];
    const orientation = randomIndex(2) === 0 ? 'upright' : 'reversed';
    const content = orientation === 'upright' ? upright : reversed;
    const result = await reading(day, {
      day,
      drawnAt: instant.toISOString(),
      orientation,
      card: { ...card, ...content }
    });
    showReading(result);
  } catch {
    setError(storageError);
  } finally {
    lock(false);
  }
}

controls.forEach(button => button.addEventListener('click', draw));
window.addEventListener('focus', onReturn);
window.addEventListener('pageshow', onReturn);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) onReturn();
});
setInterval(() => {
  if (!document.hidden && displayedDay !== key(new Date())) onReturn();
}, 15000);
onReturn();
