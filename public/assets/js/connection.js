class TikTokIOConnection {
    constructor(backendUrl) {
        this.socket = io(backendUrl);
        this.uniqueId = null;
        this.options = null;

        this.socket.on('connect', () => {
            console.info("Socket connected!");
            if (this.uniqueId) {
                this.setUniqueId();
            }
        });

        this.socket.on('disconnect', () => {
            console.warn("Socket disconnected!");
        });

        this.socket.on('streamEnd', () => {
            console.warn("LIVE has ended!");
            this.uniqueId = null;
        });

        this.socket.on('tiktokDisconnected', (errMsg) => {
            console.warn(errMsg);
            if (errMsg && errMsg.includes('LIVE has ended')) {
                this.uniqueId = null;
            }
        });
    }

    connect(uniqueId, options) {
        this.uniqueId = uniqueId;
        this.options = options || {};

        this.setUniqueId();

        return new Promise((resolve, reject) => {
            let settled = false;

            const timeoutId = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    reject('Connection Timeout');
                }
            }, 15000);

            this.socket.once('tiktokConnected', (state) => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timeoutId);
                    resolve(state);
                }
            });

            this.socket.once('tiktokDisconnected', (reason) => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timeoutId);
                    reject(reason);
                }
            });
        });
    }

    setUniqueId() {
        this.socket.emit('setUniqueId', this.uniqueId, this.options);
    }

    disconnect() {
        this.uniqueId = null;
        this.options = null;
        if (this.socket && this.socket.connected) {
            this.socket.disconnect();
        }
    }

    on(eventName, eventHandler) {
        this.socket.on(eventName, eventHandler);
    }
}
