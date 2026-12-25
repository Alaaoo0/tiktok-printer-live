import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { TikTokConnectionWrapper, getGlobalConnectionCount } from './connectionWrapper.js';
import { WebcastEvent, ControlEvent } from 'tiktok-live-connector';

const app = express();
const httpServer = createServer(app);

// CORS — للتطوير المحلي. للإنتاج، قيّد origin.
const io = new Server(httpServer, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST']
    }
});

// خريطة أحداث البث — تُستخدم للتحقق من التوفر في الإصدار المثبّت
const EVENT_MAP = [
    ['ROOM_USER',        'roomUser'],
    ['MEMBER',           'member'],
    ['CHAT',             'chat'],
    ['GIFT',             'gift'],
    ['SOCIAL',           'social'],
    ['LIKE',             'like'],
    ['QUESTION_NEW',     'questionNew'],
    ['LINK_MIC_BATTLE',  'linkMicBattle'],
    ['LINK_MIC_ARMIES',  'linkMicArmies'],
    ['LIVE_INTRO',       'liveIntro'],
];

// تحقّق مرة واحدة عند الإقلاع من توفر الأحداث
for (const [eventName] of EVENT_MAP) {
    if (!WebcastEvent[eventName]) {
        console.warn(`[server] WebcastEvent.${eventName} غير متوفر في هذا الإصدار من tiktok-live-connector`);
    }
}
if (!ControlEvent?.STREAM_END && !WebcastEvent?.STREAM_END) {
    console.warn('[server] لا STREAM_END في ControlEvent ولا WebcastEvent — حدث streamEnd سيكون معطلاً');
}

io.on('connection', (socket) => {
    let tiktokConnectionWrapper = null;

    socket.on('setUniqueId', async (uniqueId, options) => {
        // 1) تحقّق من uniqueId
        if (typeof uniqueId !== 'string' || uniqueId.trim().length === 0) {
            socket.emit('disconnected', 'Invalid uniqueId');
            return;
        }

        // 2) منع العميل من تحديد خيارات حساسة (حماية options من null)
        if (options && typeof options === 'object') {
            delete options.requestOptions;
            delete options.websocketOptions;
        }

        // 3) افصل الاتصال القديم ونظّف المستمعين (منع تسريب الذاكرة)
        if (tiktokConnectionWrapper) {
            try {
                if (tiktokConnectionWrapper.connection?.removeAllListeners) {
                    tiktokConnectionWrapper.connection.removeAllListeners();
                }
                await Promise.resolve(tiktokConnectionWrapper.disconnect());
            } catch (e) {
                console.warn('[server] disconnect error:', e?.message || e);
            }
            tiktokConnectionWrapper = null;
        }

        // 4) اتصل بالمستخدم
        try {
            tiktokConnectionWrapper = new TikTokConnectionWrapper(uniqueId.trim(), options, true);
            tiktokConnectionWrapper.connect();
        } catch (err) {
            socket.emit('disconnected', err.toString());
            return;
        }

        // 5) أحداث التحكم
        tiktokConnectionWrapper.once('connected', state => socket.emit('tiktokConnected', state));
        tiktokConnectionWrapper.once('disconnected', reason => socket.emit('tiktokDisconnected', reason));

        // 6) STREAM_END — من ControlEvent إذا متوفر، وإلا WebcastEvent
        const streamEndEvt = ControlEvent?.STREAM_END || WebcastEvent?.STREAM_END;
        if (streamEndEvt) {
            tiktokConnectionWrapper.connection.on(streamEndEvt, () => socket.emit('streamEnd'));
        } else {
            console.warn('[server] STREAM_END غير متوفر — تم تخطي مستمع streamEnd');
        }

        // 7) أحداث Webcast مع فلترة الهدايا المتسلسلة
        for (const [eventName, socketName] of EVENT_MAP) {
            const evt = WebcastEvent[eventName];
            if (!evt) {
                continue; // تحذير سبق عند الإقلاع
            }
            if (eventName === 'GIFT') {
                tiktokConnectionWrapper.connection.on(evt, msg => {
                    // الهدايا المتسلسلة: نتجاهل repeatEnd=false، نرسل فقط عند الانتهاء
                    if (msg.giftType === 1 && !msg.repeatEnd) return;
                    socket.emit(socketName, msg);
                });
            } else {
                tiktokConnectionWrapper.connection.on(evt, msg => socket.emit(socketName, msg));
            }
        }
    });

    socket.on('disconnect', async () => {
        if (tiktokConnectionWrapper) {
            try {
                if (tiktokConnectionWrapper.connection?.removeAllListeners) {
                    tiktokConnectionWrapper.connection.removeAllListeners();
                }
                await Promise.resolve(tiktokConnectionWrapper.disconnect());
            } catch (e) {
                console.warn('[server] disconnect error:', e?.message || e);
            }
            tiktokConnectionWrapper = null;
        }
    });
});

// إحصائيات الاتصال العامة
setInterval(() => {
    io.emit('statistic', { globalConnectionCount: getGlobalConnectionCount() });
}, 5000);

// خدمة ملفات الواجهة
app.use(express.static('public'));

// تشغيل السيرفر
const port = process.env.PORT || 8081;
httpServer.listen(port);
console.info(`Server running! Please visit http://localhost:${port}`);
