/**
 * speakClient.js — Web Speech API + Google TTS fallback
 *
 * نفس توقيع speak(text, args) الأصلي، فـ app.js ما يحتاج تعديل.
 *
 * الاستراتيجية:
 *   1. Web Speech API (speechSynthesis) مع صوت مطابق للغة.
 *   2. لو ما في أصوات (OBS/CEF) → Google Translate TTS.
 *
 * اللغة تُكتشف من <html lang="ar"> → ar-SA، <html lang="en"> → en-US.
 */
(function () {
    'use strict';

    var GOOGLE_TTS_URL = 'https://translate.google.com/translate_tts';
    var DEFAULT_LANG = detectLang();
    var MAX_GOOGLE_TTS_CHARS = 200;

    var voicesAvailable = false;
    var arabicVoice = null;
    var englishVoice = null;
    var voiceRefreshTimer = null;

    function detectLang() {
        var docLang = (document.documentElement.lang || 'en').toLowerCase();
        if (docLang.indexOf('ar') === 0) return 'ar-SA';
        return 'en-US';
    }

    function pickVoices() {
        if (!('speechSynthesis' in window)) return;
        var voices = window.speechSynthesis.getVoices();
        if (!voices || voices.length === 0) return;

        voicesAvailable = true;

        arabicVoice = voices.find(function (v) { return v.lang === 'ar-SA'; })
            || voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf('ar') === 0; })
            || null;

        englishVoice = voices.find(function (v) { return v.lang === 'en-US'; })
            || voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf('en') === 0; })
            || null;
    }

    function refreshVoices() {
        pickVoices();
        if (!voicesAvailable) {
            if (voiceRefreshTimer) clearTimeout(voiceRefreshTimer);
            voiceRefreshTimer = setTimeout(refreshVoices, 250);
        }
    }

    if ('speechSynthesis' in window) {
        refreshVoices();
        if (window.speechSynthesis.onvoiceschanged !== undefined) {
            window.speechSynthesis.onvoiceschanged = refreshVoices;
        }
    }

    // ---- Web Speech API ----
    function speakWebSpeech(text, lang, args) {
        var synth = window.speechSynthesis;
        try { synth.cancel(); } catch (e) {}

        var u = new SpeechSynthesisUtterance(text);
        u.lang = lang;

        if (typeof args.rate === 'number') {
            u.rate = Math.max(0.1, Math.min(10, args.rate));
        } else if (typeof args.speed === 'number') {
            u.rate = Math.max(0.1, Math.min(10, args.speed / 150));
        }

        if (typeof args.pitch === 'number') {
            u.pitch = args.pitch > 2
                ? Math.max(0, Math.min(2, args.pitch / 100))
                : Math.max(0, Math.min(2, args.pitch));
        }

        if (typeof args.volume === 'number') {
            u.volume = Math.max(0, Math.min(1, args.volume));
        }

        var isArabic = lang.toLowerCase().indexOf('ar') === 0;
        var voice = isArabic ? arabicVoice : englishVoice;
        if (voice) u.voice = voice;

        setTimeout(function () {
            try { synth.speak(u); } catch (e) { console.warn('speak: webSpeech failed', e); }
        }, 40);
    }

    // ---- Google Translate TTS fallback ----
    function getOrCreateAudio() {
        var audio = document.getElementById('__speak_fallback_audio');
        if (!audio) {
            audio = new Audio();
            audio.id = '__speak_fallback_audio';
            audio.style.display = 'none';
            audio.preload = 'auto';
            document.body.appendChild(audio);
        }
        return audio;
    }

    function splitForGoogle(text) {
        if (text.length <= MAX_GOOGLE_TTS_CHARS) return [text];
        var chunks = [];
        var remaining = text;
        while (remaining.length > 0) {
            var slice = remaining.slice(0, MAX_GOOGLE_TTS_CHARS);
            var lastSpace = slice.lastIndexOf(' ');
            if (lastSpace > MAX_GOOGLE_TTS_CHARS * 0.5) {
                slice = slice.slice(0, lastSpace);
            }
            chunks.push(slice);
            remaining = remaining.slice(slice.length).replace(/^\s+/, '');
        }
        return chunks;
    }

    function playGoogleTTS(text, lang) {
        var tl = lang.split('-')[0];
        var chunks = splitForGoogle(text);
        var audio = getOrCreateAudio();
        var idx = 0;

        function playNext() {
            if (idx >= chunks.length) return;
            var chunk = chunks[idx++];
            var url = GOOGLE_TTS_URL
                + '?ie=UTF-8'
                + '&q=' + encodeURIComponent(chunk)
                + '&tl=' + encodeURIComponent(tl)
                + '&client=tw-ob';
            audio.src = url;
            var p = audio.play();
            if (p && typeof p.catch === 'function') {
                p.catch(function (e) { console.warn('Google TTS play failed:', e); });
            }
        }

        audio.onended = playNext;
        audio.onerror = function () { console.warn('Google TTS audio error'); };
        playNext();
    }

    // ---- Public API ----
    function speak(text, args) {
        if (!text || typeof text !== 'string') return;
        args = args || {};

        var lang = args.lang || DEFAULT_LANG;

        if ('speechSynthesis' in window && voicesAvailable &&
            (arabicVoice || englishVoice || window.speechSynthesis.getVoices().length > 0)) {
            speakWebSpeech(text, lang, args);
        } else {
            playGoogleTTS(text, lang);
        }
    }

    // Auto-unlock audio on first gesture (Chrome autoplay)
    function unlock() {
        try {
            var audio = getOrCreateAudio();
            audio.muted = true;
            audio.play().catch(function () {});
            audio.pause();
            audio.muted = false;
        } catch (e) {}
    }
    ['click', 'keydown', 'touchstart'].forEach(function (evt) {
        window.addEventListener(evt, unlock, { once: true, passive: true });
    });

    window.speak = speak;

    // Debug helper — شغّلها من الكونسول
    window.__speakDebug = function () {
        return {
            lang: DEFAULT_LANG,
            voicesAvailable: voicesAvailable,
            arabicVoice: arabicVoice ? arabicVoice.name + ' (' + arabicVoice.lang + ')' : null,
            englishVoice: englishVoice ? englishVoice.name + ' (' + englishVoice.lang + ')' : null,
            speechSynthesisSupported: 'speechSynthesis' in window,
            totalVoices: ('speechSynthesis' in window) ? window.speechSynthesis.getVoices().length : 0,
            strategy: voicesAvailable ? 'webSpeech' : 'googleTTS',
        };
    };
})();
