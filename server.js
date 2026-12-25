import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { TikTokConnectionWrapper, getGlobalConnectionCount } from './connectionWrapper.js';
import { WebcastEvent, ControlEvent } from 'tiktok-live-connector';

const app = express();
const httpServer = createServer(app);

const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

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

io.on('connection', (socket) => {
    let tiktokConnectionWrapper = null;

    socket.on('setUniqueId', async (uniqueId, options) => {
        if (typeof uniqueId !== 'string' || uniqueId.trim().length === 0) {
            socket.emit('disconnected', 'Invalid uniqueId');
            return;
        }

        if (options && typeof options === 'object') {
            delete options.requestOptions;
            delete options.websocketOptions;
        }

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

        try {
            tiktokConnectionWrapper = new TikTokConnectionWrapper(uniqueId.trim(), options, true);
            tiktokConnectionWrapper.connect();
        } catch (err) {
            socket.emit('disconnected', err.toString());
            return;
        }

        // أحداث التحكم — تنبث للجميع
        tiktokConnectionWrapper.once('connected', state => io.emit('tiktokConnected', state));
        tiktokConnectionWrapper.once('disconnected', reason => io.emit('tiktokDisconnected', reason));

        const streamEndEvt = ControlEvent?.STREAM_END || WebcastEvent?.STREAM_END;
        if (streamEndEvt) {
            tiktokConnectionWrapper.connection.on(streamEndEvt, () => io.emit('streamEnd'));
        }

        // أحداث البث — io.emit للجميع
        for (const [eventName, socketName] of EVENT_MAP) {
            const evt = WebcastEvent[eventName];
            if (!evt) continue;
            if (eventName === 'GIFT') {
                tiktokConnectionWrapper.connection.on(evt, msg => {
                    if (msg.giftType === 1 && !msg.repeatEnd) return;
                    io.emit(socketName, msg);
                });
            } else {
                tiktokConnectionWrapper.connection.on(evt, msg => io.emit(socketName, msg));
            }
        }
    });

    // أمر تحكم من صفحة Control — بث للجميع
    socket.on('control', (data) => {
        io.emit('control', data);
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

setInterval(() => {
    io.emit('statistic', { globalConnectionCount: getGlobalConnectionCount() });
}, 5000);

app.use(express.static('public'));

const port = process.env.PORT || 8081;
httpServer.listen(port);
console.info(`Server running! Please visit http://localhost:${port}`);
