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

async function loadDeck() {
  const response = await fetch(new URL('./deck.json', import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw Error(deckError);
  const data = await response.json();
  const cards = data.filter(card => card?.status === 'approved' &&
    [card.id, card.name, card.message].every(value => typeof value === 'string' && value.trim()));
  if (!cards.length) throw Error(deckError);
  return cards;
}

function randomCard(cards) {
  const sample = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % cards.length);
  do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
  return cards[sample[0] % cards.length];
}

function illustrate(card) {
  const canvas = byId('illustration');
  const fallback = byId('fallback');
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx || !card.glyph) throw Error('Artwork unavailable');
    const hue = 245 + (card.number * 17 % 87);
    const sky = ctx.createLinearGradient(0, 0, 440, 660);
    sky.addColorStop(0, 'hsl(' + hue + ' 35% 32%)');
    sky.addColorStop(1, 'hsl(' + hue + ' 38% 14%)');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 440, 660);
    ctx.strokeStyle = '#e6c88c';
    ctx.lineWidth = 2;
    ctx.strokeRect(17, 17, 406, 626);
    ctx.strokeRect(28, 28, 384, 604);
    ctx.fillStyle = '#e6c88c';
    for (let i = 0; i < 36; i++) {
      const x = 45 + ((i * 127 + card.number * 31) % 350);
      const y = 84 + ((i * 113 + card.number * 47) % 480);
      ctx.beginPath();
      ctx.arc(x, y, i % 4 === 0 ? 2 : 1, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const radius of [124, 138]) {
      ctx.beginPath();
      ctx.arc(220, 310, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '150px Georgia, serif';
    ctx.fillText(card.glyph + '\uFE0E', 220, 314);
    ctx.font = '27px Georgia, serif';
    ctx.fillText(String(card.number), 220, 69);
    ctx.fillText(card.name, 220, 584, 350);
    canvas.setAttribute('aria-label', card.alt || card.name);
    canvas.hidden = false;
    fallback.hidden = true;
  } catch {
    fallback.textContent = card.name;
    fallback.hidden = false;
    canvas.hidden = true;
  }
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

function showReading(result, animate = false) {
  if (revealed && displayedDay === result.day) return;
  const { card, day } = result;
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
  illustrate(card);
  face.hidden = false;
  byId('reading').hidden = false;
  if (animate) {
    byId('name').focus({ preventScroll: true });
    byId('announcement').textContent = card.name + '. ' + card.message;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      face.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0deg)' }],
        { duration: 500, easing: 'ease-out' });
    }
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
      showReading(existing, true);
      return;
    }
    let card;
    try {
      card = randomCard(await loadDeck());
    } catch {
      setError(deckError);
      return;
    }
    const result = await reading(day, { day, card, drawnAt: instant.toISOString() });
    showReading(result, true);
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
