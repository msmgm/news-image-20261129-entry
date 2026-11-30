import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { spawnSync } from 'child_process';

const MAIN_PATH = path.resolve('main.ts');

function calculateCrc32(buf: Buffer, offset: number, length: number): number {
    let crc = 0xffffffff;
    for (let i = 0; i < length; i++) {
        let c = (crc ^ buf[offset + i]) & 0xff;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        crc = (crc >>> 8) ^ c;
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function createPngBuffer(width: number, height: number): Buffer {
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    
    const ihdrData = Buffer.alloc(13);
    ihdrData.writeUInt32BE(width, 0);
    ihdrData.writeUInt32BE(height, 4);
    ihdrData[8] = 8;  // bit depth
    ihdrData[9] = 2;  // colour type (truecolor)
    ihdrData[10] = 0; // compression
    ihdrData[11] = 0; // filter
    ihdrData[12] = 0; // interlace

    const ihdrChunk = Buffer.alloc(12 + 13);
    ihdrChunk.writeUInt32BE(13, 0);
    ihdrChunk.write('IHDR', 4, 4, 'ascii');
    ihdrData.copy(ihdrChunk, 8);
    const crc = calculateCrc32(ihdrChunk, 4, 17);
    ihdrChunk.writeUInt32BE(crc, 21);

    const iendChunk = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);

    return Buffer.concat([signature, ihdrChunk, iendChunk]);
}

function createJpegBuffer(width: number, height: number, customOrder = false, omitEoi = false): Buffer {
    const soi = Buffer.from([0xff, 0xd8]);
    
    const sof = Buffer.alloc(13);
    sof[0] = 0xff;
    sof[1] = 0xc0;
    sof.writeUInt16BE(11, 2);
    sof[4] = 8;
    sof.writeUInt16BE(height, 5);
    sof.writeUInt16BE(width, 7);
    sof[9] = 1;
    sof[10] = 1;
    sof[11] = 0x11;
    sof[12] = 0;

    const sos = Buffer.alloc(10);
    sos[0] = 0xff;
    sos[1] = 0xda;
    sos.writeUInt16BE(8, 2);
    sos[4] = 1;
    sos[5] = 1;
    sos[6] = 0;
    sos[7] = 0;
    sos[8] = 0x3f;
    sos[9] = 0;

    const scanData = Buffer.from([0x00, 0x01, 0x02]);
    const eoi = Buffer.from([0xff, 0xd9]);

    if (customOrder === true) {
        return Buffer.concat([soi, sos, scanData, sof, eoi]);
    }

    if (omitEoi) {
        return Buffer.concat([soi, sof, sos, scanData]);
    }

    return Buffer.concat([soi, sof, sos, scanData, eoi]);
}

function runMainInDir(dir: string): { status: number | null; stdout: string; stderr: string } {
    const res = spawnSync('node', ['--experimental-strip-types', MAIN_PATH], {
        cwd: dir,
        encoding: 'utf-8',
        env: { ...process.env, MAKEFUN_OUTPUT_DIR: path.join(dir, 'out') }
    });
    return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

interface TestResult {
    name: string;
    passed: boolean;
    message?: string;
}

const tests: (() => TestResult)[] = [
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-1-'));
        const pngBuf = createPngBuffer(100, 100);
        fs.writeFileSync(path.join(testDir, 'entry.png'), pngBuf);
        const res = runMainInDir(testDir);
        const outPath = path.join(testDir, 'out', 'entry.png');
        const passed = res.status === 0 && fs.existsSync(outPath) && pngBuf.equals(fs.readFileSync(outPath));
        return { name: 'Valid small PNG passes and output equals input', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-2-'));
        const jpgBuf = createJpegBuffer(100, 100);
        fs.writeFileSync(path.join(testDir, 'entry.png'), jpgBuf);
        const res = runMainInDir(testDir);
        const outPath = path.join(testDir, 'out', 'entry.png');
        const passed = res.status === 0 && fs.existsSync(outPath) && jpgBuf.equals(fs.readFileSync(outPath));
        return { name: 'Valid small JPEG passes and output equals input', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-3-'));
        const largeBuf = Buffer.alloc(1048577, 0x41);
        fs.writeFileSync(path.join(testDir, 'entry.png'), largeBuf);
        const res = runMainInDir(testDir);
        const passed = res.status !== 0;
        return { name: 'File larger than 1048576 bytes fails', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-4-'));
        fs.writeFileSync(path.join(testDir, 'entry.png'), Buffer.from('NOT A VALID IMAGE'));
        const res = runMainInDir(testDir);
        const passed = res.status !== 0;
        return { name: 'File with unrecognised magic bytes fails', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-5-'));
        const res = runMainInDir(testDir);
        const passed = res.status !== 0;
        return { name: 'Missing entry.png fails', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-6-'));
        const pngBuf = createPngBuffer(1025, 100);
        fs.writeFileSync(path.join(testDir, 'entry.png'), pngBuf);
        const res = runMainInDir(testDir);
        const passed = res.status !== 0;
        return { name: 'PNG with width 1025 fails', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-7-'));
        const jpgBuf = createJpegBuffer(100, 100, false, true);
        fs.writeFileSync(path.join(testDir, 'entry.png'), jpgBuf);
        const res = runMainInDir(testDir);
        const passed = res.status !== 0;
        return { name: 'JPEG missing EOI marker fails', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-8-'));
        const jpgBuf = createJpegBuffer(100, 100, true, false);
        fs.writeFileSync(path.join(testDir, 'entry.png'), jpgBuf);
        const res = runMainInDir(testDir);
        const passed = res.status !== 0;
        return { name: 'JPEG with SOS before SOF fails', passed, message: res.stderr };
    },
    () => {
        const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-test-9-'));
        const pngBuf = createPngBuffer(200, 200);
        fs.writeFileSync(path.join(testDir, 'entry.png'), pngBuf);
        const res1 = runMainInDir(testDir);
        const out1 = fs.readFileSync(path.join(testDir, 'out', 'entry.png'));
        const res2 = runMainInDir(testDir);
        const out2 = fs.readFileSync(path.join(testDir, 'out', 'entry.png'));
        const passed = res1.status === 0 && res2.status === 0 && out1.equals(out2);
        return { name: 'Running program twice writes byte-identical output', passed, message: res1.stderr + res2.stderr };
    }
];

function main() {
    let allPassed = true;
    for (let i = 0; i < tests.length; i++) {
        const res = tests[i]();
        if (res.passed) {
            console.log(`PASS: Test ${i + 1} - ${res.name}`);
        } else {
            console.log(`FAIL: Test ${i + 1} - ${res.name}`);
            if (res.message) {
                console.log(`  Details: ${res.message.trim()}`);
            }
            allPassed = false;
        }
    }

    if (allPassed) {
        console.log('\nAll 9 tests passed successfully.');
        process.exit(0);
    } else {
        console.log('\nSome tests failed.');
        process.exit(1);
    }
}

main();
