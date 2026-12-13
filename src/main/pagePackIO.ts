import { copyFile, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dialog } from 'electron';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { safeFileName } from '../shared/export';
import {
  PAGE_PACK_FILE,
  parsePagePack,
  type PagePackBuildResult,
  type PagePackDocument,
  type PagePackImportedImages,
} from '../shared/pagePack';
import type { Version } from '../shared/project';

const execFileAsync = promisify(execFile);

export interface ExportPagePackResult {
  folder: string;
}

export interface ImportPagePackResult {
  pack: PagePackDocument;
  images: PagePackImportedImages;
}

async function writePackFolder(projectDir: string, built: PagePackBuildResult, folder: string): Promise<void> {
  await mkdir(join(folder, 'assets'), { recursive: true });
  for (const { from, to } of built.copies) {
    const dest = join(folder, to);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(projectDir, from), dest);
  }
  await writeFile(join(folder, PAGE_PACK_FILE), JSON.stringify(built.document, null, 2), 'utf8');
}

/** 把文件夹路径放进 macOS 剪贴板，访达里 ⌘V 即可粘出文件夹 */
async function copyFolderToClipboard(folder: string): Promise<void> {
  if (process.platform === 'darwin') {
    // POSIX file 对象进剪贴板，比纯路径文本更适合在访达粘贴
    const escaped = folder.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    await execFileAsync('osascript', ['-e', `set the clipboard to (POSIX file "${escaped}")`]);
    return;
  }
  // 其它平台：至少放上 file URL 文本，方便粘贴路径
  const { clipboard } = await import('electron');
  clipboard.writeText(pathToFileURL(folder).href);
}

/** 带走此页：静默写到临时目录并复制到剪贴板，不弹保存框 */
export async function exportPagePackToClipboard(
  projectDir: string,
  built: PagePackBuildResult,
): Promise<ExportPagePackResult> {
  const root = await mkdtemp(join(tmpdir(), 'anye-page-pack-'));
  const folder = join(root, `${safeFileName(built.document.page.name)}-页面包`);
  await writePackFolder(projectDir, built, folder);
  await copyFolderToClipboard(folder);
  return { folder };
}

async function resolvePackFolder(candidate: string): Promise<string | null> {
  const info = await stat(candidate).catch(() => null);
  if (!info) return null;
  if (info.isFile() && basename(candidate) === PAGE_PACK_FILE) return dirname(candidate);
  if (info.isDirectory()) {
    const packPath = join(candidate, PAGE_PACK_FILE);
    const packInfo = await stat(packPath).catch(() => null);
    if (packInfo?.isFile()) return candidate;
  }
  return null;
}

/** 读 macOS 剪贴板里的文件路径（若有） */
async function clipboardFilePaths(): Promise<string[]> {
  if (process.platform !== 'darwin') return [];
  try {
    const { stdout } = await execFileAsync('osascript', [
      '-e',
      'try\nset out to ""\nrepeat with f in (the clipboard as list)\nset out to out & (POSIX path of f) & linefeed\nend repeat\nreturn out\non error\nreturn ""\nend try',
    ]);
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function importFromFolder(projectDir: string, folder: string): Promise<ImportPagePackResult> {
  const raw = JSON.parse(await readFile(join(folder, PAGE_PACK_FILE), 'utf8')) as unknown;
  const pack = parsePagePack(raw);
  await mkdir(join(projectDir, 'assets'), { recursive: true });

  const images: PagePackImportedImages = {};
  for (const image of pack.images) {
    const id = randomUUID();
    const ext = image.file.includes('.') ? image.file.slice(image.file.lastIndexOf('.')) : '.png';
    const destRel = `assets/${id}${ext}`;
    await copyFile(join(folder, image.file), join(projectDir, destRel));
    const version: Version = {
      id,
      file: destRel,
      width: image.width,
      height: image.height,
      createdAt: new Date().toISOString(),
      origin: 'import',
      sourceName: image.sourceName ?? basename(image.file),
    };
    images[image.key] = version;
  }
  return { pack, images };
}

/** 优先从剪贴板里的页面包导入；没有再弹目录选择 */
export async function importPagePackSmart(projectDir: string): Promise<ImportPagePackResult | null> {
  for (const path of await clipboardFilePaths()) {
    const folder = await resolvePackFolder(path);
    if (folder) return importFromFolder(projectDir, folder);
  }

  const pick = await dialog.showOpenDialog({
    title: '导入页面包',
    message: '剪贴板里没有页面包时，请选择含 page-pack.json 的文件夹',
    buttonLabel: '导入页面包',
    properties: ['openDirectory'],
  });
  if (pick.canceled || !pick.filePaths[0]) return null;
  const folder = await resolvePackFolder(pick.filePaths[0]);
  if (!folder) throw new Error('所选文件夹不是页面包（缺少 page-pack.json）');
  return importFromFolder(projectDir, folder);
}

/** 从已知路径导入（粘贴/拖入文件夹时用） */
export async function importPagePackFromPath(projectDir: string, candidate: string): Promise<ImportPagePackResult> {
  const folder = await resolvePackFolder(candidate);
  if (!folder) throw new Error('不是页面包（缺少 page-pack.json）');
  return importFromFolder(projectDir, folder);
}
