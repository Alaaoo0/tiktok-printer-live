// DATA
let connection = new TikTokIOConnection(undefined);
let gameWords = [];
let gameSelectedWord = null;
let gameTimer = null;
let gameStatus = false;

// Config — الافتراضي: الإعجابات مطفية (تجنب سبام)
let confComment = true;
let confLike = false;
let confShare = true;
let confJoin = false;

const FALLBACK_AVATAR = "data:image/svg+xml;utf8," + encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='%23e6f7ff'/><circle cx='32' cy='24' r='12' fill='%231890ff'/><path d='M12 60c0-11 9-20 20-20s20 9 20 20' fill='%231890ff'/></svg>"
);

// ---- Rate limit per user ----
const userLastComment = new Map();
const userLastLike = new Map();
const userLastGift = new Map();
const COMMENT_COOLDOWN_MS = 4000;
const LIKE_COOLDOWN_MS = 8000;
const GIFT_COOLDOWN_MS = 2000;

function shouldProcess(map, userId, cooldownMs) {
    if (!userId) return true;
    const now = Date.now();
    const last = map.get(userId) || 0;
    if (now - last < cooldownMs) return false;
    map.set(userId, now);
    if (map.size > 500) {
        const cutoff = now - cooldownMs * 10;
        for (const [k, t] of map) if (t < cutoff) map.delete(k);
    }
    return true;
}

// ---- Toast ----
function toast(msg) {
    let el = document.getElementById('__toast');
    if (!el) {
        el = document.createElement('div');
        el.id = '__toast';
        el.style.cssText = `
            position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
            background: #333; color: #fff; padding: 12px 24px; border-radius: 8px;
            font-size: 1rem; z-index: 9999; opacity: 0; transition: opacity .3s;
            pointer-events: none; text-align: center; max-width: 90vw;
        `;
        document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 2500);
}

// ---- تطبيع النص العربي للمقارنة ----
function normalizeArabic(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/\u200c|\u200d|\u200e|\u200f/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

// ---- إعداد الصفحة ----
$(document).ready(() => {
    function resizeContainer() {
        const paperContainer = document.getElementById('paperContainer');
        const paper = document.getElementById('paper');
        if (!paperContainer || !paper) return;
        const h = paperContainer.offsetHeight;
        const paperHeight = window.innerWidth >= 1366 ? h - 20 : h + 7;
        paper.style.height = paperHeight + 'px';
    }
    resizeContainer();
    $(window).resize(resizeContainer);
});

// ---- START GAME ----
function startGame() {
    if (gameStatus) return;
    playSound(1);
    playSound(2);
    playSound(3);
    playSound(4);
    speakTTS(MSG_TEST);

    for (let i = 0; i < 30; i++) {
        addContent("<div style='text-align:center;'>Welcome 🥳🥳🥳</div>");
    }

    loadGame();
    gameStatus = true;
    toast('اللعبة بدأت');
}

// ---- GAME PLAY ----
function speakTTS(msg) {
    if (!msg || typeof msg !== 'string') return;
    try {
        speak(msg, { amplitude: 100, pitch: 100, speed: 150, wordgap: 5 });
    } catch (e) {
        console.warn('speakTTS failed:', e);
    }
}

function censor(word) {
    let censored = [];
    let length = word.length;
    let target = Math.ceil(length / 2);
    let range_start = 2;
    let range_end = target;
    for (let i = 0; i < length; i++) {
        let c = word.charAt(i);
        censored.push((i >= range_start && i <= range_end) ? '*' : c);
    }
    return censored.join('');
}

function shuffle(a) {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [b[i], b[j]] = [b[j], b[i]];
    }
    return b;
}

function countDown() {
    let timeleft = 60 * 5;
    if (gameTimer != null) clearInterval(gameTimer);
    gameTimer = setInterval(function() {
        if (timeleft <= 0) {
            clearInterval(gameTimer);
            loadGame();
        }
        const el = document.getElementById('gameTimeout');
        if (el) el.textContent = timeleft.toLocaleString() + 's';
        timeleft -= 1;
    }, 1000);
}

function loadGame() {
    if (gameWords.length < 1) gameWords = shuffle(WORDS);
    gameSelectedWord = gameWords.pop();

    const gameWordsEl = document.getElementById('gameWords');
    if (gameWordsEl) gameWordsEl.textContent = gameWords.length;

    if (typeof gameSelectedWord === 'string') {
        const splittedWord = gameSelectedWord.split('|');
        gameSelectedWord = splittedWord[1];
        const guessEl = document.getElementById('textGuess');
        if (guessEl) {
            guessEl.innerHTML = "<div style='font-size:70%;padding-bottom:5px;'>" + splittedWord[0] + '</div>' + censor(gameSelectedWord);
        }
        countDown();
    } else {
        loadGame();
    }
}

function checkWinner(data, msg) {
    if (typeof gameSelectedWord !== 'string' || typeof msg !== 'string') return;
    const a = normalizeArabic(gameSelectedWord);
    const b = normalizeArabic(msg);
    if (a.length === 0 || b.length === 0) return;
    if (a === b) {
        addPhoto(data, 'winner');
        playSound(4);
        let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
        let tssMsg = MSG_WINNER.replace('|username|', userName);
        speakTTS(tssMsg);
        loadGame();
    }
}

