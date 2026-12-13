import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type { Carrier, Crop, UiMap } from './mapSchema.js';
import { isAndroidCarrier, isIosCarrier } from './mapSchema.js';

const execFileAsync = promisify(execFile);

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function run(
  cmd: string,
  args: string[],
  opts?: { maxBuffer?: number }
): Promise<{ stdout: Buffer; stderr: Buffer }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      encoding: 'buffer',
      maxBuffer: opts?.maxBuffer ?? 32 * 1024 * 1024
    });
    return { stdout: stdout as Buffer, stderr: stderr as Buffer };
  } catch (err) {
    const e = err as { stderr?: Buffer; message?: string };
    const detail = e.stderr?.toString('utf8')?.trim() || e.message || String(err);
    throw new Error(`${cmd} ${args.join(' ')} 失败：${detail}`);
  }
}

export async function applyCrop(png: Buffer, crop: Crop): Promise<Buffer> {
  if (!crop.top && !crop.right && !crop.bottom && !crop.left) return png;
  const meta = await sharp(png).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  const width = w - crop.left - crop.right;
  const height = h - crop.top - crop.bottom;
  if (width <= 0 || height <= 0) {
    throw new Error(`crop 后尺寸非法：原图 ${w}×${h}，crop=${JSON.stringify(crop)}`);
  }
  return sharp(png)
    .extract({ left: crop.left, top: crop.top, width, height })
    .png()
    .toBuffer();
}

async function resolveIosSimulatorDevice(preferred?: string): Promise<string> {
  if (preferred && preferred !== 'booted' && preferred !== 'auto') return preferred;
  const { stdout } = await run('xcrun', ['simctl', 'list', 'devices', 'booted']);
  const text = stdout.toString('utf8');
  const match = text.match(/\(([0-9A-F-]{20,})\)\s*\(Booted\)/i);
  if (match) return match[1];
  if (preferred === 'booted' || !preferred || preferred === 'auto') return 'booted';
  return preferred;
}

async function resolveAdbSerial(preferred?: string): Promise<string> {
  const { stdout } = await run('adb', ['devices']);
  const lines = stdout
    .toString('utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('List'));
  const devices = lines
    .map((l) => l.split(/\s+/))
    .filter((p) => p[1] === 'device')
    .map((p) => p[0]);
  if (preferred && preferred !== 'auto' && preferred !== 'booted') {
    if (!devices.includes(preferred)) {
      throw new Error(`adb 找不到设备 ${preferred}（在线：${devices.join(', ') || '无'}）`);
    }
    return preferred;
  }
  if (devices.length === 0) throw new Error('没有在线的 adb 设备/模拟器，请先启动并 adb devices');
  return devices[0];
}

async function iosSimulatorOpen(device: string, target: string, bundleId?: string): Promise<void> {
  const udid = await resolveIosSimulatorDevice(device);
  if (bundleId) {
    await run('xcrun', ['simctl', 'launch', udid, bundleId]).catch(() => {
      /* 已在前台也可继续 openurl */
    });
    await sleep(400);
  }
  await run('xcrun', ['simctl', 'openurl', udid, target]);
  await sleep(800);
}

async function iosSimulatorScreenshot(device: string): Promise<Buffer> {
  const udid = await resolveIosSimulatorDevice(device);
  const dir = await mkdtemp(join(tmpdir(), 'ui-map-ios-'));
  const file = join(dir, 'shot.png');
  try {
    await run('xcrun', ['simctl', 'io', udid, 'screenshot', file]);
    return await readFile(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function iosDeviceOpen(target: string, bundleId?: string): Promise<void> {
  // 真机 deep link：优先 idevice-app-runner / 无通用工具时仅提示用户先手动打开
  if (bundleId) {
    try {
      await run('idevice-app-runner', ['-b', bundleId]);
      await sleep(400);
    } catch {
      /* 可选工具 */
    }
  }
  try {
    await run('idevice-open', [target]);
  } catch {
    throw new Error(
      `无法在 iOS 真机打开 ${target}。请安装 libimobiledevice（idevice-open），或先在设备上手动打开该屏后再 capture（仅截屏）。`
    );
  }
  await sleep(800);
}

async function iosDeviceScreenshot(): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'ui-map-ios-dev-'));
  const file = join(dir, 'shot.png');
  try {
    try {
      await run('idevicescreenshot', [file]);
    } catch {
      throw new Error(
        'iOS 真机截屏需要 idevicescreenshot（libimobiledevice）。模拟器请改用 carrier: ios-simulator。'
      );
    }
    return await readFile(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function androidOpen(
  serial: string,
  target: string,
  androidPackage?: string
): Promise<void> {
  if (androidPackage) {
    await run('adb', ['-s', serial, 'shell', 'monkey', '-p', androidPackage, '-c', 'android.intent.category.LAUNCHER', '1']);
    await sleep(500);
  }
  await run('adb', [
    '-s',
    serial,
    'shell',
    'am',
    'start',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    target
  ]);
  await sleep(800);
}

async function androidScreenshot(serial: string): Promise<Buffer> {
  const { stdout } = await run('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 64 * 1024 * 1024
  });
  // 个别旧设备会把 \n 写成 \r\n 破坏 PNG；常见于 exec-out 已修复，这里仍做一次探测
  if (stdout[0] === 0x89 && stdout[1] === 0x50) return stdout;
  const fixed = Buffer.from(stdout.toString('binary').replace(/\r\n/g, '\n'), 'binary');
  return fixed;
}

export type DeviceCaptureArgs = {
  carrier: Carrier;
  device?: string;
  target: string;
  bundleId?: string;
  androidPackage?: string;
  crop: Crop;
  /** 为 true 时跳过 open，只截当前屏（真机手动导航时用） */
  screenshotOnly?: boolean;
};

export async function captureDeviceScreen(args: DeviceCaptureArgs): Promise<Buffer> {
  const { carrier, target, crop } = args;
  let png: Buffer;

  if (carrier === 'ios-simulator') {
    if (!args.screenshotOnly) {
      await iosSimulatorOpen(args.device ?? 'booted', target, args.bundleId);
    }
    png = await iosSimulatorScreenshot(args.device ?? 'booted');
  } else if (carrier === 'ios-device') {
    if (!args.screenshotOnly) {
      await iosDeviceOpen(target, args.bundleId);
    }
    png = await iosDeviceScreenshot();
  } else if (isAndroidCarrier(carrier)) {
    const serial = await resolveAdbSerial(args.device);
    if (!args.screenshotOnly) {
      await androidOpen(serial, target, args.androidPackage);
    }
    png = await androidScreenshot(serial);
  } else {
    throw new Error(`不支持的载体: ${carrier}`);
  }

  return applyCrop(png, crop);
}

export async function assertDeviceReady(map: UiMap): Promise<{ device?: string }> {
  if (isIosCarrier(map.carrier) && map.carrier === 'ios-simulator') {
    const udid = await resolveIosSimulatorDevice(map.device);
    return { device: udid };
  }
  if (isAndroidCarrier(map.carrier)) {
    const serial = await resolveAdbSerial(map.device);
    return { device: serial };
  }
  if (map.carrier === 'ios-device') {
    try {
      await run('which', ['idevicescreenshot']);
    } catch {
      throw new Error('iOS 真机需要 idevicescreenshot（brew install libimobiledevice）');
    }
  }
  return {};
}

/** 测试辅助：把 buffer 写成临时文件（调试用） */
export async function writeTempPng(png: Buffer): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ui-map-debug-'));
  const file = join(dir, 'out.png');
  await writeFile(file, png);
  return file;
}
