import crypto from 'crypto';
// @ts-ignore
import WebSocket from 'next/dist/compiled/ws';

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "130.0.2849.68";
const SEC_MS_GEC_VERSION = `1-${CHROMIUM_FULL_VERSION}`;

// Standard-Stimme: deutsche Neural-Stimme von Microsoft (klingt natürlich, nachrichtentauglich).
// Überschreibbar via EDGE_TTS_VOICE (z.B. "de-DE-KatjaNeural", "de-DE-ConradNeural",
// "de-DE-SeraphinaMultilingualNeural", "de-DE-FlorianMultilingualNeural").
export const DEFAULT_EDGE_VOICE = process.env.EDGE_TTS_VOICE || 'de-DE-SeraphinaMultilingualNeural';

function generateRequestId() {
    return crypto.randomBytes(16).toString('hex');
}

function dateToString() {
    return new Date().toISOString();
}

/**
 * Erzeugt das von Microsoft seit 2024 geforderte Sec-MS-GEC Sicherheits-Token.
 * Ohne dieses Token antwortet der Endpoint mit HTTP 403.
 * Algorithmus identisch zur python "edge-tts" Bibliothek.
 */
function generateSecMsGec(): string {
    // Unix-Zeit in Sekunden + Offset zwischen 1601 und 1970 (Windows-Epoche)
    let ticks = Date.now() / 1000;
    ticks += 11644473600;
    // Auf das letzte 5-Minuten-Intervall abrunden
    ticks -= ticks % 300;
    // In 100-Nanosekunden-Einheiten umrechnen (Windows FILETIME)
    ticks *= 1e7;

    const strToHash = `${BigInt(Math.trunc(ticks)).toString()}${TRUSTED_CLIENT_TOKEN}`;
    return crypto.createHash('sha256').update(strToHash, 'ascii').digest('hex').toUpperCase();
}

function mkHeader(requestPath: string) {
    return `Path: ${requestPath}\r\nX-RequestId: ${generateRequestId()}\r\nX-Timestamp: ${dateToString()}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n`;
}

function mkSsmlHeader(requestPath: string) {
    return `Path: ${requestPath}\r\nX-RequestId: ${generateRequestId()}\r\nX-Timestamp: ${dateToString()}\r\nContent-Type: application/ssml+xml\r\n\r\n`;
}

export async function generateEdgeTTS(
    text: string,
    voiceName: string = DEFAULT_EDGE_VOICE,
    speed = 1,
): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const secMsGec = generateSecMsGec();
        const wssUrl = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;
        
        let ws: any;
        try {
            ws = new (WebSocket as any)(wssUrl, {
                headers: {
                    'Origin': 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0'
                }
            });
        } catch (e) {
            return reject(new Error('WebSocket not supported or failed to initialize: ' + e));
        }

        const audioChunks: Buffer[] = [];
        // Edge prosody rate: 1.0 → 0%, 1.2 → +20%
        const ratePct = Math.round((Math.min(2, Math.max(0.5, speed)) - 1) * 100);
        const rateAttr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;

        ws.on('open', () => {
            const configMessage = mkHeader('speech.config') + JSON.stringify({
                context: {
                    synthesis: {
                        audio: {
                            metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "true" },
                            outputFormat: "audio-24khz-48kbitrate-mono-mp3"
                        }
                    }
                }
            });
            ws.send(configMessage);

            const escapedText = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='de-DE'><voice name='${voiceName}'><prosody rate='${rateAttr}' pitch='0Hz'>${escapedText}</prosody></voice></speak>`;
            const ssmlMessage = mkSsmlHeader('ssml') + ssml;
            ws.send(ssmlMessage);
        });

        ws.on('message', (data: any, isBinary: boolean) => {
            if (!isBinary) {
                const textData = data.toString();
                if (textData.includes('Path: turn.end')) {
                    ws.close();
                    resolve(Buffer.concat(audioChunks));
                }
            } else {
                const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
                const headerStr = "Path: audio\r\n";
                const headerIndex = buffer.indexOf(headerStr);
                if (headerIndex !== -1) {
                    const contentIndex = buffer.indexOf('\r\n\r\n', headerIndex) + 4;
                    if (contentIndex > 3 && contentIndex < buffer.length) {
                        audioChunks.push(buffer.subarray(contentIndex));
                    }
                }
            }
        });

        ws.on('error', (error: any) => {
            console.error('Edge TTS WebSocket Error:', error);
            reject(new Error('WebSocket Error: ' + error));
        });

        ws.on('close', () => {
            if (audioChunks.length > 0) {
                resolve(Buffer.concat(audioChunks));
            } else {
                reject(new Error('WebSocket closed without audio data'));
            }
        });
    });
}
