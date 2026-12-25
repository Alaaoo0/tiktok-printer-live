// DATA
let connection = new TikTokIOConnection(undefined);
let gameWords = [];
let gameSelectedWord = null;
let gameTimer = null;
let gameStatus = false;

// Config
let confComment = false;
let confLike = false;
let confShare = false;
let confJoin = false;

// START
$(document).ready(() => {
    function resizeContainer() {
        let height = window.innerHeight;
        let width = Math.round((9 / 16) * height);
        $("#gameSize").html(width + 'x' + height);
        $(".container").outerWidth(width);
        $(".background").outerWidth(width);
        $(".printer").outerWidth(width);
        $(".animation").outerWidth(width);

        if (window.innerWidth >= 1366) {
            var paperHeight = $("#paperContainer").outerHeight() - 20;
        } else {
            var paperHeight = $("#paperContainer").outerHeight() + 7;
        }
        $("#paper").outerHeight(paperHeight);
    }
    resizeContainer();
    $(window).resize(function() {
        resizeContainer();
    });

    $("#targetConnect").click(function(e) {
        if (gameStatus) {
            let targetLive = $("#targetUsername").val();
            connect(targetLive);
        } else {
            alert("Start game first!");
        }
    });

    $("#btnPrepare").click(function(e) {
        playSound(1);
        playSound(2);
        playSound(3);
        playSound(4);
        speakTTS(MSG_TEST);

        for (let i = 0; i < 30; i++) {
            addContent("<div style='text-align:center;'>Welcome 🥳🥳🥳</div>");
        }

        loadGame();
        loadSetting();
        gameStatus = true;
    });

    $("#btnSave").click(function(e) {
        loadSetting();
    });
});

/*
* GAME PLAY
*/

function speakTTS(msg) {
    if (!msg || typeof msg !== 'string') return;
    try {
        speak(msg, {
            amplitude: 100,
            pitch: 100,
            speed: 150,
            wordgap: 5
        });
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
        if (i >= range_start && i <= range_end) {
            censored.push("*");
        } else {
            censored.push(c);
        }
    }

    return censored.join("");
}

function copyArray(a) {
    return a.slice();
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
    let timeleft = 60 * 5; // 5 Mins

    if (gameTimer != null) {
        clearInterval(gameTimer);
    }

    gameTimer = setInterval(function() {
        if (timeleft <= 0) {
            clearInterval(gameTimer);
            loadGame();
        }

        $("#gameTimeout").html(timeleft.toLocaleString() + "s");
        timeleft -= 1;
    }, 1000);
}

function loadGame() {
    if (gameWords.length < 1) {
        gameWords = shuffle(WORDS);
    }

    gameSelectedWord = gameWords.pop();

    $("#gameWords").html(gameWords.length);

    if (typeof gameSelectedWord === 'string') {
        const splittedWord = gameSelectedWord.split("|");
        gameSelectedWord = splittedWord[1];

        $("#textGuess").html("<div style='font-size:70%;padding-bottom:5px;'>" + splittedWord[0] + "</div>" + censor(gameSelectedWord));

        countDown();
    } else {
        loadGame();
    }
}

function checkWinner(data, msg) {
    if (typeof gameSelectedWord === 'string' && typeof msg === 'string') {
        if (gameSelectedWord.trim().toLowerCase() == msg.trim().toLowerCase()) {
            addPhoto(data, "winner");
            playSound(4);

            let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
            let tssMsg = MSG_WINNER.replace("|username|", userName);
            speakTTS(tssMsg);

            loadGame();
        }
    }
}

function loadSetting() {
    confComment = $("#confComment").prop('checked');
    confLike = $("#confLike").prop('checked');
    confShare = $("#confShare").prop('checked');
    confJoin = $("#confJoin").prop('checked');
}

/*
* LIVE TIKTOK
*/

