import { composeTopics, hasTopicContent, themes, validTopic } from './topics.mjs';

const byId = id => document.getElementById(id);
const controls = [byId('card-button'), byId('draw')];
const face = byId('face');
const tabList = byId('topic-tabs');
const topicPanel = byId('topic-panel');
const topicContent = byId('topic-content');
const pagination = byId('topic-pagination');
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
let displayedReading;
let selectedTopic;
let topicSegments = [];
let topicPages = [];
let pageIndex = 0;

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

async function reading(day, candidate, upgrade = false) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      // Read and add in one read-write transaction. Other tabs wait for commit.
      const tx = db.transaction('readings', candidate || upgrade ? 'readwrite' : 'readonly');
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
        } else if (upgrade && result && needsTopicUpgrade(result)) {
          result = upgradeLegacyTopics(result);
          store.put(result);
        }
      };
    });
  } finally {
    db.close();
  }
}

function needsTopicUpgrade({ card, legacyOverview }) {
  return !Object.hasOwn(card, 'topics') || (legacyOverview && !validTopic(card.topics?.overview));
}

function upgradeLegacyTopics(result) {
  const { card, orientation = 'upright' } = result;
  const composed = composeTopics(card, orientation, card);
  // Keep the original wording as the opening of the expanded overview.
  const overview = validTopic(composed?.overview) ? composed.overview : {
    paragraphs: [card.message],
    action: card.action || composed?.overview?.action || '',
    question: card.question || composed?.overview?.question || ''
  };
  const topics = { ...(card.topics || composed), overview };
  return { ...result, card: { ...card, topics }, legacyOverview: true };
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
  return cards.map(card => {
    const upright = composeTopics(card, 'upright', card.upright);
    const reversed = composeTopics(card, 'reversed', card.reversed);
    if (!themes.every(({ id }) => validTopic(upright?.[id]) && validTopic(reversed?.[id]))) {
      throw Error(deckError);
    }
    return { ...card, upright: { ...card.upright, topics: upright },
      reversed: { ...card.reversed, topics: reversed } };
  });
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
  displayedReading = undefined;
  topicSegments = [];
  face.hidden = true;
  byId('reading').hidden = true;
  byId('announcement').textContent = '';
  byId('intro').textContent = intro;
  controls.forEach(button => { button.hidden = false; });
  updateControls(false);
}

function readingSegments(topic) {
  const segments = topic.paragraphs.map(text => ({ text }));
  if (topic.action) segments.push({ text: topic.action, title: 'Một việc có thể làm hôm nay', id: 'action' });
  if (topic.question) segments.push({ text: topic.question, title: 'Câu hỏi suy ngẫm', id: 'question' });
  let offset = 0;
  return segments.map(segment => {
    const words = segment.text.match(/\S+\s*/g) || [];
    const start = offset;
    offset += words.length;
    return { ...segment, words, start, end: offset };
  });
}

function paintReadingPage(start, end) {
  const elements = [];
  let message;
  for (const segment of topicSegments) {
    const from = Math.max(start, segment.start);
    const to = Math.min(end, segment.end);
    if (from >= to) continue;
    const p = document.createElement('p');
    p.textContent = segment.words.slice(from - segment.start, to - segment.start).join('').trim();
    if (!segment.title) {
      if (!message) {
        message = document.createElement('div');
        message.id = 'message';
        elements.push(message);
      }
      message.append(p);
    } else {
      const box = document.createElement('div');
      box.className = 'reflection';
      const heading = document.createElement('h3');
      heading.textContent = segment.title;
      p.id = segment.id;
      box.append(heading, p);
      elements.push(box);
    }
  }
  topicContent.replaceChildren(...elements);
}

function showTopicPage(index) {
  pageIndex = index;
  const { start, end } = topicPages[index];
  paintReadingPage(start, end);
  pagination.hidden = topicPages.length <= 1;
  byId('topic-page').textContent = (index + 1) + ' / ' + topicPages.length;
  byId('topic-previous').setAttribute('aria-disabled', String(index === 0));
  byId('topic-next').setAttribute('aria-disabled', String(index === topicPages.length - 1));
}