// ---- LIVE TIKTOK ----
function sanitize(text) {
    if (typeof text !== 'string') return '';
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function isPendingStreak(data) {
    return data.giftType === 1 && !data.repeatEnd;
}

function playSound(mode) {
    const el = document.getElementById('sfx' + mode);
    if (!el) return;
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
}

function addContent(payload) {
    let content = $('#paper');
    content.append("<div class='item'>" + payload + '</div>');
    content.animate({ scrollTop: content.get(0).scrollHeight }, 333);
}

function addMessage(data, msg) {
    let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
    let message = sanitize(msg);
    if (message.trim() === '') return;

    let command = message.split(' ')[0];
    if (command === '/say' || command === '/ngomong') {
        let cleanText = message.replace('/say', '').replace('/ngomong', '');
        speakTTS(cleanText);
    } else {
        if (confComment) {
            addContent("<span style='font-weight: bold;'>" + sanitize(userName) + '</span>: ' + message);
            playSound(1);
        }
    }
}

function getAvatarUrl(user) {
    if (!user) return FALLBACK_AVATAR;
    return user.avatarThumb
        || user.avatarMedium
        || user.avatarLarger
        || user.profilePictureUrl
        || FALLBACK_AVATAR;
}

function getGiftDiamonds(data) {
    if (data.gift && typeof data.gift.diamondCount === 'number') return data.gift.diamondCount;
    if (data.giftDetails && typeof data.giftDetails.diamondCount === 'number') return data.giftDetails.diamondCount;
    if (typeof data.diamondCount === 'number') return data.diamondCount;
    return 0;
}

function addGift(data) {
    let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
    let giftName = (data.gift && data.gift.name) ? data.gift.name : 'gift';
    let diamonds = getGiftDiamonds(data);

    if (diamonds >= 100) {
        addPhoto(data, 'gift');
        playSound(2);
        toast(`🎁 ${userName} أرسل ${diamonds} 💎 — تم طباعة الصورة`);
        return;
    }

    let msg;
    if (typeof MSG_GIFT !== 'undefined') {
        msg = MSG_GIFT.replace('|username|', sanitize(userName));
    } else {
        msg = sanitize(userName) + ' sent a gift!';
    }
    if (giftName && giftName !== 'gift') {
        msg += ` <span class='gift-highlight'>🎁 ${sanitize(giftName)}</span>`;
    }
    addContent(`<span class='gift-message'>${msg}</span>`);
    playSound(2);
}

function addPhoto(data, reason) {
    let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
    let photoUrl = getAvatarUrl(data.user);
    let label = reason === 'winner' ? '🏆 Winner!' : (reason === 'gift' ? '🎁 Gift' : '');
    addContent(
        `<span class='photo-message'>` +
        `<img src='${sanitize(photoUrl)}' alt='${sanitize(userName)}' class='profile-photo' ` +
        `onerror="this.onerror=null; this.src='${FALLBACK_AVATAR}'"/> ` +
        `<span class='photo-label'>${label}</span> ` +
        `<span class='photo-username'>${sanitize(userName)}</span>` +
        `</span>`
    );
}

// ---- Socket events (مع rate limit) ----
connection.on('chat', (data) => {
    const userId = data.user && (data.user.uniqueId || data.user.nickname);
    if (!shouldProcess(userLastComment, userId, COMMENT_COOLDOWN_MS)) {
        console.log('rate-limited comment:', userId);
        return;
    }
    addMessage(data, data.comment);
    checkWinner(data, data.comment);
});

connection.on('gift', (data) => {
    if (isPendingStreak(data)) return;
    const userId = data.user && (data.user.uniqueId || data.user.nickname);
    if (!shouldProcess(userLastGift, userId, GIFT_COOLDOWN_MS)) {
        console.log('rate-limited gift:', userId);
        return;
    }
    addGift(data);
});

connection.on('like', (data) => {
    if (typeof data.totalLikeCount !== 'number' || !confLike) return;
    const userId = data.user && (data.user.uniqueId || data.user.nickname);
    if (!shouldProcess(userLastLike, userId, LIKE_COOLDOWN_MS)) return;
    let label = typeof data.label === 'string' ? data.label : '';
    let msg = label.replace('{0:user}', '');
    if (msg.includes('likes')) msg = msg.replace('likes', `${data.likeCount} likes`);
    if (msg.trim() !== '') addMessage(data, msg);
});

connection.on('social', (data) => {
    if (!confShare) return;
    let label = typeof data.label === 'string' ? data.label : '';
    addMessage(data, label.replace('{0:user}', ''));
});

connection.on('member', (data) => {
    if (!confJoin) return;
    addMessage(data, 'joined');
});

connection.on('streamEnd', () => {
    setBadge('⏹️ انتهى البث', 'rgba(100,100,100,0.85)');
});

connection.on('tiktokConnected', (state) => {
    setBadge('🟢 متصل', 'rgba(0,150,0,0.85)');
});

connection.on('tiktokDisconnected', (reason) => {
    setBadge('🔴 غير متصل', 'rgba(200,0,0,0.85)');
});

function setBadge(text, color) {
    const badge = document.getElementById('statusBadge');
    if (badge) {
        badge.textContent = text;
        badge.style.background = color;
    }
}

// ---- أوامر من صفحة التحكم ----
connection.on('control', (data) => {
    if (!data || !data.action) return;
    if (data.action === 'startGame') {
        startGame();
    } else if (data.action === 'saveSettings' && data.settings) {
        confComment = !!data.settings.confComment;
        confLike = !!data.settings.confLike;
        confShare = !!data.settings.confShare;
        confJoin = !!data.settings.confJoin;
        toast('تم حفظ الإعدادات');
    }
});