function connect(targetLive) {
    if (targetLive !== '') {
        $('#stateText').text('Connecting...');
        connection.connect(targetLive, {
            enableExtendedGiftInfo: true
        }).then(state => {
            $('#stateText').text(`Connected ${state.roomId}`);
        }).catch(errorMessage => {
            $('#stateText').text(errorMessage);
        });
    } else {
        alert('Enter username first!');
    }
}

function sanitize(text) {
    if (typeof text !== 'string') return '';
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isPendingStreak(data) {
    return data.giftType === 1 && !data.repeatEnd;
}

function playSound(mode) {
    const el = document.getElementById("sfx" + mode);
    if (!el) return;
    const p = el.play();
    if (p && typeof p.catch === 'function') {
        p.catch(() => {});
    }
}

function addContent(payload) {
    let content = $('#paper');
    content.append("<div class='item'>" + payload + "</div>");
    content.animate({ scrollTop: content.get(0).scrollHeight }, 333);
}

function addMessage(data, msg) {
    let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
    let message = sanitize(msg);

    let command = message.split(" ")[0];
    if (command == "/say" || command == "/ngomong") {
        let cleanText = message.replace("/say", "").replace("/ngomong", "");
        speakTTS(cleanText);
    } else {
        if (confComment) {
            addContent("<span style='font-weight: bold;'>" + sanitize(userName) + "</span>: " + message);
            playSound(1);
        }
    }
}

function addGift(data) {
    let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
    let giftName = data.gift && data.gift.name ? data.gift.name : 'gift';
    let repeatCount = data.repeatCount || 1;
    let msg;
    if (typeof MSG_GIFT !== 'undefined') {
        msg = MSG_GIFT.replace('|username|', sanitize(userName));
    } else {
        console.warn('MSG_GIFT is undefined! Did you forget to include msg_en.js?');
        msg = sanitize(userName) + ' sent a gift!';
    }
    msg += ` <span class='gift-highlight'>🎁 ${repeatCount} × ${sanitize(giftName)}</span>`;
    addContent(`<span class='gift-message'>${msg}</span>`);
    playSound(2);
}

function addPhoto(data, reason) {
    let userName = (data.user && (data.user.uniqueId || data.user.nickname)) ? (data.user.uniqueId || data.user.nickname) : 'Unknown';
    let photoUrl = (data.user && data.user.profilePictureUrl) ? data.user.profilePictureUrl : '/assets/img/image.png';
    let label = reason === 'winner' ? '🏆 Winner!' : '';
    addContent(`<span class='photo-message'><img src='${sanitize(photoUrl)}' alt='${sanitize(userName)}' class='profile-photo'/> <span class='photo-label'>${label}</span> <span class='photo-username'>${sanitize(userName)}</span></span>`);
}

connection.on('chat', (data) => {
    addMessage(data, data.comment);
    checkWinner(data, data.comment);
});

connection.on('gift', (data) => {
    if (isPendingStreak(data)) return; // دفاع إضافي — السيرفر يفترض إنه يفلتر
    console.log('Gift event received:', data);
    addGift(data);
});

connection.on('like', (data) => {
    if (typeof data.totalLikeCount === 'number') {
        if (confLike) {
            let label = typeof data.label === 'string' ? data.label : '';
            let msg = label.replace('{0:user}', '');
            if (msg.includes('likes')) {
                msg = msg.replace('likes', `${data.likeCount} likes`);
            }
            if (msg.trim() !== '') {
                addMessage(data, msg);
            }
        }
    }
});

connection.on('social', (data) => {
    if (confShare) {
        let label = typeof data.label === 'string' ? data.label : '';
        addMessage(data, label.replace('{0:user}', ''));
    }
});

let joinMsgDelay = 0;
connection.on('member', (data) => {
    let addDelay = 250;
    if (joinMsgDelay > 500) addDelay = 100;
    if (joinMsgDelay > 1000) addDelay = 0;

    joinMsgDelay += addDelay;

    setTimeout(() => {
        joinMsgDelay -= addDelay;
        if (confJoin) {
            addMessage(data, "joined");
        }
    }, joinMsgDelay);
});

connection.on('streamEnd', () => {
    $('#stateText').text('Stream ended.');
});