function fitTopicPages(keepWord = 0) {
  const end = topicSegments.at(-1)?.end;
  if (!end || !displayedReading || topicContent.hidden) return;
  const viewport = Math.floor(Math.min(document.documentElement.clientHeight,
    window.visualViewport?.height || Infinity));
  const main = topicPanel.closest('main');
  const footer = document.querySelector('footer');
  const fits = () => main.offsetHeight + footer.offsetHeight <= viewport;
  topicPages = [{ start: 0, end }];
  showTopicPage(0);
  if (fits()) return;

  pagination.hidden = false;
  const pages = [];
  let start = 0;
  while (start < end) {
    let low = start + 1;
    let high = end;
    let best = start;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      paintReadingPage(start, middle);
      if (fits()) {
        best = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    // At extreme zoom or viewport heights, keep the full reading accessible.
    if (best === start) {
      showTopicPage(0);
      return;
    }
    const split = topicSegments.find(segment => segment.start < best && best < segment.end);
    if (split?.title && split.start > start) {
      best = split.start;
    } else if (split) {
      const minBreak = Math.max(start + 1, split.start + 1, best - 10);
      for (let point = best; point >= minBreak; point--) {
        if (/[.!?…][”»)]?$/.test(split.words[point - split.start - 1].trim())) {
          best = point;
          break;
        }
      }
    }
    pages.push({ start, end: best });
    start = best;
  }
  topicPages = pages;
  showTopicPage(Math.max(0, pages.findIndex(page => keepWord < page.end)));
}

function renderTopic(id, announce = false) {
  if (!displayedReading) return;
  const { result, direction } = displayedReading;
  const { card } = result;
  const topic = card.topics?.[id];
  const legacy = result.legacyOverview && id === 'overview' && Boolean(topic?.paragraphs?.[0]);
  const available = legacy || hasTopicContent(topic);
  const active = byId('topic-' + id);
  selectedTopic = id;

  for (const { id: themeId } of themes) {
    const button = byId('topic-' + themeId);
    const selected = id === themeId;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  topicPanel.setAttribute('aria-labelledby', active.id);
  const left = active.offsetLeft;
  const right = left + active.offsetWidth;
  if (left < tabList.scrollLeft) tabList.scrollLeft = left;
  if (right > tabList.scrollLeft + tabList.clientWidth) tabList.scrollLeft = right - tabList.clientWidth;

  byId('topic-error').hidden = available;
  topicContent.hidden = !available;
  if (!available) {
    pagination.hidden = true;
    if (announce) byId('announcement').textContent = active.textContent + '. ' + byId('topic-error').textContent;
    return;
  }

  topicSegments = readingSegments(topic);
  fitTopicPages();
  if (announce) {
    byId('announcement').textContent = card.name + '. ' + direction + '. ' +
      (id === 'overview' ? '' : active.textContent + '. ') + topic.paragraphs.join(' ');
  }
}

function showReading(result) {
  if (revealed && displayedDay === result.day) return;
  // Results saved by the original version had upright content only.
  const { card, day, orientation = 'upright' } = result;
  const direction = orientation === 'reversed' ? 'Lá ngược' : 'Lá xuôi';
  showDay(day);
  revealed = true;
  displayedReading = { result, direction };
  byId('intro').textContent = day === key(new Date())
    ? 'Bạn đã rút lá hôm nay.'
    : 'Bạn đã rút lá cho ngày này.';
  for (const field of ['name', 'english', 'keywords']) {
    const element = byId(field);
    element.textContent = card[field] || '';
    element.hidden = !card[field];
  }
  controls.forEach(button => { button.hidden = true; });
  byId('orientation').textContent = direction;
  illustrate(card, orientation);
  face.hidden = false;
  byId('reading').hidden = false;
  byId('name').focus({ preventScroll: true });
  renderTopic('overview', true);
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
      let saved = existing;
      if (needsTopicUpgrade(existing)) {
        try {
          saved = await reading(day, null, true) || upgradeLegacyTopics(existing);
        } catch {
          saved = upgradeLegacyTopics(existing);
        }
      }
      showReading(saved);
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

for (const { id } of themes) {
  byId('topic-' + id).addEventListener('click', () => {
    if (selectedTopic !== id) renderTopic(id, true);
  });
}
byId('topic-previous').addEventListener('click', () => {
  if (pageIndex > 0 && !pagination.hidden) showTopicPage(pageIndex - 1);
});
byId('topic-next').addEventListener('click', () => {
  if (pageIndex + 1 < topicPages.length && !pagination.hidden) showTopicPage(pageIndex + 1);
});
let readerResizeFrame;
const fitAfterResize = () => {
  cancelAnimationFrame(readerResizeFrame);
  readerResizeFrame = requestAnimationFrame(() => fitTopicPages(topicPages[pageIndex]?.start));
};
window.addEventListener('resize', fitAfterResize);
window.visualViewport?.addEventListener('resize', fitAfterResize);
tabList.addEventListener('keydown', event => {
  const current = themes.findIndex(({ id }) => id === selectedTopic);
  const destinations = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: themes.length - 1 };
  if (!Object.hasOwn(destinations, event.key)) return;
  event.preventDefault();
  const index = (destinations[event.key] + themes.length) % themes.length;
  const { id } = themes[index];
  renderTopic(id, true);
  byId('topic-' + id).focus({ preventScroll: true });
});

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
