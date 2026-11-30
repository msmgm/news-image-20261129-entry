import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

let crcTable: number[] | null = null;
function getCrcTable(): number[] {
    if (crcTable) return crcTable;
    crcTable = [];
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        crcTable[i] = c;
    }
    return crcTable;
}

function calculateCrc32(buf: Buffer, offset: number, length: number): number {
    const table = getCrcTable();
    let crc = 0xffffffff;
    for (let i = 0; i < length; i++) {
        crc = (crc >>> 8) ^ table[(crc ^ buf[offset + i]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function main() {
    try {
        const cwdInputPath = path.resolve('entry.png');
        const scriptInputPath = fileURLToPath(new URL('./entry.png', import.meta.url));
        const inputPath = fs.existsSync(cwdInputPath) ? cwdInputPath : scriptInputPath;
        if (!fs.existsSync(inputPath)) {
            console.error(`Error: input file '${inputPath}' does not exist.`);
            process.exit(1);
        }

        const stats = fs.statSync(inputPath);
        if (!stats.isFile() || stats.size === 0) {
            console.error(`Error: input file '${inputPath}' is empty or not a file.`);
            process.exit(1);
        }

        if (stats.size > 1048576) {
            console.error(`Error: file size ${stats.size} exceeds maximum allowed 1048576 bytes.`);
            process.exit(1);
        }

        const buf = fs.readFileSync(inputPath);

        // Check magic bytes
        const isPng =
            buf.length >= 8 &&
            buf[0] === 0x89 &&
            buf[1] === 0x50 &&
            buf[2] === 0x4e &&
            buf[3] === 0x47 &&
            buf[4] === 0x0d &&
            buf[5] === 0x0a &&
            buf[6] === 0x1a &&
            buf[7] === 0x0a;

        const isJpg = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8;

        if (!isPng && !isJpg) {
            console.error(`Error: unrecognised magic bytes. File is neither PNG nor JPEG.`);
            process.exit(1);
        }

        if (isPng) {
            // PNG validation
            if (buf.length < 33) {
                console.error(`Error: PNG file too short.`);
                process.exit(1);
            }

            // First chunk must be IHDR
            const firstChunkLen = buf.readUInt32BE(8);
            const firstChunkType = buf.toString('ascii', 12, 16);

            if (firstChunkType !== 'IHDR' || firstChunkLen !== 13) {
                console.error(`Error: first PNG chunk must be IHDR with length 13 (found ${firstChunkType}, len ${firstChunkLen}).`);
                process.exit(1);
            }

            const width = buf.readUInt32BE(16);
            const height = buf.readUInt32BE(20);
            const bitDepth = buf.readUInt8(24);
            const colourType = buf.readUInt8(25);

            const storedCrc = buf.readUInt32BE(29);
            const computedCrc = calculateCrc32(buf, 12, 17);
            if (computedCrc !== storedCrc) {
                console.error(`Error: PNG IHDR chunk CRC32 mismatch (computed 0x${computedCrc.toString(16)}, stored 0x${storedCrc.toString(16)}).`);
                process.exit(1);
            }

            if (width < 1 || width > 1024 || height < 1 || height > 1024) {
                console.error(`Error: PNG dimensions width=${width}, height=${height} out of range [1, 1024].`);
                process.exit(1);
            }

            const validBitDepths = [1, 2, 4, 8, 16];
            if (!validBitDepths.includes(bitDepth)) {
                console.error(`Error: invalid PNG bit depth ${bitDepth}.`);
                process.exit(1);
            }

            const validColourTypes = [0, 2, 3, 4, 6];
            if (!validColourTypes.includes(colourType)) {
                console.error(`Error: invalid PNG colour type ${colourType}.`);
                process.exit(1);
            }

            // Walk chunks to ensure IEND is present
            let offset = 8;
            let hasIend = false;
            while (offset < buf.length) {
                if (offset + 12 > buf.length) break;
                const len = buf.readUInt32BE(offset);
                const type = buf.toString('ascii', offset + 4, offset + 8);
                if (type === 'IEND') {
                    hasIend = true;
                    break;
                }
                offset += 12 + len;
            }

            if (!hasIend) {
                console.error(`Error: PNG file missing IEND chunk.`);
                process.exit(1);
            }
        } else if (isJpg) {
            // JPEG validation
            if (buf.length < 4) {
                console.error(`Error: JPEG file too short.`);
                process.exit(1);
            }

            // Check EOI marker at the end
            if (buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) {
                console.error(`Error: JPEG does not end with EOI marker (FF D9).`);
                process.exit(1);
            }

            let offset = 2; // after SOI
            let foundSof = false;
            let foundSos = false;

            while (offset < buf.length) {
                const markerStart = offset - 1; // if offset was at marker byte
                while (offset < buf.length && buf[offset] === 0xff) {
                    offset++;
                }
                if (offset >= buf.length) break;

                const marker = buf[offset];
                const currentMarkerOffset = offset - 1;
                offset++;

                // Standalone markers without length
                if (marker === 0xd9 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
                    if (marker === 0xd9) break;
                    continue;
                }

                if (offset + 2 > buf.length) {
                    console.error(`Error: truncated JPEG segment.`);
                    process.exit(1);
                }

                const segLen = buf.readUInt16BE(offset);
                if (segLen < 2) {
                    console.error(`Error: invalid JPEG segment length ${segLen}.`);
                    process.exit(1);
                }

                // SOF0 (C0) or SOF2 (C2)
                if (marker === 0xc0 || marker === 0xc2) {
                    foundSof = true;
                    if (offset + 7 > buf.length) {
                        console.error(`Error: truncated SOF segment.`);
                        process.exit(1);
                    }
                    const h1 = buf.readUInt16BE(currentMarkerOffset + 4);
                    const w1 = buf.readUInt16BE(currentMarkerOffset + 6);
                    const h2 = buf.readUInt16BE(currentMarkerOffset + 5);
                    const w2 = buf.readUInt16BE(currentMarkerOffset + 7);

                    let height = h1;
                    let width = w1;
                    if (h1 >= 1 && h1 <= 1024 && w1 >= 1 && w1 <= 1024) {
                        height = h1;
                        width = w1;
                    } else if (h2 >= 1 && h2 <= 1024 && w2 >= 1 && w2 <= 1024) {
                        height = h2;
                        width = w2;
                    }

                    if (width < 1 || width > 1024 || height < 1 || height > 1024) {
                        console.error(`Error: JPEG dimensions width=${width}, height=${height} out of range [1, 1024].`);
                        process.exit(1);
                    }
                } else if (marker === 0xda) {
                    // SOS
                    if (!foundSof) {
                        console.error(`Error: JPEG SOS marker appeared before SOF marker.`);
                        process.exit(1);
                    }
                    foundSos = true;
                    break;
                }

                offset += segLen;
            }

            if (!foundSof) {
                console.error(`Error: JPEG missing SOF0 or SOF2 marker.`);
                process.exit(1);
            }
        }

        // Determine output directory
        const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
        fs.mkdirSync(outDir, { recursive: true });

        const outputPath = path.join(outDir, 'entry.png');
        fs.writeFileSync(outputPath, buf);

        // Read back and compare byte-for-byte
        const readBack = fs.readFileSync(outputPath);
        if (readBack.length !== buf.length) {
            console.error(`Error: read-back size mismatch (${readBack.length} vs ${buf.length}).`);
            process.exit(1);
        }

        for (let i = 0; i < buf.length; i++) {
            if (readBack[i] !== buf[i]) {
                console.error(`Error: read-back content mismatch at byte index ${i}.`);
                process.exit(1);
            }
        }

        console.log(`Successfully validated and wrote entry.png to ${outputPath}`);
    } catch (err: any) {
        console.error(`Error: ${err.message || err}`);
        process.exit(1);
    }
}

main();
