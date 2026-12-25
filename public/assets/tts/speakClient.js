var speakWorker;
try {
    speakWorker = new Worker('../assets/tts/speakWorker.js');
} catch(e) {
    console.log('speak.js warning: no worker support');
}

function speak(text, args) {
    var PROFILE = 0;

    function parseWav(wav) {
        function readInt(i, bytes) {
            var ret = 0;
            var shft = 0;
            while (bytes) {
                ret += wav[i] << shft;
                shft += 8;
                i++;
                bytes--;
            }
            return ret;
        }
        if (readInt(20, 2) != 1) throw 'Invalid compression code, not PCM';
        if (readInt(22, 2) != 1) throw 'Invalid number of channels, not 1';
        return {
            sampleRate: readInt(24, 4),
            bitsPerSample: readInt(34, 2),
            samples: wav.subarray(44)
        };
    }

    function playHTMLAudioElement(wav) {
        function encode64(data) {
            var BASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
            var PAD = '=';
            var ret = '';
            var leftchar = 0;
            var leftbits = 0;
            for (var i = 0; i < data.length; i++) {
                leftchar = (leftchar << 8) | data[i];
                leftbits += 8;
                while (leftbits >= 6) {
                    var curr = (leftchar >> (leftbits-6)) & 0x3f;
                    leftbits -= 6;
                    ret += BASE[curr];
                }
            }
            if (leftbits == 2) {
                ret += BASE[(leftchar&3) << 4];
                ret += PAD + PAD;
            } else if (leftbits == 4) {
                ret += BASE[(leftchar&0xf) << 2];
                ret += PAD;
            }
            return ret;
        }

        var tssBox = document.getElementById("tts");
        if (!tssBox) return;
        tssBox.setAttribute("src", "data:audio/x-wav;base64,"+encode64(wav));
        tssBox.muted = false;
        var playPromise = tssBox.play();
        if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(function(err) {
                console.warn('speak.js: audio play failed', err);
            });
        }
    }

    function handleWav(wav) {
        var startTime = Date.now();
        try {
            var data = parseWav(wav);
            playHTMLAudioElement(wav);
            if (PROFILE) console.log('speak.js: wav processing took ' + (Date.now()-startTime).toFixed(2) + ' ms');
        } catch (e) {
            console.warn('speak.js: invalid wav data', e);
        }
    }

    if (args && args.noWorker) {
        var startTime = Date.now();
        var wav = generateSpeech(text, args);
        if (PROFILE) console.log('speak.js: processing took ' + (Date.now()-startTime).toFixed(2) + ' ms');
        handleWav(wav);
    } else if (speakWorker) {
        var startTime = Date.now();
        speakWorker.onmessage = function(event) {
            if (PROFILE) console.log('speak.js: worker processing took ' + (Date.now()-startTime).toFixed(2) + ' ms');
            handleWav(event.data);
        };
        speakWorker.postMessage({ text: text, args: args });
    } else {
        console.warn('speak.js: no worker, no noWorker flag — TTS skipped');
    }
}
